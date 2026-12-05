/* 成形知識クイズ PWA Service Worker
 *  - アプリ画面をキャッシュしてオフラインでも開ける
 *  - Web Push を受けてポップアップ通知を出す
 *  - 画面本体は常にネットワークから取り直す（古い画面を掴んだままにしない）
 */
const CACHE = "molding-quiz-v14";
const ASSETS = ["./", "./index.html", "./manifest.json", "./icon-192.png?v=2", "./icon-512.png?v=2", "./apple-touch-icon.png?v=2"];

self.addEventListener("install", (e) => {
  e.waitUntil(
    caches.open(CACHE).then((c) => c.addAll(ASSETS)).then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  /* 画面本体は network-only。GitHub Pages の HTTP キャッシュも使わない */
  if (req.mode === "navigate") {
    e.respondWith(
      fetch(req, { cache: "no-store" })
        .then((res) => {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put("./index.html", copy)).catch(() => {});
          return res;
        })
        .catch(() =>
          caches.match("./index.html").then((hit) => hit || caches.match("./"))
        )
    );
    return;
  }

  /* 設定・データ系（sw.js / manifest / quiz.json など）は network-first */
  if (url.pathname.endsWith("/sw.js") || /\.(?:json|webmanifest)$/.test(url.pathname)) {
    e.respondWith(
      fetch(req, { cache: "no-store" })
        .then((res) => {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(req, copy)).catch(() => {});
          return res;
        })
        .catch(() => caches.match(req))
    );
    return;
  }

  /* 画像・アイコンなどは cache-first（速さ優先） */
  e.respondWith(
    caches.match(req).then((hit) => {
      if (hit) return hit;
      return fetch(req).then((res) => {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put(req, copy)).catch(() => {});
        return res;
      });
    })
  );
});

self.addEventListener("push", (e) => {
  let d = { title: "🧠 成形知識クイズ", body: "今日のクイズが届いたよ！", url: "./", tag: "molding-quiz" };
  try {
    if (e.data) d = Object.assign(d, e.data.json());
  } catch (err) {
    if (e.data) d.body = e.data.text();
  }
  e.waitUntil(
    self.registration.showNotification(d.title, {
      body: d.body,
      icon: "icon-192.png?v=2",
      badge: "icon-192.png?v=2",
      tag: d.tag || "molding-quiz",
      renotify: true,
      vibrate: [120, 60, 120],
      data: { url: d.url || "./" }
    })
  );
});

self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const raw = (e.notification.data && e.notification.data.url) || "./";
  const target = new URL(raw, self.registration.scope).href;
  e.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
      for (const c of list) {
        if (c.url.indexOf(self.registration.scope) === 0) {
          if (c.navigate) c.navigate(target);
          return c.focus();
        }
      }
      if (self.clients.openWindow) return self.clients.openWindow(target);
    })
  );
});
