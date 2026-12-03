import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { inflateSync } from "node:zlib";

const fixtures = JSON.parse(readFileSync(new URL("./barcode-digit-fixtures.json", import.meta.url)));
const worker = {};
globalThis.self = worker;
await import("../dist/barcode-digit-worker.js");

for (const { name, width, height, value, pixels } of fixtures) {
  test(name, () => {
    const gray = inflateSync(Buffer.from(pixels, "base64"));
    const rgba = new Uint8ClampedArray(width * height * 4);
    for (let i = 0; i < gray.length; i++) {
      const start = i * 4;
      rgba.fill(gray[i], start, start + 3);
      rgba[start + 3] = 255;
    }

    let reply;
    worker.postMessage = message => { reply = message; };
    worker.onmessage({ data: { id: 1, pixels: rgba.buffer, width, height, rescue: true } });
    assert.equal(reply.failed, undefined);
    assert.equal(reply.result?.value ?? null, value);
  });
}
