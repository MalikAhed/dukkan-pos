import assert from "node:assert/strict";
import { test } from "node:test";

globalThis.indexedDB = { open: () => ({}) };
globalThis.document = { createElement: () => ({ getContext: () => ({}) }) };
const { CameraScanner } = await import("../dist/scanner.js");

const capabilities = {
  focusMode: ["continuous", "manual"],
  focusDistance: { min: 0.05, max: Infinity, step: 0.01 },
  exposureMode: ["continuous"],
  torch: true,
};

function setup(cameraId, cameraCapabilities, applyOptions = true) {
  let settings = { focusMode: "continuous" };
  let focus;
  const errors = [];
  const camera = new CameraScanner({}, {}, {
    focus: value => { focus = value; },
    error: message => errors.push(message),
  });
  const track = {
    getCapabilities: () => cameraCapabilities,
    getSettings: () => settings,
    async applyConstraints({ advanced, ...required }) {
      if (!applyOptions) return;
      settings = {
        ...advanced?.[0],
        ...Object.fromEntries(Object.entries(required).map(([key, value]) => [key, value.exact])),
      };
    },
  };
  camera.cameraId = cameraId;
  camera.initializeCameraControls(track);
  camera.reportFocus();
  return { camera, track, errors, focus: () => focus };
}

test("close focus is opt-in and its slider and torch preserve the current camera settings", async () => {
  const { camera, track, focus } = setup("primary", capabilities);
  assert.equal(focus().distance, null);
  assert.equal(Math.round(focus().position * 100), 15);
  await camera.setFocusDistance(focus().position);
  assert.equal(track.getSettings().focusMode, "manual");
  assert.equal(Math.round(focus().distance * 100), 15);

  const changed = camera.setFocusDistance(0.24);
  const torchOn = camera.toggleTorch();
  await changed;
  assert.equal(await torchOn, true);
  assert.equal(Math.round(track.getSettings().focusDistance * 100), 24);
  assert.equal(track.getSettings().exposureMode, "continuous");

  const reopened = setup("primary", capabilities);
  await reopened.camera.controls.pending;
  assert.equal(Math.round(reopened.track.getSettings().focusDistance * 100), 24);

  await camera.setFocusDistance(null);
  assert.equal(track.getSettings().focusMode, "continuous");
  assert.equal(track.getSettings().torch, true);
  assert.equal(focus().distance, null);
});

test("the preset and slider stay inside the camera's focus range", async () => {
  const { camera, focus } = setup("long-minimum", {
    ...capabilities,
    focusDistance: { min: 0.2, max: 0.47, step: 0.05 },
  });
  assert.equal(focus().position, 0.2);
  await camera.setFocusDistance(0.75);
  assert.equal(focus().distance, 0.45);
  const unsupported = setup("fixed", { focusMode: ["continuous"], torch: [false] });
  assert.equal(unsupported.focus(), null);
  assert.equal(unsupported.camera.controls.torchSupported, false);
});

test("the scanner reports an ignored focus request and leaves autofocus selected", async () => {
  const { camera, focus, errors } = setup("ignored", capabilities, false);
  await camera.setFocusDistance(0.15);
  assert.equal(focus().distance, null);
  assert.equal(errors.length, 1);
});

test("integer webcam controls use the full lens position range", async () => {
  const { camera, track, focus } = setup("webcam", {
    ...capabilities,
    focusDistance: { min: 0, max: 255, step: 5 },
  });
  assert.equal(focus().unit, "position");
  assert.equal(focus().position, 190);
  await camera.setFocusLocked(true);
  await camera.setFocusDistance(127);
  assert.equal(track.getSettings().focusDistance, 125);
  assert.equal(focus().locked, true);
});

test("one-shot autofocus is available on cameras without a manual slider", async () => {
  const { camera, track, focus } = setup("one-shot", {
    focusMode: ["continuous", "single-shot"],
  });
  assert.equal(focus().mode, "single-shot");
  await camera.setFocusLocked(true);
  assert.equal(track.getSettings().focusMode, "single-shot");
  assert.equal(focus().locked, true);
  assert.equal(focus().distance, null);
  await camera.setFocusLocked(false);
  assert.equal(track.getSettings().focusMode, "continuous");
});

test("a manual-only lens can use the slider without inventing an autofocus mode", async () => {
  const { camera, track, focus } = setup("manual-only", { ...capabilities, focusMode: ["manual"] });
  assert.equal(focus().auto, undefined);
  await camera.setFocusDistance(0.75);
  assert.equal(focus().locked, true);
  assert.equal(track.getSettings().focusMode, "manual");
  assert.ok(Math.abs(track.getSettings().focusDistance - 0.75) < 0.001);
  await camera.setFocusLocked(false);
  assert.equal(track.getSettings().focusMode, "manual");
});
