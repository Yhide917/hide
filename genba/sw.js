/* 現場ヘルプ（不良ヘルプ・用語だけ）Service Worker */
const CACHE = "genba-help-v1";
const ASSETS = ["./", "./index.html", "./manifest.json", "../icon-192.png?v=2", "../icon-512.png?v=2", "../apple-touch-icon.png?v=2"];
self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => Promise.all(ASSETS.map((u) => c.add(u).catch(() => {})))).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k.indexOf("genba-help-") === 0 && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (req.mode === "navigate") {
    e.respondWith(fetch(req, { cache: "no-store" }).then((res) => {
      const copy = res.clone();
      caches.open(CACHE).then((c) => c.put("./index.html", copy)).catch(() => {});
      return res;
    }).catch(() => caches.match("./index.html").then((hit) => hit || caches.match("./"))));
    return;
  }
  e.respondWith(caches.match(req).then((hit) => {
    const net = fetch(req, { cache: "no-store" }).then((res) => {
      if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)).catch(() => {}); }
      return res;
    });
    if (hit && hit.ok) { net.catch(() => {}); return hit; }
    return net.catch(() => hit || Response.error());
  }));
});
