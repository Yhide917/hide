// 注文メモリー ホーム画面追加用。ネットワーク優先で、古い画面を残さない。
const CACHE = 'chumon-memory-v43';
self.addEventListener('install', (event) => {
  self.skipWaiting();
});
self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)));
    await self.clients.claim();
  })());
});
self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;
  event.respondWith((async () => {
    try {
      const res = await fetch(event.request);
      if (res.ok && event.request.mode === 'navigate') {
        const cache = await caches.open(CACHE);
        await cache.put(event.request, res.clone());
      }
      return res;
    } catch (e) {
      const cached = await caches.match(event.request);
      if (cached) return cached;
      throw e;
    }
  })());
});

// Background Sync（対応端末のみ補助）。サーバー側の定期送信を起こす。
self.addEventListener('sync', (event) => {
  if (event.tag === 'chumon-mail-wake') {
    event.waitUntil(fetch('https://chumon-memory.pages.dev/mail-wake', {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain' },
      body: 'wake',
    }).catch(() => {}));
  }
});
