// 起動カウンター（個人が特定できる情報は送らない）
// 端末ごとにランダムな番号を1つ作って保存し、アプリ名と一緒に送るだけ。
(function () {
  try {
    var app = (document.currentScript && document.currentScript.dataset.app) || '';
    if (!app) return;
    var key = 'hide-counter-vid';
    var vid = null;
    try { vid = localStorage.getItem(key); } catch (e) {}
    if (!vid) {
      vid = (window.crypto && crypto.randomUUID)
        ? crypto.randomUUID()
        : 'v' + Date.now().toString(36) + Math.random().toString(36).slice(2, 12);
      try { localStorage.setItem(key, vid); } catch (e) {}
    }
    fetch('https://hide-counter.hide2430.workers.dev/hit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ app: app, vid: vid }),
      keepalive: true
    }).catch(function () {});
  } catch (e) {}
})();
