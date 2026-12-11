/* 成形知識クイズ PWA Service Worker
 *  - アプリ画面をキャッシュしてオフラインでも開ける
 *  - Web Push を受けてポップアップ通知を出す
 *  - サイレント修正（画面表記はv1のまま）: 📘 5問の正解・解説の見やすさ改善（問題文の重複をなくす／✅正解・💡解説を色分けカードに分離／「🔍 詳しく見る（タップ）」を押しやすいボタン化）／SWキャッシュ名を molding-quiz-rel-v1g に更新
 *  - v1.5: ⌨️ 専用キーボードの総仕上げ（「次へ」をキーボード上に固定表示／正解文の余白解消／フリック即確定＋連打650ms＋連打ON/OFF／キー内フリックガイド＋タッチ瞬間ポップアップ／濁点・半濁点・小文字を候補バーからも選択／入力途中は「入力中…」表示／候補バー拡大／アイコンボタンにラベル／数字は5列・ローマ字はキー拡大／L＋片手モードの収まり／開閉時のスクロール保持／ローマ字の記憶と切替ボタン拡大）
 *  - v1.4: ⌨️ 12キーを「フリック＋ケータイ連打」のハイブリッドに（スライドで即入力・タップで あ→い→う→え→お→あ / A→B→C→a→b→c 巡回・▶で確定して次へ・旧 flick／ketai 保存値は自動移行・上部バーは12キー／ローマ字の2つ）
 *  - v1（正式版）: ⌨️ 絶対覚えるモード用スマホ専用キーボード（フリック／ケータイ打ち／ローマ字の3つ切替・学習なしの純粋変換・毎問リセット・タッチ端末だけ自動表示・OSキーボード抑止 inputmode=none）／画面表記をv1に統一・開発中の更新履歴を削除／SWキャッシュ名は既存と被らない molding-quiz-rel-v1
 *  - v47: ✍️ 絶対覚えるモードの入力欄に自動補完・予測・入力履歴の抑止（autocomplete/autocorrect/spellcheck/aria-autocomplete オフ＋描画ごとにユニークな name）／チンパンジーの名前入力も同じ対策／SWキャッシュと画面表記をv47へ
 *  - v46: 🎛️ モードを選ぶシート（初回だけ自動表示・この設定を保存してスタート・初回の吹き出しヒント）／ホーム上部の3スイッチを「🎛️ モード」1個に／クイズ中は「▼ メニュー・🎛️ モード・🏠 ホーム」の3ボタン／📝 模擬試験は押すと40問をそのまま開始／SWキャッシュと画面表記をv46へ
 *  - v45: ⚙️ 設定シートに整理（スイッチ・通知・使い方・更新情報・セーブ）／📖 カード図鑑・👾 敵図鑑・🏆 称号はガチャ画面から／ゲーム・コレクションはバトルONのときだけホームに表示（画面表記はv45）
 *  - v42d: 不良ヘルプの調整チップが同じ文言で3回並ぶのを解消（鼻タレ・糸引き等）／出典の作成メモ風の文を学習者向けに整理（画面表記はv42のまま）
 *  - v42c: チンパンジーモードの解説を、ひらがな多め＋全漢字ふりがなに統一（用語辞典307語・不良ヘルプ・公式まとめ・敵の正体）／k/m表の÷を判読しやすく／図解のθ・θ/2ラベル分離／チェーンの安全係数の区分条件を明記／出典の🍌文を学習者向けに／不良ヘルプの🍌解説の重複解消／ご意見リンクの折り返し修正／カード所持数の分母を固定値から動的参照に（画面表記はv42のまま）
 *  - v42a: クレーン法令の精密修正・公式まとめ25項目・チンパンジー補足（画面表記はv42のまま）
 *  - v42b: 用語辞典307語の🍌かみくだき解説を全件、具体的なたとえに書き直し（画面表記はv42のまま）
 *  - v42: トーストをタブ帯に非重複表示・図鑑/モーダルの閉じるボタン・メニュー折りたたみ是正・不良ヘルプ折りたたみ・英数辞典・模擬40問の本番化（タイマー/科目別合否/復習）・ガチャ確率100.0%・ルビ修正・安全と条件調整の分離・つり角度/張力係数の統一・全394問の一意性監査・数値目安の注意・法令の出典確認日・トグルON/OFF文字表示・チンパンジーモードON確認 / sw cache v42
 *  - v41: トーストの縦スタック化・4問撃破時の結果表示・原料固まりの整理・安全前提の追加・テンプレ文の書き換え・ルビ修正・図解28問・出題順の分散・つり角度の定義・不良ヘルプ検索の安定化・モード切替ラベル / sw cache v41
 *  - v40: 安全前提の先頭明記・クレーンまとめ整理・段階名の一致・図解追加・バトル結果の分母修正・トースト位置・更新バナー修正 / sw cache v40
 *  - v27: 通知を受け取った時点で「今日届いた問題（qid）」を記録する
 *        → アプリ側は「通知が届いた分だけ1問ずつ」解放する
 *  - v28: 通常問題を222問に増強（シンプル4択・切り分け4択）／ステージの難易度段階・未出題優先・苦手復習
 *  - v29: 用語辞典の重複を15件統合（310→295語）／通知の残り時間表示と、通知を消しただけで次に進む件を修正
 *  - v30: バトル＆ガチャOFF時のガチャ関連ボタンに案内トースト／OFF→ON時に「仕事中にプレイしてない？」確認／成形クイズ222問の難易度（基礎・応用・実戦）を再分類／背景・カード・選択肢の3段階コントラスト／用語辞典と用語ポップアップにGoogle検索リンク
*  - v36: 「⚡ まず初歩ミスチェック！」は枠外タップ・スライド・画面スクロールで自動で閉じるのをやめ、バーのタップだけで開閉（開いた中身の下に「▲ 閉じる」）。設備・安全に関わる異常は班長・保全部門へ連絡する注意を追加
*  - v35: 不良ヘルプ上部の「⚡ まず初歩ミスチェック！」を初期状態は閉じた1行バー（12項目・タップで開く）にして、タップで開閉。枠外タップ・スライド／画面スクロールで自動で閉じる。金型メンテ（ベント・パーティング面の清掃忘れ／防錆剤・パーツクリーナーの拭き残し）を追加
*  - v34b: 不良ヘルプのSVG図解を廃止し、「🔍 Googleで実物写真を見る」リンク（Google画像検索・新しいタブ）と調整量の数値目安チップだけのスッキリ表示に
*  - v34: クレーン学科試験136問を公式試験の文体（「次のうちどれか」）に統一・用語と単位を正式表記に／吊り角度120°は「1本あたりの張力が増える・フックの合力は変わらない」に修正・作業半径は旋回中心からフック中心までの水平距離・定格速度と特別教育の区分を正確化／リブ裏ヒケの選択肢を一意化／ノズル・金型・配線を手で触る危険な解説を温度表示・電流値・目視に修正／不良ヘルプの射出速度をmm/sに
 *  - v33: タブ1行化・下部固定の次へ・誤答難化・ふりがな修正・正解位置分散・クリア/撃破の説明・アイテム1個明示・ガチャ排出率・検索の完全一致優先・不良ヘルプ図解と数値目安。ステージ4/5に各18問追加（通常258問）・ガチャアイテム13種追加（LOT OUT表記）・敵48体カスタム反映
 *  - v31: 通知待ちの残り時間を「アプリを開いた時刻＋間隔」ではなく「最後に通知が届いた時刻（lastAt）／通知設定を保存した時刻（savedAt）」基準に
 *        → recordPush で push-state.json に lastAt（受信時刻・エポックms）を保存
 *  - 画面本体は常にネットワークから取り直す（古い画面を掴んだままにしない）
 */
const CACHE = "molding-quiz-rel-v12b";
const ASSETS = ["./", "./index.html", "./manifest.json", "./icon-192.png?v=2", "./icon-512.png?v=2", "./apple-touch-icon.png?v=2"];

/* 通知の受信記録（アプリと同じオリジンの CacheStorage。消さない） */
const PUSH_STATE_CACHE = "mq-push-state";

self.addEventListener("install", (e) => {
  e.waitUntil(
    caches.open(CACHE).then((c) => c.addAll(ASSETS)).then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE && k !== PUSH_STATE_CACHE).map((k) => caches.delete(k))))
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
    /* 通知の受信記録はキャッシュ経由で読むので、fetchでは触らない */
    if (url.pathname.endsWith("/push-state.json")) return;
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

  /* JS（ガチャ動画など）はキャッシュを返しつつ裏で取り直す。
     公開直後に404等を掴んでいた場合も、次回から新しい版に置き換わる */
  if (/\.js$/.test(url.pathname)) {
    e.respondWith(
      caches.match(req).then((hit) => {
        const net = fetch(req, { cache: "no-store" }).then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(CACHE).then((c) => c.put(req, copy)).catch(() => {});
          }
          return res;
        });
        if (hit && hit.ok) {
          net.catch(() => {});
          return hit;
        }
        return net.catch(() => hit || Response.error());
      })
    );
    return;
  }

  /* 画像・アイコンなどは cache-first（速さ優先）。失敗した応答は残さない */
  e.respondWith(
    caches.match(req).then((hit) => {
      if (hit && hit.ok) return hit;
      return fetch(req).then((res) => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(req, copy)).catch(() => {});
        }
        return res;
      });
    })
  );
});

/* ---------- v27: 今日届いた通知の記録 ---------- */
function pushStateUrl() {
  try {
    return new URL("./push-state.json", self.location.href).href;
  } catch (e) {
    return "./push-state.json";
  }
}
/* アプリの「今日の5問」と同じ日付キー（例: 2026-12-6） */
function mqDay() {
  const d = new Date();
  return d.getFullYear() + "-" + (d.getMonth() + 1) + "-" + d.getDate();
}
function emptyState() {
  return { day: mqDay(), count: 0, qids: [], lastAt: 0 };
}
async function readState() {
  try {
    const c = await caches.open(PUSH_STATE_CACHE);
    const res = await c.match(pushStateUrl());
    if (!res) return null;
    const o = await res.json();
    if (!o || typeof o !== "object") return null;
    return {
      day: String(o.day || ""),
      count: Number(o.count) || 0,
      qids: Array.isArray(o.qids) ? o.qids.map(String) : [],
      /* v31: 最後に通知が届いた時刻（エポックms） */
      lastAt: Number(o.lastAt) || 0
    };
  } catch (e) {
    return null;
  }
}
async function writeState(o) {
  try {
    const c = await caches.open(PUSH_STATE_CACHE);
    await c.put(
      pushStateUrl(),
      new Response(JSON.stringify(o), { headers: { "Content-Type": "application/json" } })
    );
  } catch (e) {}
}
/* 通知は現場で使える問題だけ（不良対応・対策・予防・出た後のこと）。送信側が対象外の問題を選んだ場合は、問題文を出さず今日の5問へ案内する */
const MQ_NOTIFY_QIDS = new Set(["m01-01","m01-02","m01-03","m01-04","m01-05","m01-06","m02-01","m02-02","m02-03","m02-04","m02-05","m02-06","m03-01","m03-02","m03-03","m03-04","m03-05","m03-06","m04-01","m04-02","m04-03","m04-04","m04-05","m04-06","m05-01","m05-02","m05-03","m05-04","m05-05","m05-06","m06-01","m06-02","m06-03","m06-04","m06-05","m06-06","m06-07","m06-08","m07-01","m07-02","m07-03","m07-04","m07-05","m07-06","m08-01","m08-02","m08-03","m08-04","m08-05","m08-06","m09-01","m09-02","m09-03","m09-04","m09-05","m09-06","m10-01","m10-02","m10-03","m10-04","m10-05","m11-01","m11-02","m11-03","m11-04","m12-01","m12-02","m12-03","m12-04","m13-01","m13-02","m13-03","m13-04","m14-01","m14-02","m14-03","m14-04","m14-05","m15-01","m15-02","m15-03","m15-04","m15-05","m15-06","m16-01","m16-02","m16-03","m16-04","m16-05","m17-01","m17-02","m17-03","m17-04","m18-01","m18-02","m18-03","m18-04","m25-01","m25-02","m25-03","m25-04","adj-01","adj-02","adj-03","adj-04","adj-05","adj-06","adj-07","adj-08","gas-01","gas-02","gas-03","gas-04","gas-05","gas-06","m28-01","m28-02","m28-03","m28-04","m28-05","m28-06","m28-07","m28-08","m28-09","m28-10","m30-01","m30-02","m30-03","m30-04","m30-05","m30-06","m30-07","m30-08","m31-01","m31-02","m31-03","m31-04","m31-05","m31-06","m31-07","gas-10","gas-11","gas-12","gas-13","gas-14","gas-15","gas-16","gas-17","gas-18","gas-19","gas-20","gas-21","gas-22","gas-23","gas-24","gas-25","gas-26","adj-12","adj-13","adj-14","adj-15","adj-16","adj-17","adj-18","adj-19","adj-20","adj-21","adj-22","adj-23","adj-24","adj-25","adj-26","adj-27","adj-28","m33-01","m33-02","m33-03","m33-04","m33-05","m33-06","m33-07","m33-08","m33-09","m33-10","m33-11","m33-12","m33-13"]);
/* 通知データから問題IDを取り出す（payload.qid → url の ?p= / ?qid=） */
function qidOf(d) {
  if (d && d.qid) return String(d.qid);
  try {
    const u = new URL((d && d.url) || "./", self.registration.scope);
    return u.searchParams.get("p") || u.searchParams.get("qid") || "";
  } catch (e) {
    return "";
  }
}
/* 受信1件を記録（日付が変わったら 1件目から） */
async function recordPush(qid) {
  const day = mqDay();
  const cur = await readState();
  const st = (cur && cur.day === day)
    ? { day: day, count: Number(cur.count) || 0, qids: cur.qids.slice(), lastAt: Number(cur.lastAt) || 0 }
    : emptyState();
  st.count = Math.min(5, st.count + 1);
  if (qid && st.qids.indexOf(qid) < 0) st.qids.push(qid);
  if (st.qids.length > st.count) st.count = Math.min(5, st.qids.length);
  /* v31: 残り時間の基準になる「最後に届いた時刻」もいっしょに保存する */
  st.lastAt = Date.now();
  await writeState(st);
  return st;
}

self.addEventListener("push", (e) => {
  let d = { title: "🧠 成形知識クイズ", body: "今日の不良対策クイズが届いたよ！", url: "./", tag: "molding-quiz" };
  try {
    if (e.data) d = Object.assign(d, e.data.json());
  } catch (err) {
    if (e.data) d.body = e.data.text();
  }
  let qid = qidOf(d);
  if (qid && !/^exam-/.test(qid) && !MQ_NOTIFY_QIDS.has(qid)) {
    qid = "";
    d = Object.assign({}, d, { title: "🧠 成形知識クイズ", body: "現場で使える不良対策クイズが届いたよ！", url: "./" });
  }
  e.waitUntil((async () => {
    /* タップ前でも「受信した時点」で解放数を記録する */
    const state = await recordPush(qid);
    await self.registration.showNotification(d.title, {
      body: d.body,
      icon: "icon-192.png?v=2",
      badge: "icon-192.png?v=2",
      tag: d.tag || "molding-quiz",
      renotify: true,
      vibrate: [120, 60, 120],
      data: { url: d.url || "./", qid: qid }
    });
    /* 起動中のアプリ（待機カード）へ知らせる */
    try {
      const list = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      list.forEach((c) => {
        try { c.postMessage({ type: "mq-push", state: state }); } catch (err) {}
      });
    } catch (err) {}
  })());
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
