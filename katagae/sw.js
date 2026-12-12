/* 型替えメモリー：画面をキャッシュして、工場内など電波が弱いところでも開けるようにする
 *  - 画面とスクリプトはネットワーク優先（更新がすぐ反映される）
 *  - オフラインのときだけキャッシュから返す
 *  - 写真とメモは端末内（IndexedDB / localStorage）にあり、Service Worker は触らない
 */
const CACHE = 'katagae-v144';
/* フォント専用キャッシュ：アプリを更新しても消さない。
 * 消すと更新のたびにNoto Sans JPを再ダウンロードする間、
 * 標準フォントと混ざって見えるため */
const FONT_CACHE = 'katagae-font-v1';
const ASSETS = [
  './',
  './index.html',
  './style.css?v=144',
  './app.js?v=144',
  './qr.js?v=88',
  './manifest.json',
  './icon.svg',
  './icon-maskable.svg'
];

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE)
      .then((c) => Promise.all(ASSETS.map((u) => c.add(u).catch(() => {}))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    (async () => {
      const keys = await caches.keys();
      const oldKeys = keys.filter((k) => k.indexOf('katagae-') === 0 && k !== CACHE && k !== FONT_CACHE);
      /* 古いキャッシュに入っているフォントは、消す前にフォント専用へ移す */
      try {
        const fontCache = await caches.open(FONT_CACHE);
        for (const k of oldKeys) {
          const old = await caches.open(k);
          const reqs = await old.keys();
          for (const req of reqs) {
            const u = new URL(req.url);
            if (u.hostname === 'fonts.googleapis.com' || u.hostname === 'fonts.gstatic.com') {
              if (!(await fontCache.match(req))) {
                const res = await old.match(req);
                if (res) await fontCache.put(req, res);
              }
            }
          }
        }
      } catch (err) { /* 移行できなくても表示は止めない */ }
      await Promise.all(oldKeys.map((k) => caches.delete(k)));
      await self.clients.claim();
    })()
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  /* Noto Sans JPのWebフォントは、一度読み込んだらキャッシュして
   * オフラインでも同じ書体で表示できるようにする */
  if (url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com') {
    e.respondWith(
      caches.match(req).then((hit) => {
        if (hit) return hit;
        return fetch(req).then((res) => {
          if (res && (res.ok || res.type === 'opaque')) {
            const copy = res.clone();
            caches.open(FONT_CACHE).then((c) => c.put(req, copy)).catch(() => {});
          }
          return res;
        });
      })
    );
    return;
  }

  if (url.origin !== self.location.origin) return;

  e.respondWith(
    fetch(req, { cache: 'no-store' })
      .then(async (res) => {
        if (res && res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(req, copy)).catch(() => {});
          return res;
        }
        /* アプリがサーバーから消えて404になっても、一度開いた端末では
         * キャッシュした画面でQRの手順を表示できるようにする */
        const hit = await caches.match(req);
        if (hit) return hit;
        if (req.mode === 'navigate') {
          const shell = await caches.match('./index.html');
          if (shell) return shell;
        }
        return res;
      })
      .catch(() => caches.match(req).then((hit) => {
        if (hit) return hit;
        if (req.mode === 'navigate') return caches.match('./index.html');
        return Response.error();
      }))
  );
});
