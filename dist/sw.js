const cacheName = "dukkan-app-2026-12-18-1";
const relativeFiles = [
  "index.html", "styles.css", "app.js", "data.js", "ledger.js", "backup.js", "restore.js", "scanner.js", "decoder-worker.js",
  "barcode-number.js",
  "audio/store-scanner-beep-sound-effect.mp3",
  "app.webmanifest", "favicon.svg", "icon-192.png", "icon-512.png",
  "payments/bank-of-palestine.png", "payments/palpay.svg", "payments/jawwal-pay.png",
  "vendor/zxing/reader/index.js", "vendor/zxing/share.js", "vendor/zxing/reader/zxing_reader.wasm",
  ...["arabic", "latin"].flatMap(group => [400, 500, 600, 700].map(weight => "fonts/" + group + "-" + weight + ".woff2")),
];
const files = new Set(relativeFiles.map(path => new URL(path, self.registration.scope).href));
const shell = new URL("index.html", self.registration.scope).href;

self.addEventListener("install", event => {
  event.waitUntil((async () => {
    const cache = await caches.open(cacheName);
    await cache.addAll([...files].map(url => new Request(url, { cache: "reload" })));
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(key => key.startsWith("dukkan-app-") && key !== cacheName).map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", event => {
  if (event.request.method !== "GET") return;
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;
  const appPage = event.request.mode === "navigate" && (url.pathname === new URL(self.registration.scope).pathname || url.pathname === new URL(shell).pathname);
  if (!appPage && !files.has(url.href)) return;
  event.respondWith((async () => {
    const cache = await caches.open(cacheName);
    const saved = await cache.match(appPage ? shell : event.request);
    return saved ?? fetch(event.request);
  })());
});
