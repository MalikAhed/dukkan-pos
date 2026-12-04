import { createReadStream, readFileSync, watch } from "node:fs";
import { readFile, stat } from "node:fs/promises";
import http from "node:http";
import https from "node:https";
import { extname, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

const { values } = parseArgs({ options: {
  host: { type: "string", default: "127.0.0.1" },
  port: { type: "string", default: "4177" },
  cert: { type: "string" },
  key: { type: "string" },
  "live-reload": { type: "boolean" },
} });
const { host, port, cert, key, "live-reload": liveReload } = values;
if (Boolean(cert) !== Boolean(key)) throw new Error("Pass both --cert and --key for HTTPS.");
const root = fileURLToPath(new URL("./dist", import.meta.url));
const reloadClients = new Set();
let revision = Date.now();
const reloadScript = `<script>
  window.dukkanLiveReload = true;
  const updates = new EventSource("/__reload");
  let revision;
  updates.onmessage = ({ data }) => {
    if (revision && data !== revision) location.reload();
    revision = data;
  };
</script>`;

if (liveReload) {
  let debounce;
  watch(root, { recursive: true }, () => {
    clearTimeout(debounce);
    debounce = setTimeout(() => {
      revision = Date.now();
      for (const client of reloadClients) client.write("data: " + revision + "\n\n");
    }, 150);
  });
}

const types = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mp3": "audio/mpeg",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".webmanifest": "application/manifest+json; charset=utf-8",
  ".wasm": "application/wasm",
  ".woff2": "font/woff2",
};

async function respond(request, response) {
  try {
    if (!["GET", "HEAD"].includes(request.method)) {
      response.writeHead(405, { Allow: "GET, HEAD" }).end();
      return;
    }
    const path = decodeURIComponent(new URL(request.url, "http://localhost").pathname);
    if (liveReload && path === "/__reload" && request.method === "GET") {
      response.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-cache" });
      response.write("data: " + revision + "\n\n");
      reloadClients.add(response);
      response.on("close", () => reloadClients.delete(response));
      return;
    }
    const file = resolve(root, "." + (path === "/" ? "/index.html" : path));
    const type = types[extname(file)];
    if (!file.startsWith(root + sep) || !type) {
      response.writeHead(404).end();
      return;
    }
    const info = await stat(file);
    if (!info.isFile()) {
      response.writeHead(404).end();
      return;
    }
    if (liveReload && type === types[".html"] && request.method === "GET") {
      const html = await readFile(file, "utf8");
      response.writeHead(200, { "Content-Type": type, "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" });
      response.end(html.replace("</body>", () => reloadScript + "\n</body>"));
      return;
    }
    if (liveReload) response.setHeader("Cache-Control", "no-store");
    else if (path === "/sw.js") response.setHeader("Cache-Control", "no-cache");
    response.writeHead(200, { "Content-Type": type, "Content-Length": info.size, "X-Content-Type-Options": "nosniff" });
    if (request.method === "HEAD") response.end();
    else createReadStream(file).on("error", () => response.destroy()).pipe(response);
  } catch {
    if (!response.headersSent) response.writeHead(404).end();
    else response.destroy();
  }
}

const server = cert ? https.createServer({ cert: readFileSync(cert), key: readFileSync(key) }, respond) : http.createServer(respond);
server.listen(Number(port), host, () => {
  console.log("Dukkan POS · " + (cert ? "https://" : "http://") + host + ":" + port);
});
