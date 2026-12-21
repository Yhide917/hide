'use strict';
const APP_VERSION = 'v1';
/* AIの送り先（文章直し・イラスト作成。送った文字はAI側に保存しない） */
const AI_TIDY_URL = 'https://katagae-memory-ai.hide2430.workers.dev/rewrite';
const AI_ILLUST_URL = 'https://katagae-memory-ai.hide2430.workers.dev/illustrate';
const tidyUndoByStep = new Map(); /* stepId -> 整理前の文章（元に戻す用） */

/* =========================================================================
   金型メモリー（旧名：型替えメモリー。QR内部の形式マーカーは旧QR互換のため旧名のまま）
   - 文章 → localStorage / 写真 → IndexedDB（この端末の中だけ・外部送信なし）
   ========================================================================= */

/* ---------- 小物 ---------- */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
const uid = (p = 'id') => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const nowISO = () => new Date().toISOString();
const CIRCLED = '①②③④⑤⑥⑦⑧⑨⑩⑪⑫⑬⑭⑮⑯⑰⑱⑲⑳';

function dstr(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '';
  return `${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()}`;
}
function numMark(i) {
  return i < 20 ? CIRCLED[i] : `${i + 1}.`;
}
function nl2br(s) {
  return esc(s).replace(/\n/g, '<br>');
}

/* ---------- テーマ（ライト／ダーク） ---------- */
const THEME_KEY = 'katagae.theme';
function currentTheme() {
  return document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
}
function applyTheme(t, persist) {
  const dark = t === 'dark';
  document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light');
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', dark ? '#22262d' : '#ffffff');
  const b = $('#btnTheme');
  if (b) {
    b.textContent = dark ? '☀' : '☾';
    b.setAttribute('aria-label', dark ? 'ライトモードに切り替える' : 'ダークモードに切り替える');
  }
  if (persist) {
    try { localStorage.setItem(THEME_KEY, dark ? 'dark' : 'light'); } catch (e) { /* noop */ }
  }
}
function toggleTheme() {
  const next = currentTheme() === 'dark' ? 'light' : 'dark';
  applyTheme(next, true);
  toast(next === 'dark' ? 'ダークモードにしました' : 'ライトモードにしました');
}

/* ---------- 全画面 ---------- */
function fullscreenElement() {
  return document.fullscreenElement || document.webkitFullscreenElement || null;
}
function guideFullOn() {
  return document.body.classList.contains('guide-full');
}
function syncFullscreenBtn() {
  const b = $('#btnFullscreen');
  if (!b) return;
  const on = guideFullOn() || !!fullscreenElement();
  b.setAttribute('aria-label', on ? '全画面をやめる' : '右のカードを全画面にする');
  b.title = on ? '全画面をやめる' : '右のカードを全画面';
  const ex = b.querySelector('.fs-expand');
  const sh = b.querySelector('.fs-shrink');
  if (ex) ex.hidden = on;
  if (sh) sh.hidden = !on;
}
async function toggleFullscreen() {
  /* 横に開いた画面では、右のガイドカードだけを全画面にする。
   * 左のホームは隠し、もう一度押すと戻る */
  const splitGuide = document.body.classList.contains('pc-split')
    && document.body.dataset.screen === 'guide';
  if (guideFullOn()) {
    document.body.classList.remove('guide-full');
    try {
      if (fullscreenElement()) {
        if (document.exitFullscreen) await document.exitFullscreen();
        else if (document.webkitExitFullscreen) document.webkitExitFullscreen();
      }
    } catch (e) { /* 戻す表示は済んでいる */ }
    syncFullscreenBtn();
    return;
  }
  if (splitGuide) document.body.classList.add('guide-full');
  try {
    if (!fullscreenElement()) {
      const el = document.documentElement;
      if (el.requestFullscreen) await el.requestFullscreen();
      else if (el.webkitRequestFullscreen) el.webkitRequestFullscreen();
      else if (!splitGuide) { toast('このブラウザでは全画面にできません'); return; }
    }
  } catch (e) {
    /* ブラウザの全画面が使えなくても、右カードだけの表示は続ける */
    if (!splitGuide) toast('全画面にできませんでした');
  }
  syncFullscreenBtn();
}

/* ---------- チェック必須（初期値OFF） ---------- */
const LOCK_KEY = 'katagae.lock';
function strictLockOn() {
  try { return localStorage.getItem(LOCK_KEY) === 'on'; } catch (e) { return false; }
}
function syncLockToggle() {
  const on = strictLockOn();
  const b = $('#lockToggle');
  if (b) {
    b.classList.toggle('on', on);
    b.setAttribute('aria-checked', on ? 'true' : 'false');
  }
  const s = $('#lockState');
  if (s) s.textContent = on ? 'ON' : 'OFF';
}
function toggleStrictLock() {
  const next = !strictLockOn();
  try { localStorage.setItem(LOCK_KEY, next ? 'on' : 'off'); } catch (e) { /* noop */ }
  syncLockToggle();
  updateNextLock();
  toast(next ? 'チェック必須 ON' : 'チェック必須 OFF');
}

/* ---------- 編集ロック（初期値OFF）
 *  ONの間はメモリーの追加・編集・コピー・削除をすべて止める（閲覧・ガイド・写真拡大・JSON書き出しは自由）
 *  ボタンは間違えて押さないよう「⋯ → その他」の中だけに置き、押すと「はい／いいえ」の確認を出す。
 *  QRコードから開いた時は、その表示の間ずっと編集ロックON（外せない）。
 *  ※上の「チェック必須」とは別物
 * ---------------------------------------------------------------------- */
const EDITLOCK_KEY = 'katagae.editlock';
function editLockOn() {
  /* QRからパスワードで開いた編集の間だけは編集できる */
  if (state.qrEdit) return false;
  if (state.qrView) return true;
  /* 状態の印が外れていても、開いているメモリー自体がQRメモリーなら編集させない */
  try {
    const cur = manualById(state.guideId) || manualById(state.editingId);
    if (cur && cur.qrView) return true;
  } catch (e) { /* noop */ }
  try { return localStorage.getItem(EDITLOCK_KEY) === 'on'; } catch (e) { return false; }
}
function editLockedToast() {
  toast(state.qrView ? 'QRから開いているため、編集はできません' : '編集できません');
}
function syncEditLock() {
  const on = editLockOn();
  const note = $('#editLockNote');
  if (note) {
    note.hidden = !on && !state.qrEdit;
    note.textContent = state.qrEdit
      ? 'QRから編集しています：確定するとサーバーに保存されます'
      : state.qrView
      ? 'QRから開いています：編集はできません'
      : '編集できません：追加・編集・コピー・削除はできません';
  }
  ['#btnNew', '#btnBuild'].forEach((sel) => {
    const el = $(sel);
    if (el) el.classList.toggle('locked', on);
  });
  $$('#builder input[type="checkbox"]').forEach((i) => { i.disabled = on; });
}
async function toggleEditLock() {
  if (state.qrView || state.qrEdit) return editLockedToast();
  if (!editLockOn()) {
    const ok = await ask('「編集できない」にしますか？\nかけると、メモリーの追加・編集・コピー・削除ができなくなります。', { ok: 'はい', cancel: 'いいえ' });
    if (!ok) return;
    try { localStorage.setItem(EDITLOCK_KEY, 'on'); } catch (e) { /* noop */ }
    syncEditLock();
    renderHome();
    toast('編集できないようにしました（追加・編集・削除はできません）');
    return;
  }
  const ok = await ask('「編集できない」を解除しますか？\n解除すると、メモリーの追加・編集・コピー・削除ができるようになります。', { ok: 'はい', cancel: 'いいえ' });
  if (!ok) return;
  try { localStorage.setItem(EDITLOCK_KEY, 'off'); } catch (e) { /* noop */ }
  syncEditLock();
  renderHome();
  toast('編集できるようにしました');
}

/* ---------- トースト ---------- */
let toastTimer = null;
function toast(msg, actionLabel, actionFn) {
  const t = $('#toast');
  /* 大きい警告で付けた下位置を、通常トーストでは必ず戻す */
  t.style.bottom = '';
  t.style.top = '';
  t.classList.remove('toast-big');
  t.classList.remove('toast-red');
  t.onclick = null;
  t.innerHTML = '';
  const span = document.createElement('span');
  span.textContent = msg;
  t.appendChild(span);
  if (actionLabel) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'toast-act';
    b.textContent = actionLabel;
    b.addEventListener('click', () => {
      t.hidden = true;
      clearTimeout(toastTimer);
      if (actionFn) actionFn();
    });
    t.appendChild(b);
  }
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.hidden = true; }, actionLabel ? 4200 : 2400);
}

/* パスワードが違う時は「パスワードが違います」を大きい赤字で出す */
let pwWrongCount = 0;
function toastWrongPassword() {
  pwWrongCount++;
  if (pwWrongCount >= 5) { bigAlert('パスワードを5回間違えました。ヒデユキに聞いてください'); return; }
  toast('パスワードが違います');
  const t = $('#toast');
  t.classList.add('toast-red');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.hidden = true; }, 4000);
}

/* v205: 大事な警告は画面の下に赤い背景で大きく出す。タップで消える。
 * 見えている下部バー（編集・ガイド・キーボード上）の上端を測り、
 * その12px上に置いて、ボタンやゲージを隠さない */
function bigAlert(msg) {
  const t = $('#toast');
  let barTop = null;
  document.querySelectorAll('.edit-actions, .guide-nav, #kbNav, .zoom-nav').forEach((bar) => {
    if (!bar || bar.hidden || bar.classList.contains('nav-hidden') || bar.classList.contains('kb-hidden')) return;
    const cs = window.getComputedStyle(bar);
    if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) === 0) return;
    const r = bar.getBoundingClientRect();
    if (r.height > 0 && r.top < window.innerHeight && r.bottom > window.innerHeight / 2) {
      barTop = barTop === null ? r.top : Math.min(barTop, r.top);
    }
  });
  t.style.top = 'auto';
  t.style.bottom = barTop === null ? '' : Math.max(12, window.innerHeight - barTop + 12) + 'px';
  t.classList.remove('toast-red');
  t.innerHTML = '';
  const span = document.createElement('span');
  span.textContent = msg;
  t.appendChild(span);
  t.classList.add('toast-big');
  t.onclick = () => { t.hidden = true; clearTimeout(toastTimer); };
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.hidden = true; }, 8000);
}

/* 処理中表示（busy）。パスワード入力・確認ダイアログのように人の入力を待つ間は
 * 一時停止して隠す。busyを出したまま入力待ちに入る経路（QR作成中の
 * パスワード確認・サーバー競合の確認・QR読み込み中の閲覧パスワード等）でも、
 * モーダルがbusyの下に隠れてタップできなくなることがない。
 * 入力が終われば、処理が続いている場合だけbusyを戻す
 * （入力中にbusy(false)された場合は戻さない）。 */
let busyWanted = false;
let busySuspended = 0;
function renderBusy() {
  $('#busy').hidden = !busyWanted || busySuspended > 0;
}
function busy(on, text) {
  busyWanted = !!on;
  if (text) $('#busyText').textContent = text;
  renderBusy();
}
/* 押した瞬間の反応：重い処理や通信の前に、押した表示を1回描かせる。
 * これがないと、処理が終わるまで画面が固まって見える */
function nextPaint() {
  return new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
}
/* ボタンを押した直後に「処理中」の見た目にする。戻す関数を返す */
function pressFeedback(btn, busyText) {
  if (!btn) return () => {};
  const origText = btn.textContent;
  const origDisabled = btn.disabled;
  btn.disabled = true;
  btn.classList.add('is-busy');
  btn.setAttribute('aria-busy', 'true');
  if (busyText) btn.textContent = busyText;
  let done = false;
  return () => {
    if (done) return;
    done = true;
    btn.disabled = origDisabled;
    btn.classList.remove('is-busy');
    btn.removeAttribute('aria-busy');
    if (busyText && btn.textContent === busyText) btn.textContent = origText;
  };
}
/* 指が触れた瞬間（clickより前）に押した見た目にする。
 * 通信待ちや重い描画でclick後の反応が遅れても、押したことはすぐ分かる */
document.addEventListener('pointerdown', (e) => {
  const el = e.target.closest && e.target.closest('button, .card-main, .sheet-item, .seg button, summary');
  if (!el || el.disabled) return;
  el.classList.add('is-pressed');
  const clear = () => {
    el.classList.remove('is-pressed');
    document.removeEventListener('pointerup', clear);
    document.removeEventListener('pointercancel', clear);
  };
  document.addEventListener('pointerup', clear);
  document.addEventListener('pointercancel', clear);
}, { passive: true });
/* パスワード入力と確認が重なった時は、後から開いた方を上にする */
let inputModalZ = 110;
function raiseInputModal(el) {
  if ($('#pwModal').hidden && $('#confirmModal').hidden) inputModalZ = 110;
  el.style.zIndex = String(++inputModalZ);
  return inputModalZ;
}
function suspendBusy() {
  busySuspended++;
  renderBusy();
  let resumed = false;
  return () => {
    if (resumed) return;
    resumed = true;
    busySuspended = Math.max(0, busySuspended - 1);
    renderBusy();
  };
}

/* ---------- 確認ダイアログ ---------- */
let confirmResolve = null;
let confirmCurrentJob = null; /* 表示中の確認（同じkeyの合流判定用） */
let confirmDismiss = false; /* 外側タッチ等で閉じた時の値。3択の時は編集に戻る */
let confirmNoDismiss = false; /* 周りを押しても決めない確認（ボタンでだけ選ぶ） */
let confirmResumeBusy = null; /* 確認表示中はbusyを止める（キューが続く間は止めたまま） */
const confirmQueue = [];
function showConfirm(job) {
  if (!confirmResumeBusy) confirmResumeBusy = suspendBusy();
  const { message, opts } = job;
  $('#cfTitle').textContent = opts.title || '確認';
  $('#cfMsg').textContent = message;
  $('#cfOk').textContent = opts.ok || 'OK';
  $('#cfCancel').textContent = opts.cancel || 'キャンセル';
  $('#cfOk').className = 'btn ' + (opts.danger ? 'danger' : 'primary');
  const third = $('#cfThird');
  if (third) { third.hidden = !opts.third; third.textContent = opts.third || ''; }
  const btns = $('#confirmModal .dialog-btns');
  if (btns) btns.classList.toggle('has-third', !!opts.third);
  confirmDismiss = opts.third ? 'third' : false;
  confirmNoDismiss = !!opts.noDismiss;
  confirmResolve = job.resolve;
  confirmCurrentJob = job;
  raiseInputModal($('#confirmModal'));
  $('#confirmModal').hidden = false;
}
function ask(message, opts = {}) {
  /* 同じkeyの確認が表示中・キュー内にある時は、新しく積まず同じPromiseを返す
   * （戻る連打・削除連打で同じ確認が何枚も出ないように） */
  const key = opts && opts.key;
  if (key) {
    const existing = [confirmCurrentJob, ...confirmQueue]
      .find((j) => j && j.opts && j.opts.key === key);
    if (existing) return existing.promise;
  }
  /* 重ねて呼ばれても先の確認を上書きしない。順番に表示し、全員に結果を返す */
  let resolveFn = null;
  const promise = new Promise((resolve) => { resolveFn = resolve; });
  const job = { message, opts, resolve: resolveFn, promise };
  if (confirmResolve) confirmQueue.push(job);
  else showConfirm(job);
  return promise;
}
function closeConfirm(v) {
  const r = confirmResolve;
  confirmResolve = null;
  confirmCurrentJob = null;
  confirmNoDismiss = false;
  if (r) r(v);
  const next = confirmQueue.shift();
  if (next) showConfirm(next);
  else {
    $('#confirmModal').hidden = true;
    if (confirmResumeBusy) { const resume = confirmResumeBusy; confirmResumeBusy = null; resume(); }
  }
}
/* 周りを押す・スワイプ・戻る等で確認を閉じる。
 * noDismiss の確認は閉じず、そのまま選んでもらう
 * （周りを押しただけで「設定しない」等に決まらないように） */
function dismissConfirm() {
  if (confirmNoDismiss) return false;
  closeConfirm(confirmDismiss);
  return true;
}

/* =========================================================================
   保存まわり
   ========================================================================= */
const LS_KEY = 'katagae.manuals.v1';

const state = {
  manuals: [],
  screen: 'home',
  editingId: null,
  guideId: null,
  guideMode: 'list',
  guideIndex: 0,
  search: '',
  editSnapshot: null,
  editIsNew: false,
  editNote: '',
  pendingPhotoDel: new Set(),
  pendingPhotoAdd: new Set(),
  descRowCounts: {},
  fmtArm: null, // { stepId, kind: 'red' | 'bold' } 赤字／太字ボタン→文字タッチ待ち
  qrView: false, // QRコードから開いた表示中（編集ロックON・メモリーは保存しない）
  qrGuideId: null, // QR表示中のメモリーID（これ以外を開いたらQR表示を終わる）
  qrEdit: null, // QRからパスワードで開いた編集（{ id, key, base, token, version }。メモリだけ）
  qrSession: false, // QRから開いたタブ（閉じてもホームを出さない）
  qrSessionStartedAt: 0,
  qrEnded: false, // QR表示を終わった画面（タブを閉じる案内）
  qrImportedPhotoIds: [], // QR編集のために端末へ写した写真（終わったら消す）
  checkedNameDraft: null // 確認記録で入力中の名前（再描画で消えないように）
};


/* ---------- よく使う言葉（QR用の辞書） ---------- */
const WORD_CHIPS = {
  title: ['型替え手順', 'RH', 'LH'],
  stepTitle: ['型替え準備', 'アンクランプ', '金型を吊り出す', '金型を吊り込む', 'クランプ', '配管・配線', '水回り', '成形条件', '取り出し機', '初品確認'],
  stepDesc: ['水を抜く', 'エアーで飛ばす', 'ボルトをゆるめる', 'ボルトを締める', '安全ブロックを入れる', '指差し確認', '漏れ確認', '異物確認', 'エジェクター確認', '中子確認', '温度確認', '火傷注意'],
  stepOther: ['袋を準備する', 'ウエスを準備する', '工具を準備する', '予備を準備する', '写真を見る', 'いつもと違う', '忘れやすい', '間違えやすい']
};
/* QR用の辞書：よく使う言葉は、QRの中では1文字の記号に置き換える。
 * だからその言葉は、QRの文字数をほとんど増やさない。
 * ※並び順は発行済みQRの読み取りに使うので、消したり並べ替えたりしない。追加は末尾だけ。 */
const QR_WORDS = [];
Object.values(WORD_CHIPS).forEach((words) => words.forEach((w) => { if (!QR_WORDS.includes(w)) QR_WORDS.push(w); }));
const QR_WORDS_LONG_FIRST = QR_WORDS.map((w, i) => [w, i]).sort((a, b) => b[0].length - a[0].length);
function qrEncodeText(text) {
  let out = String(text || '').replace(/[\uE000-\uE0FF]/g, (c) => '\uE0FF' + c);
  QR_WORDS_LONG_FIRST.forEach(([w, i]) => {
    out = out.split(w).join(String.fromCharCode(0xE000 + i));
  });
  return out;
}
function qrDecodeText(text) {
  return String(text || '').replace(/\uE0FF([\uE000-\uE0FF])|([\uE000-\uE0FE])/g, (m0, esc, code) => {
    if (esc) return esc;
    const w = QR_WORDS[code.charCodeAt(0) - 0xE000];
    return w === undefined ? code : w;
  });
}
/* ゲージの数え方：辞書の言葉は1文字として数える */
function qrCountText(text) {
  return Array.from(qrEncodeText(String(text || '').trim())).length;
}
/* 動力状態：電源・ヒーター・駆動・エア（'' = 未設定 / on / off / warn）
 * 駆動の保存キー hydraulic は旧データ互換のためそのまま（表示名だけ今の機械向けに変更） */
const POWER_AXES = [
  { key: 'power', name: '電源' },
  { key: 'heater', name: 'ヒーター' },
  { key: 'hydraulic', name: '駆動' },
  { key: 'air', name: 'エア' }
];
const POWER_STATES = ['on', 'off', 'warn'];
/* ID防御：メモリー・ポイント・品質・チェックのIDは英数字・_・- の1〜80文字だけ通す。
 * それ以外（引用符・空白・記号・長すぎ等）は再生成する。写真IDは対象外（値を変えない）。
 * 既存の特殊ID（default-basic-katagae / sample-katagae-v1 / qr-view /
 * sample-photo-* / qr-photo-* / server-photo-*）はこの形に合うのでそのまま通る */
const SAFE_ID_RE = /^[A-Za-z0-9_-]{1,80}$/;
function safeId(id, prefix) {
  return (typeof id === 'string' && SAFE_ID_RE.test(id)) ? id : uid(prefix || 'id_');
}
function normalizePower(p) {
  p = p && typeof p === 'object' ? p : {};
  const out = {};
  POWER_AXES.forEach((a) => {
    if (POWER_STATES.indexOf(p[a.key]) >= 0) out[a.key] = p[a.key];
  });
  return out;
}
function normalizeHazards(h) {
  if (Array.isArray(h)) return h.map((x) => String(x || '').trim()).filter(Boolean).slice(0, 8);
  if (typeof h === 'string') return h.split('\n').map((x) => x.trim()).filter(Boolean).slice(0, 8);
  return [];
}

/* メモリーは番号付き項目で3つまで（注意点は別）。その下に「その他」の自由枠があり、そこだけ書いてもよい。
 * 既に4つ以上あるメモリーは消さずにそのまま残し、追加だけ止める。 */
const MAX_DESC_ITEMS = 3;
/* メモリーはデフォルト1つ。「＋ メモリーを追加」で3つまで増やす（注意点は別枠） */
function descRowTotal(s) {
  const items = descItemsOf(s);
  const warns = items.filter((x) => x.warn).length;
  return Math.max(1 + warns, items.length, state.descRowCounts[s.id] || 0);
}
function descProcRows(s) {
  const items = descItemsOf(s);
  const warns = items.filter((x) => x.warn).length;
  return descRowTotal(s) - warns;
}
/*
 * 各項目で赤字・太字を選べる。注意点は warn:true で、番号の代わりに「⚠」を付けてメモリーの下に出す。
 * desc は検索・書き出し用のプレーン文字として同期する（注意点は「⚠」付き）。 */
function stripDescNumber(line) {
  return String(line || '')
    .replace(/^\s*[①②③④⑤⑥⑦⑧⑨⑩⑪⑫⑬⑭⑮⑯⑰⑱⑲⑳]\s*/, '')
    /* 番号の「1.」だけ外す。「1.5mm」のような小数・寸法は絶対に削らない
     * （区切りの直後に数字が続く場合は番号ではなく数値として残す） */
    .replace(/^\s*\d+\s*[.)．、:：](?!\d)\s*/, '')
    .trim();
}
function stripWarnMark(text) {
  return String(text || '').replace(/^\s*⚠️\s*/, '').replace(/^\s*⚠\s*/, '').replace(/^\s*！\s*/, '').trim();
}
function normalizeDescItems(s) {
  if (Array.isArray(s && s.descItems)) {
    return s.descItems
      .map((x) => {
        const raw = x && x.text !== undefined ? x.text : x;
        const body = stripWarnMark(stripDescNumber(raw));
        return {
          /* 「⚠」だけの行も消さない（整理の確認画面＝保存結果） */
          text: body || (/^\s*(?:⚠️|⚠|！)\s*$/.test(String(raw || '')) ? '⚠' : ''),
          red: !!(x && x.red),
          bold: !!(x && x.bold),
          warn: !!(x && x.warn) || /^\s*[⚠！]/.test(String(raw || ''))
        };
      })
      .filter((x) => x.text);
  }
  return String((s && s.desc) || '')
    .split('\n')
    .map((line) => ({
      text: stripWarnMark(stripDescNumber(line))
        || (/^\s*(?:⚠️|⚠|！)\s*$/.test(String(line || '')) ? '⚠' : ''),
      red: false,
      bold: false,
      warn: /^\s*[⚠！]/.test(String(line || ''))
    }))
    .filter((x) => x.text);
}
function descPlainText(items) {
  return (items || [])
    .filter((x) => x && String(x.text || '').trim())
    .map((x) => (x.warn && !/^\s*[⚠！]/.test(String(x.text)) ? '⚠ ' : '') + String(x.text).trim())
    .join('\n');
}
function syncDesc(s) {
  s.descItems = (s.descItems || []).filter((x) => x && String(x.text || '').trim());
  s.desc = descPlainText(s.descItems);
  return s;
}
function descItemsOf(s) {
  if (!Array.isArray(s.descItems)) s.descItems = normalizeDescItems(s);
  return s.descItems;
}

/* v154: 項目・メモリー・注意点・その他を「注意点・その他」1つの書く場所にまとめる。
 * 保存形式は今まで通り（title / descItems / other / warn）にして既存データを壊さない。
 * 表示・編集・QRでは全部を1つの文章として扱い、編集したら同じ内容を
 * title（1行目）＋descItems（2行目以降）へ戻して保存する。 */
function normalizeFmt(f) {
  return { red: !!(f && f.red), bold: !!(f && f.bold), warn: !!(f && f.warn) };
}
function stepMemoLines(s) {
  const lines = [];
  const tf = normalizeFmt(s && s.titleFmt);
  String((s && s.title) || '').split('\n').forEach((line) => {
    const text = line.trim();
    if (text) {
      const warn = tf.warn || /^\s*[⚠！]/.test(text);
      lines.push({ text: (warn && !/^[⚠！]/.test(text) ? '⚠ ' : '') + text, head: lines.length === 0, warn, red: tf.red, bold: tf.bold });
    }
  });
  descItemsOf(s || {}).forEach((x) => {
    String((x && x.text) || '').split('\n').forEach((line) => {
      const text = line.trim();
      if (text) lines.push({ text: (x.warn && !/^[⚠！]/.test(text) ? '⚠ ' : '') + text, head: false, warn: !!x.warn, red: !!x.red, bold: !!x.bold });
    });
  });
  String((s && s.other) || '').split('\n').forEach((line) => {
    const text = line.trim();
    if (text) lines.push({ text, head: false, warn: /^\s*[⚠！]/.test(text), red: false, bold: false });
  });
  String((s && s.warn) || '').split('\n').forEach((line) => {
    const text = line.trim();
    if (text) lines.push({ text: /^\s*[⚠！]/.test(text) ? text : '⚠ ' + text, head: false, warn: true, red: false, bold: false });
  });
  return lines;
}
function stepMemoText(s) {
  return stepMemoLines(s).map((x) => x.text).join('\n');
}
/* v155: 改行ごとに自動で順番の番号を付ける。番号は表示だけ（保存・QRには入れない）。
 * 既に同じ番号が書かれている行は、その番号を外して二重にしない。
 * 「1.5mm」のような寸法は番号として扱わない。 */
function stripMemoNumber(text, idx) {
  const m = String(text || '').match(/^\s*(\d{1,3})(?:[.．]\s+|[、)]\s*|．(?=\D))(.+)$/);
  if (m && +m[1] === idx + 1) return m[2];
  return text;
}
function setStepMemoText(s, text) {
  const oldTitle = String(s.title || '').trim();
  const oldTitleFmt = normalizeFmt(s.titleFmt);
  const oldItems = descItemsOf(s).map((x) => ({ ...x }));
  const used = new Set();
  const lines = String(text || '').replace(/\r\n?/g, '\n').split('\n')
    .map((line) => line.trim()).filter(Boolean);
  s.title = lines.length ? lines[0] : '';
  /* 1行目の装飾は、同じ文の時だけ引き継ぐ（別の行に移らないように） */
  if (lines.length && stripWarnMark(lines[0]) === stripWarnMark(oldTitle)) {
    s.titleFmt = { ...oldTitleFmt, warn: oldTitleFmt.warn || /^\s*[⚠！]/.test(lines[0]) };
  } else if (lines.length) {
    const hit = oldItems.find((x) => String(x.text || '').trim() === stripWarnMark(lines[0]));
    s.titleFmt = hit
      ? { red: !!hit.red, bold: !!hit.bold, warn: !!hit.warn || /^\s*[⚠！]/.test(lines[0]) }
      : { red: false, bold: false, warn: /^\s*[⚠！]/.test(lines[0]) };
  } else {
    s.titleFmt = { red: false, bold: false, warn: false };
  }
  s.descItems = lines.slice(1).map((line) => {
    const warn = /^\s*[⚠！]/.test(line);
    const body = stripWarnMark(line);
    let match = null;
    for (let i = 0; i < oldItems.length; i++) {
      if (used.has(i)) continue;
      if (String(oldItems[i].text || '').trim() === body && !!oldItems[i].warn === warn) { match = oldItems[i]; used.add(i); break; }
    }
    return { text: body || (warn ? '⚠' : ''), warn, red: !!(match && match.red), bold: !!(match && match.bold) };
  }).filter((x) => x.text);
  s.other = '';
  s.warn = '';
  syncDesc(s);
  return s;
}

/* ポイントの写真は複数枚。旧データの photo 1枚も photos に取り込む。
 * photo は先頭1枚を指す互換用（古い表示・書き出し先のため） */
/* 写真として表示してよい形だけを通す。
 * 細工したQR・サーバー内容の写真データで、勝手な処理を実行させないため。
 * JPEG・PNG・WebP・GIF の base64 だけを受け付け、それ以外は捨てる */
function safePhotoSrc(src) {
  const t = String(src || '');
  const hit = t.match(/^data:image\/(jpeg|png|webp|gif);base64,([A-Za-z0-9+/]+={0,2})$/);
  if (!hit) return '';
  if (hit[2].length % 4 !== 0) return '';
  return t;
}
function normalizeStepPhotos(s) {
  const out = [];
  const seen = new Set();
  const src = Array.isArray(s && s.photos) ? s.photos.slice() : [];
  if (s && s.photo && s.photo.id && !src.some((x) => x && String(x.id) === String(s.photo.id))) src.unshift(s.photo);
  src.forEach((ph) => {
    if (!ph || !ph.id) return;
    const id = String(ph.id);
    if (seen.has(id)) return;
    seen.add(id);
    const item = { id, w: +ph.w || 0, h: +ph.h || 0 };
    if (typeof ph.src === 'string' && safePhotoSrc(ph.src)) item.src = safePhotoSrc(ph.src);
    out.push(item);
  });
  return out;
}
function stepPhotos(s) {
  if (!s) return [];
  if (!Array.isArray(s.photos)) s.photos = normalizeStepPhotos(s);
  s.photo = s.photos[0] || null;
  return s.photos;
}
function setStepPhotos(s, list) {
  s.photos = normalizeStepPhotos({ photos: list || [] });
  s.photo = s.photos[0] || null;
  return s.photos;
}
function normalizeStep(s) {
  s = s || {};
  const descItems = normalizeDescItems(s);
  const photos = normalizeStepPhotos(s);
  return {
    id: safeId(s.id, 's_'),
    title: String(s.title || ''),
    titleFmt: normalizeFmt(s.titleFmt),
    desc: descPlainText(descItems),
    descItems,
    other: String(s.other || ''),
    warn: String(s.warn || ''),
    photos,
    photo: photos[0] || null,
    /* 写真と文字の並び。既存データは文字→写真（false）のまま */
    photoFirst: !!s.photoFirst,
    kind: String(s.kind || ''),
    power: normalizePower(s.power),
    hazards: normalizeHazards(s.hazards),
    first: !!s.first,
    standard: String(s.standard || ''),
    ill: !!s.ill,
    tag: String(s.tag || ''),
    checks: (() => {
      if (!Array.isArray(s.checks)) return [];
      const seenCheck = new Set();
      return s.checks.map((c) => {
        let cid = safeId(c && c.id, 'c_');
        if (seenCheck.has(cid)) cid = uid('c_');
        seenCheck.add(cid);
        return { id: cid, label: String((c && c.label) || '') };
      });
    })()
  };
}
/* 品質基準・不良サンプル（メモリーごと・写真は何枚でも）
 *  type: standard = 品質基準書 / ng = 不良サンプル（ショート・バリ等） / ok = OK見本
 *  photos: [{ id, w, h }]（IndexedDB の写真を複数枚） */
const QUALITY_TYPES = [
  { key: 'standard', label: '品質基準書', short: '基準書' },
  { key: 'ng', label: '不良サンプル（ショート・バリ等）', short: '不良' },
  { key: 'ok', label: 'OK見本', short: 'OK' }
];
function qualityType(key) {
  return QUALITY_TYPES.find((t) => t.key === key) || QUALITY_TYPES[1];
}
function normalizeQualityPhotos(q) {
  const out = [];
  const seen = new Set();
  const src = Array.isArray(q.photos) ? q.photos.slice() : [];
  if (q.photo && q.photo.id) src.unshift(q.photo);
  src.forEach((p) => {
    if (!p || !p.id) return;
    const id = String(p.id);
    if (seen.has(id)) return;
    seen.add(id);
    out.push({ id, w: +p.w || 0, h: +p.h || 0 });
  });
  return out;
}
function normalizeQuality(q) {
  q = q || {};
  const type = QUALITY_TYPES.some((t) => t.key === q.type) ? q.type : 'ng';
  return {
    id: safeId(q.id, 'q_'),
    type,
    title: String(q.title || ''),
    criteria: String(q.criteria || ''),
    photos: normalizeQualityPhotos(q),
    ill: String(q.ill || '')
  };
}

/* 確認記録：メモリーを見た人が「確認しました」と名前・日付を残す。
 * 名前は自己申告で、本人確認ではない */
function normalizeConfirmLog(log) {
  if (!Array.isArray(log)) return [];
  return log.slice(-100).map((e) => ({
    at: String((e && e.at) || ''),
    by: String((e && e.by) || '').slice(0, 30),
    rev: Math.max(1, parseInt(e && e.rev, 10) || 1)
  })).filter((e) => e.at && e.by);
}
function lastConfirmOf(m) {
  const log = normalizeConfirmLog(m && m.confirmLog);
  return log.length ? log[log.length - 1] : null;
}
function normalizeChangeLog(log) {
  if (!Array.isArray(log)) return [];
  return log.slice(-30).map((e) => ({
    at: String((e && e.at) || ''),
    rev: Math.max(1, parseInt(e && e.rev, 10) || 1),
    by: String((e && e.by) || ''),
    note: String((e && e.note) || ''),
    /* 編集前の古い内容（表示用の文字と、戻すための内容。写真は参照だけ） */
    old: String((e && e.old) || '').slice(0, 6000),
    oldData: (e && e.oldData && typeof e.oldData === 'object') ? JSON.parse(JSON.stringify(e.oldData)) : null
  }));
}
/* カスタム入力の上限・単位はここで一元化する（表示・保存・読み込みで同じ値）。
 * ホット400℃／バルブ60秒／中子99セット（整数）／金型温度200℃。
 * 上限を超えた値は未設定にせず上限へ丸める。0・空・負数は未設定 */
const SPEC_LIMITS = {
  hot: { max: 400, unit: '℃', step: 1 },
  valve: { max: 60, unit: '秒', step: 0.1 },
  core: { max: 99, unit: 'セット', step: 1, integer: true },
  mold: { max: 200, unit: '℃', step: 1 },
  drying: { max: 300, unit: '℃', step: 1 }
};
function specLimitVal(kind, v) {
  const lim = SPEC_LIMITS[kind];
  const n = Number(v);
  if (!lim || !Number.isFinite(n) || n <= 0) return null;
  const r = lim.integer ? Math.round(n) : n;
  return r > 0 ? Math.min(lim.max, r) : null;
}
/* 金型温度：クランプ幅と同じ選択式（10〜100℃・5℃単位）＋カスタム入力（固定・可動） */
function moldTempVal(v) {
  return specLimitVal('mold', v);
}
/* 金型温度の種類：チラー／温調機／両方。未設定は空 */
function moldTempKindText(sp) {
  sp = sp || {};
  if (sp.moldTempKind === 'both') return 'チラー・温調機';
  if (sp.moldTempKind === 'chiller') return 'チラー';
  if (sp.moldTempKind === 'controller') return '温調機';
  return '';
}
function moldTempText(m) {
  const sp = (m && m.specs) || {};
  const kind = moldTempKindText(sp);
  let temp = '';
  if (sp.moldTempMode === 'split') {
    const parts = [];
    if (moldTempVal(sp.moldTempFixed)) parts.push('固定 ' + moldTempVal(sp.moldTempFixed) + '℃');
    if (moldTempVal(sp.moldTempMoving)) parts.push('可動 ' + moldTempVal(sp.moldTempMoving) + '℃');
    temp = parts.join('・');
  } else if (moldTempVal(sp.moldTempBoth)) {
    temp = '両側 ' + moldTempVal(sp.moldTempBoth) + '℃';
  }
  if (!kind && !temp) return '';
  return '金型温度 ' + [kind, temp].filter(Boolean).join(' ');
}
/* 乾燥：あり（温度つき）／なし／未設定。なしは未設定と区別して残す */
function dryingTempVal(v) {
  return specLimitVal('drying', v);
}
function dryingText(m) {
  const sp = (m && m.specs) || {};
  if (sp.drying === 'yes') {
    const t = dryingTempVal(sp.dryingTemp);
    return '乾燥 あり' + (t ? ' ' + t + '℃' : '');
  }
  if (sp.drying === 'no') return '乾燥 なし';
  return '';
}
function posNum(v) {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : null;
}
/* バルブゲートは番号ごと（1番・2番…）に開く／閉じる秒数を持つ。
 * 旧データ（ヶ所数＋開閉秒数が1組だけ）は、全番号に同じ秒数が入った形として読む */
function valveItemsOf(sp) {
  sp = sp || {};
  if (Array.isArray(sp.valveItems) && sp.valveItems.length) {
    return Array.from({ length: 10 }, (_, i) => {
      const it = sp.valveItems[i] || {};
      return { open: specLimitVal('valve', it.open), close: specLimitVal('valve', it.close) };
    });
  }
  const count = Math.min(10, Math.max(0, Math.round(posNum(sp.valveCount) || 0)));
  const open = specLimitVal('valve', sp.valveOpenSec), close = specLimitVal('valve', sp.valveCloseSec);
  const n = count || ((open || close) ? 1 : 0);
  return Array.from({ length: 10 }, (_, i) => i < n ? { open, close } : { open: null, close: null });
}
function valveShowCount(sp) {
  sp = sp || {};
  let n = Math.min(10, Math.max(1, parseInt(sp.valveShow, 10) || 0));
  if (!sp.valveShow) {
    const c = Math.round(posNum(sp.valveCount) || 0);
    if (c) n = Math.min(10, Math.max(1, c));
  }
  valveItemsOf(sp).forEach((it, i) => { if (it.open || it.close) n = Math.max(n, i + 1); });
  return Math.min(10, n);
}
/* 番号ごとの値を正とし、旧形式の欄（ヶ所数・1組目の秒数）も合わせておく */
function syncValveLegacy(sp) {
  const items = valveItemsOf(sp);
  sp.valveItems = items;
  sp.valveShow = valveShowCount(sp);
  sp.valveCount = sp.valveShow;
  sp.valveOpenSec = items[0].open;
  sp.valveCloseSec = items[0].close;
  return sp;
}
/* 金型仕様の詳細：中子の数・ホットランナー1〜10番の温度・バルブゲート番号ごとの開閉秒数 */
function specDetailLines(m) {
  const sp = (m && m.specs) || {};
  const lines = [];
  if (sp.core) lines.push({ name: '中子', value: specLimitVal('core', sp.coreCount) ? specLimitVal('core', sp.coreCount) + 'セット（イン・アウトで1セット）' : 'あり' });
  if (sp.hot) {
    const ts = (sp.hotTemps || []).map((t, i) => specLimitVal('hot', t) ? (i + 1) + '番 ' + specLimitVal('hot', t) + '℃' : null).filter(Boolean);
    let value = ts.length ? ts.join('　') : 'あり';
    if (sp.hotOmitted) value += '・温度省略…';
    lines.push({ name: 'ホットランナー', value });
  }
  if (sp.valve) {
    const show = valveShowCount(sp);
    const items = valveItemsOf(sp).slice(0, show);
    let t = show + 'ヶ所';
    if (items.some((it) => it.open || it.close)) {
      const allSame = items.every((it) => it.open === items[0].open && it.close === items[0].close);
      if (allSame) {
        if (items[0].open) t += '・開 ' + items[0].open + '秒';
        if (items[0].close) t += '・閉 ' + items[0].close + '秒';
      } else {
        t += '・' + items.map((it, i) => (i + 1) + '番'
          + (it.open ? ' 開' + it.open + '秒' : '')
          + (it.close ? ' 閉' + it.close + '秒' : '')).join('・');
      }
    }
    if (sp.valveOmitted) t += '・秒数省略…';
    lines.push({ name: 'バルブゲート', value: t });
  }
  return lines;
}
/* QRの中に入る仕様の行（見出しと値）。1000文字カウントとQR内文字列で
 * 同じ文字列を使うため、ここで一元化する。見出しはカウントに入れない。
 * 通常メモリーは、選んだクランプ方法だけを数える（未選択なら数えない）。
 * 置き場は仕様を数えない。
 * 仕様を全部入れた時の最大は280文字目安（クランプ幅・中子数・
 * ホットランナー温度10番・バルブゲート10ヶ所の秒数・金型温度）。 */
function qrSpecLines(m) {
  if (!m) return [];
  const sp = m.specs || {};
  const lines = [];
  if (sp.clamp === 'auto' || sp.clamp === 'hand' || sp.clamp === 'both') {
    lines.push({
      label: 'クランプ',
      value: sp.clamp === 'both'
        ? '手締め・オート' + (sp.clampWidth ? sp.clampWidth + 'mm' : '')
        : sp.clamp === 'auto'
          ? 'オート' + (sp.clampWidth ? sp.clampWidth + 'mm' : '')
          : '手締め'
    });
  }
  if (m.specs) {
    /* 項目名（中子・ホットランナー・バルブゲート）はアプリ側で固定表示するので
     * QRの中と1000文字カウントには入れない。QRの中は値だけを
     * 「中子の値/ホットランナーの値/バルブゲートの値」の位置で入れる
     * （ない項目は空欄。例：中子とバルブゲートだけなら「5セット//3ヶ所・開0.1秒」）。
     * その分、注意点などの大事な文字を残せる。項目名入りの古いQRも読み取り側で読める */
    const detail = specDetailLines(m);
    const fieldOf = (name) => {
      const d = detail.find((x) => x.name === name);
      return d ? d.value.replace(/　/g, '・').replace(/ /g, '')
        .replace(/(\d+)セット（イン・アウトで1セット）/g, '$1セット') : '';
    };
    const fields = [fieldOf('中子'), fieldOf('ホットランナー'), fieldOf('バルブゲート')];
    while (fields.length && !fields[fields.length - 1]) fields.pop();
    if (fields.length) lines.push({ label: '仕様', value: fields.join('/') });
    const temp = moldTempText(m);
    if (temp) lines.push({ label: '温度', value: temp.replace('金型温度 ', '').replace(/ /g, '') });
    const drying = dryingText(m);
    if (drying) lines.push({ label: '乾燥', value: drying.replace('乾燥 ', '').replace(/ /g, '') });
  }
  return lines;
}
/* 上の安全枠（ヘルメット、手袋を使用！）と重複する事前安全確認の1行。
 * 既存データ・QR・読み込み・サーバー全文のどこから来ても、この行だけ除く */
const DUPLICATE_SAFETY_LINE = '保護具を着ける（ヘルメット・手袋）';
function stripDuplicateSafetyLine(text) {
  return String(text || '').split('\n')
    .filter((line) => line.trim().replace(/^[・\-－*]\s*/, '') !== DUPLICATE_SAFETY_LINE)
    .join('\n');
}
/* 閲覧できる時間は廃止（v305）。既存データに古い設定が残っていても
 * 使わず、常に時間で閉じない扱いにする */
function viewMinutesValue(v) {
  return 0;
}
function viewMinutesIsOff(m) {
  return true;
}
/* 登録時のタグ：空欄でもよい。付けたタグは内容と一緒に保存され、
 * 一覧ページにも出る（後で整理する人が楽になるため）。
 * 1つ40文字まで・20個まで。同じタグは1つにまとめる */
function normalizeTags(tags) {
  const src = Array.isArray(tags) ? tags : String(tags || '').split(/[,、\n]+/);
  const out = [];
  src.forEach((t) => {
    const v = String(t || '').trim().replace(/\s+/g, ' ').slice(0, 40);
    if (v && !out.includes(v)) out.push(v);
  });
  return out.slice(0, 20);
}
function normalizeManual(m) {
  m = m || {};
  /* ポイントIDの再生成・重複一意化に合わせてprogressのキーも付け替える。
   * 重複した2件目以降は新しいIDにするが、progressは1件目のものとして残す */
  const progress = (m.progress && typeof m.progress === 'object' && !Array.isArray(m.progress))
    ? { ...m.progress } : {};
  const seenStepIds = new Set();
  const seenRawStepIds = new Set();
  const steps = (Array.isArray(m.steps) ? m.steps : []).map((rawStep) => {
    const rawId = rawStep && rawStep.id;
    const st = normalizeStep(rawStep);
    if (seenStepIds.has(st.id)) {
      st.id = uid('s_');
    } else if (st.id !== rawId && typeof rawId === 'string' && rawId
      && !seenRawStepIds.has(rawId)
      && Object.prototype.hasOwnProperty.call(progress, rawId)) {
      if (!Object.prototype.hasOwnProperty.call(progress, st.id)) progress[st.id] = progress[rawId];
      delete progress[rawId];
    }
    seenStepIds.add(st.id);
    if (typeof rawId === 'string' && rawId) seenRawStepIds.add(rawId);
    return st;
  });
  const seenQualityIds = new Set();
  const quality = (Array.isArray(m.quality) ? m.quality : []).map((rawQ) => {
    const q = normalizeQuality(rawQ);
    if (seenQualityIds.has(q.id)) q.id = uid('q_');
    seenQualityIds.add(q.id);
    return q;
  });
  return {
    id: safeId(m.id, 'm_'),
    title: String(m.title || ''),
    moldingCondition: String(m.moldingCondition || ''),
    takeoutCondition: String(m.takeoutCondition || ''),
    target: String(m.target || ''),
    safety: stripDuplicateSafetyLine(m.safety || ''),
    /* 過去の失敗例：この金型で前に起きた失敗を残す欄（メモリーごと） */
    failures: String(m.failures || ''),
    tags: normalizeTags(m.tags),
    steps,
    quality,
    qualitySeeded: !!m.qualitySeeded,
    progress,
    created: m.created || nowISO(),
    updated: m.updated || nowISO(),
    sample: !!m.sample,
    /* 作例（金型2・置き場2・チャック1）：表示専用。保存・サーバー送信・編集・削除の対象にしない */
    example: !!m.example,
    builtin: !!m.builtin,
    /* 道具だけバージョン：道具名と置き場だけを表示し、設定・基本の型替え等は出さない */
    toolsOnly: !!m.toolsOnly,
    /* まとめて発行した空のQR（まだ中身なし。最初の登録で編集パスワードが付く） */
    emptyQr: !!m.emptyQr,
    /* QRの部屋のメモリー（空QR発行・QR登録・一覧編集）。ホームには出さず一覧で見る */
    qrOrigin: !!m.qrOrigin,
    /* 基本の型替え本体かどうかは名前ではなくこの印とIDで判定する。
     * 自分で作ったメモリーの製品名を「基本の型替え」にしても本体にはならない */
    basicDefault: !!m.basicDefault,
    /* 基本の型替え本体そのものかどうか。本体だけが持ち、コピー・読み込み・
     * 書き出し・サーバー全文には付けない（本体判定はこの印と既定IDだけ） */
    basicBody: !!m.basicBody,
    /* 基本の型替えを編集したかどうか（旧データは未設定のまま残し、内容比較で判定する） */
    basicEdited: m.basicEdited === true ? true : (m.basicEdited === false ? false : undefined),
    imagesSeeded: !!m.imagesSeeded,
    illVersion: parseInt(m.illVersion, 10) || 0,
    seedVersion: parseInt(m.seedVersion, 10) || 0,
    rev: Math.max(1, parseInt(m.rev, 10) || 1),
    sortOrder: Number.isFinite(m.sortOrder) ? m.sortOrder : null,
    updatedBy: String(m.updatedBy || ''),
    approver: String(m.approver || ''),
    changeLog: normalizeChangeLog(m.changeLog),
    confirmLog: normalizeConfirmLog(m.confirmLog),
    pw: (m.pw && m.pw.salt && m.pw.hash) ? { salt: String(m.pw.salt), hash: String(m.pw.hash) } : null,
    /* 閲覧パスワード：QRコードを読み取った時に必要になる（編集パスワードとは別） */
    viewPw: null, /* 閲覧パスワードは廃止（v282）。既存データに残っていても使わない */
    /* 閲覧できる時間は廃止。古い値は使わず、時間で閉じない値にそろえる */
    viewMinutes: 0,
    specs: m.specs && typeof m.specs === 'object'
      ? {
        core: !!m.specs.core, valve: !!m.specs.valve, hot: !!m.specs.hot,
        /* clamp が無い旧データは手締めとして残し、明示的な null は未選択として残す */
        clamp: m.specs.clamp === 'auto' ? 'auto'
          : m.specs.clamp === 'hand' ? 'hand'
          : m.specs.clamp === 'both' ? 'both'
          : m.specs.clamp === null ? null : 'hand',
        clampWidth: (m.specs.clamp === 'auto' || m.specs.clamp === 'both') && Number(m.specs.clampWidth) > 0
          ? Number(m.specs.clampWidth) : null,
        moldTempMode: m.specs.moldTempMode === 'split' ? 'split' : 'both',
        moldTempBoth: moldTempVal(m.specs.moldTempBoth),
        moldTempFixed: moldTempVal(m.specs.moldTempFixed),
        moldTempMoving: moldTempVal(m.specs.moldTempMoving),
        moldTempKind: ['chiller', 'controller', 'both'].includes(m.specs.moldTempKind) ? m.specs.moldTempKind : null,
        drying: m.specs.drying === 'yes' ? 'yes' : m.specs.drying === 'no' ? 'no' : null,
        dryingTemp: m.specs.drying === 'yes' ? dryingTempVal(m.specs.dryingTemp) : null,
        coreCount: specLimitVal('core', m.specs.coreCount),
        hotTemps: Array.from({ length: 10 }, (_, i) => specLimitVal('hot', (m.specs.hotTemps || [])[i])),
        hotShow: Math.min(10, Math.max(1, parseInt(m.specs.hotShow, 10) || 1)),
        valveCount: posNum(m.specs.valveCount),
        valveOpenSec: specLimitVal('valve', m.specs.valveOpenSec),
        valveCloseSec: specLimitVal('valve', m.specs.valveCloseSec),
        valveItems: valveItemsOf(m.specs),
        valveShow: valveShowCount(m.specs),
        valveOmitted: !!m.specs.valveOmitted,
        hotOmitted: !!m.specs.hotOmitted
      }
      : null
  };
}

function loadState() {
  try {
    const raw = localStorage.getItem(LS_KEY);
    if (!raw) return false;
    const data = JSON.parse(raw);
    if (!data || !Array.isArray(data.manuals)) {
      try { localStorage.setItem(LS_KEY + '.corrupt', raw); } catch (e) {}
      return false;
    }
    state.manuals = data.manuals.map(normalizeManual);
    /* メモリーIDの重複は一意化する（先にあった方を残し、後の方だけ付け替える） */
    {
      const seenManualIds = new Set();
      state.manuals.forEach((mm) => {
        if (seenManualIds.has(mm.id)) mm.id = uid('m_');
        seenManualIds.add(mm.id);
      });
    }
    /* 既存データ移行：本体のIDは変えず、basicBody印だけを1件に付ける */
    migrateBasicBody();
    return true;
  } catch (e) {
    console.warn('読み込みに失敗', e);
    try {
      const raw2 = localStorage.getItem(LS_KEY);
      if (raw2) localStorage.setItem(LS_KEY + '.corrupt', raw2);
    } catch (e2) {}
    return false;
  }
}

let saveTimer = null;
function scheduleSave() {
  renderQrGauge();
  const el = $('#saveState');
  if (el) el.textContent = '保存中…';
  clearTimeout(saveTimer);
  saveTimer = setTimeout(saveNow, 350);
}
/* 保存失敗はトーストが消えても残る帯（role=alert）で知らせ続ける。
 * タップで再試行し、保存に成功するまで消さない */
function showSaveErrorBanner(show) {
  const banner = $('#saveErrorBanner');
  if (banner) banner.hidden = !show;
}
function saveNow() {
  clearTimeout(saveTimer);
  try {
    /* QRから開いたメモリーは端末に保存しない */
    /* QRから開いたメモリーと、何も書かれていない空のメモリーは端末に保存しない。
     * ただし、まとめて発行した空のQRは、一覧で見失わないよう端末に残す（ホームには出さない） */
    localStorage.setItem(LS_KEY, JSON.stringify({ v: 1, app: 'katagae', updated: nowISO(), manuals: state.manuals.filter((m) => !m.example && !m.qrView && !m.qrEdit && !m.listGuideTemp && (!isEmptyManual(m) || m.emptyQr)) }));
    const el = $('#saveState');
    /* QRから登録・追加している間は、まだサーバーに保存されていないので
     * 「保存しました」とは出さない（登録ボタンを押すまで未保存） */
    if (el) { el.textContent = state.qrEdit ? '' : '保存しました ✓'; el.classList.remove('save-error'); }
    showSaveErrorBanner(false);
    return true;
  } catch (e) {
    console.error(e);
    const el = $('#saveState');
    if (el) {
      el.textContent = '保存できませんでした（空き容量を確認してください）';
      el.classList.add('save-error');
    }
    showSaveErrorBanner(true);
    toast('保存できませんでした（端末の空き容量を確認してください）');
    return false;
  }
}
{
  const saveBanner = document.getElementById('saveErrorBanner');
  if (saveBanner) saveBanner.addEventListener('click', () => { saveNow(); });
}

/* =========================================================================
   写真（IndexedDB）
   ========================================================================= */
let dbp = null;
function db() {
  if (!dbp) {
    dbp = new Promise((resolve, reject) => {
      const req = indexedDB.open('katagae-photos', 2);
      req.onupgradeneeded = () => {
        const d = req.result;
        if (!d.objectStoreNames.contains('photos')) d.createObjectStore('photos', { keyPath: 'id' });
        /* 旧版の保存用（現在はスマホに保存しない） */
        if (!d.objectStoreNames.contains('offline')) d.createObjectStore('offline', { keyPath: 'id' });
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }
  return dbp;
}
async function photoPut(rec) {
  const d = await db();
  return new Promise((res, rej) => {
    const tx = d.transaction('photos', 'readwrite');
    tx.objectStore('photos').put(rec);
    tx.oncomplete = () => res(rec);
    tx.onerror = () => rej(tx.error);
  });
}
async function photoGet(id) {
  const d = await db();
  return new Promise((res, rej) => {
    const tx = d.transaction('photos', 'readonly');
    const r = tx.objectStore('photos').get(id);
    r.onsuccess = () => res(r.result || null);
    r.onerror = () => rej(r.error);
  });
}
async function photoDel(id) {
  const d = await db();
  return new Promise((res, rej) => {
    const tx = d.transaction('photos', 'readwrite');
    tx.objectStore('photos').delete(id);
    tx.oncomplete = () => res();
    tx.onerror = () => rej(tx.error);
  });
}
async function offlinePut(rec) {
  const d = await db();
  return new Promise((res, rej) => {
    const tx = d.transaction('offline', 'readwrite');
    tx.objectStore('offline').put(rec);
    tx.oncomplete = () => res(rec);
    tx.onerror = () => rej(tx.error);
  });
}
async function offlineGet(id) {
  const d = await db();
  return new Promise((res, rej) => {
    const tx = d.transaction('offline', 'readonly');
    const r = tx.objectStore('offline').get(id);
    r.onsuccess = () => res(r.result || null);
    r.onerror = () => rej(r.error);
  });
}
async function offlineAll() {
  const d = await db();
  return new Promise((res, rej) => {
    const tx = d.transaction('offline', 'readonly');
    const r = tx.objectStore('offline').getAll();
    r.onsuccess = () => res(r.result || []);
    r.onerror = () => rej(r.error);
  });
}
async function offlineClear() {
  const d = await db();
  return new Promise((res, rej) => {
    const tx = d.transaction('offline', 'readwrite');
    tx.objectStore('offline').clear();
    tx.oncomplete = () => res();
    tx.onerror = () => rej(tx.error);
  });
}
async function photoClear() {
  const d = await db();
  return new Promise((res, rej) => {
    const tx = d.transaction('photos', 'readwrite');
    tx.objectStore('photos').clear();
    tx.oncomplete = () => res();
    tx.onerror = () => rej(tx.error);
  });
}
async function photoAllIds() {
  const d = await db();
  return new Promise((res, rej) => {
    const tx = d.transaction('photos', 'readonly');
    const r = tx.objectStore('photos').getAllKeys();
    r.onsuccess = () => res((r.result || []).map(String));
    r.onerror = () => rej(r.error);
  });
}

const urlCache = new Map();
async function photoUrl(id, size = 'thumb') {
  const key = `${id}:${size}`;
  if (urlCache.has(key)) return urlCache.get(key);
  const rec = await photoGet(id);
  if (!rec) return '';
  const blob = size === 'full' ? rec.full : (rec.thumb || rec.full);
  if (!blob) return '';
  const url = URL.createObjectURL(blob);
  urlCache.set(key, url);
  return url;
}
function bustUrl(id) {
  for (const k of Array.from(urlCache.keys())) {
    if (k.startsWith(id + ':')) {
      try { URL.revokeObjectURL(urlCache.get(k)); } catch (e) { /* noop */ }
      urlCache.delete(k);
    }
  }
}

/* 見本写真（sample-photo-*）は端末内（IndexedDB）への取り込みが終わる前に
 * 表示されることがある。別ページ（pages.dev）は保存場所が通常ページと別で、
 * 初回は取り込み前なので、そのままでは壊れた画像になる。
 * 取り込みを待たず、見本写真データから直接表示する。 */
let samplePhotoDataPromise = null;
function loadSamplePhotoData() {
  if (window.KATAGAE_SAMPLE_PHOTOS) return Promise.resolve(window.KATAGAE_SAMPLE_PHOTOS);
  if (!samplePhotoDataPromise) {
    samplePhotoDataPromise = new Promise((res) => {
      const sc = document.createElement('script');
      sc.src = (window.__katagaeSeparatePage
        ? 'https://yhide917.github.io/hide/katagae/sample-photos.js?v=103'
        : './sample-photos.js?v=103');
      sc.onload = () => res(window.KATAGAE_SAMPLE_PHOTOS || null);
      sc.onerror = () => { samplePhotoDataPromise = null; res(null); };
      document.head.appendChild(sc);
    });
  }
  return samplePhotoDataPromise;
}
async function samplePhotoSrc(id) {
  if (!String(id || '').startsWith('sample-photo-')) return '';
  const data = await loadSamplePhotoData().catch(() => null);
  const file = String(id).slice('sample-photo-'.length) + '.jpg';
  const src = data && data[file];
  return (typeof src === 'string' && src.startsWith('data:image/')) ? src : '';
}
function hydrateImages(root) {
  $$('[data-img]', root || document).forEach(async (el) => {
    const id = el.dataset.img;
    if (!id || el.dataset.hydrated === '1') return;
    el.dataset.hydrated = '1';
    let url = '';
    try { url = await photoUrl(id, el.dataset.size || 'thumb'); } catch (e) { url = ''; }
    if (!url) url = await samplePhotoSrc(id).catch(() => '');
    if (url) { el.src = url; return; }
    /* 表示できなかった時は「表示済み」にしない。
     * 取り込みが終わった後や、カードを開き直した時に再試行できるようにする */
    el.dataset.hydrated = '';
  });
}
function refreshPhotoEls(id) {
  $$(`[data-img="${CSS.escape(String(id))}"]`).forEach((el) => {
    el.dataset.hydrated = '';
    el.removeAttribute('src');
  });
  hydrateImages();
}

/* ---------- 画像の読み込み・縮小・JPEG化 ---------- */
function dims(src) {
  if (!src) return [0, 0];
  return [src.width || src.naturalWidth || 0, src.height || src.naturalHeight || 0];
}
async function loadImage(blob) {
  if (typeof createImageBitmap === 'function') {
    try {
      return await createImageBitmap(blob, { imageOrientation: 'from-image' });
    } catch (e) { /* fallbackへ */ }
  }
  return await new Promise((res, rej) => {
    const img = new Image();
    const url = URL.createObjectURL(blob);
    img.onload = () => { URL.revokeObjectURL(url); res(img); };
    img.onerror = () => { URL.revokeObjectURL(url); rej(new Error('画像を読み込めませんでした')); };
    img.src = url;
  });
}
function drawScaled(src, maxSide) {
  const [w0, h0] = dims(src);
  const s = Math.min(1, maxSide / Math.max(w0 || 1, h0 || 1));
  const w = Math.max(1, Math.round(w0 * s));
  const h = Math.max(1, Math.round(h0 * s));
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(src, 0, 0, w, h);
  return c;
}
function canvasBlob(canvas, q = 0.82) {
  return new Promise((res) => canvas.toBlob(res, 'image/jpeg', q));
}

/* 写真は長辺1024px・画質0.82で取り込む（保存・表示を速くするため。
 * スマホの画面幅で見る分には十分で、拡大しても読める） */
const MAX_FULL = 1024;
const MAX_THUMB = 360;

async function makePhoto(file) {
  const src = await loadImage(file);
  const fullC = drawScaled(src, MAX_FULL);
  const thumbC = drawScaled(src, MAX_THUMB);
  const full = await canvasBlob(fullC, 0.82);
  const thumb = await canvasBlob(thumbC, 0.8);
  if (!full) throw new Error('変換に失敗');
  return { id: uid('ph_'), full, thumb, orig: null, origThumb: null, w: fullC.width, h: fullC.height, ts: Date.now() };
}

/* =========================================================================
   画面の切り替え
   ========================================================================= */
/* リロードしても開いていたメモリーに戻る。
 * QR表示は sessionStorage だけに頼らない。実機ではリロードやアプリの
 * 開き直しで sessionStorage が消え、自分のホームに戻って編集できる
 * 状態になることがあるため、QR表示中だけ localStorage にも
 * 文字とサーバー情報（写真の実データは入れない）を残す。
 * 閉じてホームに戻ったら両方消すので、閉じたQRメモリーが復活することはない */
const RESUME_KEY = 'katagae.resume';
const QR_RESUME_KEY = 'katagae.qrResume.v1';
/* アプリから開いたガイド用。リロード時だけ使う（閉じたら消す） */
const GUIDE_RESUME_KEY = 'katagae.guideResume.v1';
function navigationIsReload() {
  try {
    const nav = performance.getEntriesByType && performance.getEntriesByType('navigation')[0];
    if (nav) return nav.type === 'reload';
    return !!(performance.navigation && performance.navigation.type === 1);
  } catch (e) { return false; }
}
/* QRから開いたタブの印（sessionStorage＝このタブだけ）。
 * 閉じる・戻る・端スワイプ・メニューのどれでもホームを出さず、
 * 「タブを閉じてください」の画面にする。作った人は編集パスワードでだけ戻れる。
 * タブを閉じて普通に開き直した時は新しいタブなので、ホームが出る。 */
const QR_SESSION_KEY = 'katagae.qrSession.v1';
function qrSessionData() {
  try { return JSON.parse(sessionStorage.getItem(QR_SESSION_KEY) || 'null'); } catch (e) { return null; }
}
function qrSessionActive() {
  return !!(state.qrSession || state.qrView || qrSessionData());
}
function markQrSession(ended) {
  const prev = qrSessionData();
  state.qrSession = true;
  if (!state.qrSessionStartedAt) state.qrSessionStartedAt = (prev && prev.at) || Date.now();
  try {
    sessionStorage.setItem(QR_SESSION_KEY, JSON.stringify({
      at: state.qrSessionStartedAt, ended: !!ended,
    }));
  } catch (e) { /* noop */ }
}
function clearQrSession() {
  state.qrSession = false;
  state.qrSessionStartedAt = 0;
  state.qrEnded = false;
  try { sessionStorage.removeItem(QR_SESSION_KEY); } catch (e) { /* noop */ }
}
/* 閲覧できる時間の期限（端末に残す）。読み直し・開き直し・再開でも
 * 最初に表示した時刻から数え直さない。期限が過ぎた後の再表示は、
 * QRコードを読み直した時だけ新しく始まる。 */
const VIEW_SESSION_KEY = 'katagae.viewSession.v1';
function viewSessionMap() {
  try { return JSON.parse(localStorage.getItem(VIEW_SESSION_KEY) || '{}'); } catch (e) { return {}; }
}
function viewSessionKey(m) {
  if (!m) return '';
  if (m.photoServer) {
    const id = serverIdOfUrl(m.photoServer.url);
    if (id) return 'srv:' + id;
  }
  const text = [m.title || '', m.moldingCondition || '',
    ...(m.steps || []).map((st) => (st.title || '') + '|' + descItemsOf(st).map((x) => x.text || '').join('|'))].join('\n');
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 16777619); }
  return 'txt:' + (h >>> 0).toString(36) + ':' + text.length;
}
function viewSessionGet(m) {
  const key = viewSessionKey(m);
  const e = key ? viewSessionMap()[key] : null;
  return e && e.unlockedAt ? e : null;
}
function viewSessionSet(m, unlockedAt, deadline, minutes) {
  const key = viewSessionKey(m);
  if (!key) return;
  try {
    const map = viewSessionMap();
    map[key] = { unlockedAt, deadline, minutes };
    /* 古い記録は掃除する（期限から7日過ぎたもの） */
    Object.keys(map).forEach((k) => {
      if (!map[k] || !(map[k].deadline > Date.now() - 7 * 24 * 60 * 60 * 1000)) delete map[k];
    });
    localStorage.setItem(VIEW_SESSION_KEY, JSON.stringify(map));
  } catch (e) { /* noop */ }
}
function viewSessionExpired(m) {
  /* 閲覧できる時間は廃止。古い期限記録が残っていても期限切れにしない */
  return false;
}
function qrResumeData(m, scrollY, zoomId) {
  /* 基本の型替えの旧QR（#builtin）は端末内の基本の型替えを開く形。
   * そのメモリー自体をQRメモリーとして保存すると、自分の基本の型替えと
   * IDがぶつかって編集できる側が開く恐れがあるので、印だけ残す */
  const builtin = !!(m && !m.photoServer && typeof isBasicManual === 'function' && isBasicManual(m));
  /* 再開記録には全文を残さない（全文キャッシュはしない決まり）。
   * QRの中の約100文字要約だけ残し、全文と写真はリロード後に
   * サーバーから読み直す。オフラインでは要約だけ表示される */
  let summary = null;
  if (m && !builtin) {
    try {
      const targetBits = qrTargetBits();
      const id = m.photoServer ? serverIdOfUrl(m.photoServer.url) : '';
      const opts = id ? { serverRef: { id, key: m.photoServer.key } } : {};
      summary = serverManualOf(qrHeadManual(m, opts, targetBits).head);
    } catch (e) { summary = null; }
    if (!summary) {
      const t = String(m.title || '');
      summary = {
        title: Array.from(t).length > 32 ? Array.from(t).slice(0, 32).join('') + '…' : t,
        moldingCondition: '', takeoutCondition: '',
        specs: m.specs || null, target: '', safety: '', failures: '',
        toolsOnly: !!m.toolsOnly, basicDefault: !!m.basicDefault, sample: !!m.sample,
        rev: m.rev || 1, steps: [], quality: []
      };
    }
    /* 再開記録に残すのはQRの中の要約文字と、サーバーから読み直すための
     * 番号・鍵・塩だけにする。品質基準・目標・標準・危険・変更履歴・
     * 確認記録など、QRに入らない全文側の欄はここで明示的に落とす
     * （qrHeadManualの容量判定はQR内文字だけを見るため、そのまま
     * 広げると全文の一部が端末に残ってしまう）。全文はリロード後に
     * downloadServerPhotos がサーバーから読み直して戻す */
    /* 仕様は意味のある値だけ残す（空の温度・秒数の配列まで残すと、
     * 要約文字より記録の方が長くなる。復元時の normalizeManual が
     * 足りない欄を既定値で補う） */
    const slimSpecs = (() => {
      const sp = summary.specs;
      if (!sp) return null;
      const out = {};
      if (sp.clamp === 'auto' || sp.clamp === 'hand' || sp.clamp === 'both') out.clamp = sp.clamp;
      if ((sp.clamp === 'auto' || sp.clamp === 'both') && sp.clampWidth) out.clampWidth = sp.clampWidth;
      if (sp.core) { out.core = true; if (sp.coreCount) out.coreCount = sp.coreCount; }
      if (sp.hot) {
        out.hot = true;
        if ((sp.hotTemps || []).some((t) => t)) out.hotTemps = sp.hotTemps;
        if (sp.hotShow > 1) out.hotShow = sp.hotShow;
        if (sp.hotOmitted) out.hotOmitted = true;
      }
      if (sp.valve) {
        out.valve = true;
        if ((sp.valveItems || []).some((it) => it && (it.open || it.close))) out.valveItems = sp.valveItems;
        if (sp.valveShow) out.valveShow = sp.valveShow;
        if (sp.valveOmitted) out.valveOmitted = true;
      }
      if (sp.moldTempMode === 'split') {
        out.moldTempMode = 'split';
        if (sp.moldTempFixed) out.moldTempFixed = sp.moldTempFixed;
        if (sp.moldTempMoving) out.moldTempMoving = sp.moldTempMoving;
      } else if (sp.moldTempBoth) out.moldTempBoth = sp.moldTempBoth;
      if (['chiller', 'controller', 'both'].includes(sp.moldTempKind)) out.moldTempKind = sp.moldTempKind;
      if (sp.drying === 'yes' || sp.drying === 'no') {
        out.drying = sp.drying;
        if (sp.drying === 'yes' && sp.dryingTemp) out.dryingTemp = sp.dryingTemp;
      }
      return out;
    })();
    summary = {
      title: summary.title || '',
      moldingCondition: summary.moldingCondition || '',
      takeoutCondition: summary.takeoutCondition || '',
      specs: slimSpecs,
      target: '', safety: summary.safety || '', failures: summary.failures || '',
      toolsOnly: !!summary.toolsOnly,
      basicDefault: !!summary.basicDefault,
      sample: !!summary.sample,
      updatedBy: '', approver: '',
      rev: summary.rev || 1, changeLog: [], confirmLog: [],
      quality: [],
      steps: (summary.steps || []).map((st) => ({
        title: st.title || '', titleFmt: normalizeFmt(st.titleFmt),
        descItems: (st.descItems || []).map((x) => ({
          text: String(x.text || ''), warn: !!x.warn, red: !!x.red, bold: !!x.bold
        })),
        other: st.other || '', warn: st.warn || '', photoFirst: !!st.photoFirst,
        kind: '', power: null, hazards: [], first: false,
        standard: '', ill: false, tag: '', checks: []
      })),
      id: m.id, qrView: true,
      pwSalt: m.pw ? m.pw.salt : (m.qrPwSalt || null),
      viewPwSalt: m.viewPw ? m.viewPw.salt : (m.qrViewPwSalt || null),
      viewMinutes: 0,
      manualId: m.qrManualId || null,
      photoServer: m.photoServer
        ? { url: m.photoServer.url || '', key: m.photoServer.key || '' } : null,
      qrRev: m.qrRev || null,
      qrOldUnavailable: !!m.qrOldUnavailable
    };
  }
  return {
    guideId: m ? m.id : state.guideId,
    qrView: true,
    qrBuiltin: builtin,
    qrManual: builtin ? null : summary,
    scrollY: scrollY || 0,
    zoomId: zoomId || null,
    /* 再開記録にも期限を付ける。期限を過ぎた記録では表示を復活させない */
    viewUnlockedAt: null,
    viewDeadline: null,
    /* 閲覧できる時間は廃止。再開記録にも期限を付けない */
    resumeExpiresAt: null
  };
}
function saveResume() {
  try {
    if (state.screen !== 'guide' || !state.guideId) return;
    if (document.body.style.position === 'fixed' && !zoomPhotoId) return;
    const m = manualById(state.guideId);
    const scrollY = Math.round(guideScrollY());
    /* 要約も全文も届いていない空の画面では、同じQRの再開記録が
     * 既にある時だけ上書きしない。記録が無いままリロードすると
     * アドレスから番号と鍵が消えた後で戻れなくなるため、その場合は
     * 番号と鍵だけでも記録して、リロード後に読み直せるようにする */
    if (state.qrView && m && m.qrPathOnly && !(m.steps || []).length) {
      try {
        const prev = JSON.parse(localStorage.getItem(QR_RESUME_KEY) || 'null');
        const prevId = prev && prev.qrManual && prev.qrManual.photoServer
          ? serverIdOfUrl(prev.qrManual.photoServer.url) : '';
        const curId = m.photoServer ? serverIdOfUrl(m.photoServer.url) : '';
        if (prevId && curId && prevId === curId && prev.qrManual.steps && prev.qrManual.steps.length) return;
      } catch (e) { /* 記録が読めなければ下で作り直す */ }
    }
    if (state.qrView && m) {
      const slim = qrResumeData(m, scrollY, zoomPhotoId || null);
      /* 要約だけを両方に残す。全文・写真は端末に残さず、
       * リロード後にサーバーから読み直す */
      try { localStorage.setItem(QR_RESUME_KEY, JSON.stringify(slim)); } catch (e) { /* noop */ }
      try { sessionStorage.setItem(RESUME_KEY, JSON.stringify(slim)); } catch (e) { /* noop */ }
      return;
    }
    try { localStorage.removeItem(QR_RESUME_KEY); } catch (e) { /* noop */ }
    const data = {
      guideId: state.guideId, qrView: false, scrollY, zoomId: zoomPhotoId || null,
      listGuideReturn: typeof listGuideReturn !== 'undefined' && !!listGuideReturn,
      /* 一覧から開いたサーバーメモリーは一時的なメモリーで端末保存に残らない。
       * リロード後に同じメモリーを開き直せるよう、要約とサーバー宛先だけ残す */
      listManual: (m && m.listGuideTemp) ? qrResumeData(m, scrollY, zoomPhotoId || null).qrManual : null,
    };
    try { sessionStorage.setItem(RESUME_KEY, JSON.stringify(data)); } catch (e) { /* noop */ }
    /* 実機ではリロードで sessionStorage が消えることがあるため、
     * アプリ側も端末に残す。使うのはリロード時だけで、閉じたら消す */
    try { localStorage.setItem(GUIDE_RESUME_KEY, JSON.stringify(data)); } catch (e) { /* noop */ }
  } catch (e) { /* noop */ }
}
let saveResumeTimer = null;
let saveResumeLastAt = 0;
/* スクロール中は再開記録の保存を間引く（毎回の保存が引っかかりになる）。
 * 止まった頃に1回だけ保存し、ページを離れる時は saveResume を直接呼ぶ */
function saveResumeThrottled() {
  const now = Date.now();
  if (now - saveResumeLastAt > 900) { saveResumeLastAt = now; saveResume(); return; }
  if (saveResumeTimer) return;
  saveResumeTimer = setTimeout(() => {
    saveResumeTimer = null; saveResumeLastAt = Date.now(); saveResume();
  }, 900);
}
function clearResume() {
  try { sessionStorage.removeItem(RESUME_KEY); } catch (e) { /* noop */ }
  try { localStorage.removeItem(QR_RESUME_KEY); } catch (e) { /* noop */ }
  try { localStorage.removeItem(GUIDE_RESUME_KEY); } catch (e) { /* noop */ }
}
/* QR表示を終わる。QRメモリーは一覧にも端末保存にも残さない */
function cleanupQrImportedPhotos() {
  (state.qrImportedPhotoIds || []).forEach((id) => { photoDel(id).catch(() => {}); bustUrl(id); });
  state.qrImportedPhotoIds = [];
}
function endQrView() {
  state.qrView = false;
  state.qrGuideId = null;
  state.qrEdit = null;
  cleanupQrImportedPhotos();
  state.manuals = state.manuals.filter((x) => !x.qrView && !x.qrEdit);
  syncEditLock();
}
/* 別ページ（QRの行き先）の中で表示している時、内容が出たことを知らせる。
 * 知らせが来ない時は、別ページ側がQRの中の文字をそのまま表示するので、
 * アプリの読み込みに失敗しても作った内容だけは必ず見える */
function signalQrShown() {
  try {
    window.__katagaeQrShown = true;
    document.documentElement.classList.remove('qr-loading');
    if (window.top !== window.self) {
      window.parent.postMessage({ type: 'katagae-qr-shown' }, '*');
    }
  } catch (e) { /* noop */ }
}
/* QRコードを作った直後に確認のため自動で開いた別ページかどうか。
 * 開く時に ?check=1 を付け、アドレスから消えた後・再読み込み後も
 * このタブの間だけ覚えておく（通常のQR読み取りでは出さない） */
const QR_CHECK_KEY = 'katagae.qrCheckOpen';
let qrCheckMode = false;
try {
  const initSearch = (window.__katagaeInitial && window.__katagaeInitial.search) || location.search || '';
  if (new URLSearchParams(initSearch).get('check') === '1') {
    qrCheckMode = true;
    sessionStorage.setItem(QR_CHECK_KEY, '1');
  } else if (window.__katagaeSeparatePage && sessionStorage.getItem(QR_CHECK_KEY) === '1') {
    qrCheckMode = true;
  }
} catch (e) { /* noop */ }
/* 確認のため開いた別ページの上に出す表示。
 * 「別ページで開いている／オフラインで約100文字表示可能／
 * このページを閉じても大丈夫」と分かり、QRコードのページへ戻れる */
function qrCheckBannerHTML(m) {
  if (!qrCheckMode) return '';
  setTimeout(() => updateQrCheckBanner(m), 0);
  return `<div class="g-check-open" role="status">
    <b>別ページで開いています</b>
    <p id="qrCheckOffline">オフラインで約100文字を表示できるよう、準備しています…</p>
    <p>このページを閉じても大丈夫です。</p>
    <button class="btn primary wide" type="button" id="btnQrCheckReturn">QRコードのページに戻る</button>
  </div>`;
}
async function qrCheckShellReady() {
  /* 別ページでない所（手元の確認など）では、要約の保存だけを見る */
  if (!window.__katagaeSeparatePage) return true;
  try {
    if (!window.caches || !navigator.serviceWorker || !navigator.serviceWorker.controller) return false;
    const keys = (await caches.keys()).filter((k) => k.indexOf('katagae-separate-') === 0);
    const lists = await Promise.all(keys.map(async (k) => {
      const c = await caches.open(k);
      return (await c.keys()).map((r) => r.url);
    }));
    const urls = lists.flat();
    return urls.some((u) => /\/(?:view|dougu)$/.test(u))
      && urls.some((u) => /app\.js/.test(u))
      && urls.some((u) => /style\.css/.test(u))
      && urls.some((u) => /qr\.js/.test(u));
  } catch (e) { return false; }
}
async function updateQrCheckBanner(m) {
  if (!qrCheckMode) return;
  for (let i = 0; i < 24; i++) {
    const el = document.getElementById('qrCheckOffline');
    if (!el) return;
    const summaryReady = !m || !m.photoServer
      || !!qrSummaryCacheGet(serverIdOfUrl(m.photoServer.url));
    if (summaryReady && await qrCheckShellReady()) {
      el.textContent = 'オフラインで約100文字表示可能です。この端末では、ネットが無くても約100文字が表示されます。';
      const box = el.closest('.g-check-open');
      if (box) box.classList.add('is-ready');
      return;
    }
    await new Promise((r) => setTimeout(r, 700));
  }
  const el = document.getElementById('qrCheckOffline');
  if (el) el.textContent = 'オフライン表示の準備が終わりませんでした。少し待ってから、このページを閉じてください。';
}
/* 別ページを閉じて、QRコードのページ（開いた元のタブ）へ戻る。
 * ブラウザに閉じるのを止められた時は、閉じ方を知らせる */
function returnToQrPage() {
  try { sessionStorage.removeItem(QR_CHECK_KEY); } catch (e) { /* noop */ }
  try { if (window.opener && !window.opener.closed) window.opener.focus(); } catch (e) { /* noop */ }
  window.close();
  setTimeout(() => {
    const el = document.getElementById('qrCheckOffline');
    if (el) el.textContent = 'このタブを閉じると、QRコードのページに戻ります。';
    toast('このタブを閉じると、QRコードのページに戻ります');
  }, 700);
}
/* QRの要約（約100文字）を番号ごとに端末へ保存する。
 * 画像からQRを読み取る経路では #以降（要約）がブラウザに届かないことが
 * 実機で確定している。オンラインで一度開いた時に要約を保存しておけば、
 * 次にオフラインで #が落ちた読み取りをしても、パスの番号から要約を出せる。
 * 保存するのはQRを読んだ誰でも見られる要約だけ。全文・写真・鍵は保存しない
 * （閲覧パスワード・閲覧時間の迂回にならないようにするため） */
const QR_SUMMARY_CACHE_KEY = 'katagae.qrSummaryCache.v1';
function qrSummaryCacheAll() {
  try {
    const map = JSON.parse(localStorage.getItem(QR_SUMMARY_CACHE_KEY) || '{}');
    return (map && typeof map === 'object' && !Array.isArray(map)) ? map : {};
  } catch (e) { return {}; }
}
function qrSummaryCacheSave(id, text, rev) {
  try {
    if (!id || !text || String(text).indexOf('型替えメモリー') !== 0) return;
    /* 写真の行など、要約以外の行は保存しない */
    const clean = String(text).split('\n')
      .filter((l) => !/^(版|写真|写真置き場)[:：]/.test(l.trim())).join('\n');
    if (clean.indexOf('型替えメモリー') !== 0) return;
    const map = qrSummaryCacheAll();
    map[id] = { text: clean, at: Date.now(), rev: rev || null };
    /* 古い物から消して、直近200件までにする */
    const ids = Object.keys(map).sort((a, b) => (map[a].at || 0) - (map[b].at || 0));
    while (ids.length > 200) delete map[ids.shift()];
    localStorage.setItem(QR_SUMMARY_CACHE_KEY, JSON.stringify(map));
  } catch (e) { /* 保存できなくても表示は続ける */ }
}
function qrSummaryCacheGet(id) {
  const hit = id ? qrSummaryCacheAll()[id] : null;
  return (hit && hit.text) ? hit : null;
}
function qrSummaryCacheRemove(id) {
  try {
    const map = qrSummaryCacheAll();
    if (id && map[id]) {
      delete map[id];
      localStorage.setItem(QR_SUMMARY_CACHE_KEY, JSON.stringify(map));
    }
  } catch (e) { /* noop */ }
}
/* 全文を表示できたメモリーから、QRに入る形の要約文字を作って保存する */
function qrSummaryCacheSaveManual(m) {
  try {
    if (!m || !m.photoServer) return;
    const id = serverIdOfUrl(m.photoServer.url);
    if (!id) return;
    const targetBits = qrTargetBits();
    const head = qrHeadManual(m, { serverRef: { id, key: m.photoServer.key } }, targetBits).head;
    const url = plainQrUrlOf(head, null, { serverRef: { id, key: m.photoServer.key } });
    const text = decodeQrPayloadRaw(url.slice(url.indexOf('#') + 1));
    qrSummaryCacheSave(id, text, m.rev || null);
  } catch (e) { /* noop */ }
}
/* QRの内容を通常の画面で開けなかった時の最後の受け皿。
 * ホームに戻さず、QRの中の読める文字をそのまま表示する */
function showQrTextFallback(text) {
  try {
    markQrSession(false);
    state.qrView = true;
    state.qrEnded = false;
    state.editingId = null;
    const lines = normalizePlainQrText(text).split('\n')
      .map((l) => l.trim())
      .filter((l) => l && l !== '型替えメモリー' && l !== '金型メモリー' &&
        !/^(版|写真|写真置き場)[:：]/.test(l));
    let title = '金型メモリー';
    const body = [];
    lines.forEach((l) => {
      if (/^製品[:：]/.test(l)) title = l.replace(/^製品[:：]/, '') || title;
      else if (l === '置き場') body.push('置き場');
      else body.push(qrPlainUnescapeLine(l).replace(/^\d+[:：]/, '').replace(/^・/, ''));
    });
    $('#topTitle').textContent = title;
    $('#topSub').textContent = '';
    showScreen('guide');
    const head = $('.guide-head');
    if (head) head.hidden = true;
    $('#guideNav').hidden = true;
    $('#guideNav').innerHTML = '';
    $('#guideBody').innerHTML = qrCheckBannerHTML(null) + `<div class="g-checked">
      ${body.length
        ? body.map((l) => `<p class="g-checked-last" style="font-size:19px;line-height:1.7">${esc(l)}</p>`).join('')
        : '<p class="g-checked-last">QRコードの中の文字を読み取れませんでした。QRコードを読み直してください。</p>'}
      <p class="g-checked-last">写真と全文は、ネットがある時にQRコードを読み直すと表示されます。</p>
      <button class="btn primary wide" type="button" id="btnQrFallbackReload">もう一度読み込む</button>
    </div>`;
    const btn = $('#btnQrFallbackReload');
    if (btn) btn.addEventListener('click', () => location.reload());
    syncEditLock();
    signalQrShown();
  } catch (e) { /* ここでも失敗したら別ページ側の文字表示に任せる */ }
}
/* QR表示を終わった画面。ホームは出さない。
 * もう一度見るのは期限内だけ。作った人は編集パスワードでだけホームへ戻れる。 */
function showQrEnded() {
  clearTimeout(viewLockTimer);
  viewLockTimer = null;
  markQrSession(true);
  state.qrEnded = true;
  state.editingId = null;
  const m = manualById(state.guideId);
  const expired = false; /* 閲覧できる時間は廃止 */
  /* パスワード入力ミスの後（viewLocked）でもボタンを出す。
   * ボタンが無いのに「下のボタンを押してください」と出る状態にしない */
  const canRedisplay = !!(m && !expired);
  const canOwnerExit = !!(m && m.photoServer && qrOwnerSalt(m));
  $('#topTitle').textContent = '金型メモリー';
  $('#topSub').textContent = '';
  showScreen('guide');
  const head = $('.guide-head');
  if (head) head.hidden = true;
  $('#guideNav').hidden = true;
  $('#guideNav').innerHTML = '';
  $('#guideBody').innerHTML = qrCheckBannerHTML(m) + `<div class="g-checked g-view-lock">
    <b class="g-checked-title">表示を終わりました</b>
    <p class="g-checked-last">このタブを閉じてください。</p>
    <p class="g-checked-last">${canRedisplay
      ? 'もう一度見るには、下のボタンを押してください。'
      : 'もう一度見るには、QRコードを読み直してください。'}</p>
    ${canRedisplay ? `<button class="btn primary wide" type="button" id="btnQrRedisplay">${m.viewLocked ? 'パスワードを入力' : 'もう一度表示'}</button>` : ''}
    ${canOwnerExit ? '<button class="btn wide" type="button" id="btnQrOwnerExit">編集パスワードでホームへ戻る</button>' : ''}
  </div>`;
  syncEditLock();
  signalQrShown();
}
/* 作った人の端末では、閲覧パスワードで止まっていて全文を読めていない時でも、
 * 端末内のメモリー・登録簿に残っている塩で編集パスワードを確認できる */
function qrOwnerSalt(m) {
  if (!m) return '';
  if (m.qrPwSalt) return m.qrPwSalt;
  const id = m.photoServer ? serverIdOfUrl(m.photoServer.url) : '';
  const entry = serverQrRegistry().find((x) => x.id === id);
  if (entry && entry.pwSalt) return entry.pwSalt;
  const local = entry && entry.manualId ? manualById(entry.manualId) : null;
  return (local && local.pw && local.pw.salt) || '';
}
async function qrOwnerExit() {
  const m = manualById(state.guideId);
  const salt = qrOwnerSalt(m);
  if (!m || !m.photoServer || !salt) return;
  const pw = await pwAsk('編集パスワード', 'ホームへ戻るには、作った人の編集パスワードが要ります。', false);
  if (pw === null) return;
  const id = serverIdOfUrl(m.photoServer.url);
  const base = photoServerBase();
  busy(true, '確認しています…');
  try {
    const token = await pwEditToken(pw, salt);
    const res = await fetch(base + '/p/' + id + '/check', { method: 'POST', headers: { 'X-Edit-Token': token } });
    if (res.status === 410) qrSummaryCacheRemove(id);
    if (res.status === 429) { toast('パスワードの試しすぎのため、しばらく待ってください'); return; }
    if (!res.ok) { toastWrongPassword(); return; }
    clearQrSession();
    clearResume();
    endQrView();
    goHome(true);
  } catch (e) {
    toast('確認できませんでした。ネット接続を確認してください');
  } finally { busy(false); }
}
async function restoreResume() {
  /* 表示を終わったQRタブのリロードでは、メモリーを復活させず終わった画面のままにする */
  const sess = qrSessionData();
  if (sess && sess.ended) {
    state.qrSession = true;
    state.qrSessionStartedAt = sess.at || Date.now();
    showQrEnded();
    return true;
  }
  let data = null;
  let fromSession = false;
  try { data = JSON.parse(sessionStorage.getItem(RESUME_KEY) || 'null'); fromSession = !!data; } catch (e) { data = null; }
  if (!data || !data.qrView) {
    /* sessionStorage が消えていても、QR表示中だった記録があればそちらを優先する */
    try {
      const qrData = JSON.parse(localStorage.getItem(QR_RESUME_KEY) || 'null');
      if (qrData && qrData.qrView) { data = qrData; fromSession = false; }
    } catch (e) { /* noop */ }
  }
  if (!data && navigationIsReload()) {
    /* アプリから開いたガイドも、リロードなら同じメモリーに戻す。
     * 普通に開き直した時は戻さない（閉じたつもりの画面を復活させない） */
    try { data = JSON.parse(localStorage.getItem(GUIDE_RESUME_KEY) || 'null'); } catch (e) { data = null; }
  } else if (!data) {
    try { localStorage.removeItem(GUIDE_RESUME_KEY); } catch (e) { /* noop */ }
  }
  if (data && !data.qrView && !fromSession && !navigationIsReload()) {
    clearResume();
    return false;
  }
  if (!data || !data.guideId) {
    /* QRのタブで表示を終わった後のリロードでも、ホームは出さない */
    const sess = qrSessionData();
    if (sess && sess.ended) { state.qrSession = true; state.qrSessionStartedAt = sess.at || Date.now(); showQrEnded(); return true; }
    return false;
  }
  if (data.qrView) {
    /* 期限を過ぎた再開記録：新しいタブ（普通に開き直した時）では復活させず、
     * 同じQRタブのリロードでは時間切れの画面にする */
    /* 閲覧できる時間は廃止。古い再開記録の期限では復活を止めない */
    const resumeExpired = false;
    markQrSession(false);
    state.editingId = null;
    state.editSnapshot = null;
    if (data.qrBuiltin) {
      const basic = ensureDefaultManual();
      state.qrView = true;
      state.qrGuideId = basic.id;
      syncEditLock();
      await openGuide(basic.id);
    } else if (data.qrManual) {
      const m = normalizeManual(data.qrManual);
      m.id = data.qrManual.id || 'qr-view';
      m.qrView = true;
      if (data.qrManual.photoServer) m.photoServer = data.qrManual.photoServer;
      m.qrRev = data.qrManual.qrRev || null;
      m.qrOldUnavailable = !!(data.qrManual.qrOldUnavailable || data.qrManual.qrInvalid);
      if (data.qrManual.pwSalt) m.qrPwSalt = data.qrManual.pwSalt;
      /* 閲覧パスワード廃止：古い再開記録に塩が残っていても止めない */
      if (data.qrManual.manualId) m.qrManualId = data.qrManual.manualId;
      m.viewUnlockedAt = null;
      m.viewDeadline = null;
      m.viewLocked = false;
      m.viewExpired = false;
      /* 品質基準の写真（サーバーから読み込んだ分）は normalize で src が落ちるので戻す */
      (data.qrManual.quality || []).forEach((q, i) => {
        if (m.quality[i] && Array.isArray(q.photos)) {
          m.quality[i].photos = q.photos.filter((ph) => ph && ph.src);
        }
      });
      state.qrView = true;
      state.qrGuideId = m.id;
      /* 同じIDの自分のメモリーがあっても、QR表示中はQR側だけを開く */
      state.manuals = state.manuals.filter((x) => !x.qrView && x.id !== m.id);
      state.manuals.push(m);
      syncEditLock();
      await openGuide(m.id);
      if (m.photoServer) {
        /* 要約だけの表示は短いので、全文が届いてからスクロール位置を戻す */
        const wantY = data.scrollY || 0;
        downloadServerPhotos(m).then(() => {
          if (wantY > 0) setGuideScrollY(wantY);
        }).catch(() => {});
      }
    } else {
      /* QR表示だったのに中身が残っていない時は、自分のメモリーを
       * 代わりに開いて編集できる状態にしない。終わった画面にする */
      clearResume();
      showQrEnded();
      return true;
    }
  } else if (data.listManual) {
    const m = normalizeManual(data.listManual);
    m.id = data.guideId;
    m.qrView = false;
    m.qrOrigin = true;
    m.listGuideTemp = true;
    if (data.listManual.photoServer) m.photoServer = data.listManual.photoServer;
    m.qrRev = data.listManual.qrRev || null;
    if (data.listManual.pwSalt) m.qrPwSalt = data.listManual.pwSalt;
    state.manuals = state.manuals.filter((x) => x.id !== m.id);
    state.manuals.push(m);
    listGuideTempId = m.id;
    listGuideReturn = !!data.listGuideReturn;
    await openGuide(m.id);
    if (m.photoServer) {
      const wantY = data.scrollY || 0;
      downloadServerPhotos(m).then(() => {
        if (wantY > 0) setGuideScrollY(wantY);
      }).catch(() => {});
    }
  } else if (data.guideId !== 'qr-view' && manualById(data.guideId) && !manualById(data.guideId).qrView) {
    if (data.listGuideReturn) listGuideReturn = true;
    await openGuide(data.guideId);
  } else {
    clearResume();
    return false;
  }
  if (data.scrollY > 0) setTimeout(() => setGuideScrollY(data.scrollY), 60);
  if (data.zoomId) {
    let tries = 0;
    const tryZoom = () => {
      openZoom(data.zoomId);
      if ($('#zoomModal').hidden && ++tries < 20) setTimeout(tryZoom, 300);
    };
    setTimeout(tryZoom, 120);
  }
  return true;
}
/* 選択ページ：小さい表示にして、外側タッチで戻れる（全ての選択が対象） */
let pickerOpenedAt = 0;
function openPicker(sel) {
  pickerOpenedAt = Date.now();
  if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); /* キーボードを閉じてから開く */
  const modal = $('#pickerModal'); const list = $('#pickerList');
  if (!modal || !list) return;
  list.innerHTML = '';
  Array.from(sel.options).forEach((opt) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'picker-item' + (opt.value === sel.value ? ' current' : '');
    b.textContent = opt.textContent;
    /* 自分で押したタップなら、開いてすぐでも選べる（500ms待たせない）。
       開いたタップの click がそのまま届いた時だけ無視する */
    b.addEventListener('pointerdown', () => { b._downAt = Date.now(); });
    b.addEventListener('click', () => {
      if (Date.now() - pickerOpenedAt < 500 && !(b._downAt >= pickerOpenedAt)) return;
      sel.value = opt.value;
      modal.hidden = true;
      sel.dispatchEvent(new Event('change', { bubbles: true }));
      sel.dispatchEvent(new Event('input', { bubbles: true }));
    });
    list.appendChild(b);
  });
  modal.hidden = false;
  const cur = list.querySelector('.picker-item.current');
  if (cur) cur.scrollIntoView({ block: 'center' });
}
function bindPicker() {
  /* タップ（指を動かさずに離す）した時だけ開く。
     触れたままスワイプしてスクロールする時は開かない。 */
  let down = null;
  let openedAt = 0;
  let swipedAt = 0;
  let lostTap = null; /* 離した場所がずれて開けなかったタップ（直後のclickで拾う） */
  const selOf = (e) => (e.target.closest ? e.target.closest('select') : null);
  document.addEventListener('pointerdown', (e) => {
    const sel = selOf(e);
    down = sel ? { sel, x: e.clientX, y: e.clientY, id: e.pointerId } : null;
  }, { capture: true, passive: true });
  /* マウスは押した瞬間に標準の選択画面が出るので、それだけ止める（開くのは離した時） */
  document.addEventListener('mousedown', (e) => {
    if (selOf(e)) e.preventDefault();
  }, true);
  document.addEventListener('pointerup', (e) => {
    if (!down || e.pointerId !== down.id) return;
    const tap = down;
    down = null;
    const moved = Math.hypot(e.clientX - tap.x, e.clientY - tap.y);
    /* 本当にスクロールした時は pointercancel が先に来るので、
       ここまで来た少しの指のずれ（24pxまで）はタップとして開く。
       キーボードが閉じる・画面がずれる等で離した場所の要素が
       変わっていても、押した選択欄を開く（ワンタップで反応しない対策） */
    if (moved > 24) { swipedAt = Date.now(); return; } /* スワイプしたので開かない。直後のclickでも開かない */
    e.preventDefault();
    openedAt = Date.now();
    lostTap = null;
    openPicker(tap.sel);
  }, true);
  /* スクロールが始まると pointercancel が来る。その時は開かない */
  document.addEventListener('pointercancel', (e) => {
    if (down && e.pointerId === down.id) {
      lostTap = { sel: down.sel, x: down.x, y: down.y, at: Date.now() };
      down = null;
    }
  }, true);
  document.addEventListener('click', (e) => {
    const sel = selOf(e);
    if (!sel) {
      /* 押した選択欄と離した場所がずれたタップの click は、共通の親に届く。
         同じ場所・直後なら、その選択欄を開く */
      if (lostTap && Date.now() - lostTap.at < 700
        && Math.hypot(e.clientX - lostTap.x, e.clientY - lostTap.y) <= 24
        && Date.now() - openedAt >= 500 && Date.now() - swipedAt >= 500) {
        const target = lostTap.sel;
        lostTap = null;
        openedAt = Date.now();
        openPicker(target);
      }
      return;
    }
    e.preventDefault(); /* 標準の選択画面を出さない */
    if (Date.now() - openedAt < 500 || Date.now() - swipedAt < 500) return; /* 開いた直後／スワイプ直後の click */
    openedAt = Date.now();
    openPicker(sel); /* キーボード操作など */
  }, true);
  const modal = $('#pickerModal');
  /* 開いたタップの click が外側タッチとして届いてすぐ閉じるのを防ぐ。
     自分で外側を押したタップなら、開いてすぐでも閉じられる */
  if (modal) {
    let backdropDownAt = 0;
    modal.addEventListener('pointerdown', (e) => {
      if (e.target.id === 'pickerModal') backdropDownAt = Date.now();
    });
    modal.addEventListener('click', (e) => {
      if (e.target.id === 'pickerModal'
        && (Date.now() - pickerOpenedAt >= 500 || backdropDownAt >= pickerOpenedAt)) modal.hidden = true;
    });
  }
}
/* ---------- パソコン横長表示（v265） ----------
 * 幅900px以上では、左にメモリー一覧（検索・新規作成・カード）、
 * 右に選んだメモリーを大きく出す。900px未満（スマホ）は従来通りで、
 * ここの判定が全部falseになるため見た目も動きも変わらない。
 * QRから開いたタブでは、他のメモリーの一覧を絶対に出さない（左を出さない）。 */
const PC_MQ = (typeof window !== 'undefined' && window.matchMedia)
  ? window.matchMedia('(min-width: 900px)') : null;
function pcWide() { return !!(PC_MQ && PC_MQ.matches); }
/* そのメモリーを右に出す分割表示になるか（開く前の画面が編集でも判定できる形） */
function pcGuideSplit(m) {
  return pcWide() && !!m && !m.qrView && !state.qrView && !state.qrEnded && !qrSessionActive();
}
function pcSplitActive() {
  return pcWide() && !state.qrView && !state.qrEnded && !qrSessionActive()
    && (state.screen === 'home' || state.screen === 'guide');
}
/* 右のメモリーだけがスクロールする分割表示では、スクロール位置は右の枠で数える */
function guideScrollEl() { return pcSplitActive() ? $('#screenGuide') : null; }
function guideScrollY() {
  const el = guideScrollEl();
  return el ? el.scrollTop : (window.scrollY || 0);
}
function setGuideScrollY(y, smooth) {
  const el = guideScrollEl();
  if (el) el.scrollTo({ top: y, behavior: smooth ? 'smooth' : 'auto' });
  else if (smooth) window.scrollTo({ top: y, behavior: 'smooth' });
  else window.scrollTo(0, y);
}
/* 分割表示の上部バーはアプリ名のまま。メモリー名は右の見出しに出す */
function syncGuideTopTitle(m) {
  if (pcGuideSplit(m)) {
    $('#topTitle').textContent = '金型メモリー';
    const n = homeManuals().filter((m) => !isProtectedBasicManual(m)).length;
    $('#topSub').textContent = n ? `${n}件のメモリー` : '';
  } else {
    $('#topTitle').textContent = guideHeadTitleText(m);
    $('#topSub').textContent = guideHeadSubText(m);
  }
}
/* 右の見出し（メモリー名・編集・QRコード・このメモリーのメニュー）を今のメモリーに合わせる */
function syncPcGuideHead(m) {
  const title = $('#pcGuideTitle');
  if (!title) return;
  title.textContent = m ? (displayTitle(m) || '（無題のメモリー）') : '';
  $('#pcGuideSub').textContent = m ? guideHeadSubText(m) : '';
  $('#pcBtnEdit').textContent = (m && m.builtin) ? 'コピーして編集' : '編集';
}
/* パソコンでホームに戻った時は、最初のメモリー（基本の型替えがあればそれ）を
 * 右に出して、最初の画面からメモリー・編集・QRコードへ届くようにする */
function pcAutoSelect(selectId) {
  if (!pcWide() || state.screen !== 'home' || state.qrView || state.qrEnded || qrSessionActive()) return;
  const vis = homeManuals().filter((m) => !isProtectedBasicManual(m));
  if (!vis.length) return;
  /* 一覧の並び（renderHomeと同じ順）の先頭を出す */
  const sorted = vis.filter((m) => !m.builtin).slice().sort((a, b) => {
    const ao = Number.isFinite(a.sortOrder) ? a.sortOrder : null;
    const bo = Number.isFinite(b.sortOrder) ? b.sortOrder : null;
    if (ao !== null && bo !== null && ao !== bo) return ao - bo;
    if (ao === null && bo !== null) return -1;
    if (ao !== null && bo === null) return 1;
    return String(b.updated).localeCompare(String(a.updated));
  });
  const target = (selectId && vis.find((m) => m.id === selectId))
    || vis.find((m) => m.builtin) || sorted[0] || vis[0];
  if (target) openGuide(target.id);
}
function showScreen(name) {
  state.screen = name;
  $('#screenHome').hidden = name !== 'home';
  $('#screenEditor').hidden = name !== 'editor';
  $('#screenGuide').hidden = name !== 'guide';
  $('#btnBack').hidden = name === 'home';
  document.body.dataset.screen = name;
  /* ガイドを離れたら題名まわりの縮みを戻す */
  document.body.style.setProperty('--gh', '0');
  document.body.classList.remove('guide-head-gone');
  document.body.classList.toggle('pc-split', pcSplitActive());
  if (name !== 'guide') document.body.classList.remove('guide-full');
  syncFullscreenBtn();
  if (name === 'home') {
    $('#topTitle').textContent = '金型メモリー';
    const homeCount = homeManuals().filter((m) => !isProtectedBasicManual(m)).length;
    $('#topSub').textContent = homeCount ? `${homeCount}件のメモリー` : '';
  }
  window.scrollTo(0, 0);
  /* 分割表示でメモリーを切り替えた時は右の先頭から。左の一覧の位置は保つ */
  if (name === 'guide' && pcSplitActive()) $('#screenGuide').scrollTop = 0;
}
function goHome(force, pcSelectId, pcNoSelect) {
  /* 一覧のカードから開いたガイドは、閉じたら一覧に戻る */
  if (listGuideReturn) { returnToListFromGuide(); return; }
  /* QRから開いたタブでは、閉じてもホームを出さない。
   * force は編集パスワードで確認できた作った人だけが使う */
  if (!force && qrSessionActive()) { showQrEnded(); return; }
  clearTimeout(viewLockTimer);
  viewLockTimer = null;
  clearResume();
  if (state.qrView) endQrView();
  state.qrEnded = false;
  state.editingId = null;
  state.guideId = null;
  showScreen('home');
  renderHome();
  syncEditLock();
  /* パソコンでは右にメモリーを出したままにする。pcNoSelect は
   * ブラウザの戻る等で「一覧だけ」にしたい時だけ使う */
  if (!pcNoSelect) pcAutoSelect(pcSelectId);
}

/* 製品名が無ければ成形条件名を題名として出す */
function displayTitle(m) {
  return String((m && m.title) || '').trim() || String((m && m.moldingCondition) || '').trim();
}
function manualById(id) {
  return state.manuals.find((m) => m.id === id) || null;
}
/* QRから開いたメモリーは一覧に出さない */
function visibleManuals() {
  return state.manuals.filter((m) => !m.qrView && !m.qrEdit && !m.listGuideTemp);
}
/* QRの部屋のメモリーかどうか。空QRとして発行されたもの・QRから登録したもの・
 * 一覧から編集したQRメモリーはホームに出さず、一覧で見る・編集する。
 * 印が付く前に一覧編集でホームへ出てしまった分は、発行記録の題名が
 * 空（空QRとして発行された）ことで見分けて、開き直しても出さない */
function isQrOriginManual(m) {
  if (!m) return false;
  if (m.qrOrigin || m.emptyQr) return true;
  if (String(m.id || '').startsWith('list-edit-')) return true;
  if (String(m.id || '').startsWith('list-guide-')) return true;
  const reg = (typeof serverQrRegistry === 'function')
    ? serverQrRegistry().find((x) => x && x.manualId === m.id) : null;
  return !!(reg && !String(reg.title || '').trim());
}
/* ホームに出すのはホームで作ったメモリーだけ */
function homeManuals() {
  return visibleManuals().filter((m) => !isQrOriginManual(m));
}
function editManual() {
  return manualById(state.editingId);
}

/* QRコード化可能カウント：編集画面に見えている文字と、仕様
 * （クランプ方法/幅、中子、ホットランナー温度、バルブゲートヶ所/秒数、
 * 金型温度）を数える。仕様はQRの中に入る仕様文字列（qrSpecLines）と
 * 共通で、見出し（クランプ:・仕様:・温度:）は数えない。
 * 見本をコピーした時の安全文・確認チェックなど、編集画面に出ていない文字は
 * QRにも入れないので数えない。 */
/* QR発行は仕様を含めて1000文字まで。
 * QRの中の約100文字要約の目標容量は、中央ロゴを守るため誤り訂正H固定で、
 * 版20（最大97マス）相当に統一する。容量計算・要約作成・ゲージ・
 * サーバー方式・通常QR・描画はすべてこの目標を使い、Qへは落とさない。
 * 入り切らない時は生成失敗として分かる表示にする。 */
const QR_CHAR_LIMIT = 1000;
const QR_TARGET_VERSION = 20;
const QR_TARGET_LEVEL = 'H';
const QR_TARGET_MAX_MODULES = 97; /* 版20 = 21 + 4 * 19 */
function qrTargetBits() {
  return (typeof katagaeQR === 'function' && katagaeQR.capacityBits)
    ? katagaeQR.capacityBits(QR_TARGET_VERSION, QR_TARGET_LEVEL)
    : 3080; /* 版20・Hの容量（ビット） */
}
function qrCharCount(m) {
  if (!m) return 0;
  const parts = [m.title, m.moldingCondition, m.takeoutCondition, m.failures,
      ...qrSpecLines(m).map((x) => x.value)];
  (m.steps || []).forEach((s) => {
    parts.push(s.title, s.other, s.warn);
    descItemsOf(s).forEach((x) => parts.push(x.text));
  });
  return parts.reduce((sum, x) => sum + Array.from(String(x || '').trim()).length, 0);
}
/* 1000文字を超えた通常メモリーはQR作成自体を止める。例外は基本の型替え本体と
 * サンプル本体だけ。基本のコピー・読み込み分は通常メモリーとして止める。 */
function qrLimitExempt(m) {
  if (!m) return false;
  try { if (isProtectedBasicManual(m)) return true; } catch (e) { /* noop */ }
  return !!(m.sample && m.id === 'sample-katagae-v1');
}
function qrCharLimitExceeded(m) {
  if (!m || qrCharCount(m) <= QR_CHAR_LIMIT) return false;
  return !qrLimitExempt(m);
}
function qrTextBytes(m) {
  try {
    const url = plainQrUrlOf(m);
    if (typeof katagaeQR === 'function' && katagaeQR.bitLength) return Math.ceil(katagaeQR.bitLength(url, QR_TARGET_LEVEL) / 8);
    return qrByteLength(url);
  } catch (e) { return 0; }
}
/* 発行判定に使うQRの行き先の形。既存QR（削除トークンを持つ登録）がある時は
 * その番号・鍵の長さで、新規発行の時は同じ長さの仮の番号・鍵で判定する */
function qrIssueOpts(m) {
  const prev = (typeof lastServerQrEntry === 'function') ? lastServerQrEntry(m && m.id) : null;
  const hasExisting = !!(prev && typeof serverDeleteTokens === 'function' && serverDeleteTokens()[prev.id]);
  const base = (typeof photoServerBase === 'function') ? photoServerBase() : '';
  const usePathRef = !base || base === PHOTO_SERVER_DEFAULT;
  const id = hasExisting ? prev.id : 'a'.repeat(22);
  const key = hasExisting ? prev.key : 'b'.repeat(22);
  const opts = usePathRef
    ? { serverRef: { id, key } }
    : { serverLine: serverQrLine(base, id, key) };
  return { opts, hasExisting, prev: hasExisting ? prev : null };
}
/* 要約の最小限（製品名の先頭・クランプ幅・金型温度・中子/バルブゲート/
 * ホットランナーの有無とヶ所数）が目標容量に入るか。
 * qrHeadManual はこの最小限から、入る分だけ安全・注意点などを足すため、
 * 最小限が入れば要約全体も入る。ゲージと発行時で同じ判定を使う。 */
function qrSummaryMinimalFits(m, opts) {
  try {
    const head = cloneManualForQr(m);
    head.moldingCondition = '';
    head.takeoutCondition = '';
    head.failures = '';
    head.safety = '';
    const chars = Array.from(String(head.title || ''));
    head.title = chars.slice(0, 12).join('') + (chars.length ? '…' : '');
    if (head.specs && !head.toolsOnly) {
      head.specs.coreCount = null; /* 入らない時は中子数から落とす決まり */
      if (head.specs.hot) {
        head.specs.hotOmitted = (head.specs.hotTemps || []).some((t) => posNum(t));
        head.specs.hotTemps = Array(10).fill(null);
      }
      if (head.specs.valve) {
        head.specs.valveOmitted = valveItemsOf(head.specs).some((it) => it.open || it.close);
        head.specs.valveItems = Array.from({ length: 10 }, () => ({ open: null, close: null }));
        head.specs.valveOpenSec = null;
        head.specs.valveCloseSec = null;
      }
    }
    head.steps = (m.steps || []).length
      ? [normalizeStep({})] : [];
    return qrBitsOf(plainQrUrlOf(head, null, opts || {})) <= qrTargetBits();
  } catch (e) { return false; }
}
let qrIssueCache = { key: '', value: null };
/* QR発行可否の共通判定：仕様を含めて1000文字以内か＋要約が目標容量
 * （H・版20）に入るか。要約で省略がある（全文が入らない）だけでは
 * 発行可能のまま案内を出す。既存QRがある時は、1000文字を超えても
 * 既存QRの更新（全文同期）は止めず、新規発行だけを止める。 */
function qrIssueCheck(m) {
  if (!m) return { count: 0, exempt: false, overLimit: false, summaryFits: false, overflow: false, hasExisting: false, canIssue: false };
  const count = qrCharCount(m);
  const exempt = qrLimitExempt(m);
  const overLimit = count > QR_CHAR_LIMIT && !exempt;
  const { opts, hasExisting } = qrIssueOpts(m);
  let fullUrl = '';
  try { fullUrl = plainQrUrlOf(m, null, opts); } catch (e) { fullUrl = ''; }
  const cacheKey = count + '|' + (exempt ? 1 : 0) + '|' + (hasExisting ? 1 : 0) + '|' + fullUrl;
  if (qrIssueCache.key === cacheKey && qrIssueCache.value) return qrIssueCache.value;
  const overflow = !fullUrl || qrBitsOf(fullUrl) > qrTargetBits();
  const summaryFits = !overflow || qrSummaryMinimalFits(m, opts);
  const value = {
    count, exempt, overLimit, summaryFits, overflow, hasExisting,
    canIssue: summaryFits && (!overLimit || hasExisting)
  };
  qrIssueCache = { key: cacheKey, value };
  return value;
}
/* この端末で写真をどれだけ小さくできるか（起動時に実測して決める）。
 * webp: Android等 / jpeg-own: iPhone等（自前のJPEG化でヘッダなしで入れる）。
 * ブラウザのJPEGが標準の表でなくても、自前で作るので写真5枚入る。 */
let qrPhotoMode = 'unknown';
function qrPhotoClaimText() {
  return '写真はQRを読むと表示されます。';
}
function renderQrGauge() {
  const gauge = $('#qrGauge');
  const fill = $('#qrGaugeFill');
  const count = $('#qrCount');
  const warn = $('#qrGaugeWarn');
  const bar = $('#qrGaugeBar');
  const label = $('#qrGaugeLabel');
  const m = editManual();
  if (!gauge || !fill || !count || !warn || !bar || !m) return;
  if (label) {
    label.textContent = '文字数';
  }
  const check = qrIssueCheck(m);
  const n = check.count;
  const over = !check.canIssue;
  count.textContent = `${n} / ${QR_CHAR_LIMIT}`;
  const qrOk = $('#qrOk');
  if (qrOk) {
    qrOk.textContent = over ? 'QRコード発行できません'
      : (check.overLimit && check.hasExisting) ? 'QRコード発行可能（既存QRの更新）'
      : (check.exempt && n > QR_CHAR_LIMIT) ? 'QRコード発行可能（基本・見本の例外）' : 'QRコード発行可能';
    qrOk.classList.toggle('ng', over);
  }
  /* ゲージの長さは文字数（n / 1000）だけに合わせる */
  fill.style.width = `${Math.min(100, (n / QR_CHAR_LIMIT) * 100)}%`;
  gauge.classList.toggle('over', over);
  const info = !over && (check.overflow || (check.exempt && n > QR_CHAR_LIMIT)
    || (check.overLimit && check.hasExisting));
  /* 普段は「QRコード発行可能」を出さない（目立ちすぎるため）。問題がある時だけ出す */
  if (qrOk) qrOk.hidden = !(over || info);
  gauge.classList.toggle('info', info);
  warn.hidden = !(over || info);
  if (over) warn.textContent = check.overLimit
    ? '※仕様を含めて1000文字を超えているため、QRコードは発行できません。1000文字以内に短くしてください。'
    : '※要約もQRに入りきらないため、QRコードは発行できません。名前や仕様を短くしてください。';
  else if (info) warn.textContent = (check.overLimit && check.hasExisting)
    ? '※仕様を含めて1000文字を超えています。新しいQRコードは発行できませんが、既存のQRコードは更新できます。'
    : (check.exempt && n > QR_CHAR_LIMIT)
      ? '※基本・見本は仕様を含めて1000文字を超えてもQRを作れる例外です。QRの中は要約になり、全文はネットで表示されます。'
      : '※QRの中は約100文字の要約になります。全文と写真はネットがある時に表示されます。';
  bar.setAttribute('aria-valuemax', String(QR_CHAR_LIMIT));
  bar.setAttribute('aria-valuenow', String(Math.min(n, QR_CHAR_LIMIT)));
}
function findStep(id) {
  const m = editManual();
  if (!m) return null;
  return m.steps.find((s) => s.id === id) || null;
}
function touch(m) {
  if (!m) return;
  m.updated = nowISO();
  /* 基本の型替えを編集したら印を付ける（QRで未編集の基本の型替えを開く扱いにしない） */
  try { if (isBasicManual(m)) m.basicEdited = true; } catch (e) { /* noop */ }
}

/* =========================================================================
   ホーム（一覧）
   ========================================================================= */
/* 検索のゆれ吸収：全角英字・半角カナ（NFKC）、ひらがな→カタカナ、
 * 長音「ー」の有無（サーバー／サーバ）を同じものとして扱う */
function searchNorm(text) {
  return String(text || '').normalize('NFKC').toLowerCase()
    .replace(/(\d)\s*(?:か所|ケ所|箇所|ヶ所)/g, '$1ヶ所')
    .replace(/閉じる|閉める|閉じ/g, '閉')
    .replace(/開く|開ける|開き|開け/g, '開')
    .replace(/[\u3041-\u3096]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 0x60))
    /* 小さいかな→大きいかな、ヂ→ジ、ヅ→ズ（濁点は消さない） */
    .replace(/[ァィゥェォッャュョヮヵヶヂヅ]/g, (c) => ({
      'ァ': 'ア', 'ィ': 'イ', 'ゥ': 'ウ', 'ェ': 'エ', 'ォ': 'オ', 'ッ': 'ツ',
      'ャ': 'ヤ', 'ュ': 'ユ', 'ョ': 'ヨ', 'ヮ': 'ワ', 'ヵ': 'カ', 'ヶ': 'ケ',
      'ヂ': 'ジ', 'ヅ': 'ズ'
    }[c]))
    .replace(/ー/g, '');
}
function haystackParts(m) {
  const parts = [m.title, m.moldingCondition, m.takeoutCondition, m.target, m.safety, m.failures, m.updatedBy, m.approver, ...(m.tags || [])];
  if (m.toolsOnly) parts.push('置き場', '道具', '部品');
  if (isBasicManual(m)) parts.push('基本の型替え', '成形機 A B', '取り出し機 スター ユーシン', '温調機 チラー 冷却');
  if (m.sample) parts.push('見本', 'サンプル');
  if (m.example) parts.push('作例', '書き方');
  if (m.specs) {
    const cm = clampMode(m);
    if (cm) parts.push(cm.label, cm.short, cm.note);
    ['core', 'valve', 'hot'].forEach((k) => { if (m.specs[k]) parts.push(SPEC_LABEL[k]); });
    if (m.specs.valve) parts.push('バルブゲート 開く 閉じる 開ける 閉める');
    parts.push(moldTempText(m));
    parts.push(dryingText(m));
    /* バルブゲートの秒数・ホットランナーの温度・中子の数も検索できるように */
    specDetailLines(m).forEach((d) => {
      parts.push(d.name, d.value, d.value.replace(/\s/g, ''));
    });
  }
  (m.steps || []).forEach((s) => {
    parts.push(s.title, s.desc, s.other, s.warn, s.standard, s.tag);
    (s.hazards || []).forEach((h) => parts.push(h));
    (s.checks || []).forEach((c) => parts.push(c.label));
  });
  (m.quality || []).forEach((q) => parts.push(q.title, q.criteria, qualityType(q.type).label));
  return parts;
}
/* 漢字の主要語は、かなでも探せるようにする（きほん→基本の型替え等）。
 * 本文中の辞書語を読みに置換した版も検索対象にする。複合語だけを入れ、
 * 1字漢字は入れない。表記ゆれ吸収は searchNorm 側でそのまま効く */
const KANA_READINGS = [
  ['基本の型替え', 'きほんのかたがえ'], ['基本', 'きほん'], ['型替え', 'かたがえ'],
  ['見本', 'みほん'], ['置き場', 'おきば'], ['道具', 'どうぐ'], ['部品', 'ぶひん'],
  ['金型', 'かながた'], ['成形機', 'せいけいき'], ['成形', 'せいけい'],
  ['冷却水', 'れいきゃくすい'], ['冷却', 'れいきゃく'], ['温度', 'おんど'],
  ['安全', 'あんぜん'], ['確認', 'かくにん'], ['取り出し', 'とりだし'], ['取出し', 'とりだし'],
  ['中子', 'なかご'], ['品質', 'ひんしつ'], ['不良', 'ふりょう'], ['手順', 'てじゅん'],
  ['写真', 'しゃしん'], ['工具', 'こうぐ'], ['機械', 'きかい'], ['温調', 'おんちょう'],
  ['電源', 'でんげん'], ['配管', 'はいかん'], ['配線', 'はいせん'], ['初品', 'しょひん'],
  ['承認', 'しょうにん'], ['生産', 'せいさん'], ['材料', 'ざいりょう'], ['原料', 'げんりょう'],
  ['乾燥', 'かんそう'], ['圧力', 'あつりょく'], ['油圧', 'ゆあつ'],
  ['非常停止', 'ひじょうていし'], ['保護具', 'ほごぐ'], ['手袋', 'てぶくろ'],
  ['締める', 'しめる'], ['緩める', 'ゆるめる'],
  ['吊る', 'つる'], ['漏れ', 'もれ'], ['異物', 'いぶつ'], ['火傷', 'やけど'],
  ['製品', 'せいひん'], ['条件', 'じょうけん'], ['設定', 'せってい'], ['表示', 'ひょうじ'],
  ['編集', 'へんしゅう'], ['削除', 'さくじょ'], ['保存', 'ほぞん'],
  ['六角', 'ろっかく'], ['測定器', 'そくていき'], ['工具棚', 'こうぐだな'],
  ['引き出し', 'ひきだし'], ['引出し', 'ひきだし'],
  ['上段', 'じょうだん'], ['中段', 'ちゅうだん'], ['下段', 'げだん'],
  ['置き場所', 'おきばしょ'], ['保管', 'ほかん'], ['倉庫', 'そうこ'],
  ['空箱', 'からばこ'], ['在庫', 'ざいこ'], ['予備', 'よび'],
  ['型締力', 'かたじめりょく'], ['型締', 'かたじめ'], ['射出', 'しゃしゅつ'],
  ['保圧', 'ほあつ'], ['計量', 'けいりょう'], ['背圧', 'はいあつ'],
  ['樹脂', 'じゅし'], ['粉砕', 'ふんさい'], ['白化', 'はっか'],
  ['突き出し', 'つきだし'], ['突出', 'つきだし'], ['離型', 'りけい'],
  ['継手', 'つぎて'], ['空圧', 'くうあつ'], ['吊り具', 'つりぐ'],
  ['玉掛け', 'たまかけ'], ['寸法', 'すんぽう'], ['厚み', 'あつみ'],
  ['重量', 'じゅうりょう'], ['検査', 'けんさ'], ['基準', 'きじゅん'],
  ['限度', 'げんど'], ['量産', 'りょうさん'], ['試作', 'しさく'],
  ['段取り', 'だんどり'], ['取り付け', 'とりつけ'], ['取付け', 'とりつけ'],
  ['取り外し', 'とりはずし'], ['取外し', 'とりはずし'],
  ['締め付け', 'しめつけ'], ['増し締め', 'ましじめ'], ['清掃', 'せいそう'],
  ['点検', 'てんけん'], ['交換', 'こうかん'], ['補充', 'ほじゅう'],
  ['閉める', 'しめる'], ['開ける', 'あける']
];
/* 長い語を優先して1パスで置換する（型締力→かたじめりょく、型締→かたじめ） */
const KANA_READING_MAP = new Map(KANA_READINGS);
const KANA_READING_RE = new RegExp(
  [...KANA_READING_MAP.keys()].sort((a, b) => b.length - a.length)
    .map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|'), 'g');
const haystackCache = new WeakMap();
function haystack(m) {
  const base = haystackParts(m).join(' ');
  const cached = (m && typeof m === 'object') ? haystackCache.get(m) : null;
  if (cached && cached.base === base) return cached.value;
  /* 読みを末尾に足すのではなく、本文中の辞書語を読みに置換した版も
   * 検索対象にする（「工具棚の上段」→「こうぐだなのじょうだん」でも当たる） */
  const readingVersion = base.replace(KANA_READING_RE, (w) => KANA_READING_MAP.get(w) || w);
  const value = searchNorm(base + ' ' + readingVersion);
  if (m && typeof m === 'object') haystackCache.set(m, { base, value });
  return value;
}

function renderHome() {
  const listEl = $('#manualList');
  const builtinEl = $('#builtinList');
  syncEditLock();
  const q = state.search.trim();
  /* 複数語はAND検索（全部の語が入っているメモリーだけ出す） */
  const qTerms = searchNorm(q).split(/\s+/).filter(Boolean);
  /* 「ー」だけの検索は、長音を消す正規化で空になって全件出さない。元の文字で探す */
  const matches = (m) => {
    if (q && !qTerms.length) return haystackParts(m).join(' ').includes(q);
    const h = haystack(m);
    return qTerms.every((t) => h.includes(t));
  };
  /* 基本の型替えは一旦なし：ホームのカードと件数に出さない（データは端末内に残す） */
  const visible = homeManuals().filter((m) => !isProtectedBasicManual(m));
  /* 旧版の消せないメモリーは出さない */
  const builtin = visible.find((m) => m.builtin) || null;
  const all = visible.filter((m) => !m.builtin).slice().sort((a, b) => {
    const ao = Number.isFinite(a.sortOrder) ? a.sortOrder : null;
    const bo = Number.isFinite(b.sortOrder) ? b.sortOrder : null;
    if (ao !== null && bo !== null && ao !== bo) return ao - bo;
    if (ao === null && bo !== null) return -1;
    if (ao !== null && bo === null) return 1;
    return String(b.updated).localeCompare(String(a.updated));
  });
  const builtinItems = builtin && (!q || matches(builtin)) ? [builtin] : [];
  const items = q ? all.filter(matches) : all;
  const shownCount = builtinItems.length + items.length;

  // ヘッダーの件数：検索中は「検索結果 X件 / 全Y件」で実際の件数に合わせる
  // （パソコン分割表示ではメモリー表示中も左で検索できるので、その時も出す）
  if (state.screen === 'home' || pcSplitActive()) {
    const realCount = visible.filter((m) => !m.example).length;
    const exampleCount = visible.length - realCount;
    $('#topSub').textContent = q
      ? `検索結果 ${shownCount}件 / 全${visible.length}件`
      : (realCount ? `${realCount}件のメモリー${exampleCount ? `・作例${exampleCount}件` : ''}`
        : (exampleCount ? `作例${exampleCount}件` : ''));
  }

  builtinEl.innerHTML = '';
  builtinItems.forEach((m) => builtinEl.appendChild(manualCard(m, q)));
  listEl.innerHTML = '';
  $('#btnSearchClear').hidden = !q;

  if (!shownCount) {
    $('#emptyHome').hidden = false;
    const t = $('#emptyHome');
    if (visible.length === 0) {
      t.innerHTML = `<p class="empty-title">まだメモリーがありません</p>
        <p class="empty-text">新規メモリー追加から登録できます。</p>`;
    } else {
      t.innerHTML = `<p class="empty-title">見つかりませんでした</p>
        <p class="empty-text">「${esc(state.search)}」に一致するメモリーはありません。</p>`;
    }
  } else {
    $('#emptyHome').hidden = true;
    let exampleHeadingShown = false;
    items.forEach((m) => {
      if (m.example && !exampleHeadingShown) {
        exampleHeadingShown = true;
        const h = document.createElement('p');
        h.className = 'example-heading';
        h.textContent = '作例（書き方の見本・読み取り専用）';
        listEl.appendChild(h);
      }
      listEl.appendChild(manualCard(m, q));
    });
    hydrateImages(builtinEl);
    hydrateImages(listEl);
  }
}

function manualCard(m, q) {
  const card = document.createElement('article');
  card.className = 'card' + (state.guideId === m.id ? ' is-selected' : '');
  if (state.guideId === m.id) card.setAttribute('aria-current', 'true');
  card.dataset.id = m.id;
  card.innerHTML = `
    <button class="card-main" type="button" data-act="guide">
      <span class="card-body">
        <span class="card-title">${esc(displayTitle(m)) || (m.emptyQr ? '空のQR（まだ中身なし）' : '（無題のメモリー）')}</span>
        ${m.example ? '<span class="example-badge">作例・読み取り専用</span>' : ''}
        ${cardChipsHTML(m)}
      </span>
    </button>
    ${m.example ? '' : '<button class="card-menu" type="button" data-act="menu" aria-label="このメモリーのメニュー">⋯</button>'}
    <div class="card-actions">
      <button type="button" class="mini-btn go" data-act="guide">見る</button>
      ${m.example ? '<span class="mini-btn example-note">作例</span>' : m.builtin ? '<button type="button" class="mini-btn edit" data-act="copy">コピー</button>' : '<button type="button" class="mini-btn edit" data-act="edit">編集</button>'}
    </div>`;
  return card;
}

/* カード右上の「⋯」：編集・コピー・削除をまとめる（編集ロック中はグレーで不可） */
function openCardMenu(id) {
  const m = manualById(id);
  if (!m) return;
  if (m.example) { openGuide(id); return; }
  const locked = editLockOn() || !!m.qrView;
  const box = $('#sheetItems');
  box.innerHTML = '';
  box.appendChild(sheetItem('見る', () => openGuide(id)));
  if (!m.qrView && !state.qrView) box.appendChild(sheetItem(qrMenuLabel(id), () => openQr(id)));
  if (locked) box.appendChild(sheetLockNote());
  if (!m.builtin) box.appendChild(sheetItem('編集', () => openEditor(id), false, locked));
  box.appendChild(sheetItem((m.sample || m.builtin) ? 'コピーして編集' : '複製', () => duplicateManual(id, !!(m.sample || m.builtin)), false, locked));
  if (!m.builtin) box.appendChild(sheetItem(commonPwLocal() ? '共通パスワードを変更' : '共通パスワードを設定', () => setCommonPassword(), false, locked));
  if (!m.builtin && !isProtectedBasicManual(m)) box.appendChild(sheetItem('削除', () => deleteManual(id), true, locked));
  box.appendChild(sheetItem('不具合を報告', openBugReport));
  showSheetModal();
}

/* =========================================================================
   編集モード
   ========================================================================= */

/* シンプル編集：ポイントはデフォルト1つ、追加ボタンで増やす。保存時に未入力のポイントを消す */
function isEmptyStep(s) {
  if (!s) return true;
  const checks = (s.checks || []).some((c) => String((c && c.label) || '').trim());
  const power = s.power && Object.keys(s.power).length;
  return !String(s.title || '').trim() && !String(s.desc || '').trim() && !String(s.other || '').trim() &&
    !String(s.warn || '').trim() && !stepPhotos(s).length && !checks && !power &&
    !(s.hazards || []).length && !String(s.standard || '').trim() && !s.first;
}
/* 仕様の項目だけでも中身として数える（v384）。
 * クランプ方法・金型温度・中子・ホットランナー・バルブゲート・
 * 成形条件・取り出し条件のどれか1つでも入っていれば登録できる */
function hasSpecContent(m) {
  if (!m) return false;
  if (String(m.moldingCondition || '').trim() || String(m.takeoutCondition || '').trim()) return true;
  const sp = m.specs || {};
  if (sp.clamp === 'auto' || sp.clamp === 'hand' || sp.clamp === 'both') return true;
  if (moldTempText(m)) return true;
  if (dryingText(m)) return true;
  if (sp.core || sp.hot || sp.valve) return true;
  return false;
}
/* 中身があるか。名前・タグだけでは中身とは数えない。
 * 写真だけ・文字だけ・仕様の項目だけでも登録できる（名前なし写真だけも可） */
function hasManualContent(m) {
  if (!m) return false;
  if (String(m.failures || '').trim()) return true;
  if ((m.quality || []).length) return true;
  if (hasSpecContent(m)) return true;
  return (m.steps || []).some((st) => !isEmptyStep(st));
}
/* 何も書かれていないメモリーか（製品名・条件・ポイント・写真が全部空） */
function isEmptyManual(m) {
  if (!m || m.builtin || m.sample) return false;
  if (String(m.title || '').trim() || String(m.moldingCondition || '').trim() ||
      String(m.takeoutCondition || '').trim() || String(m.target || '').trim() ||
      String(m.safety || '').trim() || String(m.failures || '').trim()) return false;
  if ((m.quality || []).length) return false;
  if (hasSpecContent(m)) return false;
  return !(m.steps || []).some((st) => !isEmptyStep(st));
}
function ensureOneStep(m) {
  if (!m.steps.length) m.steps.push(normalizeStep({}));
}
function pruneEmptySteps(m) {
  m.steps = m.steps.filter((s) => !isEmptyStep(s));
}
/* ホットランナー温度を何番まで出すか（温度が入っている番は必ず出す） */
function hotShowCount(sp) {
  sp = sp || {};
  let n = Math.min(10, Math.max(1, parseInt(sp.hotShow, 10) || 1));
  (sp.hotTemps || []).forEach((t, i) => { if (posNum(t)) n = Math.max(n, i + 1); });
  return Math.min(10, n);
}
/* v152: カスタムは別の行を増やさず、選択枠の中でそのまま入力する。
 * 右端の小さい▾で選択に戻れる */
function customWrap(el, cu) {
  if (!el || !cu) return null;
  if (el.parentElement && el.parentElement.classList.contains('custom-wrap')) return el.parentElement;
  const wrap = document.createElement('span');
  wrap.className = 'custom-wrap';
  el.parentNode.insertBefore(wrap, el);
  wrap.appendChild(el);
  wrap.appendChild(cu);
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'custom-back';
  b.textContent = '▾';
  b.title = '選択に戻る';
  b.setAttribute('aria-label', '選択に戻る');
  b.hidden = true;
  b.addEventListener('pointerdown', (e) => e.preventDefault());
  b.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    /* 選択に戻る前に、表示を保存値へ同期する（丸めた時だけトースト） */
    if (cu) cu.dispatchEvent(new Event('blur'));
    showCustomInput(el, cu, false);
  });
  wrap.appendChild(b);
  return wrap;
}
function showCustomInput(el, cu, on) {
  if (!el) return;
  customWrap(el, cu);
  el.hidden = !!on;
  if (cu) cu.hidden = !on;
  const b = el.parentElement ? el.parentElement.querySelector('.custom-back') : null;
  if (b) b.hidden = !on;
  if (!on && cu) clearCustomLimitNote(cu);
}
/* カスタム入力：入力中に丸め（上限超え・中子の整数化）が起きる場合は
 * 赤枠＋「最大○まで。今は○で保存されます」を出し、離れたら表示を
 * 保存値に同期して、丸めた時だけトーストする。0・空は空欄（未設定）に
 * 同期するが、入力中は欄を勝手に消さない */
function customLimitNoteEl(cu) {
  let note = cu._limitNote || null;
  if (!note) {
    note = document.createElement('span');
    note.className = 'custom-limit-note';
    note.setAttribute('aria-live', 'polite');
    note.hidden = true;
    cu._limitNote = note;
  }
  if (cu.parentElement && note.parentElement !== cu.parentElement) {
    cu.parentElement.insertBefore(note, cu.nextSibling);
  }
  return note;
}
function clearCustomLimitNote(cu) {
  if (!cu) return;
  cu.classList.remove('custom-over');
  cu.removeAttribute('aria-invalid');
  if (cu._limitNote) cu._limitNote.hidden = true;
  const wrap = cu.parentElement;
  if (wrap && wrap.classList.contains('custom-wrap')) wrap.classList.remove('has-limit-note');
}
function syncCustomLimitNote(cu, kind) {
  const lim = SPEC_LIMITS[kind];
  const rawText = String(cu.value == null ? '' : cu.value).trim();
  const raw = Number(rawText);
  const saved = specLimitVal(kind, cu.value);
  const rounded = rawText !== '' && Number.isFinite(raw) && raw > 0 && saved !== raw;
  if (!rounded) { clearCustomLimitNote(cu); return { raw, saved, rounded }; }
  const note = customLimitNoteEl(cu);
  note.textContent = `最大${lim.max}${lim.unit}まで。今は${saved === null ? '未設定' : saved + lim.unit}で保存されます`;
  note.hidden = false;
  cu.classList.add('custom-over');
  cu.setAttribute('aria-invalid', 'true');
  const wrap = cu.parentElement;
  if (wrap && wrap.classList.contains('custom-wrap')) wrap.classList.add('has-limit-note');
  return { raw, saved, rounded };
}
function bindCustomLimit(cu, kind) {
  if (!cu || cu.dataset.limitBound) return;
  const lim = SPEC_LIMITS[kind];
  if (!lim) return;
  cu.dataset.limitBound = kind;
  cu.min = '0';
  cu.max = String(lim.max);
  cu.step = String(lim.step);
  cu.addEventListener('input', () => syncCustomLimitNote(cu, kind));
  cu.addEventListener('blur', () => {
    const { raw, saved, rounded } = syncCustomLimitNote(cu, kind);
    cu.value = saved === null ? '' : String(saved);
    clearCustomLimitNote(cu);
    if (rounded) {
      toast(raw > lim.max
        ? `最大${lim.max}${lim.unit}までなので、${saved === null ? '未設定' : saved + lim.unit}で保存しました`
        : `${saved === null ? '未設定' : saved + lim.unit}で保存しました`);
    }
  });
}
function renderEditClamp() {
  const m = editManual();
  if (!m) return;
  const key = clampKey(m.specs);
  $$('input[name="editClampMode"]').forEach((r) => { r.checked = r.value === key || key === 'both'; });
  const w = $('#editClampWidth');
  if (w) {
    const width = m.specs && m.specs.clampWidth ? String(m.specs.clampWidth) : '';
    /* 旧データの25〜150・5mm単位以外の値も、勝手に消さず表示する */
    let legacy = w.querySelector('option[data-legacy-clamp-width]');
    if (width && !w.querySelector(`option[value="${CSS.escape(String(width))}"]`)) {
      if (!legacy) {
        legacy = document.createElement('option');
        legacy.dataset.legacyClampWidth = '1';
        w.appendChild(legacy);
      }
      legacy.value = width;
      legacy.textContent = width + 'mm（今の値）';
    } else if (legacy) {
      legacy.remove();
    }
    w.value = width;
  }
  const wrap = $('#editClampWidthWrap');
  if (wrap) wrap.hidden = key !== 'auto' && key !== 'both';
  const sp = m.specs || {};
  const setSpec = (id, on) => { const el = $(id); if (el) el.checked = !!on; };
  setSpec('#editSpecCore', sp.core);
  setSpec('#editSpecHot', sp.hot);
  setSpec('#editSpecValve', sp.valve);
  const show = (id, on) => { const el = $(id); if (el) el.hidden = !on; };
  show('#editSpecCoreDetail', sp.core);
  show('#editSpecHotDetail', sp.hot);
  show('#editSpecValveDetail', sp.valve);
  const setNum = (id, v, kind) => {
    const el = $(id); const cu = $(id + 'Custom');
    if (!el) return;
    const n = kind ? specLimitVal(kind, v) : posNum(v);
    /* 入力中は触らない（「6.」「06」や、注記付きの上限超え表示を壊さない） */
    if (cu && document.activeElement === cu && !cu.hidden) {
      el.value = 'custom'; showCustomInput(el, cu, true); return;
    }
    if (!n) {
      if (el.value === 'custom' && cu) {
        /* カスタムで0・空にした時は、空欄（未設定）のまま入力欄を残す */
        showCustomInput(el, cu, true);
        if (cu.value !== '' && specLimitVal(kind, cu.value) === null) cu.value = '';
        clearCustomLimitNote(cu);
      } else { el.value = ''; showCustomInput(el, cu, false); }
      return;
    }
    if (el.value !== 'custom' && el.querySelector(`option[value="${CSS.escape(String(n))}"]`)) {
      el.value = String(n); showCustomInput(el, cu, false);
    } else {
      el.value = 'custom';
      /* 数値として同じなら触らない（入力途中の表記を壊さない） */
      if (cu && Number(cu.value) !== n) cu.value = n;
      showCustomInput(el, cu, true);
    }
  };
  setNum('#editCoreCount', sp.coreCount, 'core');
  for (let i = 1; i <= 10; i++) setNum('#editHotTemp' + CSS.escape(String(i)), (sp.hotTemps || [])[i - 1], 'hot');
  /* ホットランナーはデフォルト1番だけ。「追加」で増やし、「消す」で最後の番を消す */
  const hotShow = hotShowCount(sp);
  document.body.dataset.hotShow = String(hotShow);
  for (let i = 1; i <= 10; i++) {
    const sel = $('#editHotTemp' + CSS.escape(String(i)));
    const lab = sel ? sel.closest('label') : null;
    if (lab) lab.hidden = i > hotShow;
  }
  const addBtn = $('#btnAddHotTemp');
  if (addBtn) addBtn.hidden = hotShow >= 10;
  const delBtn = $('#btnDelHotTemp');
  if (delBtn) delBtn.disabled = hotShow <= 1;
  /* バルブゲートは1番だけが初期表示。「追加」で増やし、「消す」で最後の番号を消す */
  const valveShow = valveShowCount(sp);
  const valveItems = valveItemsOf(sp);
  for (let i = 1; i <= 10; i++) {
    setNum('#editValveOpen' + CSS.escape(String(i)), valveItems[i - 1].open, 'valve');
    setNum('#editValveClose' + CSS.escape(String(i)), valveItems[i - 1].close, 'valve');
    const row = $('#valveRow' + CSS.escape(String(i)));
    if (row) row.hidden = i > valveShow;
  }
  const addValveBtn = $('#btnAddValve');
  if (addValveBtn) addValveBtn.hidden = valveShow >= 10;
  const delValveBtn = $('#btnDelValve');
  if (delValveBtn) delValveBtn.disabled = valveShow <= 1;
  renderEditMoldTemp(sp);
  /* 金型温度の種類（チラー／温調機は両方選択もできる） */
  const kind = sp.moldTempKind;
  $$('input[name="editMoldTempKind"]').forEach((r) => {
    r.checked = kind === 'both' || r.value === kind;
  });
  /* 乾燥（あり／なし。未設定はどちらも選ばれていない） */
  $$('input[name="editDrying"]').forEach((r) => { r.checked = r.value === sp.drying; });
  show('#editDryingDetail', sp.drying === 'yes');
  setNum('#editDryingTemp', sp.drying === 'yes' ? sp.dryingTemp : null, 'drying');
}
function renderEditMoldTemp(sp) {
  sp = sp || {};
  const mode = sp.moldTempMode === 'split' ? 'split' : 'both';
  const sel = $('#editMoldTemp');
  if (sel) {
    if (mode === 'split') {
      sel.value = 'custom';
    } else {
      const both = moldTempVal(sp.moldTempBoth);
      const width = both ? String(both) : '';
      /* 選択肢（10〜100℃・5℃単位）以外の旧データも、勝手に消さず表示する */
      let legacy = sel.querySelector('option[data-legacy-mold-temp]');
      if (width && !sel.querySelector(`option[value="${CSS.escape(String(width))}"]`)) {
        if (!legacy) {
          legacy = document.createElement('option');
          legacy.dataset.legacyMoldTemp = '1';
          sel.insertBefore(legacy, sel.querySelector('option[value="custom"]'));
        }
        legacy.value = width;
        legacy.textContent = width + '℃（今の値）';
      } else if (legacy) {
        legacy.remove();
      }
      sel.value = width;
    }
  }
  const splitWrap = $('#editMoldTempSplitWrap');
  /* v152: カスタム（固定・可動）は選択枠の代わりに同じ場所へ出す。別の行を増やさない */
  if (sel) sel.hidden = mode === 'split';
  if (splitWrap) {
    splitWrap.hidden = mode !== 'split';
    let back = splitWrap.querySelector('.custom-back');
    if (!back) {
      back = document.createElement('button');
      back.type = 'button';
      back.className = 'custom-back mold';
      back.textContent = '▾';
      back.title = '選択に戻る';
      back.setAttribute('aria-label', '選択に戻る');
      back.addEventListener('click', (e) => {
        e.preventDefault();
        ['#editMoldTempFixedCustom', '#editMoldTempMovingCustom'].forEach((id) => {
          const inp = $(id);
          if (inp) inp.dispatchEvent(new Event('blur'));
        });
        if (sel) sel.hidden = false;
        splitWrap.hidden = true;
        back.hidden = true;
      });
      splitWrap.appendChild(back);
    }
    back.hidden = mode !== 'split';
  }
  const fixed = $('#editMoldTempFixedCustom'), moving = $('#editMoldTempMovingCustom');
  /* 数値として同じなら触らない／入力中は触らない（「6.」「06」を壊さない） */
  const syncMold = (inp, v) => {
    if (!inp || document.activeElement === inp) return;
    const n = moldTempVal(v);
    if (n === null) { if (inp.value !== '' && moldTempVal(inp.value) === null) inp.value = ''; }
    else if (Number(inp.value) !== n) inp.value = n;
  };
  syncMold(fixed, sp.moldTempFixed);
  syncMold(moving, sp.moldTempMoving);
}

/* メモリーごとの編集パスワード：見るのは自由、編集だけパスワードが要る。
 * パスワードそのものは保存せず、塩付きハッシュだけを保存する。
 * 忘れたら編集できない（見ることはできる）。 */
const pwUnlocked = new Set();
const pwEditTokens = new Map(); /* メモリーID→編集トークン（メモリだけ。保存しない） */
/* この画面を開いている間に入力したパスワード（メモリだけ。保存しない）。
 * 同じパスワードのメモリーが複数あっても、全メモリーJSON書き出し等で
 * メモリーごとに毎回聞かれないよう、まずこれで照合を試す */
const pwSessionList = [];
function rememberSessionPw(pw) {
  pwWrongCount = 0;
  if (pw && !pwSessionList.includes(pw)) pwSessionList.push(pw);
}
async function trySessionPw(hash, salt) {
  for (const pw of pwSessionList) {
    if (await pwHash(pw, salt) === hash) return pw;
  }
  return null;
}
let pwCancelFn = null; /* 上スワイプ・外側タッチで閉じた時に待ち受けを終わらせる */
function pwAsk(title, msg, confirmTwice, opts) {
  /* 重ねて呼ばれたら、先の待ちはキャンセル扱いで終わらせる
   * （先のPromiseが永久に返らなくなるのを防ぐ） */
  if (pwCancelFn) { const prev = pwCancelFn; pwCancelFn = null; prev(); }
  return new Promise((resolve) => {
    let settled = false;
    const resumeBusy = suspendBusy(); /* 入力中はbusyを隠し、終わったら処理中表示に戻す */
    const modal = $('#pwModal');
    $('#pwTitle').textContent = title;
    const pwMsgEl = $('#pwMsg');
    pwMsgEl.textContent = msg;
    /* パスワードが違う時は、入力画面の中でも大きい赤字で出す */
    pwMsgEl.classList.toggle('pw-msg-wrong', String(msg || '').startsWith('パスワードが違います'));
    const inp = $('#pwInput'); const inp2 = $('#pwInput2');
    /* 編集パスワードは数字4桁。iPhoneのパスコード風に、丸4つ＋数字キーパッドで
     * 押して入力し、4桁入ったら自動で進む。新規設定（confirmTwice）は2回入力。
     * 一覧のパスワード（opts.free）だけ通常の入力欄で、そのまま変えない */
    inp.value = ''; inp2.value = ''; inp2.hidden = true;
    const dotsEl = $('#pwDots'); const padEl = $('#pwPad');
    const okBtn = $('#pwOk');
    let numericMode = !(opts && opts.free);
    let digits = ''; let firstDigits = null; let padBusy = false;
    const renderDots = () => {
      if (!dotsEl) return;
      Array.from(dotsEl.children).forEach((s, i) => s.classList.toggle('on', i < digits.length));
    };
    const applyPwMode = () => {
      if (dotsEl) dotsEl.hidden = !numericMode;
      if (padEl) padEl.hidden = !numericMode;
      inp.hidden = numericMode;
      if (okBtn) okBtn.hidden = numericMode;
      const showBtnEl = $('#pwShow');
      if (showBtnEl) showBtnEl.hidden = numericMode;
      inp.placeholder = 'パスワード';
      renderDots();
    };
    /* 数字キーの画面（共通パスワードなど）だけ下寄せ。一覧はそのまま */
    modal.classList.toggle('pw-numeric', numericMode);
    applyPwMode();
    /* 打っている文字は「表示」ボタンで見られる（通常入力の時だけ）。開くたび隠す */
    const showBtn = $('#pwShow');
    const setPwVisible = (visible) => {
      inp.type = visible ? 'text' : 'password';
      if (showBtn) {
        showBtn.textContent = visible ? '隠す' : '表示';
        showBtn.setAttribute('aria-pressed', visible ? 'true' : 'false');
      }
    };
    setPwVisible(false);
    if (showBtn) showBtn.onclick = () => { setPwVisible(inp.type === 'password'); inp.focus(); };
    const pwZ = raiseInputModal(modal);
    modal.hidden = false;
    if (!numericMode) setTimeout(() => inp.focus(), 60);
    const kbBar = $('#pwKbBar');
    const vv = window.visualViewport || null;
    const placeKbBar = () => {
      if (!kbBar || kbBar.hidden) return;
      const kbOverlay = vv ? Math.max(0, window.innerHeight - vv.height - vv.offsetTop) : 0;
      kbBar.style.bottom = (kbOverlay + 8) + 'px';
    };
    if (vv) { vv.addEventListener('resize', placeKbBar); vv.addEventListener('scroll', placeKbBar); }
    const submit = () => {
      if (numericMode) return; /* キーパッドは4桁で自動で進む */
      if (!inp.value) return toast('パスワードを入力してください');
      done(inp.value);
    };
    const padDone = () => {
      if (confirmTwice && firstDigits === null) {
        firstDigits = digits; digits = ''; renderDots();
        pwMsgEl.textContent = 'もう一度入力してください。';
        pwMsgEl.classList.remove('pw-msg-wrong');
        return;
      }
      if (confirmTwice && digits !== firstDigits) {
        firstDigits = null; digits = ''; renderDots();
        if (dotsEl) { dotsEl.classList.remove('shake'); void dotsEl.offsetWidth; dotsEl.classList.add('shake'); }
        pwMsgEl.textContent = 'パスワードが合いません。最初から入力してください。';
        pwMsgEl.classList.add('pw-msg-wrong');
        return;
      }
      done(digits);
    };
    /* 押した瞬間に反応させる（clickは指を離すまで待つので遅く感じる） */
    if (padEl) padEl.onpointerdown = (e) => {
      const btn = e.target.closest('[data-pwkey]');
      if (!btn || !numericMode) return;
      e.preventDefault();
      if (padBusy) return;
      const k = btn.dataset.pwkey;
      if (k === 'del') digits = digits.slice(0, -1);
      else if (digits.length < 4) digits += k;
      renderDots();
      if (digits.length === 4) { padBusy = true; setTimeout(() => { padBusy = false; padDone(); }, 180); }
    };
    const doneBtn = $('#pwDone');
    if (doneBtn) {
      doneBtn.onpointerdown = (e) => e.preventDefault();
      doneBtn.onclick = submit;
    }
    inp.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); submit(); } };
    inp.onfocus = () => { if (kbBar && !numericMode) { kbBar.style.zIndex = String(pwZ + 1); kbBar.hidden = false; placeKbBar(); } };
    inp.onblur = () => { if (kbBar) kbBar.hidden = true; };
    const done = (v) => {
      if (settled) return;
      settled = true;
      modal.hidden = true;
      resumeBusy();
      if (kbBar) kbBar.hidden = true;
      if (vv) { vv.removeEventListener('resize', placeKbBar); vv.removeEventListener('scroll', placeKbBar); }
      setPwVisible(false); pwCancelFn = null;
      $('#pwOk').onclick = null; $('#pwCancel').onclick = null;
      if (showBtn) showBtn.onclick = null;
      if (padEl) padEl.onpointerdown = null;
      if (doneBtn) { doneBtn.onclick = null; doneBtn.onpointerdown = null; }
      inp.onkeydown = null; inp.onfocus = null; inp.onblur = null;
      resolve(v);
    };
    pwCancelFn = () => done(null);
    $('#pwCancel').onclick = () => done(null);
    $('#pwOk').onclick = submit;
  });
}
async function pwHash(pw, salt) {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', enc.encode(pw), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt: enc.encode(salt), iterations: 100000, hash: 'SHA-256' }, key, 256);
  return Array.from(new Uint8Array(bits)).map((b) => b.toString(16).padStart(2, '0')).join('');
}
/* QRから編集するためのトークン。パスワードそのものはサーバーに送らず、
 * パスワードから導出した値だけを送る。サーバーにはそのハッシュだけが置かれる */
async function pwEditToken(pw, salt) {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', enc.encode(pw), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt: enc.encode('katagae-edit:' + salt), iterations: 100000, hash: 'SHA-256' }, key, 256);
  return Array.from(new Uint8Array(bits)).map((b) => b.toString(16).padStart(2, '0')).join('');
}
async function sha256HexText(text) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, '0')).join('');
}
async function pwVerifierOf(m) {
  if (!m || !m.pw) return 'none';
  const token = pwEditTokens.get(m.id);
  return token ? sha256HexText(token) : null; /* 分からない時はサーバー側を変えない */
}
async function ensurePwEditToken(m) {
  if (!m || !m.pw) return null;
  if (pwEditTokens.has(m.id)) return pwEditTokens.get(m.id);
  const sessionPw = await trySessionPw(m.pw.hash, m.pw.salt);
  if (sessionPw) {
    pwUnlocked.add(m.id);
    pwEditTokens.set(m.id, await pwEditToken(sessionPw, m.pw.salt));
    return pwEditTokens.get(m.id);
  }
  const commonLocal = commonPwLocal();
  const isCommon = !!(commonLocal && m.pw.salt === commonLocal.salt);
  const pw = await pwAsk(isCommon ? '共通パスワード' : '編集パスワード',
    isCommon
      ? 'QRコードから編集できるようにするため、共通パスワードを入力してください。'
      : 'QRコードから編集できるようにするため、「' + (m.title || '無題のメモリー') + '」の編集パスワードを入力してください。', false);
  if (pw === null) return null;
  if (await pwHash(pw, m.pw.salt) !== m.pw.hash) { toastWrongPassword(); return null; }
  rememberSessionPw(pw);
  pwUnlocked.add(m.id);
  pwEditTokens.set(m.id, await pwEditToken(pw, m.pw.salt));
  return pwEditTokens.get(m.id);
}

/* 共通編集パスワード：全部のメモリーで共通1つ。ユーザーが設定画面で決める。
 * 値はサーバーにハッシュ（編集トークンのハッシュ）だけ保存し、
 * この端末には塩と照合用ハッシュだけ残す。パスワード自体は保存しない。
 * 設定すると、メモリーごとの編集パスワードは共通のものに置き換わる
 * （古い個別パスワードが分からないメモリーは、そのまま残して報告する） */
const COMMON_PW_KEY = 'katagae.commonPw.v1';
function commonPwLocal() {
  try { const v = JSON.parse(localStorage.getItem(COMMON_PW_KEY) || 'null'); return (v && v.salt) ? v : null; } catch (e) { return null; }
}
function commonPwSaveLocal(salt, hash) {
  try { localStorage.setItem(COMMON_PW_KEY, JSON.stringify({ salt, hash: hash || '' })); } catch (e) { /* noop */ }
}
async function fetchCommonPw() {
  try {
    const res = await fetch(photoServerBase() + '/common-edit', { cache: 'no-store' });
    if (!res.ok) return commonPwLocal();
    const out = await res.json().catch(() => ({}));
    if (out.exists && out.salt) {
      const local = commonPwLocal();
      if (!local || local.salt !== out.salt) commonPwSaveLocal(out.salt, '');
      return { salt: out.salt, hash: (local && local.salt === out.salt) ? local.hash : '' };
    }
    return null;
  } catch (e) { return commonPwLocal(); }
}
async function verifyCommonPw(pw, info) {
  if (!info || !info.salt) return false;
  if (info.hash) return (await pwHash(pw, info.salt)) === info.hash;
  try {
    const token = await pwEditToken(pw, info.salt);
    const res = await fetch(photoServerBase() + '/common-edit/check', {
      method: 'POST', headers: { 'X-Common-Token': token },
    });
    if (res.ok) { commonPwSaveLocal(info.salt, await pwHash(pw, info.salt)); return true; }
    return false;
  } catch (e) { return false; }
}
async function applyCommonPwToManuals(pw, salt) {
  const hash = await pwHash(pw, salt);
  const token = await pwEditToken(pw, salt);
  let applied = 0; let kept = 0;
  for (const m of state.manuals) {
    if (!m || m.builtin || m.qrView) continue;
    if (m.pw && m.pw.salt !== salt && !(await trySessionPw(m.pw.hash, m.pw.salt))) { kept++; continue; }
    m.pw = { salt, hash };
    pwUnlocked.add(m.id);
    pwEditTokens.set(m.id, token);
    applied++;
    syncServerManual(m).catch(() => {});
  }
  saveNow();
  return { applied, kept };
}
async function setCommonPassword() {
  if (editLockOn()) return editLockedToast();
  const info = await fetchCommonPw();
  let currentToken = '';
  if (info) {
    const cur = await pwAsk('共通パスワード', '今の共通パスワードを入力してください。', false);
    if (cur === null) return;
    if (!(await verifyCommonPw(cur, info))) { toastWrongPassword(); return; }
    rememberSessionPw(cur);
    currentToken = await pwEditToken(cur, info.salt);
  }
  const pw = await pwAsk(info ? '共通パスワードを変更' : '共通パスワードを設定',
    '数字4桁で決めてください。全部のメモリーで共通になります。登録・編集する時に必要です。忘れたら編集できなくなります。', true);
  if (pw === null) return;
  const salt = Array.from(crypto.getRandomValues(new Uint8Array(16)))
    .map((b) => b.toString(16).padStart(2, '0')).join('');
  const token = await pwEditToken(pw, salt);
  try {
    const res = await fetch(photoServerBase() + '/common-edit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(currentToken ? { 'X-Common-Token': currentToken } : {}) },
      body: JSON.stringify({ salt, verifier: await sha256HexText(token) }),
    });
    if (!res.ok) { toast('共通パスワードを設定できませんでした。ネット接続を確認してください'); return; }
  } catch (e) { toast('共通パスワードを設定できませんでした。ネット接続を確認してください'); return; }
  commonPwSaveLocal(salt, await pwHash(pw, salt));
  rememberSessionPw(pw);
  pwUnlocked.add('common');
  const r = await applyCommonPwToManuals(pw, salt);
  toast(r.kept
    ? '共通パスワードを設定しました。古い個別パスワードのメモリーが' + r.kept + '件残っています'
    : '共通パスワードを設定しました');
}

async function requireEditPassword(m) {
  const common = commonPwLocal();
  if (common && m && !m.builtin) {
    if (pwUnlocked.has('common')) {
      if (m.pw && m.pw.salt === common.salt && !pwEditTokens.has(m.id)) {
        const sp = await trySessionPw(m.pw.hash, m.pw.salt);
        if (sp) pwEditTokens.set(m.id, await pwEditToken(sp, m.pw.salt));
      }
      if (!m.pw || m.pw.salt === common.salt) { pwUnlocked.add(m.id); return true; }
    } else {
      const pw = await pwAsk('共通パスワード', '登録・編集するには共通パスワードが要ります。', false);
      if (pw === null) return false;
      if (!(await verifyCommonPw(pw, common))) { toastWrongPassword(); return false; }
      rememberSessionPw(pw);
      pwUnlocked.add('common');
      if (!m.pw) {
        m.pw = { salt: common.salt, hash: await pwHash(pw, common.salt) };
        pwEditTokens.set(m.id, await pwEditToken(pw, common.salt));
        saveNow();
      } else if (m.pw.salt === common.salt) {
        pwEditTokens.set(m.id, await pwEditToken(pw, common.salt));
      }
      pwUnlocked.add(m.id);
      if (!m.pw || m.pw.salt === common.salt) return true;
      /* 古い個別パスワードが残るメモリーは、下の個別確認に進む */
    }
  }
  if (!m || !m.pw) return true;
  if (pwUnlocked.has(m.id) && pwEditTokens.has(m.id)) return true;
  const sessionPw = await trySessionPw(m.pw.hash, m.pw.salt);
  if (sessionPw) {
    pwUnlocked.add(m.id);
    pwEditTokens.set(m.id, await pwEditToken(sessionPw, m.pw.salt));
    return true;
  }
  const pw = await pwAsk('編集パスワード', '「' + (m.title || '無題のメモリー') + '」を編集するにはパスワードが要ります。', false);
  if (pw === null) return false;
  if (await pwHash(pw, m.pw.salt) !== m.pw.hash) { toastWrongPassword(); return false; }
  rememberSessionPw(pw);
  pwUnlocked.add(m.id);
  pwEditTokens.set(m.id, await pwEditToken(pw, m.pw.salt));
  return true;
}
async function setEditPassword(id) {
  if (editLockOn()) return editLockedToast();
  const m = manualById(id);
  if (!m || m.qrView) return editLockedToast();
  if (m.pw && !(await requireEditPassword(m))) return;
  const pw = await pwAsk('編集パスワードを設定',
    '数字4桁で決めてください。見るのはパスワードなしでできます。編集する時だけ必要になります。忘れたら編集できなくなります。', true);
  if (pw === null) return;
  const salt = Array.from(crypto.getRandomValues(new Uint8Array(16)))
    .map((b) => b.toString(16).padStart(2, '0')).join('');
  m.pw = { salt, hash: await pwHash(pw, salt) };
  rememberSessionPw(pw);
  pwUnlocked.add(m.id);
  pwEditTokens.set(m.id, await pwEditToken(pw, salt));
  saveNow();
  toast('編集パスワードを設定しました');
  syncServerManual(m).then((r) => {
    if (r === 'failed' || r === 'conflict') toast('QR側にまだ反映できていません。QRコードを作り直してください');
  });
}
async function removeEditPassword(id) {
  if (editLockOn()) return editLockedToast();
  const m = manualById(id);
  if (!m || m.qrView || !m.pw) return;
  if (!(await requireEditPassword(m))) return;
  m.pw = null;
  pwUnlocked.delete(m.id);
  pwEditTokens.delete(m.id);
  saveNow();
  toast('編集パスワードを外しました');
  syncServerManual(m).then((r) => {
    if (r === 'failed' || r === 'conflict') toast('QR側にまだ反映できていません。QRコードを作り直してください');
  });
}

/* 閲覧パスワード：QRコードを読み取った時に必要になる。編集パスワードとは別。
 * 入力したら8時間は、この端末では再入力が要らない。
 * パスワードそのものは保存せず、塩付きハッシュと、導出したトークンだけを残す。
 * QRコードの中の文字（約100文字）は、読み取りアプリの画面では見える。
 * パスワードで守れるのは、全文と写真と確認記録 */
const VIEW_UNLOCK_MS = 8 * 60 * 60 * 1000;
const pwViewTokens = new Map(); /* メモリーID→閲覧トークン（メモリだけ） */
async function pwViewToken(pw, salt) {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', enc.encode(pw), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt: enc.encode('katagae-view:' + salt), iterations: 100000, hash: 'SHA-256' }, key, 256);
  return Array.from(new Uint8Array(bits)).map((b) => b.toString(16).padStart(2, '0')).join('');
}
async function viewVerifierOf(m) {
  return 'none'; /* 閲覧パスワード廃止：同期時にサーバー側も外す */
}
async function ensurePwViewToken(m) {
  return null; /* 閲覧パスワード廃止 */
}
async function requireViewPassword(m) {
  return true; /* 閲覧パスワード廃止 */
}
/* 入力したら8時間は再入力が要らない保持（サーバーの番号ごと） */
function viewUnlockCache() {
  try { return JSON.parse(localStorage.getItem('katagae.viewUnlock.v1') || '{}'); } catch (e) { return {}; }
}
function viewUnlockGet(id) {
  const e = viewUnlockCache()[id];
  if (!e || !e.token || !(e.exp > Date.now())) return null;
  return e;
}
function viewUnlockSet(id, token, salt) {
  try {
    const map = viewUnlockCache();
    map[id] = { token, salt: salt || '', exp: Date.now() + VIEW_UNLOCK_MS };
    localStorage.setItem('katagae.viewUnlock.v1', JSON.stringify(map));
  } catch (e) { /* noop */ }
}
function viewUnlockClear(id) {
  try {
    const map = viewUnlockCache();
    delete map[id];
    localStorage.setItem('katagae.viewUnlock.v1', JSON.stringify(map));
  } catch (e) { /* noop */ }
}
function viewTokenFor(m) {
  if (!m) return '';
  if (m.viewToken) return m.viewToken;
  /* 作った人の端末では、閲覧パスワード入力済みのトークンも使う
   * （確認記録を読み込んで新しいQRへ引き継ぐため） */
  if (pwViewTokens.has(m.id)) return pwViewTokens.get(m.id);
  const target = confirmTarget(m);
  const cached = target && target.id ? viewUnlockGet(target.id) : null;
  return cached ? cached.token : '';
}
const viewUnlockInFlight = new Map();
/* 閲覧できる時間は端末ごとに数える。先に見た人が他の人を締め出せないよう、
 * この端末だけのランダムIDをサーバーへ送る（名前や端末情報は含めない） */
function viewViewerId() {
  try {
    let id = localStorage.getItem('katagae.viewerId.v1') || '';
    if (!/^[A-Za-z0-9_-]{16,64}$/.test(id)) {
      id = Array.from(crypto.getRandomValues(new Uint8Array(16)))
        .map((b) => b.toString(16).padStart(2, '0')).join('');
      localStorage.setItem('katagae.viewerId.v1', id);
    }
    return id;
  } catch (e) { return ''; }
}
function viewViewerHeaders(extra) {
  const headers = { ...(extra || {}) };
  const id = viewViewerId();
  if (id) headers['X-View-Viewer'] = id;
  return headers;
}
/* QR表示の前に閲覧パスワードを確認する。
 * 閲覧パスワードが無いメモリーはそのまま表示する。
 * 合うまでは m.viewLocked にして、メモリーの中身を出さない */
function ensureViewUnlock(m) {
  if (!m) return Promise.resolve(true);
  /* 閲覧できる時間は廃止。古い期限記録で止めない */
  m.viewLocked = false;
  m.viewExpired = false;
  if (!m.photoServer) return Promise.resolve(true);
  const target = confirmTarget(m);
  if (!target || !target.id) return Promise.resolve(true);
  if (viewUnlockInFlight.has(target.id)) return viewUnlockInFlight.get(target.id);
  const job = (async () => {
    const cached = viewUnlockGet(target.id);
    let meta = null;
    let metaStatus = 0;
    try {
      const res = await fetch(target.base + '/p/' + target.id + '/meta', { cache: 'no-store', headers: viewViewerHeaders() });
      metaStatus = res.status;
      if (res.ok) meta = await res.json();
      else if (res.status === 410) {
        /* 無効化されたQRがオフラインで復活しないよう、保存した要約も消す */
        qrSummaryCacheRemove(target.id);
        /* 以前に無効化された古いQRでも、無効表示で止めず警告のみにする。
         * サーバー側の全文と写真は戻らないため、QRの中の文字を表示する */
        m.qrOldUnavailable = true;
        m.qrLoadFailed = true;
        m.offlineNote = '';
        m.viewLocked = false;
        if (state.guideId === m.id && state.screen === 'guide') { renderGuide(); saveResume(); }
        return false;
      }
      else if (res.status === 404) return true; /* サーバー側が無い時は今まで通り */
    } catch (e) { meta = null; }
    /* 閲覧できる時間は廃止。サーバーに古い期限が残っていても止めない */
    if (meta && !meta.hasView) { m.viewLocked = false; m.viewExpired = false; return true; }
    if (!meta && metaStatus >= 500) {
      /* サーバー側のエラーは「ネットがない」と案内しない */
      m.qrLoadFailed = true;
      m.offlineNote = 'サーバー側でエラーが起きています（' + metaStatus + '）。QRの中の文字だけ表示しています。少し待ってから読み直してください。';
      if (state.guideId === m.id && state.screen === 'guide') renderGuide();
      toast('サーバー側でエラーが起きています。少し待ってから読み直してください');
      return false;
    }
    if (!meta) {
      /* ネットが無い時：8時間以内の入力が残っていれば表示する。
       * 閲覧パスワード付きと分かっているメモリーは、入力できるまで出さない */
      if (cached) { m.viewToken = cached.token; m.viewLocked = false; m.viewExpired = false; return true; }
      return true; /* 閲覧パスワード廃止：オフラインでも止めない */
    }
    /* 閲覧パスワード廃止：サーバーに古い設定が残っていても入力を求めない */
    m.qrViewPwSalt = null;
    m.viewLocked = false;
    m.viewExpired = false;
    if (!viewSessionGet(m) || m.qrFreshReset) m.viewUnlockedAt = Date.now();
    if (state.guideId === m.id && state.screen === 'guide') renderGuide();
    return true;
  })();
  viewUnlockInFlight.set(target.id, job);
  job.finally(() => viewUnlockInFlight.delete(target.id));
  return job;
}

/* 閲覧できる時間は廃止（v305）。設定・選択・タイマー・期限切れ表示は出さない。
 * 既存データや古いQR・サーバー応答に期限が残っていても、表示を止めないための
 * 互換用の空関数だけ残す */
const VIEW_MINUTES_OPTIONS = [0];
function viewMinutesOf(m) { return 0; }
function viewMinutesOptionLabel(n) { return 'オフ'; }
function viewMinutesLabel(m) { return 'オフ'; }
async function setViewMinutes(id, minutes) { return; }
function openViewMinutesPicker(id) { return; }
let viewLockTimer = null;
function expireView(m) {
  if (m) { m.viewLocked = false; m.viewExpired = false; m.viewDeadline = null; }
}
function startViewTimer(m) {
  clearTimeout(viewLockTimer);
  viewLockTimer = null;
  if (m) { m.viewLocked = false; m.viewExpired = false; m.viewDeadline = null; m.qrFreshReset = false; }
}
function checkViewExpiry() { return; }
/* 編集画面の最後のポイントまでスクロールする（「追加」の入口用）。
 * 写真の読み込みで高さが変わっても最後のポイントが見えるよう、
 * 描画直後と少し後にもう一度合わせる。途中で画面が変わったら止める */
function scrollEditorToLastStep() {
  const go = () => {
    if (state.screen !== 'editor') return;
    const cards = $$('#stepList .step-card');
    const last = cards[cards.length - 1];
    if (last) last.scrollIntoView({ block: 'start' });
  };
  requestAnimationFrame(() => requestAnimationFrame(go));
  setTimeout(go, 350);
}
async function openEditor(id, isNew, opts) {
  busy(true, '開いています…');
  try {
    await nextPaint();
    return await openEditorInner(id, isNew, opts);
  } finally { busy(false); }
}
async function openEditorInner(id, isNew, opts) {
  if (editLockOn()) return editLockedToast();
  const m = manualById(id);
  if (!m) return;
  const qrEditing = !!(state.qrEdit && m.qrEdit);
  if ((m.qrView || state.qrView) && !qrEditing) return toast('QRから開いているため、編集はできません');
  if (m.example) return toast('作例は読み取り専用です。編集はできません');
  if (m.builtin && !qrEditing) return toast('このメモリーは編集できません。コピーして編集してください');
  /* 新規作成ではパスワード入力を求めない（既存の編集・削除は今まで通り） */
  if (!qrEditing && !isNew && !(await requireEditPassword(m))) return;
  state.editingId = id;
  state.photoRegisterStepId = '';
  state.screen = 'editor';
  state.editIsNew = !!isNew;
  state.editSnapshot = JSON.stringify(m);
  ensureOneStep(m);
  state.editNote = '';
  state.pendingPhotoDel = new Set();
  state.pendingPhotoAdd = new Set();
  state.fmtArm = null;
  { const n = $('#mNote'); if (n) n.value = ''; }
  pushBackGuard();
  const saveNote = document.querySelector('.save-note');
  if (saveNote) saveNote.firstChild.textContent = qrEditing
    ? 'QRから編集中です。下の「登録する」でサーバーに保存され、同じQRコードに反映されます '
    : '入力はこのスマホに自動保存されます。「登録する」で版が上がります ';
  /* 下に固定のボタン：入口によらず「登録する」にそろえる */
  { const se = $('#saveState'); if (se) { se.textContent = ''; se.classList.remove('save-error'); } }
  const saveBackBtn = $('#btnSaveBack');
  if (saveBackBtn) saveBackBtn.textContent = '登録する';
  $('#topTitle').textContent = 'メモリーを編集';
  $('#topSub').textContent = displayTitle(m) || '';
  showScreen('editor');
  fillEditorInputs(m);
  /* 「追加」から入った時は、最初のページではなく最後のポイントから
   * 閲覧・編集を始める。今までの内容を見ながら続きを書けるようにし、
   * 新しいポイントは「＋ ページを追加」で最後の後ろに付く。
   * 製品名にキーボードは出さない（最後のポイントが隠れてしまうため） */
  if (opts && opts.startAtLast) {
    scrollEditorToLastStep();
  }
  /* 編集画面に入った時は製品名へカーソルを置かない。
   * キーボードが出て画面が隠れてしまうため。
   * 前の画面の入力欄に残ったフォーカスも外して、キーボードを閉じる */
  if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
}

/* ---------- 版・承認・変更履歴 ---------- */
/* 変更履歴の更新日：日付と時刻まで出す */
function dtimeStr(iso) {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '';
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()} ${hh}:${mm}`;
}
/* 編集前の古い内容を、履歴に残す文字にする（写真は入れない） */
function historySnapshotText(old) {
  if (!old || typeof old !== 'object') return '';
  const lines = [];
  if (old.title) lines.push(`製品名：${old.title}`);
  if ((old.tags || []).length) lines.push(`タグ：${normalizeTags(old.tags).join('、')}`);
  if (old.moldingCondition) lines.push(`成形条件：${old.moldingCondition}`);
  if (old.takeoutCondition) lines.push(`取り出し機：${old.takeoutCondition}`);
  if (old.specs) {
    const cm = clampMode(old);
    if (cm) lines.push(`クランプ方法：${cm.short}${(cm.key === 'auto' || cm.key === 'both') && old.specs.clampWidth ? ' ' + old.specs.clampWidth + 'mm' : ''}`);
    const temp = moldTempText(old);
    if (temp) lines.push(temp);
    const drying = dryingText(old);
    if (drying) lines.push(drying);
    specDetailLines(old).forEach((d) => lines.push(`${d.name}：${d.value}`));
  }
  const steps = (old.steps || []).filter((s) => !isEmptyStep(s));
  if (steps.length) {
    lines.push('ポイント：');
    steps.forEach((s, i) => {
      const text = stepMemoText(s).trim();
      if (text) lines.push(`${i + 1}. ${text.replace(/\n/g, '\n　')}`);
      const photoCount = stepPhotos(s).length;
      if (photoCount) lines.push(`　（写真${photoCount}枚）`);
    });
  }
  if (String(old.failures || '').trim()) lines.push(`過去の失敗例：\n${String(old.failures).trim()}`);
  const quality = (old.quality || []).filter((q) => q && (q.title || q.criteria));
  if (quality.length) {
    lines.push('品質基準・不良サンプル：');
    quality.forEach((q) => lines.push(`・${q.title || ''}${q.criteria ? '\n　' + String(q.criteria).trim().replace(/\n/g, '\n　') : ''}`));
  }
  return lines.join('\n').slice(0, 6000);
}
function historyOldText() {
  try {
    if (!state.editSnapshot) return '';
    return historySnapshotText(JSON.parse(state.editSnapshot));
  } catch (e) { return ''; }
}
/* 戻すための古い内容（メモリーそのもの）。変更履歴自体は入れない */
function historySnapshotData(old) {
  if (!old || typeof old !== 'object') return null;
  const pick = {
    title: old.title || '', moldingCondition: old.moldingCondition || '',
    takeoutCondition: old.takeoutCondition || '', target: old.target || '',
    safety: old.safety || '', failures: old.failures || '', tags: normalizeTags(old.tags), toolsOnly: !!old.toolsOnly,
    specs: old.specs || null, steps: old.steps || [], quality: old.quality || []
  };
  return JSON.parse(JSON.stringify(pick));
}
/* 空のスナップショットか（題名・条件・ポイント・品質が全部空）。
 * これへ戻すとメモリーごと消えてしまうため、戻す対象にしない */
function isEmptyHistoryData(d) {
  if (!d || typeof d !== 'object') return true;
  if (String(d.title || '').trim() || String(d.moldingCondition || '').trim() ||
      String(d.takeoutCondition || '').trim() || String(d.target || '').trim() ||
      String(d.safety || '').trim() || String(d.failures || '').trim()) return false;
  if ((d.steps || []).some((st) => !isEmptyStep(st))) return false;
  if ((d.quality || []).some((q) => q && (String(q.title || '').trim() ||
      String(q.criteria || '').trim() || (q.photos || []).length))) return false;
  return true;
}
function historyOldData() {
  try {
    if (!state.editSnapshot) return null;
    const d = historySnapshotData(JSON.parse(state.editSnapshot));
    /* 空の旧内容は履歴に残さない（戻すと消える履歴を作らない） */
    return isEmptyHistoryData(d) ? null : d;
  } catch (e) { return null; }
}
/* 変更した人の名前：この端末に覚えて、次から自動で入る */
function changerName() {
  try { return String(localStorage.getItem('katagae.changerName') || '').trim(); } catch (e) { return ''; }
}
function rememberChangerName(name) {
  const v = String(name || '').trim();
  if (!v) return;
  try { localStorage.setItem('katagae.changerName', v); } catch (e) { /* noop */ }
  /* 覚えた名前は登録済みの名前にも入れて、次から選べるようにする。
   * 以前は覚えた名前だけが残り、名前一覧に入っていないため、
   * 確認記録で「＋ 新規登録」しか選べない状態になっていた */
  addRegisteredName(v);
}
/* 登録した名前：設定（⋯メニュー）から登録・削除し、名前入力の場面では
 * 選択式＋新規登録で使う。この端末にだけ保存する */
const NAMES_KEY = 'katagae.names.v1';
function registeredNames() {
  let list = [];
  try {
    const a = JSON.parse(localStorage.getItem(NAMES_KEY) || '[]');
    if (Array.isArray(a)) list = a.map((x) => String(x || '').trim()).filter(Boolean);
  } catch (e) { list = []; }
  /* 以前に覚えた名前が一覧に入っていない端末でも、その名前を選べるようにする */
  const cur = changerName().slice(0, 30);
  if (cur && !list.includes(cur)) list.unshift(cur);
  return list.slice(0, 50);
}
function saveRegisteredNames(list) {
  try { localStorage.setItem(NAMES_KEY, JSON.stringify(list.slice(0, 50))); } catch (e) { /* noop */ }
}
function addRegisteredName(name) {
  const v = String(name || '').trim().slice(0, 30);
  if (!v) return false;
  const list = registeredNames();
  if (list.includes(v)) return false;
  list.push(v);
  saveRegisteredNames(list);
  return true;
}
function removeRegisteredName(name) {
  saveRegisteredNames(registeredNames().filter((x) => x !== name));
  /* 覚えた名前と同じなら、そちらも消さないと一覧に戻ってしまう */
  if (name === changerName()) {
    try { localStorage.removeItem('katagae.changerName'); } catch (e) { /* noop */ }
  }
}
/* 名前を選ぶ欄（選択式＋新規登録）。確認記録など名前入力の場面で使う */
function namePickerHTML() {
  const names = registeredNames();
  const draft = state.checkedNameDraft;
  const cur = draft !== null ? draft : changerName();
  /* 新規登録の入力欄は、登録済みの名前が無い時と、
   * 自分で「＋ 新規登録」を選んで入力している時だけ開く。
   * 以前は覚えた名前が一覧に無いだけで新規登録が初期表示になり、
   * 登録済みの名前を選べないように見えていた */
  const isNew = !names.length || (draft !== null && !names.includes(cur));
  const opts = names.map((n) => `<option value="${esc(n)}"${!isNew && n === cur ? ' selected' : ''}>${esc(n)}</option>`).join('');
  return `<span class="g-checked-name-wrap"><select id="checkedNameSel" class="inp g-checked-name" aria-label="確認した人の名前を選ぶ">
        ${names.length && !isNew && !names.includes(cur) ? '<option value="" selected>名前を選ぶ</option>' : ''}
        ${opts}
        <option value="__new__"${isNew ? ' selected' : ''}>＋ 新規登録</option>
      </select></span>
      <input id="checkedName" class="inp g-checked-name" type="text" maxlength="30" placeholder="新しい名前" value="${esc(isNew ? cur : '')}" autocomplete="name"${isNew ? '' : ' hidden'}>`;
}
function pickedName() {
  const sel = $('#checkedNameSel');
  if (sel && sel.value && sel.value !== '__new__') return sel.value.trim().slice(0, 30);
  const input = $('#checkedName');
  return String((input && input.value) || '').trim().slice(0, 30);
}
/* 設定：名前の登録・削除（⋯メニューから開く） */
function openNameSettings() {
  const box = $('#sheetItems');
  const render = () => {
    box.innerHTML = '';
    const head = document.createElement('p');
    head.className = 'sheet-lock-note';
    head.textContent = '名前を登録しておくと、確認記録の名前を選ぶだけで入れられます。';
    box.appendChild(head);
    registeredNames().forEach((n) => {
      const row = document.createElement('div');
      row.className = 'name-row';
      const span = document.createElement('span');
      span.className = 'name-row-name';
      span.textContent = n;
      const del = document.createElement('button');
      del.type = 'button';
      del.className = 'btn small danger';
      del.textContent = '削除';
      del.addEventListener('click', () => { removeRegisteredName(n); render(); });
      row.append(span, del);
      box.appendChild(row);
    });
    const row = document.createElement('div');
    row.className = 'name-row';
    const inp = document.createElement('input');
    inp.className = 'inp name-row-input';
    inp.type = 'text';
    inp.maxLength = 30;
    inp.placeholder = '名前を入れる';
    inp.autocomplete = 'name';
    const add = document.createElement('button');
    add.type = 'button';
    add.className = 'btn primary small';
    add.textContent = '登録する';
    const doAdd = () => {
      const v = inp.value.trim();
      if (!v) { toast('名前を入れてください'); inp.focus(); return; }
      if (!addRegisteredName(v)) { toast('その名前はもう登録されています'); return; }
      render();
      toast('「' + v + '」を登録しました');
    };
    add.addEventListener('click', doAdd);
    inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); doAdd(); } });
    row.append(inp, add);
    box.appendChild(row);
    box.appendChild(sheetItem('‹ 戻る', openMenu));
    showSheetModal();
  };
  render();
}
/* 登録したタグ：設定（⋯メニュー）から登録・削除し、登録する時に
 * 小さいボタンで選べる。名前と同じく、この端末にだけ保存する */
const REGISTERED_TAGS_KEY = 'katagae.registeredTags.v1';
function registeredTags() {
  try {
    const a = JSON.parse(localStorage.getItem(REGISTERED_TAGS_KEY) || '[]');
    return Array.isArray(a) ? normalizeTags(a).slice(0, 50) : [];
  } catch (e) { return []; }
}
function saveRegisteredTags(list) {
  try { localStorage.setItem(REGISTERED_TAGS_KEY, JSON.stringify(normalizeTags(list).slice(0, 50))); } catch (e) { /* noop */ }
}
function addRegisteredTags(tags) {
  const list = registeredTags();
  let added = 0;
  normalizeTags(tags).forEach((t) => {
    if (!list.includes(t) && list.length < 50) { list.push(t); added++; }
  });
  if (added) saveRegisteredTags(list);
  return added;
}
function removeRegisteredTag(tag) {
  saveRegisteredTags(registeredTags().filter((x) => x !== tag));
}
/* 設定：タグの登録・削除（⋯メニューから開く） */
function openTagSettings() {
  const box = $('#sheetItems');
  const render = () => {
    box.innerHTML = '';
    const head = document.createElement('p');
    head.className = 'sheet-lock-note';
    head.textContent = 'タグを登録しておくと、登録する時に選ぶだけで付けられます。';
    box.appendChild(head);
    registeredTags().forEach((t) => {
      const row = document.createElement('div');
      row.className = 'name-row';
      const span = document.createElement('span');
      span.className = 'name-row-name';
      span.textContent = t;
      const del = document.createElement('button');
      del.type = 'button';
      del.className = 'btn tiny danger';
      del.textContent = '削除';
      del.addEventListener('click', () => { removeRegisteredTag(t); render(); renderEditorTags(editManual()); });
      row.append(span, del);
      box.appendChild(row);
    });
    const row = document.createElement('div');
    row.className = 'name-row';
    const inp = document.createElement('input');
    inp.className = 'inp name-row-input';
    inp.type = 'text';
    inp.maxLength = 120;
    inp.placeholder = 'タグを入れる';
    inp.autocomplete = 'off';
    const add = document.createElement('button');
    add.type = 'button';
    add.className = 'btn primary editor-tag-add';
    add.textContent = '登録する';
    const doAdd = () => {
      const tags = normalizeTags(inp.value);
      if (!tags.length) { toast('タグを入れてください'); inp.focus(); return; }
      if (!addRegisteredTags(tags)) { toast('そのタグはもう登録されています'); return; }
      render();
      renderEditorTags(editManual());
      toast('タグを登録しました');
    };
    add.addEventListener('click', doAdd);
    inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); doAdd(); } });
    row.append(inp, add);
    box.appendChild(row);
    box.appendChild(sheetItem('‹ 戻る', openMenu));
    showSheetModal();
  };
  render();
}
function effectiveChangerName(m) {
  const input = (($('#mUpdatedBy') || {}).value || '').trim();
  return input || String((m && m.updatedBy) || '').trim() || changerName();
}
/* 編集画面の入力欄を、今の内容で描き直す（開く時と履歴から戻す時） */
/* 金型と置き場は統一。新規登録の時だけ、クランプ・仕様と
 * 過去の失敗例・タグを最初から開いておく（書く場所に迷わないため）。
 * 既存の編集では今まで通り仕様は閉じ、失敗例・タグは中身がある時だけ開く。
 * 既存データの toolsOnly の印と名前は壊さず残す */
function applyEditorMode(m) {
  const show = (sel, on) => { const el = $(sel); if (el) el.hidden = !on; };
  show('#editorSettingsTop', true);
  const settingsFold = $('#editorSettingsTop');
  if (settingsFold) settingsFold.open = !!state.editIsNew;
  show('#failuresHead', true);
  show('#failuresField', true);
  const extraFold = $('#editorExtraFold');
  if (extraFold) extraFold.open = !!state.editIsNew || !!(m && (String(m.failures || '').trim() || (m.tags || []).length));
  const head = $('#stepsHead');
  if (head) head.textContent = '注意・ポイント（置き場も残せます）';
  const add = $('#btnAddStep');
  if (add) add.textContent = '＋ ページを追加';
  $('#topTitle').textContent = 'メモリーを編集';
}
function editorTagChipsHTML(m) {
  return normalizeTags(m && m.tags).map((t, i) =>
    '<span class="editor-tag">' + esc(t) +
    '<button type="button" data-editor-tag-del="' + i + '" aria-label="タグを消す">×</button></span>').join('');
}
function editorTagChoicesHTML(m) {
  const selected = normalizeTags(m && m.tags);
  return registeredTags().filter((t) => !selected.includes(t)).map((t) =>
    '<button type="button" class="editor-tag-pick" data-editor-tag-pick="' + esc(t) + '">' + esc(t) + '</button>').join('');
}
function renderEditorTags(m) {
  const manual = m || editManual();
  const box = $('#editorTags');
  if (box) box.innerHTML = editorTagChipsHTML(manual);
  const choices = $('#editorTagChoices');
  if (choices) choices.innerHTML = editorTagChoicesHTML(manual);
  const photoBox = $('#photoRegisterTags');
  if (photoBox) photoBox.innerHTML = editorTagChipsHTML(manual);
  const photoChoices = $('#photoRegisterTagChoices');
  if (photoChoices) photoChoices.innerHTML = editorTagChoicesHTML(manual);
}
/* 入力欄に書いたまま登録ボタンを押しても、タグが消えないように取り込む。
 * 「、」や「,」で区切れば複数付けられる。空欄なら何もしない */
function flushEditorTagInput() {
  const m = editManual();
  if (!m) return false;
  let changed = false;
  ['#mTagInput', '#photoTagInput'].forEach((sel) => {
    const inp = $(sel);
    if (!inp || !String(inp.value || '').trim()) return;
    const before = normalizeTags(m.tags);
    const typed = normalizeTags(inp.value);
    addRegisteredTags(typed);
    m.tags = normalizeTags(before.concat(typed));
    inp.value = '';
    if (JSON.stringify(m.tags) !== JSON.stringify(before)) changed = true;
  });
  if (changed) { touch(m); scheduleSave(); }
  renderEditorTags(m);
  return changed;
}
function fillEditorInputs(m) {
  applyEditorMode(m);
  { const ti = $('#mTagInput'); if (ti) ti.value = ''; }
  renderEditorTags(m);
  /* 成形条件名・取り出し条件名の入力欄は出さない。既存データの値はそのまま残し、表示・保存では壊さない */
  $('#mTarget').value = m.target;
  $('#mFailures').value = m.failures || '';
  $('#topSub').textContent = displayTitle(m) || '';
  renderEditClamp();
  renderMeta();
  renderSteps();
  renderQuality();
  autoGrowEditor();
  requestAnimationFrame(() => { autoGrowEditor(); });
}
/* 変更履歴から前の内容に戻す。管理者が間違えて変更した時に戻せる形。
 * 戻す前の今の内容も履歴に残るので、また戻せる */
async function restoreFromHistory(entry) {
  const m = editManual();
  if (!m || !entry || !entry.oldData) return;
  /* 既存データの空履歴へ戻すと題名が空になり、確定でメモリーごと消える。
   * 空スナップショットへの復元は受け付けない */
  if (isEmptyHistoryData(entry.oldData)) {
    toast('この履歴は空のため戻せません（メモリーが消えるのを防ぐためです）');
    return;
  }
  const ok = await ask(
    `Rev.${entry.rev}（${dtimeStr(entry.at)}）の前の内容に戻しますか？\n今の内容も変更履歴に残るので、また戻せます。\n消した写真は戻らない場合があります。`,
    { ok: '前の内容に戻す' });
  if (!ok) return;
  const by = effectiveChangerName(m);
  const currentText = historySnapshotText(m);
  const currentData = historySnapshotData(m);
  const d = JSON.parse(JSON.stringify(entry.oldData));
  m.title = d.title || '';
  m.moldingCondition = d.moldingCondition || '';
  m.takeoutCondition = d.takeoutCondition || '';
  m.target = d.target || '';
  m.safety = stripDuplicateSafetyLine(d.safety || '');
  m.failures = d.failures || '';
  m.tags = normalizeTags(d.tags);
  if (d.toolsOnly !== undefined) m.toolsOnly = !!d.toolsOnly;
  m.specs = d.specs || null;
  m.steps = (d.steps || []).map((st) => normalizeStep(st));
  m.quality = (d.quality || []).map((q) => normalizeQuality(q));
  if (by) { m.updatedBy = by; rememberChangerName(by); }
  ensureOneStep(m);
  state.pendingPhotoDel = new Set();
  if (state.qrEdit && m.qrEdit) {
    /* QRから編集中は、確定した時にサーバーへ保存される */
    fillEditorInputs(m);
    toast('前の内容に戻しました。「登録する」で保存されます');
    return;
  }
  m.rev = (m.rev || 1) + 1;
  m.updated = nowISO();
  m.changeLog = (m.changeLog || []).concat([{
    at: m.updated, rev: m.rev, by, note: '変更履歴から前の内容に戻した',
    old: currentText, oldData: currentData
  }]).slice(-30);
  if (isBasicManual(m)) m.basicEdited = true;
  state.editSnapshot = JSON.stringify(m);
  saveNow();
  fillEditorInputs(m);
  toast('前の内容に戻しました');
  syncServerManual(m).then((r) => {
    if (r === 'ok') toast('QRコードにも反映しました');
    else if (r === 'conflict') toast('サーバー側が新しくなっているため、QR側は更新していません');
    else if (r === 'failed') toast('QR側に反映できませんでした。ネット接続を確認してください');
  });
}
function renderMeta() {
  const m = editManual();
  if (!m || !$('#mRev')) return; /* Rev・履歴カードは編集画面から削除済み。履歴データ自体は保持する */
  $('#mRev').textContent = `Rev.${m.rev}`;
  const clampEl = $('#mClamp');
  if (clampEl) {
    const cm = m.specs ? clampMode(m) : null;
    clampEl.hidden = !cm;
    if (cm) {
      clampEl.className = `clamp-chip ${cm.key}`;
      clampEl.innerHTML = esc(cm.short);
    }
  }
  $('#mUpdated').textContent = `最終更新 ${dstr(m.updated)}${m.updatedBy ? ' ・ ' + m.updatedBy : ''}${m.approver ? ' ・ 承認 ' + m.approver : ''}`;
  const log = (m.changeLog || []).slice().reverse();
  $('#mLogCount').textContent = log.length ? `（${log.length}件）` : '';
  const box = $('#mLogList');
  box.innerHTML = '';
  if (!log.length) {
    box.innerHTML = '<p class="log-empty">まだ変更履歴はありません。「登録する」で内容に変更があると、ここに残ります。</p>';
    return;
  }
  log.forEach((e) => {
    const d = document.createElement('div');
    d.className = 'log-item';
    d.innerHTML = `<b>Rev.${e.rev}</b> ・ 更新日 ${esc(dtimeStr(e.at))} ・ 変更した人：${esc(e.by || '名前なし')}<br>${esc(e.note || '内容を更新')}` +
      (e.old ? `<details class="log-old"><summary>古い内容を見る</summary><div class="log-old-body">${nl2br(e.old)}</div></details>` : '') +
      (e.oldData && !isEmptyHistoryData(e.oldData)
        ? `<button type="button" class="mini-btn log-restore" data-history-restore="${e.rev}|${esc(e.at)}">この前の内容に戻す</button>`
        : (e.oldData ? '<br>（空の履歴のため戻せません）' : ''));
    box.appendChild(d);
  });
}

function contentKey(m) {
  const c = JSON.parse(JSON.stringify(m));
  c.steps = (c.steps || []).filter((s) => !isEmptyStep(s));
  delete c.updated;
  delete c.basicEdited;
  delete c.basicDefault;
  delete c.basicBody;
  /* 確認記録は内容の変更ではない。確認しても版は上がらない */
  delete c.confirmLog;
  delete c.viewPw;
  delete c.viewMinutes;
  return JSON.stringify(c);
}
function editDirty() {
  const m = editManual();
  if (!m || !state.editSnapshot) return false;
  try {
    return contentKey(m) !== contentKey(JSON.parse(state.editSnapshot));
  } catch (e) {
    return true;
  }
}
function flushPhotoDeletes() {
  (state.pendingPhotoDel || new Set()).forEach((id) => { photoDel(id); bustUrl(id); });
  state.pendingPhotoDel = new Set();
}

/* 追加だけの編集か判定する。既存の削除・書き換えはパスワード必須 */
function qrAddOnlyDiff(m) {
  let snap = null;
  try { snap = JSON.parse(state.editSnapshot || 'null'); } catch (e) { snap = null; }
  if (!snap) return { nonAdditive: true, newSteps: [], targets: [] };
  const fields = ['title','moldingCondition','takeoutCondition','target','safety','failures','tags','toolsOnly'];
  let nonAdditive = fields.some((f) => JSON.stringify(m[f] || '') !== JSON.stringify(snap[f] || ''))
    || JSON.stringify(m.specs || null) !== JSON.stringify(snap.specs || null)
    || JSON.stringify(m.quality || []) !== JSON.stringify(snap.quality || []);
  const snapSteps = snap.steps || [];
  const snapById = new Map(snapSteps.map((st, i) => [st.id, { st, i }]));
  const newSteps = [];
  const targets = [];
  const seen = new Set();
  (m.steps || []).forEach((st) => {
    const hit = snapById.get(st.id);
    if (!hit) { if (!isEmptyStep(st)) newSteps.push(st); return; }
    seen.add(st.id);
    const old = hit.st;
    const textOf = (x) => JSON.stringify({ t: x.title || '', tf: normalizeFmt(x.titleFmt), o: x.other || '', w: x.warn || '', d: descItemsOf(x) });
    if (textOf(st) !== textOf(old)) nonAdditive = true;
    const oldPhotoIds = new Set(stepPhotos(old).map((ph) => ph.id));
    const curPhotoIds = new Set(stepPhotos(st).map((ph) => ph.id));
    oldPhotoIds.forEach((id) => { if (!curPhotoIds.has(id)) nonAdditive = true; });
    const added = stepPhotos(st).filter((ph) => !oldPhotoIds.has(ph.id));
    /* 写真と文字の並び変更は追加扱い（パスワードなしで変えられる） */
    const orderChanged = !!st.photoFirst !== !!old.photoFirst;
    if (added.length || orderChanged) targets.push({ index: hit.i, fingerprint: stepMemoText(old).slice(0, 80), photos: added, photoFirst: !!st.photoFirst, orderChanged });
  });
  snapSteps.forEach((st) => { if (!seen.has(st.id) && !isEmptyStep(st)) nonAdditive = true; });
  return { nonAdditive, newSteps, targets };
}
async function commitQrAddition(m, session, diff) {
  const combined = [];
  const targetMeta = [];
  diff.targets.forEach((t) => { combined.push({ photos: t.photos }); targetMeta.push({ kind: 'existing', index: t.index, fingerprint: t.fingerprint, ...(t.orderChanged ? { photoFirst: !!t.photoFirst } : {}) }); });
  const newStepObjs = serverManualOf({ steps: diff.newSteps, quality: [] }).steps;
  diff.newSteps.forEach((st, i) => { combined.push({ photos: stepPhotos(st) }); targetMeta.push({ kind: 'new', step: newStepObjs[i] }); });
  if (!combined.length) { toast('追加する内容がありません'); return null; }
  busy(true, 'サーバーに保存しています…');
  try {
    const photos = await collectServerPhotos({ steps: combined, quality: [] });
    const payload = { addition: true, at: nowISO(), targets: targetMeta };
    const { blob } = await encryptPhotoBundle(photos, payload, session.key);
    const res = await fetch(session.base + '/p/' + session.id + '/additions', { method: 'POST', body: blob });
    if (!res.ok) throw new Error('add ' + res.status);
    const out = await res.json().catch(() => ({}));
    m._additionsCount = out.count || ((m._additionsCount || 0) + 1);
    state.qrEdit = null; m.qrEdit = false; state.editingId = null; state.editSnapshot = null; state.editIsNew = false;
    (state.pendingPhotoAdd || new Set()).forEach((id) => { photoDel(id).catch(() => {}); bustUrl(id); });
    state.pendingPhotoAdd = new Set(); state.pendingPhotoDel = new Set();
    cleanupQrImportedPhotos(); syncEditLock();
    if (session.fromList) {
      await returnToListFromEdit(session.listTempId || null);
    } else {
      await downloadServerPhotos(m);
      await openGuide(m.id);
    }
    toast('追加しました。同じQRコードに反映されます');
    return m;
  } catch (e) {
    toast('保存できませんでした。ネット接続を確認して、もう一度登録してください');
    return null;
  } finally { busy(false); }
}
async function fetchAndMergeAdditions(m) {
  if (!m || !m.photoServer) return 0;
  const id = serverIdOfUrl(m.photoServer.url);
  try {
    const res = await fetch(photoServerBase() + '/p/' + id + '/additions', { cache: 'no-store' });
    if (!res.ok) return 0;
    const out = await res.json().catch(() => ({}));
    const items = Array.isArray(out.items) ? out.items : [];
    m._additionsCount = items.length;
    let addedPhotos = 0;
    for (const item of items) {
      try {
        const bytes = b64urlToBytes(item);
        const bundle = await decryptPhotoBundle(bytes, m.photoServer.key);
        const frag = bundle && bundle.manual;
        if (!frag || !frag.addition || !Array.isArray(frag.targets)) continue;
        /* 一覧を新しい順にするため、追加分の日時も覚える（旧追加分は保存日時） */
        const addedAt = String(frag.at || bundle.createdAt || '');
        if (addedAt && addedAt > String(m._latestAdditionAt || '')) m._latestAdditionAt = addedAt;
        const photosByTarget = new Map();
        ((bundle.photos) || []).forEach((ph) => {
          if (!ph || !ph.data) return;
          const mime = String(ph.mime || 'image/jpeg');
          if (!['image/jpeg','image/png','image/webp','image/gif'].includes(mime)) return;
          if (!/^[A-Za-z0-9_-]+$/.test(String(ph.data))) return;
          const b64 = b64Pad(String(ph.data).replace(/-/g, '+').replace(/_/g, '/'));
          const src = safePhotoSrc('data:' + mime + ';base64,' + b64);
          if (!src) return;
          const list = photosByTarget.get(ph.step) || [];
          list.push({ id: 'add-photo-' + ph.step + '-' + list.length + '-' + String(ph.data).slice(-8), src });
          photosByTarget.set(ph.step, list);
        });
        frag.targets.forEach((t, ti) => {
          const photos = photosByTarget.get(ti) || [];
          addedPhotos += photos.length;
          if (t.kind === 'new' && t.step) {
            const st = normalizeStep(t.step);
            st.photos = photos; st.photo = photos[0] || null;
            m.steps.push(st);
          } else if (t.kind === 'existing') {
            let st = (m.steps || []).find((x) => stepMemoText(x).slice(0, 80) === t.fingerprint) || (m.steps || [])[t.index];
            if (!st) { st = normalizeStep({}); m.steps.push(st); }
            st.photos = stepPhotos(st).concat(photos);
            st.photo = st.photos[0] || null;
            if (typeof t.photoFirst === 'boolean') st.photoFirst = t.photoFirst;
          }
        });
      } catch (e) { /* 壊れた追加分は飛ばす */ }
    }
    return addedPhotos;
  } catch (e) { return 0; }
}
let commitBusy = false;
async function commitQrEdit(m, silent) {
  const session = state.qrEdit;
  m.steps.forEach((st) => syncDesc(st));
  pruneEmptySteps(m);
  /* 写真も文字もないものは登録しない。空のポイントを消したままだと
   * 編集画面の入力欄と中身がずれるので、空のポイントを1つ戻す */
  if (!hasManualContent(m)) {
    ensureOneStep(m);
    renderSteps();
    toast('写真か文字か仕様の項目を入れてください。名前だけでは登録できません');
    return null;
  }
  const dirty = editDirty();
  if (!dirty) {
    await finishQrEditToGuide(m, true);
    if (!silent) toast('変更はありませんでした');
    return m;
  }
  if (session.addOnly) {
    const diff = qrAddOnlyDiff(m);
    if (!diff.nonAdditive) return commitQrAddition(m, session, diff);
    /* 削除・書き換えは共通パスワード必須 */
    const pw = await pwAsk('共通パスワード', '削除・書き換えには共通パスワードが要ります。追加だけならパスワードは要りません。', false);
    if (pw === null) { toast('削除・書き換えはパスワードが必要です'); return null; }
    let salt = m.qrPwSalt || '';
    if (!salt) {
      try { const r = await fetch(session.base + '/p/' + session.id + '/meta', { cache: 'no-store' }); const meta = await r.json().catch(() => null); salt = (meta && meta.editSalt) || ''; } catch (e) { salt = ''; }
    }
    if (!salt) { toast('このQRは編集パスワード付きで作られていないため、削除・書き換えはできません'); return null; }
    const token = await pwEditToken(pw, salt);
    const chk = await fetch(session.base + '/p/' + session.id + '/check', { method: 'POST', headers: { 'X-Edit-Token': token } }).catch(() => null);
    if (!chk || !chk.ok) { toastWrongPassword(); return null; }
    rememberSessionPw(pw); pwUnlocked.add('common');
    session.token = token; session.addOnly = false;
  }
  const note = (($('#mNote') || {}).value || '').trim();
  const byName = effectiveChangerName(m);
  if (byName) { m.updatedBy = byName; rememberChangerName(byName); }
  /* 空のQRの最初の登録：登録ボタンを押した今、編集パスワードを設定する。
   * 設定したパスワードがこのQRの編集パスワードになり、次からは
   * 知っている人だけが編集できる */
  let claimHeaders = null;
  if (session.claim) {
    /* 空QRの最初の登録はパスワードなしでできる。登録後はサーバー側で
     * 共通パスワードが付き、上書き・削除はパスワード必須になる */
    claimHeaders = { 'X-Claim-Register': '1' };
    const common = commonPwLocal();
    if (common) m.qrPwSalt = common.salt;
  }
  const beforeRev = { rev: m.rev, updated: m.updated, changeLog: m.changeLog };
  const rollbackRev = () => { m.rev = beforeRev.rev; m.updated = beforeRev.updated; m.changeLog = beforeRev.changeLog; };
  m.rev = (m.rev || 1) + 1;
  m.updated = nowISO();
  m.changeLog = (m.changeLog || []).concat([{
    at: m.updated, rev: m.rev, by: m.updatedBy || '', note: note || 'QRから編集', old: historyOldText(), oldData: historyOldData()
  }]).slice(-30);
  busy(true, 'サーバーに保存しています…');
  try {
    const photos = await collectServerPhotos(m);
    const { blob } = await encryptPhotoBundle(photos, serverManualOf(m), session.key);
    const res = await fetch(session.base + '/p/' + session.id, {
      method: 'PUT', body: blob,
      headers: session.claim
        ? { ...claimHeaders, 'X-Base-Version': String(session.version || 1), ...serverMetaHeaders(m, false) }
        : { 'X-Edit-Token': session.token, 'X-Base-Version': String(session.version || 1), 'X-Includes-Additions': String(m._additionsCount || 0), ...serverMetaHeaders(m, false) }
    });
    if (res.status === 409) {
      rollbackRev();
      toast('他の人が先に編集しています。QRコードを読み直してください');
      return null;
    }
    if (res.status === 410) { rollbackRev(); qrSummaryCacheRemove(session.id); toast('古いQRコードのため保存できませんでした。新しいQRコードを読み取ってください'); return null; }
    if (res.status === 403) { rollbackRev(); toast('パスワードが変わっているため保存できませんでした'); return null; }
    if (!res.ok) throw new Error('put ' + res.status);
    const out = await res.json().catch(() => ({}));
    if (session.claim) { m.emptyQr = false; m.qrOrigin = true; }
    /* 今この端末で登録・編集したばかりなので、登録直後の画面で
     * 「古いQRコードです」と警告しない（QRの中の文字が古いのは承知の上） */
    m.qrRev = m.rev;
    /* 表示用に写真をdata URLへ戻してから、端末に写した分を消す */
    applyServerBundle(m, { manual: serverManualOf(m), photos });
    m.serverVersion = out.version || (session.version || 1) + 1;
    (state.pendingPhotoAdd || new Set()).forEach((id) => { photoDel(id).catch(() => {}); bustUrl(id); });
    (state.pendingPhotoDel || new Set()).forEach((id) => { photoDel(id).catch(() => {}); bustUrl(id); });
    cleanupQrImportedPhotos();
    state.pendingPhotoAdd = new Set();
    state.pendingPhotoDel = new Set();
    state.qrEdit = null;
    m.qrEdit = false;
    state.editingId = null;
    state.editSnapshot = null;
    state.editIsNew = false;
    syncEditLock();
    if (session.fromList) {
      saveNow();
      await returnToListFromEdit(session.listTempId || null);
    } else {
      await openGuide(m.id);
    }
    if (!silent) toast('保存しました。同じQRコードに反映されます');
    return m;
  } catch (e) {
    rollbackRev();
    toast(e && String(e.message || '').startsWith('photo unreadable')
      ? photoUnreadableText(e, '保存')
      : '保存できませんでした。ネット接続を確認して、もう一度登録してください');
    return null;
  } finally { busy(false); }
}
async function finishQrEditToGuide(m, reload) {
  const fromList = !!(state.qrEdit && state.qrEdit.fromList);
  const listTempId = state.qrEdit ? state.qrEdit.listTempId : null;
  state.qrEdit = null;
  m.qrEdit = false;
  state.editingId = null;
  state.editSnapshot = null;
  state.editIsNew = false;
  if (reload) {
    const okDl = await downloadServerPhotos(m).catch(() => false);
    if (okDl) cleanupQrImportedPhotos();
  }
  syncEditLock();
  if (fromList) {
    saveNow();
    await returnToListFromEdit(listTempId || null);
    return;
  }
  await openGuide(m.id);
}
async function commitEdit(silent) {
  if (commitBusy) return null;
  commitBusy = true;
  const qrPath = !!(editManual() && state.qrEdit && editManual().qrEdit);
  const btn = $('#btnSaveBack');
  const restoreBtn = pressFeedback(btn, qrPath ? '登録中…' : '保存中…');
  if (qrPath) busy(true, 'サーバーに保存しています…');
  try {
    await nextPaint();
    return await commitEditInner(silent);
  } finally {
    commitBusy = false;
    if (qrPath) busy(false);
    restoreBtn();
  }
}
async function commitEditInner(silent) {
  flushEditorTagInput();
  const m = editManual();
  if (m && state.qrEdit && m.qrEdit) {
    return await commitQrEdit(m, silent);
  }
  if (!m || m.qrView || state.qrView) return goHome();
  m.steps.forEach((s) => syncDesc(s));
  pruneEmptySteps(m);
  if (!hasManualContent(m) && !m.builtin && !m.sample && !isBasicManual(m)) {
    /* 中身が空（名前・仕様・タグだけ含む）は登録できない。編集画面に留まる。
     * 写真だけ・文字だけは登録できる。やめたい時は「やめる」で破棄できる */
    ensureOneStep(m);
    renderSteps();
    toast('写真か文字か仕様の項目を入れてください。名前だけでは登録できません');
    return null;
  }
  if (isEmptyManual(m)) {
    /* 既存のメモリーを空にした時は、無言でメモリーごと消さない。
     * 消したい場合は削除ボタンを使う（空履歴から戻した場合もここで止まる） */
    let snapshotWasNonEmpty = false;
    try {
      snapshotWasNonEmpty = !!state.editSnapshot &&
        !isEmptyManual(JSON.parse(state.editSnapshot));
    } catch (e) { snapshotWasNonEmpty = false; }
    if (!state.editIsNew && snapshotWasNonEmpty) {
      ensureOneStep(m);
      renderSteps();
      toast(isProtectedBasicManual(m) ? '空のメモリーにはできません。基本の型替えは消せません' : '空のメモリーにはできません。消す場合は「このメモリーを削除」を使ってください');
      return null;
    }
    /* 新規の空のメモリーは保存しない */
    const prevSnapshot = state.editSnapshot;
    const prevIsNew = state.editIsNew;
    state.manuals = state.manuals.filter((x) => x.id !== m.id);
    state.editSnapshot = null;
    state.pendingPhotoAdd = new Set();
    state.editIsNew = false;
    flushPhotoDeletes();
    if (!saveNow()) {
      /* 保存失敗時は編集画面に留まる（空のメモリーを戻して再試行できるように） */
      if (!state.manuals.some((x) => x.id === m.id)) state.manuals.push(m);
      state.editSnapshot = prevSnapshot;
      state.editIsNew = prevIsNew;
      return null;
    }
    if (listEditReturn) await returnToListFromEdit(null); else goHome();
    if (!silent) toast('空のメモリーは保存しませんでした');
    return null;
  }
  const dirty = editDirty();
  flushPhotoDeletes();
  const noteInput = $('#mNote');
  const note = (noteInput && noteInput.value || '').trim();
  if (dirty) {
    const byName = effectiveChangerName(m);
    if (byName) { m.updatedBy = byName; rememberChangerName(byName); }
    if (m.sample) m.sample = false;
    try { if (isBasicManual(m)) m.basicEdited = true; } catch (e) { /* noop */ }
    if (state.editIsNew) {
      /* 新規メモリーの初回確定は Rev.1 で始める。空の旧内容の履歴も残さない */
      m.rev = 1;
      m.updated = nowISO();
      m.changeLog = (m.changeLog || []).filter((e) => e && e.oldData && !isEmptyHistoryData(e.oldData));
    } else {
      m.rev = (m.rev || 1) + 1;
      m.updated = nowISO();
      m.changeLog = (m.changeLog || []).concat([{
        at: m.updated, rev: m.rev, by: m.updatedBy || '', note: note || '内容を更新', old: historyOldText(), oldData: historyOldData()
      }]).slice(-30);
    }
  }
  state.editSnapshot = JSON.stringify(m);
  state.pendingPhotoAdd = new Set();
  state.editIsNew = false;
  /* 保存できなかったら編集画面に留まる。「確定しました」もサーバー同期もしない。
   * 版上げ・履歴は済んでいるので、再確定で二重に上がらない（snapshot更新済み） */
  if (dirty && m.emptyQr && !isEmptyManual(m)) m.emptyQr = false;
  if (!saveNow()) return null;
  /* QRを作ったことがあるメモリーは、同じQRのままサーバー側も更新する */
  const syncDone = dirty ? syncServerManual(m).then((r) => {
    if (r === 'ok') toast('QRコードにも反映しました');
    else if (r === 'conflict') toast('サーバー側が新しくなっているため、QR側は更新していません');
    else if (r === 'failed') toast('QR側に反映できませんでした。ネット接続を確認してください');
  }) : null;
  if (listEditReturn) {
    if (syncDone) await syncDone;
    await returnToListFromEdit(null);
  } else {
    goHome(false, m.id);
  }
  if (!silent) toast(dirty ? '登録しました' : '登録しました（変更なし）');
  return m;
}
async function cancelEdit() {
  flushEditorTagInput();
  const m = editManual();
  if (!m || ((m.qrView || state.qrView) && !(state.qrEdit && m.qrEdit))) return goHome();
  if (editDirty()) {
    const ok = await ask('この画面で変えた内容を破棄して、開いた時点に戻しますか？\n（自動保存された分も元に戻り、版も上がりません）', { ok: 'やめる', danger: true, key: 'cancel-edit' });
    if (!ok) return;
  }
  discardEdit();
}
/* v147: 保存せずに戻ろうとしたら「保存しますか？」を出す。
 * 戻る連打でも確認は1枚だけ（実行中フラグ＋askのkey合流） */
let leaveEditRunning = false;
async function leaveEdit() {
  if (leaveEditRunning) return;
  leaveEditRunning = true;
  try {
    flushEditorTagInput();
    const m = editManual();
    if (!m || ((m.qrView || state.qrView) && !(state.qrEdit && m.qrEdit))) return goHome();
    m.steps.forEach((st) => syncDesc(st));
    /* 写真も文字もない（名前・仕様・タグだけ）と登録できないため、
     * そのまま保存しようとすると編集画面に閉じ込められて戻るボタンが
     * 反応しないように見える。新規なら破棄して戻り、既存を空にした
     * 場合は破棄して戻るか確認する */
    if (!hasManualContent(m) && !m.builtin && !m.sample && !isBasicManual(m)) {
      if (state.editIsNew || !editDirty()) return await discardEdit();
      const r2 = await ask('写真か文字か仕様の項目がないため登録できません。保存しないで戻りますか？', { title: '登録できません', ok: '保存しないで戻る', cancel: '編集に戻る', key: 'leave-edit-empty' });
      if (r2 === true) return await discardEdit();
      return;
    }
    if (!editDirty()) return await commitEdit();
    const r = await ask('変更した内容があります。', { title: '保存しますか？', ok: '保存する', cancel: '保存しない', third: '編集に戻る', key: 'leave-edit' });
    if (r === true) return await commitEdit();
    if (r === false) return await discardEdit();
    /* 編集に戻る：何もしない */
  } finally {
    leaveEditRunning = false;
  }
}
async function discardEdit() {
  const m = editManual();
  if (m && state.qrEdit && m.qrEdit) {
    const added = Array.from(state.pendingPhotoAdd || []);
    state.pendingPhotoAdd = new Set();
    state.pendingPhotoDel = new Set();
    const okDl = await downloadServerPhotos(m).catch(() => false);
    if (okDl) {
      added.forEach((id) => { photoDel(id).catch(() => {}); bustUrl(id); });
      cleanupQrImportedPhotos();
      await finishQrEditToGuide(m, false);
    } else {
      /* サーバーから読み直せない時は、開いた時点の内容に戻して表示する */
      added.forEach((id) => { photoDel(id).catch(() => {}); bustUrl(id); });
      if (state.editSnapshot) {
        const snap = JSON.parse(state.editSnapshot);
        const keep = { photoServer: m.photoServer, qrPwSalt: m.qrPwSalt, qrViewPwSalt: m.qrViewPwSalt, qrManualId: m.qrManualId, serverVersion: m.serverVersion, qrRev: m.qrRev };
        Object.assign(m, normalizeManual(snap), keep);
        m.qrView = true;
      }
      await finishQrEditToGuide(m, false);
    }
    toast('変更を破棄しました');
    return;
  }
  if (!m || m.qrView || state.qrView) return goHome();
  (state.pendingPhotoAdd || new Set()).forEach((id) => { photoDel(id); bustUrl(id); });
  if (state.editIsNew) {
    state.manuals = state.manuals.filter((x) => x.id !== m.id);
  } else if (state.editSnapshot) {
    try { Object.assign(m, normalizeManual(JSON.parse(state.editSnapshot))); } catch (e) { /* noop */ }
  }
  state.pendingPhotoDel = new Set();
  state.pendingPhotoAdd = new Set();
  state.editIsNew = false;
  state.editingId = null;
  saveNow();
  if (listEditReturn) await returnToListFromEdit(null); else goHome(false, m.id);
  toast('変更を破棄しました');
}

/* v155: 編集画面でも改行ごとの番号が見えるよう、入力欄の左に番号を並べる。
 * 長い行が折り返しても番号がずれないよう、同じ幅・文字で測って高さを合わせる。 */
let memoMirror = null;
function updateMemoNums(el) {
  /* 番号は普段付けない。「整理する」を押した時だけ文に番号が付く */
  const wrap = el.closest('.memo-wrap');
  const nums = wrap && wrap.querySelector('.memo-nums');
  if (nums) nums.innerHTML = '';
}
function autoGrow(el) {
  if (!el || el.tagName !== 'TEXTAREA') return;
  // 入力欄の中でスクロールさせず、打った文字が全部見える高さにする（上限なし）
  el.style.height = 'auto';
  const cs = getComputedStyle(el);
  const border = (parseFloat(cs.borderTopWidth) || 0) + (parseFloat(cs.borderBottomWidth) || 0);
  el.style.height = (el.scrollHeight + border) + 'px';
  el.scrollTop = 0;
  if (el.classList.contains('memo-inp')) updateMemoNums(el);
}
function autoGrowEditor() {
  $$('#screenEditor textarea.inp').forEach(autoGrow);
}
// フォント読み込み後・画面幅が変わった後も全体が見えるよう測り直す
let autoGrowTimer = null;
function scheduleAutoGrow() {
  clearTimeout(autoGrowTimer);
  autoGrowTimer = setTimeout(() => requestAnimationFrame(autoGrowEditor), 60);
}
window.addEventListener('resize', scheduleAutoGrow);
window.addEventListener('orientationchange', scheduleAutoGrow);
if (document.fonts && document.fonts.ready) document.fonts.ready.then(scheduleAutoGrow);

function powerLabel(v) {
  return v === 'on' ? 'ON' : v === 'off' ? 'OFF' : v === 'warn' ? '注意' : '';
}
function stepPowerList(s) {
  return POWER_AXES.map((a) => ({ ...a, v: (s.power || {})[a.key] })).filter((x) => x.v);
}
function powerChips(s) {
  const list = stepPowerList(s);
  if (!list.length) return '';
  return `<div class="power-row">${list.map((x) =>
    `<span class="pchip ${x.v}">${x.name} <b>${powerLabel(x.v)}</b></span>`
  ).join('')}</div>`;
}
function powerText(s) {
  return stepPowerList(s).map((x) => `${x.name}${powerLabel(x.v)}`).join(' ');
}
function powerEditorHTML(s) {
  return `<div class="power-edit">${POWER_AXES.map((a) => {
    const cur = (s.power || {})[a.key] || '';
    const opts = [['', '—'], ['on', 'ON'], ['off', 'OFF'], ['warn', '注意']]
      .map(([v, t]) => `<option value="${v}"${cur === v ? ' selected' : ''}>${t}</option>`).join('');
    return `<label>${a.name}<select data-power="${a.key}">${opts}</select></label>`;
  }).join('')}</div>`;
}

function renderSteps() {
  const m = editManual();
  if (!m) return;
  renderQrGauge();
  const basicNote = $('#basicMachineNote');
  if (isBasicManual(m)) {
    const shown = basicMachineSteps(m).length;
    { const sc = $('#stepCount'); if (sc) sc.textContent = `${m.steps.length}（表示${shown}）`; }
    if (basicNote) {
      basicNote.hidden = false;
      basicNote.textContent = `表示では、選んだ機械（成形機・冷却・取り出し機）の確認が差し込まれて全${shown}ポイントになります。ここで編集できるのは元の${m.steps.length}ポイントで、差し込み分は編集できません。機械の選択は表示画面の「扱う機械」で変えられます。`;
    }
  } else {
    { const sc = $('#stepCount'); if (sc) sc.textContent = `${m.steps.length}`; }
    if (basicNote) basicNote.hidden = true;
  }
  const wrap = $('#stepList');
  wrap.innerHTML = '';
  m.steps.forEach((s, i) => {
    wrap.appendChild(stepCard(s, i, m.steps.length));
  });
  hydrateImages(wrap);
  $$('textarea.inp', wrap).forEach(autoGrow);
  requestAnimationFrame(() => $$('textarea.inp', wrap).forEach(autoGrow));
  m.steps.forEach((s) => {
    stepPhotos(s).forEach((ph) => hydrateResetButton(s, ph.id));
  });
}

async function hydrateResetButton(s, photoId) {
  const card = $(`.step-card[data-step="${CSS.escape(String(s.id))}"]`);
  if (!card) return;
  const btn = card.querySelector(`[data-act="photo-reset"][data-photo="${CSS.escape(String(photoId))}"]`);
  if (!btn) return;
  const rec = await photoGet(photoId);
  btn.hidden = !(rec && rec.orig);
}

function descRowsHtml(s) {
  const items = descItemsOf(s);
  const count = descRowTotal(s);
  let html = '';
  let no = 0;
  for (let di = 0; di < count; di++) {
    const item = items[di] || { text: '', red: false, bold: false, warn: false };
    if (!item.warn) no++;
    // 削除ボタンは入力済み・注意点・追加した空き番号だけに出す（デフォルトの1つは消せない）
    const canDel = !!String(item.text || '').trim() || item.warn || (!item.warn && no > 1);
    html += `<div class="desc-row${item.warn ? ' is-warn' : ''}">
      <span class="desc-no" title="長押しで順番を変える">${item.warn ? '⚠' : no + '.'}</span>
      <textarea class="inp desc-inp${item.red ? ' is-red' : ''}${item.bold ? ' is-bold' : ''}" data-desc-item="${di}" rows="1" maxlength="1000" placeholder="${item.warn ? '注意点' : '手順' + no}"></textarea>
      <button class="icon-btn sm danger desc-del" type="button" data-act="del-desc" data-desc-del="${di}" aria-label="${item.warn ? 'この注意点を削除' : 'この手順を削除'}"${canDel ? '' : ' hidden'}>✕</button>
    </div>`;
  }
  return html;
}

function stepCard(s, i, total) {
  const card = document.createElement('section');
  card.className = 'step-card';
  card.dataset.step = s.id;

  const photos = stepPhotos(s);
  const photoBlock = `<div class="photo-list">
      ${photos.map((ph, pi) => `<div class="photo-wrap">
         <button class="photo-frame" type="button" data-act="annotate" data-photo="${esc(ph.id)}" aria-label="写真${pi + 1}を直す">
           <img class="step-img" data-img="${esc(ph.id)}" data-size="full" alt="ポイントの写真${pi + 1}">
         </button>
         <button class="photo-del-x" type="button" data-act="photo-del" data-photo="${esc(ph.id)}" aria-label="この写真を1枚消す">✕</button>
         <div class="photo-tools">
           <span class="photo-count">${pi + 1}枚目</span>
           <button class="btn tiny" type="button" data-act="annotate" data-photo="${esc(ph.id)}">写真を直す</button>
           <button class="btn tiny danger" type="button" data-act="photo-del" data-photo="${esc(ph.id)}">写真を削除</button>
           <button class="btn tiny" type="button" data-act="photo-reset" data-photo="${esc(ph.id)}" hidden>線なしに戻す</button>
         </div>
       </div>`).join('')}
      <div class="photo-add">
         <div class="photo-add-btns">
           ${photos.length >= 10
             ? '<p class="photo-warn">写真・イラストは10枚までです</p>'
             : `<button class="btn primary photo-btn" type="button" data-act="photo-add">＋ 写真・イラストを追加</button>`}
         </div>
         <p class="photo-warn">写真・イラストは10枚まで（今${photos.length}枚）・オフラインでは見えません</p>
       </div>
    </div>`;
  const photoNote = '';

  const textBlock = `
    <label class="fl">
      <span class="memo-wrap"><span class="memo-nums" aria-hidden="true"></span><textarea class="inp memo-inp" data-f="memo" rows="3" maxlength="3000" aria-label="注意・ポイント（置き場も残せます）" placeholder="例：水を流すのを忘れない&#10;例：空箱は棚の2段目&#10;（「整理する」で番号が付きます）"></textarea></span>
    </label>
    <div class="memo-tidy-row"><button class="btn tiny danger" type="button" data-act="memo-del-one">1個消す</button><button class="btn tiny soft" type="button" data-act="memo-tidy">整理する</button>${tidyUndoByStep.has(s.id) ? '<button class="btn tiny soft" type="button" data-act="memo-tidy-undo">元に戻す</button>' : ''}<button class="btn tiny soft memo-fmt-toggle" type="button" data-act="fmt-toggle" aria-expanded="false">文字の設定</button></div>
    <div class="memo-fmt" hidden></div>`;
  const orderRow = `<div class="step-order-row" role="group" aria-label="写真と文字の並び">
      <span class="step-order-label">並び</span>
      <div class="seg step-order-seg">
        <button type="button" data-act="order-text-first" class="${s.photoFirst ? '' : 'on'}" aria-pressed="${s.photoFirst ? 'false' : 'true'}">文字→写真</button>
        <button type="button" data-act="order-photo-first" class="${s.photoFirst ? 'on' : ''}" aria-pressed="${s.photoFirst ? 'true' : 'false'}">写真→文字</button>
      </div>
    </div>`;
  card.innerHTML = `
    <div class="step-head">
      <span class="step-no" title="長押しで順番を変える">${i + 1}</span>
      <span class="spacer"></span>
      <button class="icon-btn sm danger" type="button" data-act="del" aria-label="このポイントを削除">✕</button>
    </div>
    ${photos.length ? orderRow : ''}
    ${s.photoFirst ? photoBlock + textBlock : textBlock + photoBlock}${photoNote}`;

  const memo = card.querySelector('[data-f="memo"]');
  memo.value = stepMemoText(s);

  return card;
}

/* 文字の装飾（太字・赤字・注意）。普段は閉じた「文字の設定」の中だけに出す */
function memoFmtRowsHTML(s) {
  const lines = stepMemoLines(s);
  if (!lines.length) return '<p class="memo-fmt-empty">文字を書くと、行ごとに太字・赤字・注意を選べます</p>';
  const btn = (li, kind, label, on) =>
    `<button type="button" class="memo-fmt-btn${on ? ' on' : ''}" data-act="fmt-set" data-fmt-line="${li}" data-fmt-kind="${kind}" aria-pressed="${on ? 'true' : 'false'}">${label}</button>`;
  return lines.map((x, li) => `<div class="memo-fmt-row">
      <span class="memo-fmt-text${x.bold ? ' is-bold' : ''}${x.red ? ' is-red' : ''}${x.warn ? ' is-warn' : ''}">${esc(x.text)}</span>
      <span class="memo-fmt-btns">${btn(li, 'bold', '太字', x.bold)}${btn(li, 'red', '赤字', x.red)}${btn(li, 'warn', '注意', x.warn)}</span>
    </div>`).join('');
}
function refreshMemoFmt(card, s) {
  const box = card && card.querySelector('.memo-fmt');
  if (box && !box.hidden) box.innerHTML = memoFmtRowsHTML(s);
}
function checkRow(c, ci) {
  const row = document.createElement('div');
  row.className = 'check-row';
  row.innerHTML = `
    <span class="check-box drag-grip" aria-hidden="true" title="長押しで順番を変える">≡</span>
    <textarea class="inp sm" rows="1" maxlength="80" data-check="${ci}" placeholder="確認することを書く"></textarea>
    <button class="icon-btn sm danger" type="button" data-act="delcheck" data-check="${ci}" aria-label="この項目を削除">✕</button>`;
  row.querySelector('textarea').value = c.label;
  return row;
}

/* ---------- 品質基準・不良サンプル（編集） ---------- */
function findQuality(id) {
  const m = editManual();
  if (!m) return null;
  return (m.quality || []).find((q) => q.id === id) || null;
}

function renderQuality() {
  const m = editManual();
  const wrap = $('#qualityList');
  if (!m || !wrap) return;
  const list = m.quality || [];
  const count = $('#qualityCount');
  if (count) count.textContent = list.length ? `${list.length}件` : '';
  wrap.innerHTML = '';
  if (!list.length) {
    const p = document.createElement('p');
    p.className = 'q-empty';
    p.textContent = 'まだ登録されていません。「＋ 品質基準・不良サンプルを追加」から、ショートやバリの不良見本・外観の基準を写真つきで残せます（写真なしでもOK）。';
    wrap.appendChild(p);
    return;
  }
  list.forEach((q) => wrap.appendChild(qualityCard(q)));
  hydrateImages(wrap);
  list.forEach((q) => hydrateQualityReset(q));
  $$('textarea.inp', wrap).forEach(autoGrow);
}

function qualityCard(q) {
  const t = qualityType(q.type);
  const card = document.createElement('section');
  card.className = 'q-card';
  card.dataset.quality = q.id;
  const photos = q.photos || [];
  const photoBlock = photos.length
    ? `<div class="q-photos">${photos.map((p) => `
        <figure class="q-photo">
          <button class="photo-frame" type="button" data-act="q-zoom" data-photo="${esc(p.id)}" aria-label="写真を拡大">
            <img class="step-img" data-img="${esc(p.id)}" data-size="full" alt="不良サンプル・品質基準の写真">
          </button>
          <button class="photo-del-x" type="button" data-act="q-photo-del" data-photo="${esc(p.id)}" aria-label="この写真を1枚消す">✕</button>
          <figcaption class="q-photo-tools">
            <button class="btn tiny" type="button" data-act="q-annotate" data-photo="${esc(p.id)}">写真を直す</button>
            <button class="btn tiny danger" type="button" data-act="q-photo-del" data-photo="${esc(p.id)}">写真を削除</button>
            <button class="btn tiny" type="button" data-act="q-reset" data-photo="${esc(p.id)}" hidden>印なしに戻す</button>
          </figcaption>
        </figure>`).join('')}
      </div>`
    : '';
  card.innerHTML = `
    <div class="q-head">
      <span class="q-badge ${t.key}">${esc(t.label)}</span>
      <span class="drag-grip" aria-hidden="true" title="長押しで順番を変える">≡</span>
      <span class="spacer"></span>
      <button class="icon-btn sm danger" type="button" data-act="q-del" aria-label="この項目を削除">✕</button>
    </div>
    <div class="q-types" role="group" aria-label="種別">
      ${QUALITY_TYPES.map((x) => `<button type="button" data-act="q-type" data-type="${x.key}" class="${x.key === q.type ? 'on' : ''}">${esc(x.label)}</button>`).join('')}
    </div>
    <label class="fl">タイトル
      <textarea class="inp" data-qf="title" rows="1" maxlength="60" placeholder="例：ショートショット（充填不足）の不良サンプル"></textarea>
    </label>
    ${photoBlock}
    <div class="q-photo-add">
      <span class="q-photo-count">${photos.length ? photos.length + '枚' : ''}</span>
    </div>
    <label class="fl">判定基準・確認ポイント
      <textarea class="inp" data-qf="criteria" rows="3" maxlength="1200" placeholder="例：先端・末端が欠けている／光沢がない／面がざらつく → 不良。良品は面が均一で光沢がある。"></textarea>
    </label>`;
  card.querySelector('[data-qf="title"]').value = q.title;
  card.querySelector('[data-qf="criteria"]').value = q.criteria;
  return card;
}

async function hydrateQualityReset(q) {
  const card = $(`.q-card[data-quality="${CSS.escape(String(q.id))}"]`);
  if (!card) return;
  for (const btn of $$('[data-act="q-reset"]', card)) {
    const rec = await photoGet(btn.dataset.photo);
    btn.hidden = !(rec && rec.orig);
  }
}

function addQuality() {
  const m = editManual();
  if (!m) return;
  m.quality = m.quality || [];
  const q = normalizeQuality({ type: 'ng' });
  m.quality.push(q);
  touch(m);
  saveNow();
  renderQuality();
  const card = $(`.q-card[data-quality="${CSS.escape(String(q.id))}"]`);
  if (card) {
    card.scrollIntoView({ block: 'center', behavior: 'smooth' });
    const inp = card.querySelector('[data-qf="title"]');
    if (inp) setTimeout(() => inp.focus(), 200);
  }
}

function qualityInputHandler(e) {
  const card = e.target.closest('.q-card');
  if (!card) return;
  const q = findQuality(card.dataset.quality);
  if (!q) return;
  const f = e.target.dataset.qf;
  if (!f) return;
  if (f === 'title') { q.title = e.target.value; autoGrow(e.target); }
  else if (f === 'criteria') { q.criteria = e.target.value; autoGrow(e.target); }
  touch(editManual());
  scheduleSave();
}

async function qualityClickHandler(e) {
  const btn = e.target.closest('button[data-act]');
  if (!btn) return;
  const card = btn.closest('.q-card');
  if (!card) return;
  const m = editManual();
  const q = findQuality(card.dataset.quality);
  if (!m || !q) return;
  const act = btn.dataset.act;

  if (act === 'q-type') {
    q.type = btn.dataset.type;
    touch(m);
    saveNow();
    renderQuality();
    return;
  }
  if (act === 'q-photo-add') return openQualityPhotoSheet(q.id);
  if (act === 'q-zoom') return openZoom(btn.dataset.photo);
  if (act === 'q-annotate') return openAnnotator(btn.dataset.photo);
  if (act === 'q-photo-del') {
    const ok = await ask('この写真を削除しますか？', { ok: '削除', danger: true, key: 'delete-photo:' + btn.dataset.photo });
    if (!ok) return;
    state.pendingPhotoDel.add(btn.dataset.photo);
    q.photos = (q.photos || []).filter((p) => p.id !== btn.dataset.photo);
    touch(m);
    saveNow();
    renderQuality();
    return;
  }
  if (act === 'q-reset') {
    const ok = await ask('写真を、線を引く前の状態に戻しますか？', { ok: '元に戻す' });
    if (!ok) return;
    const rec = await photoGet(btn.dataset.photo);
    if (!rec || !rec.orig) return toast('元の写真が残っていません');
    await photoPut({ ...rec, full: rec.orig, thumb: rec.origThumb || rec.thumb, orig: null, origThumb: null, annStrokes: null });
    bustUrl(rec.id);
    refreshPhotoEls(rec.id);
    renderQuality();
    toast('元の写真に戻しました');
    return;
  }
  if (act === 'q-del') {
    const ok = await ask(`「${q.title || qualityType(q.type).label}」を削除しますか？（写真も消えます）`, { ok: '削除', danger: true, key: 'delete-quality:' + q.id });
    if (!ok) return;
    (q.photos || []).forEach((p) => state.pendingPhotoDel.add(p.id));
    m.quality = (m.quality || []).filter((x) => x.id !== q.id);
    touch(m);
    saveNow();
    renderQuality();
    return;
  }
}

/* ---------- 編集モードのイベント ---------- */
function stepInputHandler(e) {
  const card = e.target.closest('.step-card');
  if (!card) return;
  const s = findStep(card.dataset.step);
  if (!s) return;

  // 番号付きメモリー（注意点も同じ並び）
  if (e.target.dataset.descItem !== undefined && e.target.tagName === 'TEXTAREA') {
    const di = +e.target.dataset.descItem;
    const items = descItemsOf(s);
    while (items.length <= di) items.push({ text: '', red: false, bold: false, warn: false });
    items[di].text = e.target.value;
    // 入力したらその場で✕削除ボタンを出す（空に戻したら隠す。注意点と追加行は出したまま）
    const delBtn = e.target.closest('.desc-row')?.querySelector('[data-act="del-desc"]');
    if (delBtn) delBtn.hidden = !(e.target.value.trim() || items[di].warn || di >= 3);
    // 空の番号は保存データから外し、残りは詰めて番号がずれないようにする
    s.desc = descPlainText(items);
    autoGrow(e.target);
    touch(editManual());
    scheduleSave();
    return;
  }

  // 動力状態のセレクト
  if (e.target.dataset.power) {
    const key = e.target.dataset.power;
    s.power = s.power || {};
    if (e.target.value) s.power[key] = e.target.value;
    else delete s.power[key];
    touch(editManual());
    scheduleSave();
    return;
  }

  const f = e.target.dataset.f;
  if (f === 'memo') {
    e.target.dataset.memoTouched = '1';
    setStepMemoText(s, e.target.value);
    autoGrow(e.target);
    touch(editManual());
    scheduleSave();
    return;
  }
  if (f === 'first') {
    s.first = !!e.target.checked;
    touch(editManual());
    scheduleSave();
    return;
  }
  if (f) {
    if (f === 'hazards') s.hazards = normalizeHazards(e.target.value);
    else s[f] = e.target.value;
    if (e.target.tagName === 'TEXTAREA') autoGrow(e.target);
    touch(editManual());
    scheduleSave();
  }
  if (e.target.dataset.check !== undefined && e.target.tagName === 'TEXTAREA') {
      autoGrow(e.target);
    const idx = +e.target.dataset.check;
    if (s.checks[idx]) {
      s.checks[idx].label = e.target.value;
      touch(editManual());
      scheduleSave();
    }
  }
}

function moveStep(id, dir) {
  const m = editManual();
  if (!m) return;
  const i = m.steps.findIndex((s) => s.id === id);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= m.steps.length) return;
  const [x] = m.steps.splice(i, 1);
  m.steps.splice(j, 0, x);
  touch(m);
  scheduleSave();
  renderSteps();
  const el = $(`.step-card[data-step="${CSS.escape(String(id))}"]`);
  if (el) el.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
}

/* 赤字／太字：下の小さいボタンをタッチ→文字をタッチで、そのメモリーだけ赤字／太字になる（もう一度で戻る） */
function refreshFmtBars() {
  $$('.step-card').forEach((card) => {
    const armed = state.fmtArm && state.fmtArm.stepId === card.dataset.step;
    const items = card.querySelector('.desc-items');
    if (items) items.classList.toggle('fmt-armed', !!armed);
    card.querySelectorAll('[data-act="fmt-arm"]').forEach((b) => {
      const on = !!armed && b.dataset.fmt === state.fmtArm.kind;
      b.classList.toggle('on', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    const hint = card.querySelector('.fmt-hint');
    if (hint) hint.textContent = armed ? (state.fmtArm.kind === 'red' ? '赤字' : '太字') + 'にしたい手順をタッチ' : '押して手順をタッチ';
  });
}

let fmtDown = null;
function fmtDescPointerHandler(e) {
  if (!state.fmtArm) return;
  const ta = e.target.closest ? e.target.closest('textarea[data-desc-item]') : null;
  if (!ta) return;
  const card = ta.closest('.step-card');
  if (!card || card.dataset.step !== state.fmtArm.stepId) return; /* 押したポイントだけ */
  const st = findStep(card.dataset.step);
  if (!st) return;
  if (e.type === 'pointerdown') { fmtDown = { x: e.clientX, y: e.clientY, ta }; return; }
  if (e.type !== 'pointerup' || !fmtDown || fmtDown.ta !== ta) return;
  const moved = Math.hypot(e.clientX - fmtDown.x, e.clientY - fmtDown.y);
  fmtDown = null;
  if (moved > 12) return; /* スクロール目的のタッチでは変えない */
  // 文字タッチでキーボードを開かず、その場で赤字／太字にする
  e.preventDefault();
  const kind = state.fmtArm.kind;
  const di = +ta.dataset.descItem;
  const items = descItemsOf(st);
  while (items.length <= di) items.push({ text: '', red: false, bold: false, warn: false });
  items[di][kind] = !items[di][kind];
  ta.classList.toggle(kind === 'red' ? 'is-red' : 'is-bold', !!items[di][kind]);
  toast((kind === 'red' ? '赤字' : '太字') + (items[di][kind] ? 'にしました' : 'を戻しました'));
  state.fmtArm = null;
  refreshFmtBars();
  touch(editManual());
  scheduleSave();
}

async function stepClickHandler(e) {
  const btn = e.target.closest('button');
  if (!btn) {
    const memo = e.target.closest ? e.target.closest('[data-f="memo"]') : null;
    if (memo) memo.dataset.memoTouched = '1';
    return;
  }

  if (btn.dataset.act === 'fmt-arm') {
    const c = btn.closest('.step-card');
    if (!c) return;
    const kind = btn.dataset.fmt === 'bold' ? 'bold' : 'red';
    // 同じボタンをもう一度タッチで解除。文字タッチ待ちの間だけボタンが目立つ
    state.fmtArm = (state.fmtArm && state.fmtArm.stepId === c.dataset.step && state.fmtArm.kind === kind)
      ? null : { stepId: c.dataset.step, kind };
    refreshFmtBars();
    return;
  }
  if (btn.dataset.act === 'del-desc') {
    const c = btn.closest('.step-card');
    const st = c && findStep(c.dataset.step);
    if (!st) return;
    const di = +btn.dataset.descDel;
    const items = descItemsOf(st);
    const target = items[di];
    const wasWarn = !!(target && target.warn);
    const totalBefore = descRowTotal(st);
    if (di < items.length) items.splice(di, 1);
    // 行数を1つ減らす（メモリー1つ＋注意点の分より下にはしない）
    const warnsAfter = items.filter((x) => x.warn).length;
    state.descRowCounts[st.id] = Math.max(1 + warnsAfter, totalBefore - 1);
    st.desc = descPlainText(items);
    if (state.fmtArm && state.fmtArm.stepId === st.id) state.fmtArm = null;
    touch(editManual());
    scheduleSave();
    renderSteps();
    toast(wasWarn ? '注意点を削除しました' : '手順を削除しました');
    return;
  }
  if (btn.dataset.act === 'add-desc' || btn.dataset.act === 'add-warn') {
    const c = btn.closest('.step-card');
    const st = c && findStep(c.dataset.step);
    if (!st) return;
    if (btn.dataset.act === 'add-warn') {
      const items = descItemsOf(st);
      // 入力済みのメモリー（と注意点）のすぐ下に注意点の行を足す。未入力の番号より下には置かない
      let at = items.length;
      while (at > 0 && !String(items[at - 1].text || '').trim()) at--;
      const totalBefore = descRowTotal(st);
      items.splice(at, 0, { text: '', red: false, bold: false, warn: true });
      state.descRowCounts[st.id] = totalBefore + 1;
      touch(editManual());
      scheduleSave();
      renderSteps();
      const card2 = $(`.step-card[data-step="${CSS.escape(String(st.id))}"]`);
      const row = card2 ? card2.querySelector(`textarea[data-desc-item="${CSS.escape(String(at))}"]`) : null;
      if (row) { row.focus(); row.scrollIntoView({ block: 'center', behavior: 'smooth' }); }
      return;
    }
    if (btn.dataset.act === 'add-desc') {
      if (descProcRows(st) >= MAX_DESC_ITEMS) return toast('手順は3つまでです。入り切らないことは「その他」に書いてください');
      const cur = descRowTotal(st);
      state.descRowCounts[st.id] = cur + 1;
      renderSteps();
      const card2 = $(`.step-card[data-step="${CSS.escape(String(st.id))}"]`);
      const rows = card2 ? $$('[data-desc-item]', card2).filter((el) => el.tagName === 'TEXTAREA') : [];
      const last = rows[rows.length - 1];
      if (last) { last.focus(); last.scrollIntoView({ block: 'center', behavior: 'smooth' }); }
      return;
    }
    return;
  }
  if (btn.dataset.act === 'insert-after') return insertStepAfter(btn.dataset.step);
  if (btn.dataset.act === 'quick-photo') return openPhotoSheet(btn.closest('.step-card').dataset.step);
  if (btn.dataset.act === 'order-text-first' || btn.dataset.act === 'order-photo-first') {
    const st = findStep(btn.closest('.step-card').dataset.step);
    if (!st) return;
    const next = btn.dataset.act === 'order-photo-first';
    if (!!st.photoFirst === next) return;
    st.photoFirst = next;
    touch(editManual());
    scheduleSave();
    renderSteps();
    return;
  }
  if (btn.dataset.act === 'fmt-toggle') {
    const card = btn.closest('.step-card');
    const st = card && findStep(card.dataset.step);
    const box = card && card.querySelector('.memo-fmt');
    if (!st || !box) return;
    box.hidden = !box.hidden;
    btn.setAttribute('aria-expanded', box.hidden ? 'false' : 'true');
    if (!box.hidden) box.innerHTML = memoFmtRowsHTML(st);
    return;
  }
  if (btn.dataset.act === 'fmt-set') {
    const card = btn.closest('.step-card');
    const st = card && findStep(card.dataset.step);
    if (!st) return;
    /* 旧形式（other / warn）も1つの文章にそろえてから装飾を付ける */
    setStepMemoText(st, stepMemoText(st));
    const li = +btn.dataset.fmtLine;
    const kind = btn.dataset.fmtKind;
    if (!['bold', 'red', 'warn'].includes(kind)) return;
    if (li === 0) {
      st.titleFmt = normalizeFmt(st.titleFmt);
      st.titleFmt[kind] = !st.titleFmt[kind];
      if (kind === 'warn' && !st.titleFmt.warn) st.title = stripWarnMark(st.title);
    } else {
      const item = descItemsOf(st)[li - 1];
      if (!item) return;
      item[kind] = !item[kind];
      syncDesc(st);
    }
    touch(editManual());
    scheduleSave();
    const memo = card.querySelector('[data-f="memo"]');
    if (memo) { memo.value = stepMemoText(st); autoGrow(memo); }
    refreshMemoFmt(card, st);
    return;
  }
  if (btn.dataset.act === 'photo-add') return openPhotoSheet(btn.closest('.step-card').dataset.step);
  if (btn.dataset.act === 'quick-mark') {
    const st = findStep(btn.closest('.step-card').dataset.step);
    return openAnnotator(st && stepPhotos(st).length ? stepPhotos(st)[0].id : '');
  }
  if (btn.dataset.act === 'focus-desc' || btn.dataset.act === 'focus-warn') {
    const c = btn.closest('.step-card');
    const f = c.querySelector(btn.dataset.act === 'focus-desc' ? '[data-f="desc"]' : '[data-f="warn"]');
    if (f) { f.scrollIntoView({ block: 'center', behavior: 'smooth' }); f.focus(); }
    return;
  }

  const card = btn.closest('.step-card');
  if (!card) return;
  const id = card.dataset.step;
  const act = btn.dataset.act;
  const s = findStep(id);

  if (act === 'up') return moveStep(id, -1);
  if (act === 'down') return moveStep(id, 1);

  if (act === 'del') {
    const m = editManual();
    const idx = m.steps.findIndex((x) => x.id === id);
    const ok = await ask(m.toolsOnly ? `道具・部品${idx + 1}を削除しますか？（写真も消えます）` : `ポイント${idx + 1}を削除しますか？（写真も消えます）`, { ok: '削除', danger: true, key: 'delete-step:' + id });
    if (!ok) return;
    if (s) stepPhotos(s).forEach((ph) => state.pendingPhotoDel.add(ph.id));
    m.steps.splice(idx, 1);
    touch(m);
    saveNow();
    renderSteps();
    return;
  }

  if (act === 'pick-camera') return pickPhoto(id, 'camera');
  if (act === 'pick-album') return pickPhoto(id, 'album');
  if (act === 'annotate') return openAnnotator(btn.dataset.photo || (s && stepPhotos(s).length ? stepPhotos(s)[0].id : ''));
  if (act === 'photo-del') {
    const ok = await ask('この写真を削除しますか？', { ok: '削除', danger: true, key: 'delete-photo:' + btn.dataset.photo });
    if (!ok) return;
    if (s && btn.dataset.photo) {
      state.pendingPhotoDel.add(btn.dataset.photo);
      setStepPhotos(s, stepPhotos(s).filter((ph) => ph.id !== btn.dataset.photo));
    }
    touch(editManual());
    saveNow();
    renderSteps();
    return;
  }
  if (act === 'photo-reset') {
    const ok = await ask('写真を、線を引く前の状態に戻しますか？', { ok: '元に戻す' });
    if (!ok) return;
    const rec = await photoGet(btn.dataset.photo || (stepPhotos(s)[0] || {}).id);
    if (!rec || !rec.orig) return toast('元の写真が残っていません');
    const next = { ...rec, full: rec.orig, thumb: rec.origThumb || rec.thumb, orig: null, origThumb: null, annStrokes: null };
    await photoPut(next);
    bustUrl(rec.id);
    refreshPhotoEls(rec.id);
    renderSteps();
    toast('元の写真に戻しました');
    return;
  }
  if (act === 'memo-del-one') return deleteMemoOneLine(id);
  if (act === 'memo-tidy') return tidyMemo(id);
  if (act === 'memo-tidy-undo') return undoTidyMemo(id);
  if (act === 'tidy') return tidyStep(id);
  if (act === 'prompt') return copyPrompt(id);

  if (act === 'addcheck') {
    s.checks.push({ id: uid('c_'), label: '' });
    touch(editManual());
    scheduleSave();
    renderSteps();
    const card2 = $(`.step-card[data-step="${CSS.escape(String(id))}"]`);
    if (card2) {
      const inputs = card2.querySelectorAll('textarea[data-check]');
      const last = inputs[inputs.length - 1];
      if (last) { last.focus(); last.scrollIntoView({ block: 'center', behavior: 'smooth' }); }
    }
    return;
  }
  if (act === 'delcheck') {
    const ci = +btn.dataset.check;
    s.checks.splice(ci, 1);
    touch(editManual());
    scheduleSave();
    renderSteps();
    return;
  }
}

/* ---------- ポイントの挿入・写真の選択 ---------- */
function insertStepAfter(id) {
  const m = editManual();
  if (!m) return;
  const i = m.steps.findIndex((s) => s.id === id);
  const s = normalizeStep({});
  m.steps.splice(i + 1, 0, s);
  touch(m);
  saveNow();
  renderSteps();
  const card = $(`.step-card[data-step="${CSS.escape(String(s.id))}"]`);
  if (card) {
    card.scrollIntoView({ block: 'center', behavior: 'smooth' });
    const inp = card.querySelector('[data-f="memo"]');
    if (inp) setTimeout(() => inp.focus(), 200);
  }
}

/* ---------- 工場の機械イラスト（客先名・製品名・製品番号なし） ---------- */
const FACTORY_ILLUSTRATIONS = [
  ['molding-machine','射出成形機','成形機 機械','machine'],['mold','金型','型','mold'],
  ['crane','クレーン','吊る 玉掛け','crane'],
  ['empty-box','空箱置き場','箱 棚','shelf-box'],['flexible-container','フレコン','ランナー 袋','bag'],
  ['takeout','取り出し機','ロボット','robot'],['dryer','乾燥機','材料 乾燥','dryer'],
  ['material','材料袋','ペレット 原料','material'],['mold-storage','金型置き場','型置き場 棚','shelf-mold'],
  ['tools','工具置き場','工具 スパナ','tools'],['pipes','配管','ホース 継手','pipes'],
  ['cooling-water','冷却水','水 温調','water'],['hot-runner','ホットランナー','ヒーター ノズル','hot'],
  ['valve-gate','バルブゲート','バルブ ゲート','valve'],['core','中子','コア','core'],
  ['ejector','エジェクター','突き出し ピン','ejector'],['runner','ランナー','スプルー','runner'],
  ['defect','不良置き場','不良 箱','defect'],['cleaning','掃除','清掃 ほうき','cleaning'],
  ['inspection','点検','確認 チェック','inspection'],['temperature','温度計','温度 温調','gauge'],
  ['heater','ヒーター','加熱','heater'],['hydraulic','油圧','油圧ユニット','hydraulic'],
  ['air','エア','空気 コンプレッサー','air'],['conveyor','コンベア','ベルト','conveyor'],
  ['pallet','パレット','荷物','pallet'],['cardboard','段ボール','箱 梱包','cardboard'],
  ['safety-gear','手袋・保護具','ヘルメット 安全','safety'],['emergency-stop','非常停止','停止 ボタン','estop'],
  ['shelf-level-top','棚の上段','置き場 棚 箱 フレコン 場所','shelf-level-top','置き場・場所'],
  ['shelf-level-middle','棚の中段','置き場 棚 箱 フレコン 場所','shelf-level-middle','置き場・場所'],
  ['shelf-level-bottom','棚の下段','置き場 棚 箱 フレコン 場所','shelf-level-bottom','置き場・場所'],
  ['shelf-left','棚の左側','置き場 棚 箱 フレコン 場所','place-left','置き場・場所'],
  ['shelf-right','棚の右側','置き場 棚 箱 フレコン 場所','place-right','置き場・場所'],
  ['shelf-back','奥の棚','置き場 棚 箱 フレコン 場所','place-back','置き場・場所'],
  ['shelf-front','手前の棚','置き場 棚 箱 フレコン 場所','place-front','置き場・場所'],
  ['boxes-row','箱を横並び','置き場 棚 箱 フレコン 場所','boxes-row','置き場・場所'],
  ['boxes-column','箱を縦並び','置き場 棚 箱 フレコン 場所','boxes-column','置き場・場所'],
  ['boxes-stack','箱を積み重ね','置き場 棚 箱 フレコン 場所','boxes-stack','置き場・場所'],
  ['box-left','箱は左','置き場 棚 箱 フレコン 場所','boxes-left','置き場・場所'],
  ['box-right','箱は右','置き場 棚 箱 フレコン 場所','boxes-right','置き場・場所'],
  ['box-back','箱は奥','置き場 棚 箱 フレコン 場所','boxes-back','置き場・場所'],
  ['box-front','箱は手前','置き場 棚 箱 フレコン 場所','boxes-front','置き場・場所'],
  ['flex-left','フレコンは左','置き場 棚 箱 フレコン 場所','flex-left','置き場・場所'],
  ['flex-right','フレコンは右','置き場 棚 箱 フレコン 場所','flex-right','置き場・場所'],
  ['flex-back','フレコンは奥','置き場 棚 箱 フレコン 場所','flex-back','置き場・場所'],
  ['flex-front','フレコンは手前','置き場 棚 箱 フレコン 場所','flex-front','置き場・場所'],
  ['flex-two','フレコン2つ','置き場 棚 箱 フレコン 場所','flex-two','置き場・場所'],
  ['flex-aisle','フレコンは通路側','置き場 棚 箱 フレコン 場所','flex-aisle','置き場・場所'],
  ['empty-box-top','空箱は上','置き場 棚 箱 フレコン 場所','shelf-level-top','置き場・場所'],
  ['empty-box-bottom','空箱は下','置き場 棚 箱 フレコン 場所','shelf-level-bottom','置き場・場所'],
  ['tools-wall','工具は壁','置き場 棚 箱 フレコン 場所','tools-wall','置き場・場所'],
  ['tools-drawer','工具は引き出し','置き場 棚 箱 フレコン 場所','tools-drawer','置き場・場所'],
  ['mold-bottom','金型は下段','置き場 棚 箱 フレコン 場所','shelf-level-bottom','置き場・場所'],
  ['mold-back','金型は奥','置き場 棚 箱 フレコン 場所','place-back','置き場・場所'],
  ['material-left','材料は左','置き場 棚 箱 フレコン 場所','place-left','置き場・場所'],
  ['material-right','材料は右','置き場 棚 箱 フレコン 場所','place-right','置き場・場所'],
  ['storage-entrance','置き場は入口側','置き場 棚 箱 フレコン 場所','place-entrance','置き場・場所'],
  ['storage-exit','置き場は出口側','置き場 棚 箱 フレコン 場所','place-exit','置き場・場所'],
  ['control-panel','成形機の操作盤','操作盤 画面 ボタン','panel','機械・金型'],
  ['mold-open-close','金型の開閉','金型 開く 閉める','mold-open','機械・金型'],
  ['clamp-force','型締め','型締力 クランプ','clamp-force','機械・金型'],
  ['nozzle','ノズル','射出 ノズル','nozzle','機械・金型'],
  ['screw','スクリュー','射出 スクリュー','screw','機械・金型'],
  ['hopper','ホッパー','材料 ホッパー','hopper','機械・金型'],
  ['crusher','粉砕機','粉砕 ランナー','crusher','機械・金型'],
  ['runner-crusher','ランナー粉砕','ランナー 粉砕','crusher','機械・金型'],
  ['takeout-chuck','取出機のチャック','取出機 チャック','takeout-chuck','機械・金型'],
  ['vacuum','真空','真空 吸着','vacuum','機械・金型'],
  ['air-blow','エアブロー','エア 吹く','air-blow','機械・金型'],
  ['water-pipes','水配管','水 配管 ホース','pipes','機械・金型'],
  ['valve-wheel','バルブ','バルブ 開閉','valve-wheel','機械・金型'],
  ['pressure-gauge','圧力計','圧力 メーター','gauge','機械・金型'],
  ['temp-controller','温度調節機','温調 温度','temp-controller','機械・金型'],
  ['hydraulic-unit','油圧ユニット','油圧 ユニット','hydraulic','機械・金型'],
  ['lubrication','潤滑','油 潤滑','lubrication','機械・金型'],
  ['grease','グリス','グリス 油','grease','機械・金型'],
  ['wrench','レンチ','工具 レンチ スパナ','wrench','工具・吊り具'],
  ['hex-wrench','六角レンチ','工具 六角','hex','工具・吊り具'],
  ['screwdriver','ドライバー','工具 ドライバー','screwdriver','工具・吊り具'],
  ['hammer','ハンマー','工具 ハンマー','hammer','工具・吊り具'],
  ['sling','吊り具','吊る 玉掛け','sling','工具・吊り具'],
  ['wire-rope','ワイヤー','吊る ワイヤー','wire','工具・吊り具'],
  ['shackle','シャックル','吊る シャックル','shackle','工具・吊り具'],
  ['forklift','フォークリフト','運ぶ 荷物','forklift','置き場・場所'],
  ['cart','台車','運ぶ 台車','cart','置き場・場所'],
  ['shelf','棚','棚 置き場','shelf','置き場・場所'],
  ['label','ラベル','ラベル 貼る','label','検査・表示'],
  ['barcode','バーコード','バーコード 読む','barcode','検査・表示'],
  ['caliper','ノギス','検査 測る','caliper','検査・表示'],
  ['micrometer','マイクロメーター','検査 測る','micrometer','検査・表示'],
  ['scale','はかり','重さ 測る','scale','検査・表示'],
  ['light','照明','明かり ライト','light','置き場・場所'],
  ['ventilation','換気','換気 ファン','ventilation','置き場・場所'],
  ['vacuum-cleaner','掃除機','掃除 吸う','vacuum-cleaner','作業・安全'],
  ['broom','ほうき','掃除 ほうき','broom','作業・安全'],
  ['trash','ゴミ箱','ゴミ 捨てる','trash','作業・安全'],
  ['exit-sign','非常口','非常口 出口','exit-sign','安全・注意'],
  ['extinguisher','消火器','火事 消火器','extinguisher','安全・注意'],
  ['helmet','ヘルメット','安全 保護具','helmet','安全・注意'],
  ['gloves','手袋','安全 保護具','gloves','安全・注意'],
  ['glasses','保護メガネ','安全 保護具','glasses','安全・注意'],
  ['earplugs','耳栓','安全 保護具','earplugs','安全・注意'],
  ['mask','マスク','安全 保護具','mask','安全・注意'],
  ['safety-shoes','安全靴','安全 保護具','shoes','安全・注意'],
  ['warning','注意','注意 危険','warning','安全・注意'],
  ['prohibited','禁止','禁止 ダメ','prohibited','安全・注意'],
  ['confirm','確認','確認 チェック','confirm','方向・順番'],
  ['complete','完了','完了 終わり','complete','方向・順番'],
  ['sequence','順番','順番 手順','sequence','方向・順番'],
  ['left-right','左右','左 右 方向','left-right','方向・順番'],
  ['up-down','上下','上 下 方向','up-down','方向・順番'],
  ['east','東側','東 方向','east','方向・順番'],
  ['west','西側','西 方向','west','方向・順番'],
  ['entrance','入口','入口 入る','entrance','方向・順番'],
  ['exit-place','出口','出口 出る','exit-place','方向・順番'],
  ['drain-water','水を流す','水 流す 型替え前','drain-water','作業・安全'],
  ['stop-water','水を止める','水 止める バルブ','stop-water','作業・安全'],
  ['power-on','電源を入れる','電源 入れる','power-on','作業・安全'],
  ['power-off','電源を切る','電源 切る','power-off','作業・安全'],
  ['door-close','扉を閉める','扉 閉める 安全扉','door-close','作業・安全'],
  ['door-open','扉を開ける','扉 開ける 安全扉','door-open','作業・安全'],
  ['photo-place','写真の場所','場所 ここ','photo-place','方向・順番'],
  ['arrow','矢印','矢印 方向','arrow','方向・順番'],
  ['flex-two-row','フレコンが2つ並んでる','ふれこん ふたつ ならんでる フレコン 2つ 並ぶ','flex-two','置き場・場所'],
  ['runner-colors-product','いろんな色のランナー（製品も込み）','らんなー いろ 製品 せいひん 色々','runner-colors','機械・金型'],
  ['lift','リフト','りふと フォークリフト ふぉーくりふと','forklift','置き場・場所'],
  ['tent-house-one','テントハウス（1つバージョン）','てんとはうす テント ひとつ','tent-one','置き場・場所'],
  ['tent-house-two','テントハウス（2つバージョン）','てんとはうす テント ふたつ','tent-two','置き場・場所'],
  ['raw-material-bag','原料袋','げんりょうぶくろ げんりょう ふくろ 材料袋','material','置き場・場所'],
  ['conveyor-long','コンベアー','こんべあー こんべあ ベルト','conveyor','機械・金型'],
  ['temp-controller-short','温調機','おんちょうき 温度調節機 おんど','temp-controller','機械・金型'],
  ['chiller','チラー','ちらー 冷却 冷やす','chiller','機械・金型'],
  ['dryer-old','乾燥機（古いタイプ）','かんそうき ふるい 古い','dryer-old','機械・金型'],
  ['pellet-colors','ペレット（いろんな色）','ぺれっと いろ 色々 原料','pellet-colors','置き場・場所'],
  ['mold-maintenance-house','金型メンテハウス','きんがた めんてはうす メンテナンス','maintenance-house','置き場・場所'],
  ['runner-red','赤いランナー','あかい らんなー 赤','runner-red','機械・金型'],
  ['runner-blue','青いランナー','あおい らんなー 青','runner-blue','機械・金型'],
  ['runner-yellow','黄色いランナー','きいろい らんなー 黄','runner-yellow','機械・金型'],
  ['runner-black','黒いランナー','くろい らんなー 黒','runner-black','機械・金型'],
  ['runner-white','白いランナー','しろい らんなー 白','runner-white','機械・金型'],
  ['runner-clear','透明なランナー','とうめい らんなー 透明','runner-clear','機械・金型'],
  ['pellet-red','赤いペレット','あかい ぺれっと','pellet-red','置き場・場所'],
  ['pellet-blue','青いペレット','あおい ぺれっと','pellet-blue','置き場・場所'],
  ['pellet-black','黒いペレット','くろい ぺれっと','pellet-black','置き場・場所'],
  ['pellet-white','白いペレット','しろい ぺれっと','pellet-white','置き場・場所'],
  ['water-leak','水漏れ','みずもれ 水 漏れる','water-leak','作業・安全'],
  ['oil-leak','油漏れ','あぶらもれ 油 漏れる','oil-leak','作業・安全'],
  ['strange-sound','異音','いおん 音 おかしい','strange-sound','作業・安全'],
  ['temp-high','温度が高い','おんど たかい 熱い','temp-high','作業・安全'],
  ['temp-low','温度が低い','おんど ひくい 冷たい','temp-low','作業・安全'],
  ['clogged','詰まり','つまり 詰まる','clogged','作業・安全'],
  ['dirty','汚れ','よごれ 汚い','dirty','作業・安全'],
  ['scratch','傷','きず 傷つく','scratch','作業・安全'],
  ['rust','錆','さび 錆びる','rust','作業・安全'],
  ['loose','緩み','ゆるみ 緩む ボルト','loose','作業・安全'],
  ['chip','欠け','かけ 欠ける','chip','作業・安全'],
  ['burr','バリ','ばり 不良','burr','作業・安全'],
  ['short-shot','ショート','しょーと 充填不足 不良','short-shot','作業・安全'],
  ['burn','焼け','やけ 焦げ 不良','burn','作業・安全'],
  ['silver-streak','銀条','ぎんじょう 不良','silver-streak','作業・安全'],
  ['sink-mark','ヒケ','ひけ 不良','sink-mark','作業・安全'],
  ['warp','反り','そり 曲がる 不良','warp','作業・安全'],
  ['color-uneven','色ムラ','いろむら 色 不良','color-uneven','作業・安全'],
  ['mix-ok','混ぜてよい','まぜてよい 混ぜる OK','mix-ok','作業・安全'],
  ['mix-ng','混ぜてはいけない','まぜてはいけない 混ぜない NG','mix-ng','作業・安全'],
  ['put-in','入れる','いれる 入れる','put-in','方向・順番'],
  ['take-out-action','出す','だす 出す','take-out-action','方向・順番'],
  ['raise','上げる','あげる 上げる','raise','方向・順番'],
  ['lower','下げる','さげる 下げる','lower','方向・順番'],
  ['turn','回す','まわす 回す','turn','方向・順番'],
  ['push','押す','おす 押す','push','方向・順番'],
  ['pull','引く','ひく 引く','pull','方向・順番'],
  ['wait','待つ','まつ 待つ','wait','方向・順番'],
  ['call-person','人を呼ぶ','ひとをよぶ 呼ぶ 確認','call-person','作業・安全'],
  ['two-person','二人作業','ふたりさぎょう 二人','two-person','作業・安全'],
  ['use-crane','クレーンを使う','くれーん つかう 吊る','crane','作業・安全'],
  ['no-forklift','リフト禁止','りふと きんし フォークリフト禁止','no-forklift','安全・注意'],
  ['machine-front','成形機の正面','せいけいき しょうめん 前','machine-front','機械・金型'],
  ['machine-back','成形機の裏側','せいけいき うらがわ 後ろ','machine-back','機械・金型'],
  ['machine-left','成形機の左側','せいけいき ひだりがわ','machine-left','機械・金型'],
  ['machine-right','成形機の右側','せいけいき みぎがわ','machine-right','機械・金型'],
  ['mold-closed','金型が閉じた状態','きんがた とじた 閉める','mold-closed','機械・金型'],
  ['mold-open-state','金型が開いた状態','きんがた あいた 開く','mold-open','機械・金型'],
  ['door-front','扉の前','とびら まえ 安全扉','door-close','置き場・場所'],
  ['aisle','通路','つうろ 道','aisle','置き場・場所'],
  ['wall-side','壁側','かべがわ 壁','wall-side','置き場・場所'],
  ['window-side','窓側','まどがわ 窓','window-side','置き場・場所'],
  ['stairs','階段','かいだん 上る','stairs','置き場・場所'],
  ['office','事務所','じむしょ 部屋','office','置き場・場所'],
  ['cooling-hose-simple','冷却ホース（シンプルな黄色と青）','れいきゃくほーす きいろ あお 水','hose-simple','機械・金型'],
  ['cooling-hose-1','冷却ホース 1セット','れいきゃくほーす 1せっと 水','hose-1','機械・金型'],
  ['cooling-hose-2','冷却ホース 2セット','れいきゃくほーす 2せっと 水','hose-2','機械・金型'],
  ['cooling-hose-3','冷却ホース 3セット','れいきゃくほーす 3せっと 水','hose-3','機械・金型'],
  ['cooling-hose-4','冷却ホース 4セット','れいきゃくほーす 4せっと 水','hose-4','機械・金型'],
  ['cooling-hose-5','冷却ホース 5セット','れいきゃくほーす 5せっと 水','hose-5','機械・金型'],
  ['cooling-hose-6','冷却ホース 6セット','れいきゃくほーす 6せっと 水','hose-6','機械・金型'],
  ['cooling-hose-7','冷却ホース 7セット','れいきゃくほーす 7せっと 水','hose-7','機械・金型'],
  ['cooling-hose-8','冷却ホース 8セット','れいきゃくほーす 8せっと 水','hose-8','機械・金型'],
  ['cooling-hose-8plus','冷却ホース 8セット以上','れいきゃくほーす 8せっと いじょう 水','hose-8plus','機械・金型'],
  ['coupler','カプラ','かぷら 継手 エア 水','coupler','機械・金型'],
  ['air-long','エアー','えあー えあ 空気','air','機械・金型'],
  ['wes','ウエス','うえす 布 拭く','wes','作業・安全']
];
/* チャック位置はイラスト選択には出さない。「チャック位置を追加」から直接タッチ図を開く */
const CHUCK_ITEM=['chuck-square','チャック位置','ちゃっく','chuck-square','チャック位置'];
function factoryIllustrationNorm(text) {
  return String(text || '').toLowerCase()
    .replace(/[ァ-ヶ]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0x60))
    .replace(/[ぁぃぅぇぉっゃゅょゎ]/g, (ch) => ({'ぁ':'あ','ぃ':'い','ぅ':'う','ぇ':'え','ぉ':'お','っ':'つ','ゃ':'や','ゅ':'ゆ','ょ':'よ','ゎ':'わ'}[ch] || ch))
    .replace(/[ー・\s　]/g, '');
}
const FACTORY_ILLUSTRATION_ALIASES = {
  'molding-machine':'せいけいき 射出成形機','mold':'きんがた かた','crane':'くれーん つる','chuck':'ちゃっく いち',
  'empty-box':'からばこ おきば','flexible-container':'ふれこん','takeout':'とりだしき','dryer':'かんそうき',
  'material':'ざいりょうぶくろ げんりょう','mold-storage':'きんがたおきば','tools':'こうぐおきば','pipes':'はいかん',
  'cooling-water':'れいきゃくすい みず','hot-runner':'ほっとらんなー','valve-gate':'ばるぶげーと','core':'なかご こあ',
  'ejector':'えじぇくたー つきだし','runner':'らんなー','defect':'ふりょうおきば','cleaning':'そうじ','inspection':'てんけん',
  'temperature':'おんどけい','heater':'ひーたー','hydraulic':'ゆあつ','air':'えあ','conveyor':'こんべあ こんべあー',
  'pallet':'ぱれっと','cardboard':'だんぼーる','safety-gear':'てぶくろ ほごぐ','emergency-stop':'ひじょうていし'
};
function factoryIllustrationCategory(item) {
  if (item[4]) return item[4];
  if (['empty-box','flexible-container','material','mold-storage','tools','pipes','cooling-water','defect','pallet','cardboard'].includes(item[0])) return '置き場・場所';
  if (['cleaning','inspection','safety-gear'].includes(item[0])) return '作業・安全';
  return '機械・金型';
}
function factoryIllustrationSvg(item) {
  const kind=item[3], name=item[1];
  const dark=currentTheme()==='dark';
  const grad=dark?['#353249','#283248','#1e2d3d']:['#f7f8ff','#e8ecf7','#dbe5f3'];
  const glass=dark?'rgba(28,32,45,.40)':'rgba(255,255,255,.42)';
  const glassLine=dark?'rgba(255,255,255,.18)':'rgba(255,255,255,.68)';
  if(kind==='chuck-square'){
    const plate=dark?'#8296ad':'#c7d3df';
    const pill=dark?'rgba(255,255,255,.12)':'rgba(255,255,255,.58)';
    const pillLine=dark?'rgba(255,255,255,.55)':'rgba(71,92,116,.55)';
    const pillInk=dark?'#ffffff':'#243447';
    const sideBg=dark?'rgba(248,250,252,.94)':'rgba(255,255,255,.78)';
    const hose=(x,y,n)=>`<rect x="${x-54}" y="${y-34}" width="108" height="68" rx="12" fill="${pill}" stroke="${pillLine}" stroke-width="3"/><text x="${x}" y="${y+2}" text-anchor="middle" dominant-baseline="middle" font-family="sans-serif" font-size="29" font-weight="700" fill="${pillInk}">吸着${n}</text>`;
    return `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="1024" viewBox="0 0 640 1024"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${grad[0]}"/><stop offset=".46" stop-color="${grad[1]}"/><stop offset="1" stop-color="${grad[2]}"/></linearGradient></defs><rect width="640" height="1024" fill="url(#g)"/><rect x="14" y="14" width="612" height="996" rx="18" fill="${glass}" stroke="${glassLine}" stroke-width="2"/><rect x="64" y="56" width="512" height="792" rx="14" fill="${plate}" stroke="${dark?'rgba(255,255,255,.55)':'rgba(71,92,116,.35)'}" stroke-width="4"/>${hose(58,238,1)}${hose(58,382,2)}${hose(582,238,1)}${hose(582,382,2)}<rect x="64" y="872" width="512" height="104" rx="14" fill="${sideBg}" stroke="${glassLine}" stroke-width="2"/><line x1="320" y1="872" x2="320" y2="976" stroke="${dark?'#334155':'#64748b'}" stroke-width="3"/><text x="192" y="926" text-anchor="middle" dominant-baseline="middle" font-family="sans-serif" font-size="54" font-weight="800" fill="#111827">LH</text><text x="448" y="926" text-anchor="middle" dominant-baseline="middle" font-family="sans-serif" font-size="54" font-weight="800" fill="#111827">RH</text></svg>`;
  }
  const R=(x,y,w,h,f,r=14)=>`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${f}"/>`;
  const C=(x,y,r,f)=>`<circle cx="${x}" cy="${y}" r="${r}" fill="${f}"/>`;
  const L=(x1,y1,x2,y2,s,w=14)=>`<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${s}" stroke-width="${w}" stroke-linecap="round"/>`;
  const P=(d,f)=>`<path d="${d}" fill="${f}"/>`;
  const O=(x,y,r,s,w=5)=>`<circle cx="${x}" cy="${y}" r="${r}" fill="none" stroke="${s}" stroke-width="${w}"/>`;
  const S=(d,s,w=14)=>`<path d="${d}" fill="none" stroke="${s}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
  const steel=dark?'#aebdd0':'#8fa5ba', darkC=dark?'#4b5b72':'#52677e', blue=dark?'#7fa6cf':'#6f96bd', orange=dark?'#e79a5b':'#dd843f', yellow=dark?'#d9b96f':'#c99b3f', teal=dark?'#70b8ae':'#4f9d94', red=dark?'#e08a82':'#cf6a61', pale=dark?'#e6edf5':'#cfdce8';
  let a='';
  const shelf=(inner)=>`${R(120,105,28,330,darkC,8)}${R(652,105,28,330,darkC,8)}${R(95,225,610,20,yellow,8)}${R(95,360,610,20,yellow,8)}${inner}`;
  const boxes=[0,1].flatMap(r=>[0,1].map(c=>R(190+c*230,145+r*135,190,72,[blue,teal,steel][(r+c)%3],12)+R(225+c*230,168+r*135,18,34,'rgba(255,255,255,.35)',5)+R(285+c*230,168+r*135,18,34,'rgba(255,255,255,.35)',5))).join('');
  const molds=[0,1].flatMap(r=>[0,1].map(c=>R(185+c*235,140+r*135,195,78,steel,12)+L(282+c*235,140+r*135,282+c*235,218+r*135,orange,7)+C(282+c*235,132+r*135,17,'none')+S(`M265 ${132+r*135} a17 17 0 1 1 34 0`,pale,8))).join('');
  const shelfLevel=(level)=>{const ys=[150,270,390];return `${R(120,80,28,390,darkC,8)}${R(652,80,28,390,darkC,8)}${ys.map(y=>R(95,y+72,610,18,yellow,8)).join('')}${ys.map((y,i)=>R(210,y,380,66,i===level?orange:steel,14)).join('')}`;};
  const boxAt=(x,y,c=blue)=>R(x,y,170,105,c,14)+L(x+85,y,x+85,y+105,'rgba(255,255,255,.45)',9);
  const flexAt=(x,y,scale=1)=>`${S(`M${x+35*scale} ${y+55*scale} C${x+30*scale} ${y} ${x+85*scale} ${y} ${x+90*scale} ${y+55*scale}`,pale,15*scale)}${S(`M${x+130*scale} ${y+55*scale} C${x+135*scale} ${y} ${x+190*scale} ${y} ${x+185*scale} ${y+55*scale}`,pale,15*scale)}${P(`M${x} ${y+55*scale} L${x+220*scale} ${y+55*scale} L${x+245*scale} ${y+245*scale} L${x-25*scale} ${y+245*scale} Z`,'#e8e0cf')}`;
  const placeMap=(pos)=>{const pts={left:[190,260],right:[610,260],back:[400,145],front:[400,385],entrance:[165,385],exit:[635,145]};const q=pts[pos]||pts.left;return `${R(105,80,590,370,darkC,26)}${L(105,265,695,265,'#33465f',10)}${L(400,80,400,450,'#33465f',10)}${C(q[0],q[1],58,orange)}${C(q[0],q[1],24,'#fff')}${S(`M${q[0]} ${q[1]-105} V${q[1]-68} M${q[0]-24} ${q[1]-90} L${q[0]} ${q[1]-62} L${q[0]+24} ${q[1]-90}`,yellow,15)}`;};
  if(kind==='shelf-level-top') a=shelfLevel(0);
  else if(kind==='shelf-level-middle') a=shelfLevel(1);
  else if(kind==='shelf-level-bottom') a=shelfLevel(2);
  else if(kind.startsWith('hose-')){
    const n=kind==='hose-simple'?1:kind==='hose-8plus'?9:Math.max(1,Math.min(8,parseInt(kind.slice(5),10)||1));
    const cols=[yellow,blue];
    a=`${R(105,85,590,350,darkC,24)}${Array.from({length:n},(_,i)=>{const x=150+(i%3)*185,y=135+Math.floor(i/3)*105,c=cols[i%2];return S(`M${x} ${y+55} C${x+45} ${y-25} ${x+105} ${y-25} ${x+150} ${y+55}`,c,20)+C(x,y+55,17,steel)+C(x+150,y+55,17,steel)}).join('')}${kind==='hose-8plus'?C(400,452,18,orange)+S('M382 452 H418 M400 434 V470',pale,10):''}`;
  }
  else if(kind.startsWith('place-')) a=placeMap(kind.slice(6));
  else if(kind==='boxes-row') a=`${boxAt(105,215,blue)}${boxAt(315,215,teal)}${boxAt(525,215,orange)}`;
  else if(kind==='boxes-column') a=`${boxAt(315,70,blue)}${boxAt(315,205,teal)}${boxAt(315,340,orange)}`;
  else if(kind==='boxes-stack') a=`${boxAt(190,330,blue)}${boxAt(420,330,teal)}${boxAt(305,205,orange)}${boxAt(305,85,yellow)}`;
  else if(kind==='boxes-left') a=`${boxAt(120,215,orange)}${boxAt(470,215,steel)}`;
  else if(kind==='boxes-right') a=`${boxAt(160,215,steel)}${boxAt(510,215,orange)}`;
  else if(kind==='boxes-back') a=`${boxAt(315,80,orange)}${boxAt(315,330,steel)}`;
  else if(kind==='boxes-front') a=`${boxAt(315,80,steel)}${boxAt(315,330,orange)}`;
  else if(kind==='flex-left') a=`${flexAt(105,145)}${flexAt(475,180,.78)}`;
  else if(kind==='flex-right') a=`${flexAt(145,180,.78)}${flexAt(475,145)}`;
  else if(kind==='flex-back') a=`${flexAt(290,55,.82)}${flexAt(290,300,.62)}`;
  else if(kind==='flex-front') a=`${flexAt(290,55,.62)}${flexAt(290,245,.82)}`;
  else if(kind==='flex-two') a=`${flexAt(95,145)}${flexAt(485,145)}`;
  else if(kind==='flex-aisle') a=`${R(330,70,140,390,'#33465f',18)}${flexAt(65,160,.82)}${flexAt(545,160,.82)}`;
  else if(kind==='tools-wall') a=`${R(110,75,580,385,darkC,24)}${[0,1,2,3,4].flatMap(r=>[0,1,2,3,4,5,6,7].map(c=>C(160+c*68,125+r*70,7,'#1d2939'))).join('')}${S('M245 145 C195 190 220 255 270 245 L365 390',steel,32)}${R(455,130,34,180,red,15)}${R(545,130,34,180,blue,15)}`;
  else if(kind==='tools-drawer') a=`${R(150,95,500,360,darkC,24)}${[0,1,2].map(i=>R(190,135+i*105,420,78,i===1?orange:steel,16)+R(345,165+i*105,110,18,darkC,9)).join('')}`;
  else switch(kind){

    case 'machine': a=`${R(90,150,210,235,darkC,24)}${P('M150 150 L205 75 L260 150 Z',pale)}${R(285,205,180,34,steel,17)}${R(455,105,250,280,'rgba(180,200,220,.28)',22)}${R(490,140,78,210,steel,14)}${R(585,140,78,210,steel,14)}${L(576,140,576,350,orange,8)}${R(320,265,105,105,'#26364a',16)}${R(340,285,65,42,'#62b6c9',8)}${C(350,350,10,teal)}${C(380,350,10,yellow)}${C(410,350,10,red)}${R(80,390,650,34,'#182233',12)}`;break;
    case 'mold': a=`${R(145,105,205,300,steel,20)}${R(450,105,205,300,steel,20)}${R(205,165,85,180,darkC,36)}${R(510,165,85,180,darkC,36)}${L(350,170,450,170,pale,12)}${L(350,340,450,340,pale,12)}${S('M145 160 C55 230 70 390 155 430',blue,15)}${S('M655 160 C745 230 730 390 645 430',red,15)}${C(247,82,20,'none')}${S('M227 82 a20 20 0 1 1 40 0',pale,9)}${C(552,82,20,'none')}${S('M532 82 a20 20 0 1 1 40 0',pale,9)}`;break;
    case 'crane': a=`${R(70,90,660,34,darkC,12)}${R(95,120,610,42,yellow,8)}${R(105,120,42,330,darkC,8)}${R(653,120,42,330,darkC,8)}${R(340,145,120,58,darkC,18)}${L(380,205,380,285,pale,8)}${L(420,205,420,285,pale,8)}${R(355,280,90,48,yellow,14)}${S('M400 328 C400 365 445 365 438 338',pale,12)}${L(400,355,245,405,pale,8)}${L(400,355,555,405,pale,8)}${R(205,400,390,72,steel,14)}${L(400,400,400,472,orange,8)}`;break;
    case 'shelf-box': a=shelf(boxes);break;
    case 'shelf-mold': a=shelf(molds);break;
    case 'bag': a=`${S('M245 190 C235 75 340 65 350 180',pale,24)}${S('M455 180 C465 65 570 75 560 190',pale,24)}${P('M205 190 L600 190 L650 445 L155 445 Z','#e8e0cf')}${S('M300 190 C285 300 290 380 310 445','#c9bda6',8)}${S('M500 190 C515 300 510 380 490 445','#c9bda6',8)}${R(500,300,92,58,'#fff',8)}${L(520,320,572,320,steel,8)}${L(520,340,560,340,steel,8)}${R(180,448,110,28,'#8a5a35',7)}${R(350,448,110,28,'#8a5a35',7)}${R(520,448,110,28,'#8a5a35',7)}`;break;
    case 'robot': a=`${R(95,105,610,34,yellow,14)}${R(120,105,36,300,darkC,9)}${R(644,105,36,300,darkC,9)}${C(375,170,34,darkC)}${C(435,170,34,darkC)}${R(382,195,46,155,steel,12)}${R(340,345,130,38,'#26364a',16)}${L(380,383,330,450,steel,15)}${L(430,383,480,450,steel,15)}${R(300,445,58,18,orange,8)}${R(452,445,58,18,orange,8)}${R(105,405,590,72,darkC,18)}${R(560,285,82,105,'#26364a',16)}${R(578,305,46,38,'#62b6c9',7)}`;break;
    case 'dryer': a=`${R(130,245,230,225,darkC,24)}${P('M155 105 L335 105 L335 225 L245 300 L155 225 Z',steel)}${R(215,78,60,34,steel,12)}${S('M335 145 C470 105 540 145 625 180',darkC,24)}${P('M535 180 L715 180 L650 300 L600 300 Z',pale)}${R(500,345,230,125,darkC,22)}${C(245,390,38,'#26364a')}${S('M220 390 L270 390 M245 365 L245 415 M228 372 L262 408 M262 372 L228 408',pale,8)}${C(180,448,11,teal)}${C(215,448,11,yellow)}${C(250,448,11,red)}`;break;
    case 'material': a=`${P('M230 150 L570 150 L625 455 L175 455 Z','#d8c9a8')}${R(230,115,340,52,'#b99b67',18)}${S('M300 205 C285 300 290 385 310 455','#b9a37c',9)}${S('M500 205 C515 300 510 385 490 455','#b9a37c',9)}${[0,1,2,3,4,5,6,7].map(i=>C(300+(i%4)*68,285+Math.floor(i/4)*62,20,[blue,teal,yellow,orange][i%4])).join('')}${R(335,380,130,48,'#fff',9)}`;break;
    case 'tools': a=`${R(110,85,580,370,darkC,24)}${[0,1,2,3,4].flatMap(r=>[0,1,2,3,4,5,6,7].map(c=>C(160+c*68,130+r*68,7,'#1d2939'))).join('')}${S('M230 150 C180 190 205 255 255 245 L350 385',steel,34)}${C(230,165,38,steel)}${C(252,150,30,darkC)}${R(390,135,190,34,orange,15)}${[0,1,2,3].map(i=>S(`M${420+i*42} 170 L${420+i*42} 330 L${448+i*42} 330`,pale,10)).join('')}${[0,1,2].map(i=>R(610+i*0,150+i*0,0,0,red)).join('')}${R(615,150,28,95,red,14)}${L(629,245,629,380,steel,12)}${R(660,150,28,95,blue,14)}${L(674,245,674,380,steel,12)}`;break;
    case 'pipes': a=`${S('M120 150 H430 V300 H680',blue,42)}${S('M120 390 H330 V245 H680',red,42)}${C(430,300,48,steel)}${C(330,245,48,steel)}${C(430,300,20,darkC)}${C(330,245,20,darkC)}${R(95,120,52,60,steel,10)}${R(653,270,52,60,steel,10)}${R(95,360,52,60,steel,10)}${R(653,215,52,60,steel,10)}`;break;
    case 'water': a=`${R(150,120,500,320,darkC,28)}${P('M400 155 C330 255 300 300 300 350 a100 92 0 0 0 200 0 C500 300 470 255 400 155 Z','#62b6c9')}${S('M350 365 a55 48 0 0 0 55 48','#dff6ff',13)}${S('M150 455 C250 425 330 480 430 455 C530 430 600 475 680 450',blue,16)}`;break;
    case 'hot': a=`${R(150,105,500,120,steel,20)}${[0,1,2,3].map(i=>R(205+i*115,225,58,150,darkC,14)+P(`M${205+i*115} 375 L${263+i*115} 375 L${234+i*115} 445 Z`,orange)+S(`M${218+i*115} 255 q16 -28 32 0 q-16 28 -32 0`,red,8)).join('')}${S('M180 165 H620',red,14)}`;break;
    case 'valve': a=`${R(145,110,510,105,steel,20)}${[0,1,2].map(i=>C(255+i*145,163,42,darkC)+L(255+i*145,205,255+i*145,390,steel,24)+P(`M${222+i*145} 390 L${288+i*145} 390 L${255+i*145} 455 Z`,orange)).join('')}${S('M180 455 H620',teal,12)}`;break;
    case 'core': a=`${R(120,120,190,300,steel,20)}${R(490,120,190,300,steel,20)}${R(310,225,180,90,orange,18)}${L(310,270,490,270,pale,12)}${S('M175 180 H255 M175 360 H255 M545 180 H625 M545 360 H625',darkC,14)}${S('M355 175 L400 135 L445 175 M355 365 L400 405 L445 365',yellow,14)}`;break;
    case 'ejector': a=`${R(155,105,490,300,steel,22)}${R(255,180,290,150,darkC,20)}${[0,1,2,3].map(i=>L(290+i*73,330,290+i*73,450,pale,18)+C(290+i*73,455,17,orange)).join('')}${R(205,405,390,38,darkC,14)}`;break;
    case 'runner': a=`${S('M400 95 V300 M400 190 H215 V360 M400 190 H585 V360 M400 300 H300 V430 M400 300 H500 V430',orange,34)}${C(400,95,42,steel)}${[[215,375],[585,375],[300,445],[500,445]].map(p=>R(p[0]-58,p[1]-24,116,58,steel,16)).join('')}`;break;
    case 'defect': a=`${P('M190 190 L610 190 L565 460 L235 460 Z',darkC)}${R(165,145,470,58,red,18)}${S('M330 265 L470 395 M470 265 L330 395','#fff',30)}${R(255,420,290,24,'rgba(255,255,255,.25)',10)}`;break;
    case 'cleaning': a=`${L(500,90,355,350,'#b7793c',24)}${P('M285 350 L430 350 L500 475 L215 475 Z',yellow)}${S('M285 390 L250 470 M355 390 L345 470 M425 390 L445 470','#9c6b24',10)}${P('M170 300 L275 300 L245 455 L140 455 Z',blue)}${S('M175 300 C180 245 240 245 245 300',pale,14)}${C(610,180,18,pale)}${C(660,250,13,pale)}${C(590,300,11,pale)}`;break;
    case 'inspection': a=`${R(245,75,310,405,pale,26)}${R(335,52,130,58,darkC,18)}${[0,1,2,3].map(i=>R(295,155+i*72,48,48,'#fff',10)+S(`M305 ${180+i*72} l14 14 l28 -32`,teal,11)+L(375,180+i*72,505,180+i*72,steel,14)).join('')}`;break;
    case 'gauge': a=`${C(400,265,185,pale)}${C(400,265,158,'#fff')}${[0,1,2,3,4,5,6].map(i=>{const t=Math.PI*(0.75+i*0.25);return L(400+Math.cos(t)*125,265+Math.sin(t)*125,400+Math.cos(t)*148,265+Math.sin(t)*148,darkC,10)}).join('')}${L(400,265,500,175,red,16)}${C(400,265,24,darkC)}${R(340,450,120,28,darkC,10)}`;break;
    case 'heater': a=`${R(170,130,460,300,darkC,28)}${[0,1,2].map(i=>S(`M245 ${205+i*82} q55 -55 110 0 q55 55 110 0 q55 -55 90 0`,orange,20)).join('')}${C(575,165,18,red)}`;break;
    case 'hydraulic': a=`${R(135,285,390,170,darkC,24)}${R(205,170,190,125,steel,22)}${C(300,232,48,darkC)}${S('M395 215 H585 V360 H525',blue,34)}${R(555,320,105,105,steel,18)}${C(607,372,28,darkC)}${R(185,330,170,42,'#62b6c9',12)}`;break;
    case 'air': a=`${R(150,245,430,190,blue,90)}${R(235,155,190,105,darkC,24)}${C(330,207,42,steel)}${S('M580 300 C670 260 690 350 620 390',pale,18)}${S('M610 165 q55 -35 95 0 M625 225 q45 -28 80 0',pale,14)}${R(215,435,55,45,darkC,10)}${R(475,435,55,45,darkC,10)}`;break;
    case 'conveyor': a=`${R(90,300,620,72,darkC,36)}${[0,1,2,3,4,5].map(i=>C(145+i*102,336,27,steel)).join('')}${[0,1,2].map(i=>R(170+i*190,205,125,88,[blue,teal,yellow][i],14)).join('')}${L(170,372,130,465,darkC,22)}${L(630,372,670,465,darkC,22)}`;break;
    case 'pallet': a=`${R(190,145,420,190,steel,18)}${L(400,145,400,335,orange,8)}${[0,1,2,3,4].map(i=>R(125+i*112,365,88,34,'#a9743f',8)).join('')}${R(110,410,580,30,'#8a5a35',8)}${R(110,455,580,26,'#8a5a35',8)}`;break;
    case 'cardboard': a=`${P('M190 190 L400 120 L610 190 L610 445 L190 445 Z','#c99a5b')}${P('M190 190 L400 265 L610 190 L400 120 Z','#e0b878')}${L(400,265,400,445,'#9c6b35',12)}${R(455,330,105,62,'#fff',8)}${L(475,352,540,352,steel,8)}${L(475,372,525,372,steel,8)}`;break;
    case 'safety': a=`${P('M245 250 a155 125 0 0 1 310 0 Z',yellow)}${R(205,245,390,42,yellow,20)}${R(375,105,50,145,'#f2c14e',18)}${P('M300 355 L355 315 L405 355 L405 470 L300 470 Z',blue)}${P('M430 355 L485 315 L535 355 L535 470 L430 470 Z',teal)}`;break;
    case 'estop': a=`${R(235,95,330,360,yellow,34)}${C(400,275,118,red)}${C(400,275,88,'#e8796f')}${S('M355 230 L445 320 M445 230 L355 320','#fff',26)}${R(320,420,160,24,darkC,10)}`;break;

    case 'panel': a=`${R(170,80,460,380,'#26364a',28)}${R(215,125,370,190,'#62b6c9',16)}${S('M245 270 L330 190 L410 240 L500 155','#fff',13)}${[0,1,2,3].map(i=>C(255+i*95,375,28,[teal,yellow,orange,red][i])).join('')}`;break;
    case 'mold-open': a=`${R(105,110,205,300,steel,20)}${R(490,110,205,300,steel,20)}${S('M355 200 H445 M420 170 L450 200 L420 230 M445 320 H355 M380 290 L350 320 L380 350',yellow,15)}`;break;
    case 'clamp-force': a=`${R(185,110,150,300,steel,18)}${R(465,110,150,300,steel,18)}${S('M105 260 H175 M145 225 L180 260 L145 295 M695 260 H625 M655 225 L620 260 L655 295',orange,18)}`;break;
    case 'nozzle': a=`${R(105,185,300,150,darkC,24)}${P('M405 205 L610 260 L405 315 Z',steel)}${S('M610 260 H700',orange,22)}${S('M165 225 H330 M165 295 H330',red,13)}`;break;
    case 'screw': a=`${R(90,190,620,140,'rgba(180,200,220,.25)',70)}${S('M145 335 L245 185 L345 335 L445 185 L545 335 L645 185',steel,34)}${L(110,260,690,260,darkC,18)}`;break;
    case 'hopper': a=`${P('M205 90 L595 90 L470 300 L470 445 L330 445 L330 300 Z',steel)}${R(180,65,440,42,darkC,16)}${[0,1,2,3,4,5].map(i=>C(300+(i%3)*100,155+Math.floor(i/3)*62,24,[blue,teal,yellow][i%3])).join('')}`;break;
    case 'crusher': a=`${P('M190 80 L610 80 L490 235 L310 235 Z',steel)}${R(190,235,420,225,darkC,26)}${C(330,350,62,steel)}${C(470,350,62,steel)}${S('M330 300 V400 M285 350 H375 M470 300 V400 M425 350 H515',darkC,14)}`;break;
    case 'takeout-chuck': a=`${R(360,70,80,210,steel,16)}${R(285,275,230,48,darkC,18)}${L(340,323,285,440,steel,20)}${L(460,323,515,440,steel,20)}${R(245,435,82,22,orange,9)}${R(473,435,82,22,orange,9)}${C(400,170,42,yellow)}`;break;
    case 'vacuum': a=`${C(400,220,120,pale)}${C(400,220,82,'#62b6c9')}${S('M400 340 V450 M330 405 L400 455 L470 405',yellow,17)}${S('M215 145 q-45 75 0 150 M585 145 q45 75 0 150',pale,15)}`;break;
    case 'air-blow': a=`${R(110,225,210,90,darkC,24)}${P('M320 240 L455 270 L320 300 Z',steel)}${S('M485 205 H690 M510 270 H720 M485 335 H690',pale,17)}`;break;
    case 'valve-wheel': a=`${C(400,245,145,red)}${C(400,245,112,'#2b3545')}${S('M400 105 V385 M260 245 H540 M300 145 L500 345 M500 145 L300 345',red,24)}${C(400,245,38,darkC)}${R(365,390,70,70,steel,12)}`;break;
    case 'temp-controller': a=`${R(185,95,430,350,'#26364a',28)}${R(235,145,330,120,'#182233',16)}${S('M270 225 L340 175 L410 215 L485 160',orange,14)}${C(300,350,34,red)}${C(400,350,34,yellow)}${C(500,350,34,teal)}`;break;
    case 'lubrication': a=`${P('M300 150 L500 150 L545 455 L255 455 Z',yellow)}${R(355,95,90,62,darkC,14)}${P('M400 225 C345 305 325 340 325 375 a75 68 0 0 0 150 0 C475 340 455 305 400 225 Z','#62b6c9')}`;break;
    case 'grease': a=`${R(180,210,360,130,blue,55)}${P('M540 235 L680 275 L540 315 Z',steel)}${R(245,130,70,95,darkC,16)}${S('M280 130 V85 H430',steel,18)}${C(655,360,28,yellow)}${C(610,410,20,yellow)}`;break;
    case 'wrench': a=`${S('M285 150 C205 205 235 305 325 300 L555 455',steel,58)}${C(285,175,72,steel)}${C(325,140,55,'#2b3545')}`;break;
    case 'hex': a=`${S('M250 110 V340 H560',steel,48)}${S('M250 110 L330 65 M560 340 L640 295',pale,16)}`;break;
    case 'screwdriver': a=`${R(150,205,260,105,red,50)}${L(410,258,650,258,steel,28)}${P('M650 238 L715 258 L650 278 Z',pale)}${S('M205 225 V290 M270 225 V290 M335 225 V290','rgba(255,255,255,.5)',12)}`;break;
    case 'hammer': a=`${L(330,235,565,460,'#b7793c',48)}${R(155,105,330,125,steel,28)}${P('M485 105 C590 105 640 170 620 235 L535 235 C545 175 520 145 485 145 Z',steel)}`;break;
    case 'sling': a=`${C(400,105,42,'none')}${S('M358 105 a42 42 0 1 1 84 0',pale,16)}${L(400,145,230,405,orange,24)}${L(400,145,570,405,orange,24)}${R(180,400,440,70,steel,16)}`;break;
    case 'wire': a=`${S('M180 130 C330 55 470 205 620 130 C470 250 330 105 180 245 C330 360 470 215 620 330',steel,24)}${C(180,130,28,darkC)}${C(620,330,28,darkC)}`;break;
    case 'shackle': a=`${S('M285 430 V230 a115 115 0 0 1 230 0 V430',steel,48)}${L(235,430,565,430,darkC,42)}${C(285,430,30,orange)}${C(515,430,30,orange)}`;break;
    case 'forklift': a=`${R(120,275,330,125,yellow,24)}${R(190,145,190,145,darkC,18)}${R(215,170,140,92,'#62b6c9',12)}${R(500,85,28,360,darkC,9)}${R(555,85,28,360,darkC,9)}${R(500,405,230,24,steel,8)}${R(555,300,150,92,blue,12)}${C(205,430,48,darkC)}${C(405,430,48,darkC)}`;break;
    case 'cart': a=`${R(155,150,430,230,'rgba(180,200,220,.25)',20)}${S('M155 215 H585 M155 285 H585 M250 150 V380 M400 150 V380 M550 150 V380',steel,13)}${S('M585 190 L675 145',steel,20)}${C(230,440,38,darkC)}${C(520,440,38,darkC)}`;break;
    case 'shelf': a=shelf(boxes);break;
    case 'label': a=`${R(190,120,420,300,'#fff',24)}${R(190,120,420,72,orange,24)}${L(245,255,555,255,steel,17)}${L(245,320,500,320,steel,17)}${L(245,385,535,385,steel,17)}`;break;
    case 'barcode': a=`${R(170,115,460,320,'#fff',24)}${[0,1,2,3,4,5,6,7,8,9].map(i=>R(225+i*36,165,[12,22,9,17][i%4],190,darkC,2)).join('')}${L(225,405,575,405,red,10)}`;break;
    case 'caliper': a=`${R(120,220,560,58,steel,14)}${R(245,165,150,165,darkC,18)}${R(275,205,90,58,'#62b6c9',9)}${P('M120 278 L190 278 L145 405 Z',steel)}${P('M395 278 L465 278 L420 405 Z',steel)}${[0,1,2,3,4,5,6].map(i=>L(155+i*78,220,155+i*78,248,darkC,7)).join('')}`;break;
    case 'micrometer': a=`${S('M245 120 H555 V330 H390',steel,52)}${L(390,330,245,330,steel,28)}${R(520,275,125,110,darkC,22)}${[0,1,2,3].map(i=>L(550+i*24,285,550+i*24,375,pale,8)).join('')}${C(300,330,24,orange)}`;break;
    case 'scale': a=`${R(190,300,420,135,darkC,28)}${R(255,205,290,105,steel,20)}${R(300,335,200,58,'#62b6c9',12)}${S('M340 375 L390 350 L440 370 L485 345','#fff',10)}`;break;
    case 'light': a=`${L(400,65,400,145,darkC,16)}${P('M275 250 L340 145 L460 145 L525 250 Z',yellow)}${C(400,285,48,'#fff2b3')}${S('M285 355 L235 430 M400 370 V455 M515 355 L565 430',yellow,15)}`;break;
    case 'ventilation': a=`${C(400,265,175,darkC)}${[0,1,2,3].map(i=>{const t=i*Math.PI/2;return P(`M400 265 L${400+Math.cos(t)*145} ${265+Math.sin(t)*145} L${400+Math.cos(t+0.8)*105} ${265+Math.sin(t+0.8)*105} Z`,steel)}).join('')}${C(400,265,42,orange)}`;break;
    case 'vacuum-cleaner': a=`${R(150,300,330,135,blue,62)}${C(235,455,38,darkC)}${C(420,455,38,darkC)}${S('M455 330 C590 300 590 155 690 120',darkC,28)}${P('M650 85 L730 105 L700 175 L625 150 Z',steel)}`;break;
    case 'broom': a=`${L(520,75,365,345,'#b7793c',26)}${P('M285 345 L450 345 L520 475 L215 475 Z',yellow)}${S('M300 390 L265 470 M370 390 L360 470 M440 390 L465 470','#9c6b24',11)}`;break;
    case 'trash': a=`${P('M245 175 L555 175 L515 465 L285 465 Z',steel)}${R(215,125,370,52,darkC,16)}${S('M335 245 V390 M400 245 V390 M465 245 V390',darkC,16)}`;break;
    case 'exit-sign': a=`${R(150,115,500,300,teal,28)}${C(330,205,38,'#fff')}${S('M330 245 L300 330 L245 410 M300 330 L385 385 M330 270 L430 235', '#fff',34)}${S('M470 200 H590 M545 155 L595 200 L545 245','#fff',30)}`;break;
    case 'extinguisher': a=`${R(300,190,200,285,red,70)}${R(365,120,70,85,darkC,14)}${S('M435 145 C545 130 585 220 545 315',darkC,24)}${P('M510 300 L590 335 L535 390 Z',steel)}${R(345,300,110,82,'#fff',12)}`;break;
    case 'helmet': a=`${P('M215 330 a185 165 0 0 1 370 0 Z',yellow)}${R(165,325,470,48,yellow,22)}${R(365,145,70,190,'#f2c14e',22)}`;break;
    case 'gloves': a=`${P('M255 455 V235 a42 42 0 0 1 84 0 V205 a42 42 0 0 1 84 0 V455 Z',blue)}${P('M455 455 V250 a42 42 0 0 1 84 0 V225 a42 42 0 0 1 84 0 V455 Z',teal)}${R(245,430,190,42,darkC,12)}${R(445,430,190,42,darkC,12)}`;break;
    case 'glasses': a=`${R(145,210,205,130,'rgba(98,182,201,.45)',48)}${R(450,210,205,130,'rgba(98,182,201,.45)',48)}${S('M350 250 C380 225 420 225 450 250 M145 240 L80 190 M655 240 L720 190',darkC,22)}`;break;
    case 'earplugs': a=`${P('M245 180 L390 235 L390 390 L245 445 Z',orange)}${P('M555 180 L410 235 L410 390 L555 445 Z',yellow)}${S('M320 180 C320 80 480 80 480 180',pale,16)}`;break;
    case 'mask': a=`${P('M220 190 L580 190 L625 390 C500 465 300 465 175 390 Z',pale)}${S('M220 225 L105 175 M580 225 L695 175 M205 380 L105 430 M595 380 L695 430',pale,18)}${S('M270 285 H530 M285 350 H515',steel,13)}`;break;
    case 'shoes': a=`${P('M150 390 L150 245 L285 245 L390 330 L610 365 L650 390 L650 445 L150 445 Z',darkC)}${R(150,420,500,42,orange,14)}${S('M245 275 L330 330 M300 260 L385 325',pale,14)}`;break;
    case 'warning': a=`${P('M400 75 L690 460 L110 460 Z',yellow)}${R(378,205,44,150,darkC,20)}${C(400,405,27,darkC)}`;break;
    case 'prohibited': a=`${C(400,265,185,red)}${C(400,265,140,'#2b3545')}${L(285,380,515,150,red,48)}`;break;
    case 'confirm': a=`${C(400,265,180,teal)}${S('M285 270 L375 360 L535 175','#fff',48)}`;break;
    case 'complete': a=`${R(190,120,420,330,pale,28)}${S('M285 285 L375 375 L535 190',teal,48)}${L(275,455,525,455,steel,16)}`;break;
    case 'sequence': a=`${[0,1,2].map(i=>C(210+i*190,265,72,[blue,teal,orange][i])+Array.from({length:i+1},(_,j)=>C(210+i*190+(j-i/2)*34,265,11,'#ffffff')).join('')).join('')}${S('M290 265 H330 M480 265 H520',pale,16)}`;break;
    case 'left-right': a=`${S('M500 190 H205 M285 125 L200 190 L285 255',blue,42)}${S('M300 360 H595 M515 295 L600 360 L515 425',orange,42)}`;break;
    case 'up-down': a=`${S('M300 430 V145 M225 225 L300 140 L375 225',blue,42)}${S('M515 120 V405 M440 325 L515 410 L590 325',orange,42)}`;break;
    case 'east': a=`${C(400,250,145,yellow)}${S('M400 405 V455 M250 455 H550',darkC,18)}${S('M585 160 L660 105 M620 105 H660 V145',orange,24)}`;break;
    case 'west': a=`${C(400,250,145,orange)}${S('M400 405 V455 M250 455 H550',darkC,18)}${S('M215 160 L140 105 M180 105 H140 V145',blue,24)}`;break;
    case 'entrance': a=`${R(285,80,250,390,darkC,20)}${R(315,110,190,360,teal,14)}${C(475,300,15,yellow)}${S('M120 300 H285 M220 235 L290 300 L220 365',orange,34)}`;break;
    case 'exit-place': a=`${R(265,80,250,390,darkC,20)}${R(295,110,190,360,blue,14)}${C(455,300,15,yellow)}${S('M515 300 H680 M615 235 L685 300 L615 365',orange,34)}`;break;
    case 'drain-water': a=`${S('M180 130 H430 V300',blue,42)}${S('M430 330 C380 395 365 420 365 445 a65 58 0 0 0 130 0 C495 420 480 395 430 330 Z','#62b6c9')}${S('M560 430 q55 -28 110 0',blue,15)}`;break;
    case 'stop-water': a=`${S('M120 270 H680',blue,44)}${C(400,270,105,red)}${C(400,270,72,'#2b3545')}${L(335,335,465,205,red,38)}`;break;
    case 'power-on': a=`${C(400,285,165,teal)}${C(400,285,122,'#2b3545')}${L(400,95,400,285,'#fff',42)}`;break;
    case 'power-off': a=`${C(400,285,165,steel)}${C(400,285,122,'#2b3545')}${L(400,95,400,285,pale,42)}${L(275,410,525,160,red,34)}`;break;
    case 'door-close': a=`${R(250,75,300,400,darkC,20)}${R(280,105,240,370,steel,14)}${C(480,300,16,yellow)}${S('M600 300 H545 M575 260 L540 300 L575 340',orange,28)}`;break;
    case 'door-open': a=`${R(250,75,300,400,darkC,20)}${P('M280 105 L455 145 L455 475 L280 475 Z',steel)}${C(420,320,15,yellow)}${S('M600 300 H680 M640 260 L685 300 L640 340',orange,28)}`;break;
    case 'photo-place': a=`${P('M400 455 C300 340 245 285 245 205 a155 140 0 0 1 310 0 C555 285 500 340 400 455 Z',orange)}${C(400,210,62,'#fff')}`;break;
    case 'arrow': a=`${S('M130 265 H610 M500 150 L625 265 L500 380',orange,58)}`;break;

    case 'runner-colors': case 'runner-red': case 'runner-blue': case 'runner-yellow': case 'runner-black': case 'runner-white': case 'runner-clear': {
      const cols=kind==='runner-colors'?[red,blue,yellow,teal,orange]:kind==='runner-red'?[red]:kind==='runner-blue'?[blue]:kind==='runner-yellow'?[yellow]:kind==='runner-black'?['#222']:kind==='runner-white'?['#f3f6fa']:['rgba(190,225,240,.75)'];
      a=`${cols.map((c,i)=>S(`M${180+i*110} 95 V300 M${180+i*110} 190 H${120+i*110} V360 M${180+i*110} 190 H${240+i*110} V360`,c,26)+R(75+i*110,355,90,52,steel,12)+R(195+i*110,355,90,52,steel,12)).join('')}`;break; }
    case 'tent-one': a=`${P('M130 430 L400 120 L670 430 Z','#d8e2ec')}${P('M400 120 L670 430 L520 430 L400 250 Z','#b9c9da')}${R(350,300,100,130,darkC,10)}${L(95,445,705,445,darkC,16)}`;break;
    case 'tent-two': a=`${P('M55 430 L235 170 L415 430 Z','#d8e2ec')}${P('M385 430 L565 170 L745 430 Z','#c3d2e2')}${R(195,320,80,110,darkC,9)}${R(525,320,80,110,darkC,9)}${L(35,445,765,445,darkC,16)}`;break;
    case 'maintenance-house': a=`${R(130,210,540,245,darkC,18)}${P('M95 220 L400 85 L705 220 Z',steel)}${R(205,285,150,170,blue,12)}${R(445,285,150,170,teal,12)}${S('M400 135 V185 M375 160 H425',orange,18)}`;break;
    case 'chiller': a=`${R(165,120,470,340,darkC,28)}${C(315,265,88,steel)}${S('M315 195 V335 M245 265 H385 M265 215 L365 315 M365 215 L265 315',darkC,15)}${R(455,175,120,70,'#62b6c9',12)}${C(490,330,18,teal)}${C(545,330,18,red)}${S('M250 470 q50 -25 100 0 q50 25 100 0 q50 -25 100 0',blue,14)}`;break;
    case 'dryer-old': a=`${R(150,260,250,205,'#6b5a43',20)}${P('M175 115 L375 115 L375 235 L275 310 L175 235 Z','#9a8668')}${S('M375 160 C500 125 560 165 635 205','#4c4234',26)}${R(505,330,210,135,'#6b5a43',18)}${C(275,390,42,darkC)}${S('M245 390 H305 M275 360 V420',pale,10)}`;break;
    case 'pellet-colors': case 'pellet-red': case 'pellet-blue': case 'pellet-black': case 'pellet-white': {
      const cols=kind==='pellet-colors'?[red,blue,yellow,teal,orange,'#f3f6fa']:kind==='pellet-red'?[red]:kind==='pellet-blue'?[blue]:kind==='pellet-black'?['#222']:['#f3f6fa'];
      a=`${P('M190 330 L610 330 L560 460 L240 460 Z',darkC)}${Array.from({length:42},(_,i)=>C(190+(i%7)*70+(Math.floor(i/7)%2)*28,120+Math.floor(i/7)*42,27,cols[i%cols.length])).join('')}`;break; }
    case 'water-leak': a=`${S('M120 180 H680',blue,44)}${S('M400 205 C355 280 340 315 340 350 a60 55 0 0 0 120 0 C460 315 445 280 400 205 Z','#62b6c9')}${S('M250 455 q60 -28 120 0 q60 28 120 0',blue,15)}`;break;
    case 'oil-leak': a=`${R(250,110,220,300,yellow,28)}${P('M400 455 C300 405 250 455 360 470 C470 485 610 455 545 420 C480 385 500 455 400 455 Z','#3a2f1d')}${C(565,330,24,'#3a2f1d')}`;break;
    case 'strange-sound': a=`${R(170,210,150,150,darkC,24)}${P('M320 235 L470 150 L470 420 L320 335 Z',steel)}${S('M545 190 q70 95 0 190 M615 145 q105 140 0 280',orange,20)}`;break;
    case 'temp-high': a=`${R(365,80,70,300,pale,35)}${C(400,430,72,pale)}${R(385,190,30,240,red,15)}${C(400,430,48,red)}${S('M545 150 q45 65 0 120 M620 120 q60 95 0 190',orange,18)}`;break;
    case 'temp-low': a=`${R(365,80,70,300,pale,35)}${C(400,430,72,pale)}${R(385,330,30,100,blue,15)}${C(400,430,48,blue)}${S('M560 145 V285 M500 215 H620 M518 173 L602 257 M602 173 L518 257',pale,16)}`;break;
    case 'clogged': a=`${S('M100 265 H700',steel,78)}${C(400,265,72,orange)}${S('M350 215 L450 315 M450 215 L350 315','#fff',24)}`;break;
    case 'dirty': a=`${R(190,120,420,320,pale,28)}${[[300,220,55],[455,285,75],[360,375,45],[520,180,38]].map(q=>C(q[0],q[1],q[2],'rgba(90,70,45,.65)')).join('')}`;break;
    case 'scratch': a=`${R(170,110,460,340,steel,24)}${S('M245 390 L555 155 M300 420 L610 185',darkC,13)}${S('M245 390 L555 155','#fff',5)}`;break;
    case 'rust': a=`${R(170,110,460,340,'#8a6a4a',24)}${[[300,230,70],[470,320,90],[540,190,45],[350,390,50]].map(q=>C(q[0],q[1],q[2],'rgba(160,80,35,.75)')).join('')}`;break;
    case 'loose': a=`${C(400,265,120,steel)}${P('M400 175 L478 220 L478 310 L400 355 L322 310 L322 220 Z',darkC)}${S('M205 150 q-45 55 0 110 M595 150 q45 55 0 110',orange,17)}`;break;
    case 'chip': a=`${R(190,120,420,320,steel,24)}${P('M610 120 L610 250 L500 190 L545 120 Z','#2b3545')}${P('M545 330 L650 390 L560 440 Z',steel)}`;break;
    case 'burr': a=`${R(230,170,340,220,steel,20)}${S('M230 170 l35 -45 l35 45 l35 -45 l35 45 l35 -45 l35 45 l35 -45 l35 45 l35 -45 l25 45',orange,17)}`;break;
    case 'short-shot': a=`${R(190,150,420,260,'rgba(180,200,220,.3)',24)}${P('M190 150 L430 150 L430 410 L190 410 Z',blue)}${S('M470 200 l45 45 M515 200 l-45 45',red,18)}`;break;
    case 'burn': a=`${R(230,190,340,240,'#4a3525',24)}${P('M400 90 C330 190 300 235 300 300 a100 90 0 0 0 200 0 C500 235 470 190 400 90 Z',orange)}${P('M400 190 C365 250 350 280 350 315 a50 45 0 0 0 100 0 C450 280 435 250 400 190 Z',yellow)}`;break;
    case 'silver-streak': a=`${R(190,130,420,310,darkC,24)}${S('M250 390 C330 250 420 330 500 170 M320 410 C400 280 480 350 560 210',pale,17)}`;break;
    case 'sink-mark': a=`${R(170,190,460,190,blue,24)}${P('M300 190 L400 285 L500 190 Z','#2b3545')}${S('M400 105 V165 M365 135 L400 170 L435 135',orange,17)}`;break;
    case 'warp': a=`${P('M150 330 C300 190 500 190 650 330 L650 405 C500 275 300 275 150 405 Z',blue)}${S('M150 455 H650',steel,13)}`;break;
    case 'color-uneven': a=`${R(190,130,420,310,blue,24)}${C(320,240,85,'rgba(255,255,255,.45)')}${C(500,350,70,'rgba(0,0,0,.28)')}${C(520,205,45,'rgba(255,255,255,.3)')}`;break;
    case 'mix-ok': a=`${C(300,250,105,blue)}${C(500,250,105,teal)}${S('M345 390 L400 445 L500 345','#fff',34)}`;break;
    case 'mix-ng': a=`${C(300,250,105,blue)}${C(500,250,105,orange)}${C(400,265,175,'none')}${S('M275 390 L525 140',red,42)}${S('M400 90 a175 175 0 1 1 -1 0',red,34)}`;break;
    case 'put-in': a=`${P('M220 260 L580 260 L530 460 L270 460 Z',darkC)}${S('M400 85 V225 M335 165 L400 235 L465 165',orange,36)}`;break;
    case 'take-out-action': a=`${P('M220 285 L580 285 L530 460 L270 460 Z',darkC)}${S('M400 245 V85 M335 150 L400 80 L465 150',teal,36)}`;break;
    case 'raise': a=`${R(250,360,300,70,steel,16)}${S('M400 330 V120 M315 205 L400 115 L485 205',orange,42)}`;break;
    case 'lower': a=`${R(250,360,300,70,steel,16)}${S('M400 90 V300 M315 215 L400 305 L485 215',blue,42)}`;break;
    case 'turn': a=`${S('M235 330 a175 150 0 1 1 250 -165',orange,42)}${P('M455 95 L545 145 L440 205 Z',orange)}${C(400,280,42,darkC)}`;break;
    case 'push': a=`${R(470,150,150,270,steel,20)}${S('M130 285 H430 M355 205 L440 285 L355 365',orange,42)}`;break;
    case 'pull': a=`${R(180,150,150,270,steel,20)}${S('M370 285 H670 M595 205 L680 285 L595 365',teal,42)}`;break;
    case 'wait': a=`${C(400,265,180,pale)}${C(400,265,148,'#fff')}${L(400,265,400,165,darkC,20)}${L(400,265,485,310,darkC,20)}${C(400,265,22,orange)}`;break;
    case 'call-person': a=`${C(300,190,72,pale)}${P('M190 460 C205 350 395 350 410 460 Z',blue)}${S('M500 170 q75 95 0 190 M575 125 q110 140 0 280',orange,22)}`;break;
    case 'two-person': a=`${C(275,185,65,pale)}${P('M175 460 C190 350 360 350 375 460 Z',blue)}${C(525,185,65,pale)}${P('M425 460 C440 350 610 350 625 460 Z',teal)}`;break;
    case 'no-forklift': a=`${R(120,275,330,125,yellow,24)}${R(500,85,28,360,darkC,9)}${R(500,405,230,24,steel,8)}${C(205,430,48,darkC)}${C(405,430,48,darkC)}${S('M180 445 L620 95',red,44)}${S('M400 80 a190 180 0 1 1 -1 0',red,34)}`;break;
    case 'machine-front': a=`${R(150,105,500,320,darkC,28)}${R(205,150,180,230,steel,16)}${R(415,150,180,230,steel,16)}${L(400,150,400,380,orange,9)}${R(120,425,560,32,'#182233',10)}`;break;
    case 'machine-back': a=`${R(150,105,500,320,darkC,28)}${S('M220 180 H580 M220 270 H580 M220 360 H580',steel,24)}${C(300,225,28,blue)}${C(500,315,28,red)}`;break;
    case 'machine-left': a=`${P('M180 150 L560 105 L650 180 L650 425 L180 425 Z',darkC)}${R(250,175,210,220,steel,16)}${S('M180 425 L650 425',orange,14)}`;break;
    case 'machine-right': a=`${P('M620 150 L240 105 L150 180 L150 425 L620 425 Z',darkC)}${R(340,175,210,220,steel,16)}${S('M150 425 L620 425',teal,14)}`;break;
    case 'mold-closed': a=`${R(220,105,175,310,steel,18)}${R(405,105,175,310,steel,18)}${L(400,105,400,415,orange,10)}`;break;
    case 'aisle': a=`${P('M300 470 L385 90 L415 90 L500 470 Z','#33465f')}${S('M400 150 V215 M400 270 V350 M400 405 V455',yellow,16)}${R(105,150,130,260,steel,14)}${R(565,150,130,260,steel,14)}`;break;
    case 'wall-side': a=`${R(95,80,180,390,steel,14)}${S('M95 175 H275 M95 275 H275 M95 375 H275',darkC,12)}${boxAt(390,215,orange)}`;break;
    case 'window-side': a=`${R(130,90,300,300,'#62b6c9',18)}${S('M280 90 V390 M130 240 H430','#fff',16)}${boxAt(490,215,orange)}`;break;
    case 'stairs': a=`${P('M120 455 L120 390 L260 390 L260 325 L400 325 L400 260 L540 260 L540 195 L680 195 L680 455 Z',steel)}${S('M140 360 L660 140',orange,16)}`;break;
    case 'office': a=`${R(150,150,500,300,darkC,20)}${R(205,205,150,120,'#62b6c9',12)}${R(445,205,150,120,pale,12)}${R(300,360,200,90,steel,12)}`;break;

    case 'coupler': a=`${R(120,225,190,90,steel,18)}${R(310,205,120,130,darkC,18)}${R(430,225,90,90,orange,14)}${R(520,238,160,64,steel,14)}${S('M340 205 V335 M385 205 V335',pale,12)}`;break;
    case 'wes': a=`${P('M190 190 C300 120 420 230 610 160 L640 390 C500 465 330 350 170 430 Z',pale)}${S('M245 260 C360 200 470 300 590 245 M235 350 C350 295 465 390 600 330',steel,13)}`;break;
    default:a=`${R(180,140,440,300,steel,28)}`;
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="560" viewBox="0 0 800 560"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${grad[0]}"/><stop offset=".46" stop-color="${grad[1]}"/><stop offset="1" stop-color="${grad[2]}"/></linearGradient></defs><rect width="800" height="560" fill="url(#g)"/><rect x="28" y="24" width="744" height="512" rx="42" fill="${glass}" stroke="${glassLine}" stroke-width="2"/><ellipse cx="250" cy="82" rx="300" ry="90" fill="rgba(255,255,255,${dark?'.07':'.34'})"/><line x1="70" y1="478" x2="730" y2="478" stroke="${dark?'rgba(255,255,255,.16)':'rgba(71,92,116,.22)'}" stroke-width="5" stroke-linecap="round"/>${a}</svg>`;
}
function factoryIllustrationUrl(item){return 'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(factoryIllustrationSvg(item));}
async function addFactoryIllustration(item, stepId, opts) {
  const photoRegister=!!(opts&&opts.photoRegister);
  /* 新規メモリーから直接追加する時は、編集画面が開くまで少し待つ */
  let s=findStep(stepId);
  for(let i=0;!s&&i<30;i++){ await new Promise((r)=>setTimeout(r,100)); s=findStep(stepId); }
  if(!s) return;
  if(stepPhotos(s).length>=10) return toast('写真は10枚までです');
  busy(true,'イラストを追加しています…');
  try{
    const blob=new Blob([factoryIllustrationSvg(item)],{type:'image/svg+xml'});
    const rec=await makePhoto(blob);
    rec.illustrationKind=item[0];
    await photoPut(rec);
    if(state.pendingPhotoAdd) state.pendingPhotoAdd.add(rec.id);
    setStepPhotos(s,stepPhotos(s).concat([{id:rec.id,w:rec.w,h:rec.h}]));
    touch(editManual()); saveNow();
    if(item[0]==='chuck-square') { await openAnnotator(rec.id); renderSteps(); }
    else if(photoRegister && state.photoRegisterStepId===s.id) showPhotoRegisterNext(s,1);
    else { const card=$(`.step-card[data-step="${CSS.escape(String(s.id))}"]`); if(card) card.scrollIntoView({block:'center'}); toast('イラストを1枚追加'); }
  }catch(e){ console.error(e); toast('イラストを追加できませんでした'); }
  finally{ busy(false); }
}
/* ---------- AIでイラストを作る ----------
 * 作りたいものを文字で入れると、AIが工場イラストを作る。
 * 送った文字はAI側に保存しない。無料枠が終わったら既存イラストに戻れる。
 * 使うと写真と同じように登録・表示・削除できる。 */
async function addAiIllustrationBlob(blob, stepId, opts) {
  const photoRegister = !!(opts && opts.photoRegister);
  const s = findStep(stepId); if (!s) return false;
  if (stepPhotos(s).length >= 10) { toast('写真は10枚までです'); return false; }
  busy(true, 'イラストを追加しています…');
  try {
    const rec = await makePhoto(blob);
    await photoPut(rec);
    if (state.pendingPhotoAdd) state.pendingPhotoAdd.add(rec.id);
    setStepPhotos(s, stepPhotos(s).concat([{ id: rec.id, w: rec.w, h: rec.h }]));
    touch(editManual()); saveNow(); renderSteps();
    if (photoRegister && state.photoRegisterStepId === s.id) showPhotoRegisterNext(s, 1);
    else {
      const card = $(`.step-card[data-step="${CSS.escape(String(s.id))}"]`);
      if (card) card.scrollIntoView({ block: 'center' });
      toast('AIイラストを1枚追加');
    }
    return true;
  } catch (e) {
    console.error(e); toast('イラストを追加できませんでした'); return false;
  } finally { busy(false); }
}
/* AIイラスト生成は、1つの端末で1日5回まで。全員同じ */
const AI_ILLUST_DAILY_LIMIT = 5;
function aiIllustrationTodayKey() {
  const d = new Date();
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}
function aiIllustrationUsedToday() {
  try {
    const raw = JSON.parse(localStorage.getItem('katagae.aiIllustrationDaily.v1') || '{}');
    return raw && raw.date === aiIllustrationTodayKey() ? Math.max(0, Number(raw.count) || 0) : 0;
  } catch (e) { return 0; }
}
function aiIllustrationMarkUsed() {
  try {
    localStorage.setItem('katagae.aiIllustrationDaily.v1', JSON.stringify({
      date: aiIllustrationTodayKey(),
      count: aiIllustrationUsedToday() + 1,
    }));
  } catch (e) { /* 保存できない端末でも生成自体は止めない */ }
}
async function fetchAiIllustration(wish) {
  const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = ctrl ? setTimeout(() => ctrl.abort(), 90000) : null;
  try {
    const res = await fetch(AI_ILLUST_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ prompt: wish, theme: currentTheme() }),
      signal: ctrl ? ctrl.signal : undefined,
    });
    const out = await res.json().catch(() => ({}));
    if (!res.ok || !out.ok || !out.image) {
      const err = new Error(out.error || ('ai ' + res.status));
      err.code = out.error || '';
      throw err;
    }
    const bin = atob(out.image);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new Blob([bytes], { type: out.mime || 'image/jpeg' });
  } finally {
    if (timer) clearTimeout(timer);
  }
}
function openAiIllustration(stepId, opts) {
  const s = findStep(stepId); if (!s) return;
  if (stepPhotos(s).length >= 10) return toast('写真は10枚までです');
  $('#sheetModal').hidden = true;
  const body = $('#reqBody');
  const titleEl = $('#reqTitle');
  if (titleEl) titleEl.textContent = 'AIでイラストを作る';
  let lastWish = '';
  /* 作った候補は捨てずに全部保持し、最後に一覧から1つ選べる */
  const candidates = [];
  let selectedIdx = -1;
  let cleaned = false;
  const cleanupCandidates = () => {
    if (cleaned) return;
    cleaned = true;
    candidates.forEach((c) => { try { URL.revokeObjectURL(c.url); } catch (e) {} });
    candidates.length = 0;
  };
  const closeModal = () => { cleanupCandidates(); $('#reqModal').hidden = true; };
  /* 「閉じる」・背景タップ・Escなど、どの閉じ方でも候補URLを解放する */
  const hideObserver = new MutationObserver(() => {
    if ($('#reqModal').hidden) { cleanupCandidates(); hideObserver.disconnect(); }
  });
  hideObserver.observe($('#reqModal'), { attributes: true, attributeFilter: ['hidden'] });

  const showInput = (note) => {
    const used = aiIllustrationUsedToday();
    const left = Math.max(0, AI_ILLUST_DAILY_LIMIT - used);
    body.innerHTML = `
      <p class="hint">作りたいイラストを書いてください。</p>
      <p class="hint">AIイラストは1日5回までです（今日あと${left}回）。</p>
      <textarea id="aiIllustWish" class="inp tidy-ai-text" rows="3" maxlength="300"
        placeholder="例：銀色のランナーと製品が混ざったイラスト"></textarea>
      <p class="hint ai-illust-warn">⚠ 製品名、製品番号、客先名は入れないでください。書いた文字はAIに送ります（AI側には保存しません）。</p>
      ${note ? `<p class="hint">${esc(note)}</p>` : ''}
      <div class="tidy-ai-btns">
        <button class="btn ghost" id="aiIllustCancel" type="button">やめる</button>
        <button class="btn primary" id="aiIllustRun" type="button" ${left ? '' : 'disabled'}>AIで作る</button>
      </div>
      <div class="tidy-ai-btns">
        <button class="btn soft" id="aiIllustPicker" type="button">機械イラストから選ぶ</button>
      </div>`;
    const ta = $('#aiIllustWish');
    ta.value = lastWish;
    $('#aiIllustCancel').onclick = closeModal;
    $('#aiIllustPicker').onclick = () => { closeModal(); openFactoryIllustrationPicker(stepId, opts); };
    $('#aiIllustRun').onclick = () => run(ta.value);
  };

  const showResult = () => {
    const left = Math.max(0, AI_ILLUST_DAILY_LIMIT - aiIllustrationUsedToday());
    if (selectedIdx < 0 || selectedIdx >= candidates.length) selectedIdx = candidates.length - 1;
    const thumbs = candidates.map((c, i) => `
        <button class="ai-illust-thumb${i === selectedIdx ? ' is-selected' : ''}" type="button" data-cand="${i}" aria-label="候補${i + 1}を選ぶ" aria-pressed="${i === selectedIdx ? 'true' : 'false'}">
          <img alt="候補${i + 1}">
          <span>${i + 1}</span>
        </button>`).join('');
    body.innerHTML = `
      <p class="hint">${left ? 'できました。使うか、文字を追加・修正して作り直すか選んでください。' : '今日の5回を作り切りました。一覧から使う1つを選んでください。'}</p>
      <img class="ai-illust-result" alt="AIが作ったイラスト">
      <p class="hint">候補 ${selectedIdx + 1} / ${candidates.length}（タップで切り替え）</p>
      <div class="ai-illust-thumbs">${thumbs}</div>
      <textarea id="aiIllustWishRetry" class="inp tidy-ai-text" rows="3" maxlength="300"
        placeholder="例：銀色のランナーと製品が混ざったイラスト"></textarea>
      <p class="hint">AIイラストは1日5回までです（今日あと${left}回）。</p>
      <p class="hint ai-illust-warn">⚠ 製品名、製品番号、客先名は入れないでください。書いた文字はAIに送ります（AI側には保存しません）。</p>
      <div class="tidy-ai-btns">
        <button class="btn ghost" id="aiIllustRetry" type="button" ${left ? '' : 'disabled'}>作り直す</button>
        <button class="btn primary" id="aiIllustUse" type="button">これを使う</button>
      </div>
      <div class="tidy-ai-btns">
        <button class="btn soft" id="aiIllustPicker2" type="button">機械イラストから選ぶ</button>
      </div>`;
    body.querySelector('.ai-illust-result').src = candidates[selectedIdx].url;
    body.querySelectorAll('.ai-illust-thumb').forEach((btn) => {
      const i = Number(btn.dataset.cand);
      btn.querySelector('img').src = candidates[i].url;
      btn.onclick = () => { selectedIdx = i; const keep = $('#aiIllustWishRetry').value; showResult(); $('#aiIllustWishRetry').value = keep; };
    });
    const retryTa = $('#aiIllustWishRetry');
    retryTa.value = lastWish;
    $('#aiIllustRetry').onclick = () => {
      const wish = retryTa.value;
      if (!String(wish || '').trim()) return toast('作りたいイラストを書いてください');
      run(wish);
    };
    $('#aiIllustPicker2').onclick = () => {
      closeModal(); openFactoryIllustrationPicker(stepId, opts);
    };
    $('#aiIllustUse').onclick = async () => {
      const useBtn = $('#aiIllustUse');
      const chosen = candidates[selectedIdx];
      useBtn.disabled = true; useBtn.textContent = '追加しています…';
      const ok = await addAiIllustrationBlob(chosen.blob, stepId, opts);
      if (ok) closeModal(); else { useBtn.disabled = false; useBtn.textContent = 'これを使う'; }
    };
  };

  const run = async (wishRaw) => {
    const wish = String(wishRaw || '').replace(/\s+/g, ' ').trim();
    if (!wish) return toast('作りたいイラストを書いてください');
    if (aiIllustrationUsedToday() >= AI_ILLUST_DAILY_LIMIT) {
      if (candidates.length) return showResult();
      return showInput('今日の5回を使い切りました。機械イラストから選んでください。');
    }
    lastWish = wish;
    body.innerHTML = `
      <p class="hint">AIがイラストを作っています…</p>
      <div class="tidy-ai-src">${esc(wish)}</div>
      <p class="hint">少し待ってください。</p>`;
    try {
      const blob = await fetchAiIllustration(wish);
      aiIllustrationMarkUsed();
      candidates.push({ blob, url: URL.createObjectURL(blob), wish });
      selectedIdx = candidates.length - 1;
      showResult();
    } catch (e) {
      const quota = e && (e.code === 'ai quota' || e.code === 'rate limited');
      if (candidates.length) {
        toast(quota ? '今日のAIの無料分を使い切りました。候補から選んでください。' : 'AIで作れませんでした。候補はそのまま残っています。');
        return showResult();
      }
      showInput(quota
        ? '今日のAIの無料分を使い切りました。機械イラストから選んでください。'
        : 'AIで作れませんでした。ネット接続を確認してください。機械イラストからも選べます。');
    }
  };

  showInput(aiIllustrationUsedToday() >= AI_ILLUST_DAILY_LIMIT ? '今日の5回を使い切りました。機械イラストから選んでください。' : '');
  $('#reqModal').hidden = false;
}
function openFactoryIllustrationPicker(stepId, opts) {
  const box=$('#sheetItems'); box.innerHTML='';
  const title=document.createElement('p'); title.className='sheet-title'; title.textContent='機械イラストを選ぶ'; box.appendChild(title);
  const aiBtn=document.createElement('button'); aiBtn.type='button'; aiBtn.className='btn primary ai-illust-open'; aiBtn.textContent='AIでイラストを作る'; aiBtn.addEventListener('click',()=>openAiIllustration(stepId,opts)); box.appendChild(aiBtn);
  const search=document.createElement('input'); search.type='search'; search.className='inp factory-illustration-search'; search.placeholder='名前で探す（例：温調機）'; search.setAttribute('aria-label','イラストを名前で探す'); box.appendChild(search);
  const cats=['全部','機械・金型','置き場・場所','工具・吊り具','検査・表示','作業・安全','安全・注意','方向・順番'];
  let activeCat=(opts&&cats.includes(opts.category))?opts.category:'全部';
  const catRow=document.createElement('div'); catRow.className='factory-illustration-cats'; box.appendChild(catRow);
  const grid=document.createElement('div'); grid.className='factory-illustration-grid'; box.appendChild(grid);
  const draw=()=>{
    const qTokens=search.value.trim().split(/[\s　]+/).map(factoryIllustrationNorm).filter(Boolean); grid.innerHTML='';
    catRow.innerHTML='';
    cats.forEach(cat=>{ const b=document.createElement('button'); b.type='button'; b.className='factory-illustration-cat'+(cat===activeCat?' is-active':''); b.textContent=cat; b.addEventListener('click',()=>{activeCat=cat; draw();}); catRow.appendChild(b); });
    const hits=FACTORY_ILLUSTRATIONS.filter(it=>{ if(activeCat!=='全部'&&factoryIllustrationCategory(it)!==activeCat) return false; if(!qTokens.length) return true; const hay=factoryIllustrationNorm(it[1]+' '+it[1].replace('チャック位置・','チャック').replace(/は/g,'')+' '+it[2]+' '+factoryIllustrationCategory(it)+' '+(FACTORY_ILLUSTRATION_ALIASES[it[0]]||'')); return qTokens.every(w=>hay.includes(w)); });
    if(!hits.length){ const p=document.createElement('p'); p.className='factory-illustration-empty'; p.textContent='見つかりませんでした'; grid.appendChild(p); return; }
    hits.forEach(it=>{
      const b=document.createElement('button'); b.type='button'; b.className='factory-illustration-item';
      const img=document.createElement('img'); img.loading='lazy'; img.src=factoryIllustrationUrl(it); img.alt=it[1]; b.appendChild(img);
      const span=document.createElement('span'); span.textContent=it[1]; b.appendChild(span);
      b.addEventListener('click',()=>{ $('#sheetModal').hidden=true; addFactoryIllustration(it,stepId,opts); });
      grid.appendChild(b);
    });
  };
  search.addEventListener('input',draw); draw(); showSheetModal();
}


function openPhotoSheet(stepId, opts) {
  const photoRegister = !!(opts && opts.photoRegister);
  /* 編集画面からの追加は「写真で登録」の流れではない。
   * 以前の流れの印が残っていると、追加後に「完了」シートが出て
   * 編集が強制的に終わってしまうので、ここで必ず分ける。 */
  if (!photoRegister) state.photoRegisterStepId = '';
  /* キーボードが出ていると下のシートが隠れるので、先に閉じる */
  if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
  const box = $('#sheetItems');
  box.innerHTML = '';
  /* 写真追加も戻した。写真は登録するとサーバーにも送られる（QRのメモリーの場合）。
   * 名前や番号が写ったら、追加後に「写真を直す」で隠せる */
  box.appendChild(sheetItem('カメラで撮る', () => pickPhoto(stepId, 'camera', { photoRegister })));
  box.appendChild(sheetItem('アルバムから選ぶ', () => pickPhoto(stepId, 'album', { photoRegister })));
  box.appendChild(sheetItem('機械イラストから選ぶ', () => openFactoryIllustrationPicker(stepId, { photoRegister })));
  box.appendChild(sheetItem('AIでイラストを作る', () => openAiIllustration(stepId, { photoRegister })));
  box.appendChild(sheetItem('チャック位置を追加', () => addFactoryIllustration(CHUCK_ITEM, stepId, { photoRegister })));
  showSheetModal();
}

function openQualityPhotoSheet(qid) {
  if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
  const box = $('#sheetItems');
  box.innerHTML = '';
  box.appendChild(sheetItem('カメラで撮る', () => pickQualityPhoto(qid, 'camera')));
  box.appendChild(sheetItem('アルバムから選ぶ', () => pickQualityPhoto(qid, 'album')));
  showSheetModal();
}

/* 写真の追加先（ポイント／不良サンプル）を覚えてからファイル選択を開く */
let pendingPick = null;
function pickPhotoFor(kind, id, mode, opts) {
  pendingPick = { kind, id, photoRegister: !!(opts && opts.photoRegister) };
  const input = mode === 'camera' ? $('#inpCamera') : $('#inpAlbum');
  input.multiple = mode === 'album';
  input.value = '';
  input.click();
}
function pickPhoto(stepId, mode, opts) {
  return pickPhotoFor('step', stepId, mode, opts);
}
function pickQualityPhoto(qid, mode) {
  return pickPhotoFor('quality', qid, mode);
}

async function onPhotoPicked(input) {
  const files = Array.from(input.files || []);
  const pick = pendingPick;
  pendingPick = null;
  input.value = '';
  input.multiple = false;
  if (!files.length || !pick) return;

  if (pick.kind === 'quality') {
    const q = findQuality(pick.id);
    if (!q) return;
    busy(true, '写真を軽くしています…');
    try {
      const use = files;
      let added = 0;
      for (const file of use) {
        try {
          const rec = await makePhoto(file);
          await photoPut(rec);
          state.pendingPhotoAdd.add(rec.id);
          q.photos = q.photos || [];
          q.photos.push({ id: rec.id, w: rec.w, h: rec.h });
          added++;
        } catch (err) {
          console.warn('写真を読み込めませんでした', err);
        }
      }
      if (!added) {
        toast('この写真は読み込めませんでした（別の写真で試してください）');
        return;
      }
      touch(editManual());
      saveNow();
      renderQuality();
      toast(`写真を${added}枚追加`);
    } finally {
      busy(false);
    }
    return;
  }

  const s = pick.id ? findStep(pick.id) : null;
  if (!s) return;
  /* 写真は1ポイント10枚まで */
  const room = 10 - stepPhotos(s).length;
  if (room <= 0) return toast('写真は10枚までです');
  busy(true, '写真を軽くしています…');
  try {
    const use = files.slice(0, room);
    if (files.length > room) toast('写真は10枚までです。' + room + '枚だけ追加します');
    let added = 0;
    let firstId = '';
    for (const file of use) {
      try {
        const rec = await makePhoto(file);
        await photoPut(rec);
        if (state.pendingPhotoAdd) state.pendingPhotoAdd.add(rec.id);
        setStepPhotos(s, stepPhotos(s).concat([{ id: rec.id, w: rec.w, h: rec.h }]));
        if (!firstId) firstId = rec.id;
        added++;
      } catch (err) {
        console.warn('写真を読み込めませんでした', err);
      }
    }
    if (!added) {
      toast('この写真は読み込めませんでした（別の写真で試してください）');
      return;
    }
    touch(editManual());
    saveNow();
    renderSteps();
    if (pick.photoRegister && state.photoRegisterStepId && state.photoRegisterStepId === s.id) {
      showPhotoRegisterNext(s, added);
    } else {
      /* 編集画面からの追加：編集画面に戻って、そのまま続けられる */
      const card = $(`.step-card[data-step="${CSS.escape(String(s.id))}"]`);
      if (card) card.scrollIntoView({ block: 'center' });
      toast(`写真を${added}枚追加`, '写真を直す', () => openAnnotator(firstId));
    }
  } catch (e) {
    console.error(e);
    toast('この写真は読み込めませんでした（別の写真で試してください）');
  } finally {
    busy(false);
  }
}

/* =========================================================================
   写真に印をつける（線）
   ========================================================================= */
const ann = {
  photoId: '',
  img: null,
  w: 0,
  h: 0,
  tool: 'pen',
  color: '#e11d48',
  strokes: [],
  cur: null,
  drag: false,
  legacy: false,
  origBlob: null,
  chuck: false,
  chuckBase: false
};

/* 線は写真レコードの annStrokes に割合座標で保存する。
 * 保存後も「戻す」で1つずつ消せるようにするため。
 * annStrokes が無い古い写真は印が焼き込まれていて1つずつ消せない（legacy）。 */
function annSerialize(list) {
  const r4 = (v) => Math.round(v * 10000) / 10000;
  return (list || ann.strokes).map((st) => {
    if (st.type === 'pen' || st.type === 'hide') return { type: st.type, color: st.color, w: st.w, pts: st.pts.map((q) => ({ x: r4(q.x / ann.w), y: r4(q.y / ann.h) })) };
    if (st.type === 'chuck-circle') return { type: st.type, x: r4(st.x / ann.w), y: r4(st.y / ann.h), used: !!st.used };
    if (st.type === 'chuck-side') return { type: st.type, side: st.side === 'RH' ? 'RH' : 'LH' };
    if (st.type === 'chuck-hose') return { type: st.type, side: st.side === 'right' ? 'right' : 'left', num: st.num === 2 ? 2 : 1 };
    return { type: st.type, color: st.color, w: st.w, x1: r4(st.x1 / ann.w), y1: r4(st.y1 / ann.h), x2: r4(st.x2 / ann.w), y2: r4(st.y2 / ann.h) };
  });
}
function annDeserialize(list, w, h) {
  if (!Array.isArray(list)) return [];
  return list.filter((st) => st && st.type).map((st) => {
    if (st.type === 'pen' || st.type === 'hide') return { type: st.type, color: st.color, w: st.w, pts: (st.pts || []).map((q) => ({ x: q.x * w, y: q.y * h })) };
    if (st.type === 'chuck-circle') return { type: st.type, x: st.x * w, y: st.y * h, used: !!st.used };
    if (st.type === 'chuck-side') return { type: st.type, side: st.side === 'RH' ? 'RH' : 'LH' };
    if (st.type === 'chuck-hose') return { type: st.type, side: st.side === 'right' ? 'right' : 'left', num: st.num === 2 ? 2 : 1 };
    return { type: st.type, color: st.color, w: st.w, x1: st.x1 * w, y1: st.y1 * h, x2: st.x2 * w, y2: st.y2 * h };
  });
}
function annChuckSide() {
  const st = ann.strokes.find((x) => x.type === 'chuck-side');
  return st ? st.side : '';
}
function syncAnnChuckSide() {
  const side = annChuckSide();
  $$('#annModal .chuck-side').forEach((b) => b.classList.toggle('on', b.dataset.side === side));
}
function annHint() {
  $('#annHintText').textContent = ann.chuck
    ? 'タッチで丸を追加。もう一度で赤、次で消える'
    : ann.tool === 'hide'
    ? '隠す：名前の上を指でなぞる。保存すると元に戻せません'
    : ann.legacy
      ? '前に保存した印は1つずつ消せません。全消去で元の写真に戻ります'
      : '線：指でなぞって線を引く';
}

function annStrokeWidth() {
  if (ann.tool === 'hide') return 0.075;
  return ann.tool === 'pen' ? 0.014 : 0.011;
}

async function openAnnotator(photoId) {
  if (!photoId) return toast('先に写真を追加してください');
  $('#toast').hidden = true;
  clearTimeout(toastTimer);
  busy(true, '開いています…');
  try {
    const rec = await photoGet(photoId);
    if (!rec) { busy(false); return toast('写真が見つかりません'); }
    /* 線データがある写真は、元の写真の上に線を描き直す（戻すで消せる）。
     * 線データが無く元の写真だけある古い写真は、印が焼き込まれている。 */
    const managed = Array.isArray(rec.annStrokes) && !!rec.orig;
    ann.chuck = rec.illustrationKind === 'chuck-square';
    ann.legacy = !ann.chuck && !managed && !!rec.orig && !!rec.edited;
    ann.origBlob = rec.orig || null;
    ann.chuckBase = ann.chuck;
    let img;
    let w;
    let h;
    if (ann.chuck) {
      /* チャック位置は決まった図なので、開く時のライト／ダークで作り直す。
       * 丸は最初なし。古い図の赤い丸と黒い丸は新しい縦画面へ移す */
      const oldImg = await loadImage(managed ? rec.orig : rec.full);
      const [ow, oh] = dims(oldImg);
      const oldStrokes = managed ? annDeserialize(rec.annStrokes, ow, oh) : [];
      const oldLandscape = ow > oh;
      w = 640;
      h = 1024;
      ann.strokes = oldStrokes.map((st) => {
        if (st.type === 'chuck-circle') {
          return oldLandscape
            ? { ...st, x: 112 + (st.x / ow * 800 - 150) / 500 * 416, y: 56 + (st.y / oh * 560 - 20) / 400 * 792 }
            : { ...st, x: st.x / ow * w, y: st.y / oh * h };
        }
        if (st.type === 'pen' || st.type === 'hide') return { ...st, pts: st.pts.map((q) => ({ x: q.x / ow * w, y: q.y / oh * h })) };
        if (st.x1 !== undefined) return { ...st, x1: st.x1 / ow * w, y1: st.y1 / oh * h, x2: st.x2 / ow * w, y2: st.y2 / oh * h };
        return st;
      });
      if (oldLandscape && managed) {
        const spots = [225, 325, 475, 575].flatMap((x) => [105, 220, 335].map((y) => ({
          x: 112 + (x - 150) / 500 * 416,
          y: 56 + (y - 20) / 400 * 792
        })));
        spots.forEach((spot) => {
          if (!ann.strokes.some((st) => st.type === 'chuck-circle' && Math.hypot(st.x - spot.x, st.y - spot.y) <= 8)) {
            ann.strokes.push({ type: 'chuck-circle', x: spot.x, y: spot.y, used: false });
          }
        });
      }
      img = await loadImage(new Blob([factoryIllustrationSvg(CHUCK_ITEM)], { type: 'image/svg+xml' }));
    } else {
      img = await loadImage(managed ? rec.orig : rec.full);
      [w, h] = dims(img);
      ann.strokes = managed ? annDeserialize(rec.annStrokes, w, h) : [];
    }
    ann.photoId = photoId;
    ann.img = img;
    ann.w = w;
    ann.h = h;
    ann.cur = null;
    ann.drag = false;

    const base = $('#annBase');
    const draw = $('#annDraw');
    base.width = w; base.height = h;
    draw.width = w; draw.height = h;
    base.style.aspectRatio = '';
    const ctx = base.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(img, 0, 0, w, h);
    redrawAnn();
    $$('#annModal .tool, #annModal .swatch, #annModal .tools-sep').forEach((b) => { b.hidden = ann.chuck; });
    $('#annModal').classList.toggle('chuck-mode', ann.chuck);
    $('#annSave').textContent = ann.chuck ? '決定' : '保存';
    $('.ann-title').textContent = ann.chuck ? 'チャック位置' : '写真を直す';
    syncAnnChuckSide();
    setAnnTool(ann.chuck ? 'chuck-toggle' : 'pen');
    setAnnColor('#e11d48');
    $('#annModal').hidden = false;
    busy(false);
  } catch (e) {
    console.error(e);
    busy(false);
    toast('写真を開けませんでした');
  }
}

function setAnnTool(tool) {
  ann.tool = tool;
  $$('#annModal .tool[data-tool]').forEach((b) => b.classList.toggle('on', b.dataset.tool === tool));
  annHint();
}
function setAnnColor(c) {
  ann.color = c;
  $$('#annModal .swatch').forEach((b) => b.classList.toggle('on', b.dataset.color === c));
}

function annPos(e) {
  const c = $('#annDraw');
  const r = c.getBoundingClientRect();
  return {
    x: ((e.clientX - r.left) / r.width) * c.width,
    y: ((e.clientY - r.top) / r.height) * c.height
  };
}

function annDown(e) {
  if (e.button !== undefined && e.button !== 0 && e.pointerType === 'mouse') return;
  e.preventDefault();
  const p = annPos(e);
  if (ann.chuck && ann.tool === 'chuck-toggle') {
    const fx = p.x / ann.w;
    const fy = p.y / ann.h;
    const hose = [{ side: 'left', num: 1, x: 58, y: 238 }, { side: 'left', num: 2, x: 58, y: 382 },
      { side: 'right', num: 1, x: 582, y: 238 }, { side: 'right', num: 2, x: 582, y: 382 }]
      .find((q) => Math.abs(fx - q.x / 640) <= 52 / 640 && Math.abs(fy - q.y / 1024) <= 42 / 1024);
    if (hose) {
      const cur = ann.strokes.find((x) => x.type === 'chuck-hose' && x.side === hose.side && x.num === hose.num);
      if (cur) {
        ann.strokes = ann.strokes.filter((x) => x !== cur);
      } else {
        const otherSide = hose.side === 'left' ? 'right' : 'left';
        const otherHas = ann.strokes.some((x) => x.type === 'chuck-hose' && x.side === otherSide);
        ann.strokes.push({ type: 'chuck-hose', side: hose.side, num: hose.num });
        if (!otherHas) ann.strokes.push({ type: 'chuck-hose', side: otherSide, num: hose.num === 1 ? 2 : 1 });
      }
      redrawAnn();
      return;
    }
    if (fy >= 872 / 1024 && fy <= 976 / 1024 && fx >= 64 / 640 && fx <= 576 / 640) {
      const side = fx < 0.5 ? 'LH' : 'RH';
      const cur = annChuckSide();
      ann.strokes = ann.strokes.filter((x) => x.type !== 'chuck-side');
      if (cur !== side) ann.strokes.push({ type: 'chuck-side', side });
      syncAnnChuckSide();
      redrawAnn();
      return;
    }
    if (fx < 64 / 640 || fx > 576 / 640 || fy < 56 / 1024 || fy > 848 / 1024) return;
    const hit = ann.strokes
      .map((st, i) => ({ st, i }))
      .filter(({ st }) => st.type === 'chuck-circle')
      .sort((a, b) => Math.hypot(a.st.x - p.x, a.st.y - p.y) - Math.hypot(b.st.x - p.x, b.st.y - p.y))[0];
    if (hit && Math.hypot(hit.st.x - p.x, hit.st.y - p.y) <= ann.w * 0.075) {
      if (!hit.st.used) hit.st.used = true; /* 2回目で赤 */
      else ann.strokes.splice(hit.i, 1); /* 3回目で消える */
    } else {
      ann.strokes.push({ type: 'chuck-circle', x: p.x, y: p.y, used: false }); /* 1回目は普通の丸 */
    }
    redrawAnn();
    return;
  }
  ann.drag = true;
  try { $('#annDraw').setPointerCapture(e.pointerId); } catch (err) { /* noop */ }
  if (ann.tool === 'pen' || ann.tool === 'hide') ann.cur = { type: ann.tool, color: ann.color, w: annStrokeWidth(), pts: [p] };
  else ann.cur = { type: ann.tool, color: ann.color, w: annStrokeWidth(), x1: p.x, y1: p.y, x2: p.x, y2: p.y };
  redrawAnn();
}
function annMove(e) {
  if (!ann.drag || !ann.cur) return;
  e.preventDefault();
  const p = annPos(e);
  if (ann.cur.type === 'pen' || ann.cur.type === 'hide') {
    const last = ann.cur.pts[ann.cur.pts.length - 1];
    if (Math.hypot(p.x - last.x, p.y - last.y) > 1.2) ann.cur.pts.push(p);
  } else {
    ann.cur.x2 = p.x;
    ann.cur.y2 = p.y;
  }
  redrawAnn();
}
function annUp(e) {
  if (!ann.drag) return;
  ann.drag = false;
  const s = ann.cur;
  ann.cur = null;
  if (!s) return;
  let keep = true;
  if (s.type === 'circle' || s.type === 'crop') keep = Math.abs(s.x2 - s.x1) > 8 && Math.abs(s.y2 - s.y1) > 8;
  if (s.type === 'crop' && keep) ann.strokes = ann.strokes.filter((x) => x.type !== 'crop');
  if (s.type === 'arrow') keep = Math.hypot(s.x2 - s.x1, s.y2 - s.y1) > 12;
  if (s.type === 'pen') keep = s.pts.length > 1;
  if (s.type === 'hide') keep = s.pts.length > 0;
  if (keep) ann.strokes.push(s);
  redrawAnn();
}

function drawStroke(ctx, s, W, H) {
  const lw = Math.max(2, s.w * W);
  ctx.save();
  ctx.strokeStyle = s.type === 'hide' ? '#000' : s.color;
  ctx.fillStyle = s.type === 'hide' ? '#000' : s.color;
  ctx.lineWidth = lw;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  if (s.type === 'chuck-circle') {
    ctx.beginPath();
    ctx.arc(s.x, s.y, W * 34 / 640, 0, Math.PI * 2);
    if (s.used) {
      ctx.fillStyle = '#e11d48';
      ctx.fill();
    }
    ctx.strokeStyle = '#111827';
    ctx.lineWidth = Math.max(3, W * 8 / 640);
    ctx.stroke();
  } else if (s.type === 'chuck-side') {
    const bx = (s.side === 'LH' ? 64 : 320) / 640 * W;
    const bw = 256 / 640 * W;
    const by = 872 / 1024 * H;
    const bh = 104 / 1024 * H;
    const rr = 14 / 640 * W;
    ctx.beginPath();
    if (s.side === 'LH') {
      ctx.moveTo(bx + rr, by);
      ctx.lineTo(bx + bw, by);
      ctx.lineTo(bx + bw, by + bh);
      ctx.lineTo(bx + rr, by + bh);
      ctx.quadraticCurveTo(bx, by + bh, bx, by + bh - rr);
      ctx.lineTo(bx, by + rr);
      ctx.quadraticCurveTo(bx, by, bx + rr, by);
    } else {
      ctx.moveTo(bx, by);
      ctx.lineTo(bx + bw - rr, by);
      ctx.quadraticCurveTo(bx + bw, by, bx + bw, by + rr);
      ctx.lineTo(bx + bw, by + bh - rr);
      ctx.quadraticCurveTo(bx + bw, by + bh, bx + bw - rr, by + bh);
      ctx.lineTo(bx, by + bh);
    }
    ctx.closePath();
    ctx.fillStyle = currentTheme() === 'dark' ? '#3b82f6' : '#2563eb';
    ctx.fill();
    ctx.font = `800 ${Math.round(H * 54 / 1024)}px sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ffffff';
    ctx.fillText(s.side, bx + bw / 2, by + bh / 2 + 2 / 1024 * H);
  } else if (s.type === 'chuck-hose') {
    const cx = (s.side === 'right' ? 582 : 58) / 640 * W;
    const cy = (s.num === 2 ? 382 : 238) / 1024 * H;
    const bw = 108 / 640 * W;
    const bh = 68 / 1024 * H;
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(cx - bw / 2, cy - bh / 2, bw, bh, 12 / 640 * W);
    else ctx.rect(cx - bw / 2, cy - bh / 2, bw, bh);
    ctx.fillStyle = currentTheme() === 'dark' ? '#3b82f6' : '#2563eb';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,.75)';
    ctx.lineWidth = Math.max(2, W * 3 / 640);
    ctx.stroke();
    ctx.font = `700 ${Math.round(H * 29 / 1024)}px sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#fff';
    ctx.fillText(`吸着${s.num === 2 ? 2 : 1}`, cx, cy + 2 / 1024 * H);
  } else if (s.type === 'pen' || s.type === 'hide') {
    ctx.beginPath();
    if (s.pts.length === 1) {
      ctx.arc(s.pts[0].x, s.pts[0].y, lw / 2, 0, Math.PI * 2);
      ctx.fill();
    } else {
      s.pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
      ctx.stroke();
    }
  } else if (s.type === 'circle') {
    const cx = (s.x1 + s.x2) / 2;
    const cy = (s.y1 + s.y2) / 2;
    const rx = Math.abs(s.x2 - s.x1) / 2;
    const ry = Math.abs(s.y2 - s.y1) / 2;
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
    ctx.stroke();
  } else if (s.type === 'crop') {
    ctx.setLineDash([lw * 3, lw * 2]);
    ctx.strokeRect(Math.min(s.x1, s.x2), Math.min(s.y1, s.y2), Math.abs(s.x2 - s.x1), Math.abs(s.y2 - s.y1));
    ctx.setLineDash([]);
  } else if (s.type === 'arrow') {
    const ang = Math.atan2(s.y2 - s.y1, s.x2 - s.x1);
    const head = Math.max(lw * 3.2, W * 0.028);
    const back = Math.max(lw * 1.2, 2);
    ctx.beginPath();
    ctx.moveTo(s.x1, s.y1);
    ctx.lineTo(s.x2 - Math.cos(ang) * back, s.y2 - Math.sin(ang) * back);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(s.x2, s.y2);
    ctx.lineTo(s.x2 - Math.cos(ang - 0.42) * head, s.y2 - Math.sin(ang - 0.42) * head);
    ctx.lineTo(s.x2 - Math.cos(ang + 0.42) * head, s.y2 - Math.sin(ang + 0.42) * head);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

function redrawAnn() {
  const c = $('#annDraw');
  if (!c || !ann.w) return;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, ann.w, ann.h);
  ann.strokes.forEach((s) => drawStroke(ctx, s, ann.w, ann.h));
  if (ann.cur) drawStroke(ctx, ann.cur, ann.w, ann.h);
}

async function saveAnnotated() {
  if (!ann.photoId || !ann.w) return;
  busy(true, '保存中…');
  try {
    /* 「隠す」は元の写真そのものに焼き込む。保存後は元の名前が
     * 端末にもサーバーにも残らない（戻す・全消去は保存前だけ）。
     * 線は今まで通り、隠した後の写真の上に描き直せる形で残す。 */
    const hideStrokes = ann.strokes.filter((s) => s.type === 'hide');
    const base0 = document.createElement('canvas');
    base0.width = ann.w;
    base0.height = ann.h;
    const bctx = base0.getContext('2d');
    bctx.drawImage($('#annBase'), 0, 0);
    hideStrokes.forEach((s) => drawStroke(bctx, s, ann.w, ann.h));
    const full0 = document.createElement('canvas');
    full0.width = ann.w;
    full0.height = ann.h;
    const fctx = full0.getContext('2d');
    fctx.drawImage(base0, 0, 0);
    /* 切り取りの枠自体は写真に焼き込まない */
    const marks = ann.strokes.filter((s) => s.type !== 'crop' && s.type !== 'hide');
    marks.forEach((s) => drawStroke(fctx, s, ann.w, ann.h));
    /* 切り取り指定があれば、その範囲だけを残す。
     * 機械の細部（配管・バルブ・ラベル・目盛り）をQRでも大きく見せるため。
     * 元の写真は orig に残るので「〇なしに戻す」で戻せる。 */
    const cropStroke = ann.strokes.find((s) => s.type === 'crop');
    let c = full0;
    if (cropStroke) {
      const x = Math.max(0, Math.floor(Math.min(cropStroke.x1, cropStroke.x2)));
      const y = Math.max(0, Math.floor(Math.min(cropStroke.y1, cropStroke.y2)));
      const w = Math.min(ann.w - x, Math.ceil(Math.abs(cropStroke.x2 - cropStroke.x1)));
      const h = Math.min(ann.h - y, Math.ceil(Math.abs(cropStroke.y2 - cropStroke.y1)));
      if (w > 8 && h > 8) {
        c = document.createElement('canvas');
        c.width = w;
        c.height = h;
        c.getContext('2d').drawImage(full0, x, y, w, h, 0, 0, w, h);
      }
    }
    const full = await canvasBlob(c, 0.9);
    const thumb = await canvasBlob(drawScaled(c, MAX_THUMB), 0.82);

    const rec = await photoGet(ann.photoId);
    if (!rec) throw new Error('no record');
    let orig = rec.orig || rec.full;
    let origThumb = rec.origThumb || rec.thumb;
    let annStrokes = ann.legacy ? null : annSerialize();
    if (ann.chuckBase) {
      orig = await canvasBlob(base0, 0.9);
      origThumb = await canvasBlob(drawScaled(base0, MAX_THUMB), 0.82);
    }
    if (hideStrokes.length) {
      /* 隠す前の写真は残さない。元の写真の置き場所にも、
       * 隠した後の写真だけを入れる */
      orig = await canvasBlob(base0, 0.9);
      origThumb = await canvasBlob(drawScaled(base0, MAX_THUMB), 0.82);
      annStrokes = annSerialize(marks.concat(ann.strokes.filter((s) => s.type === 'crop')));
    }
    const next = {
      ...rec,
      full,
      thumb,
      orig,
      origThumb,
      /* 古い焼き込み印が残っている間は線データを保存しない
       * （保存すると次回、古い印だけ消えてしまうため） */
      annStrokes,
      w: c.width,
      h: c.height,
      edited: nowISO()
    };
    await photoPut(next);
    bustUrl(rec.id);
    $('#annModal').hidden = true;
    refreshPhotoEls(rec.id);
    // 編集画面のプレビューも作り直す
    if (state.screen === 'editor') { renderSteps(); renderQuality(); }
    if ($('#qualityModal') && !$('#qualityModal').hidden) {
      const gm = manualById(state.guideId) || editManual();
      if (gm) renderQualityView(gm);
    }
    toast(ann.chuck ? 'チャック位置を決定しました' : hideStrokes.length ? '隠して保存しました' : '線を保存しました');
  } catch (e) {
    console.error(e);
    toast('保存できませんでした');
  } finally {
    busy(false);
  }
}

/* =========================================================================
   雑メモの整理（オフライン）
   ========================================================================= */
const SAFETY_WORDS = [
  '危険', '注意', '火傷', 'やけど', 'ヤケド', '挟まれ', '挟まれる', '挟ま', '感電', '高温', '熱い', '切傷', '切れる',
  '転落', '落下', '油漏れ', '漏れ', '残圧', '圧力', '飛散', '飛ぶ', '目に入', '保護メガネ', '保護手袋', '手袋',
  'ヘルメット', '声かけ', '確認', '点検', 'ロック', '元電源', '安全', '禁止', '事故', 'ケガ', 'けが',
  '手を入れ', '指を', '死亡', '重い', '落とす'
];

function hasSafetyWord(text) {
  return SAFETY_WORDS.some((w) => text.includes(w));
}

function splitMemoItems(text) {
  let t = String(text || '').replace(/\r/g, '');
  t = t.replace(/(\d)\.(\d)/g, '$1\u0001$2').replace(/(\d),(\d)/g, '$1\u0002$2');
  t = t.replace(/[①②③④⑤⑥⑦⑧⑨⑩⑪⑫⑬⑭⑮⑯⑰⑱⑲⑳]/g, '\n');
  t = t.replace(/[。．；;]/g, '\n');
  t = t.replace(/[、,]/g, '\n');
  t = t.replace(/[→➡⇒＞>]/g, '\n');
  t = t.replace(/\n{2,}/g, '\n');
  return t
    .split('\n')
    .map((x) => x.replace(/^[\s\-－・*●○■□▪︎]+/, ''))
    .map((x) => x.replace(/^\d+\s*[.)．、:：]\s*/, ''))
    .map((x) => x.replace(/^(まず|はじめに|最初に|次に|その後|そして|最後に|つぎに)[、,\s]*/, ''))
    .map((x) => x.trim().replace(/[。．、,]+$/, ''))
    .map((x) => x.replace(/\u0001/g, '.').replace(/\u0002/g, ','))
    .filter((x) => x.length > 0);
}

function formatMemo(text) {
  const items = splitMemoItems(text);
  const desc = items.map((x, i) => `${numMark(i)} ${x}`).join('\n');
  const safety = items.filter((x) => hasSafetyWord(x));
  return { items, desc, safety };
}

function normLine(x) {
  return String(x).replace(/^[・\-－*⚠️\s]+/, '').replace(/\s+/g, '');
}

function mergeSafety(existing, lines) {
  const ex = String(existing || '').split('\n').map((x) => x.trim()).filter(Boolean);
  const seen = new Set(ex.map(normLine));
  const add = [];
  lines.forEach((l) => {
    const n = normLine(l);
    if (!n || seen.has(n)) return;
    seen.add(n);
    add.push(l);
  });
  if (!add.length) return existing || '';
  const head = ex.length ? ex.join('\n') + '\n' : '';
  return head + add.map((l) => '・' + l.replace(/^[・\-－*]\s*/, '')).join('\n');
}

/* v177: 注意点・その他の「整理する」。外部へ送らず、端末の中だけで整える。
 * 決まった直し方だけをする。意味が分からない文は、そのまま残す。 */
function tidyMemoSegment(seg) {
  let t = String(seg || '').trim().replace(/^[・\-－*●○■□\s]+/, '').replace(/[。．、,]+$/, '').trim();
  if (!t) return '';
  if (/^(イン|IN)(と|・|\/)?(アウト|OUT)は?逆(に付ける|にする)?$/.test(t)) return 'INとOUTは逆に付ける。';
  const count = t.match(/^(\d+)(本|個|枚|つ|セット)$/);
  if (count) return `${count[1]}${count[2]}ある。`;
  const through = t.match(/^(.+?)を(.*?)(固定|可動)(側)?へ通す$/);
  if (through) return `${through[1]}は${through[2]}${through[3]}側へ通す。`;
  t = t.replace(/固定へ/g, '固定側へ').replace(/可動へ/g, '可動側へ');
  t = t.replace(/イン側/g, 'IN側').replace(/アウト側/g, 'OUT側')
    .replace(/インとアウト/g, 'INとOUT').replace(/イン\/アウト/g, 'IN/OUT');
  if (!/[。！？]$/.test(t)) t += '。';
  return t;
}
function tidyMemoText(text) {
  const out = [];
  String(text || '').replace(/\r\n?/g, '\n').split('\n').forEach((line) => {
    const warn = /^\s*(?:⚠️|⚠|！)/.test(line);
    const body = line.replace(/^\s*(?:⚠️|⚠|！)\s*/, '')
      .replace(/(\d)\.(\d)/g, '$1\u0001$2').replace(/(\d),(\d)/g, '$1\u0002$2');
    const segs = body.split(/[。、,]/).map((x) => x.trim()).filter(Boolean);
    if (!segs.length) {
      /* 「⚠」だけの行も消さない */
      if (warn) out.push('⚠');
      return;
    }
    segs.forEach((seg) => {
      const fixed = tidyMemoSegment(seg.replace(/\u0001/g, '.').replace(/\u0002/g, ',')
        .replace(/^\s*(?:⚠️|⚠|！)\s*/, ''));
      /* ⚠の行を分けた時は、2つ目以降も注意点のままにする（格下げしない） */
      if (fixed) out.push((warn ? '⚠ ' : '') + fixed);
    });
  });
  return out.join('\n');
}
/* v179: 「整理する」の左の「1個消す」。注意点・その他を1行だけ消す。
 * 文を触った後ならカーソルのある行、触っていなければ最後の行が対象。
 * 消す前に、その行を見せて確認する。 */
async function deleteMemoOneLine(stepId) {
  const s = findStep(stepId);
  if (!s) return;
  const card = $(`.step-card[data-step="${CSS.escape(String(stepId))}"]`);
  const ta = card ? card.querySelector('[data-f="memo"]') : null;
  const lines = String(ta ? ta.value : stepMemoText(s)).replace(/\r\n?/g, '\n').split('\n');
  const filled = lines.map((line, i) => (line.trim() ? i : -1)).filter((i) => i >= 0);
  if (!filled.length) return toast('消す文がありません');
  let target = filled[filled.length - 1];
  if (ta && ta.dataset.memoTouched === '1' && typeof ta.selectionStart === 'number') {
    const cursorLine = ta.value.slice(0, ta.selectionStart).split('\n').length - 1;
    if (lines[cursorLine] && lines[cursorLine].trim()) {
      target = cursorLine;
    } else {
      const before = filled.filter((i) => i < cursorLine);
      target = before.length ? before[before.length - 1] : filled[0];
    }
  }
  const ok = await ask(`この1行を消しますか？\n「${lines[target].trim()}」`, { title: '1個消す', ok: '消す', cancel: 'やめる', danger: true });
  if (!ok) return;
  lines.splice(target, 1);
  setStepMemoText(s, lines.join('\n'));
  touch(editManual());
  saveNow();
  renderSteps();
  toast('1行消しました');
}
/* v365: 「整理する」はAIモード。名前は変えない。
 * AIが短く分かりやすく直し、番号付けは今まで通りアプリが付ける。
 * 直した文は確認画面で人が見て・直してから使う。使った後も元の文に戻せる。
 * AIが使えない時（無料枠超過・ネットなし等）は、番号付けだけに落とす。 */
function tidySnapshot(s) {
  return JSON.parse(JSON.stringify({
    title: s.title || '', titleFmt: s.titleFmt || null,
    descItems: descItemsOf(s), other: s.other || '', warn: s.warn || '', desc: s.desc || '',
  }));
}
function undoTidyMemo(stepId) {
  const s = findStep(stepId);
  const before = tidyUndoByStep.get(stepId);
  if (!s || !before) return;
  s.title = before.title;
  s.titleFmt = before.titleFmt;
  s.descItems = JSON.parse(JSON.stringify(before.descItems || []));
  s.other = before.other;
  s.warn = before.warn;
  syncDesc(s);
  tidyUndoByStep.delete(stepId);
  touch(editManual());
  saveNow();
  renderSteps();
  toast('元の文に戻しました');
}
/* 保存結果を組み立てる。確認画面にはこの保存結果そのものを出す。
 * 1行目（title）の⚠は剥がさない。warnなのに記号が無い行は⚠を補う。
 * 文が変わっても、元の行の赤字・太字・注意点を落とさない */
function buildTidySaved(srcLines, transformLine) {
  const items = [];
  let newTitle = '';
  let hasHead = false;
  srcLines.forEach((x, xi) => {
    const fixedText = transformLine(x.text);
    const fixedLines = fixedText ? fixedText.split('\n') : [];
    if (xi === 0 && x.head) {
      hasHead = true;
      newTitle = fixedLines.length ? fixedLines[0] : x.text;
      if (x.warn && !/^\s*(?:⚠️|⚠|！)/.test(newTitle)) newTitle = '⚠ ' + newTitle;
      fixedLines.slice(1).forEach((line) => {
        const body = stripWarnMark(line);
        const warn = /^\s*(?:⚠️|⚠|！)/.test(line) || !!x.warn;
        if (body) items.push({ text: body, warn, red: !!x.red, bold: !!x.bold });
        else if (warn) items.push({ text: '⚠', warn: true, red: !!x.red, bold: !!x.bold });
      });
      return;
    }
    if (!fixedLines.length) {
      const body = stripWarnMark(x.text);
      if (body) items.push({ text: body, warn: !!x.warn, red: !!x.red, bold: !!x.bold });
      else if (x.warn) items.push({ text: '⚠', warn: true, red: !!x.red, bold: !!x.bold });
      return;
    }
    fixedLines.forEach((line) => {
      const body = stripWarnMark(line);
      const warn = !!x.warn || /^\s*(?:⚠️|⚠|！)/.test(line);
      if (body) items.push({ text: body, warn, red: !!x.red, bold: !!x.bold });
      else if (warn) items.push({ text: '⚠', warn: true, red: !!x.red, bold: !!x.bold });
    });
  });
  const savedItems = items.filter((x) => x.text);
  /* 番号は「整理する」を押した時だけ付ける。既に付いている番号は付け直す */
  let tidyNo = 0;
  const numberLine = (text, warn) => {
    const body = stripMemoNumber(String(text || ''), tidyNo);
    if (warn) return body;
    tidyNo += 1;
    return tidyNo + '. ' + body;
  };
  if (hasHead && newTitle) newTitle = numberLine(newTitle, /^\s*(?:⚠️|⚠|！)/.test(newTitle));
  savedItems.forEach((x) => { x.text = numberLine(x.text, !!x.warn); });
  const after = [
    ...(hasHead && newTitle ? [newTitle] : []),
    ...savedItems.map((x) => (x.warn && !/^[⚠！]/.test(x.text) ? '⚠ ' : '') + x.text)
  ].join('\n');
  return { hasHead, newTitle, savedItems, after };
}
function applyTidySaved(s, result, before) {
  if (result.hasHead) {
    s.title = result.newTitle;
    const headLine = stepMemoLines({ title: before.title, titleFmt: before.titleFmt, descItems: [], other: '', warn: '' })
      .find((x) => x.head);
    s.titleFmt = headLine
      ? { red: !!headLine.red, bold: !!headLine.bold, warn: !!headLine.warn }
      : normalizeFmt(s.titleFmt);
  }
  s.descItems = result.savedItems;
  s.other = '';
  s.warn = '';
  syncDesc(s);
  tidyUndoByStep.set(s.id, before);
  touch(editManual());
  saveNow();
  renderSteps();
  toast('整理しました', '元に戻す', () => undoTidyMemo(s.id));
}
async function fetchAiTidy(src) {
  const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = ctrl ? setTimeout(() => ctrl.abort(), 30000) : null;
  try {
    const res = await fetch(AI_TIDY_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: src }),
      signal: ctrl ? ctrl.signal : undefined,
    });
    const out = await res.json().catch(() => ({}));
    if (!res.ok || !out.ok || !String(out.text || '').trim()) {
      const err = new Error(out.error || ('ai ' + res.status));
      err.code = out.error || '';
      throw err;
    }
    return String(out.text).trim();
  } finally {
    if (timer) clearTimeout(timer);
  }
}
function tidyMemo(stepId) {
  const s = findStep(stepId);
  if (!s) return;
  const src = stepMemoText(s).trim();
  if (!src) return toast('注意点・その他に書いてから押してください');
  const srcLines = stepMemoLines(s);
  const before = tidySnapshot(s);
  const body = $('#reqBody');
  const titleEl = $('#reqTitle');
  if (titleEl) titleEl.textContent = '整理する';
  const closeModal = () => { $('#reqModal').hidden = true; };

  const showConfirm = (result, note) => {
    if (!result.after) { closeModal(); return toast('整理する所がありませんでした'); }
    /* 確認画面で人が直した文も、行の装飾を引き継いで保存する */
    const fmtLines = [
      ...(result.hasHead && result.newTitle
        ? [{ warn: /^\s*(?:⚠️|⚠|！)/.test(result.newTitle), red: !!(srcLines[0] && srcLines[0].red), bold: !!(srcLines[0] && srcLines[0].bold) }]
        : []),
      ...result.savedItems.map((x) => ({ warn: !!x.warn, red: !!x.red, bold: !!x.bold })),
    ];
    body.innerHTML = `
      <p class="hint">${esc(note)}</p>
      <p class="tidy-ai-label">元の文</p>
      <div class="tidy-ai-src">${esc(src)}</div>
      <p class="tidy-ai-label">整理後（直してから使えます）</p>
      <textarea id="tidyAiText" class="inp tidy-ai-text" rows="5" maxlength="3000"></textarea>
      <div class="tidy-ai-btns">
        <button class="btn ghost" id="tidyAiBack" type="button">元に戻す</button>
        <button class="btn primary" id="tidyAiUse" type="button">この文を使う</button>
      </div>`;
    const ta = $('#tidyAiText');
    ta.value = result.after;
    $('#tidyAiBack').onclick = closeModal;
    $('#tidyAiUse').onclick = () => {
      const edited = ta.value.replace(/\r\n?/g, '\n').split('\n')
        .map((line) => line.trim()).filter(Boolean);
      if (!edited.length) return toast('文が空です');
      const pseudo = edited.map((line, i) => {
        const fmt = fmtLines[Math.min(i, fmtLines.length - 1)] || {};
        const warn = !!fmt.warn || /^\s*(?:⚠️|⚠|！)/.test(line);
        return {
          text: (warn && !/^[⚠！]/.test(line) ? '⚠ ' : '') + line,
          head: i === 0, warn, red: !!fmt.red, bold: !!fmt.bold,
        };
      });
      const finalResult = buildTidySaved(pseudo, (line) => line);
      closeModal();
      applyTidySaved(s, finalResult, before);
    };
  };

  const showNumberOnly = () => {
    showConfirm(buildTidySaved(srcLines, tidyMemoText),
      '番号付けと、決まった直し方だけを行います。');
  };

  body.innerHTML = `
    <p class="hint">AIが、意味を変えずに短く分かりやすく直します。番号も付けます。製品名・製品番号・客先名は安全な言い方に変えます。</p>
    <p class="tidy-ai-label">元の文</p>
    <div class="tidy-ai-src">${esc(src)}</div>
    <p class="hint">文章はAIに送ります（AI側には保存しません）。直した文は確認画面で見てから使えます。</p>
    <div class="tidy-ai-btns">
      <button class="btn ghost" id="tidyAiNumberOnly" type="button">番号だけ付ける</button>
      <button class="btn primary" id="tidyAiRun" type="button">AIで整理する</button>
    </div>`;
  $('#reqModal').hidden = false;
  $('#tidyAiNumberOnly').onclick = showNumberOnly;
  $('#tidyAiRun').onclick = async () => {
    if (src.length > 2000) {
      body.innerHTML = `
        <p class="hint">文が長すぎてAIで直せません。番号付けだけを行えます。</p>
        <div class="tidy-ai-btns">
          <button class="btn ghost" id="tidyAiClose" type="button">元に戻す</button>
          <button class="btn primary" id="tidyAiNumberOnly2" type="button">番号だけ付ける</button>
        </div>`;
      $('#tidyAiClose').onclick = closeModal;
      $('#tidyAiNumberOnly2').onclick = showNumberOnly;
      return;
    }
    const runBtn = $('#tidyAiRun');
    runBtn.disabled = true;
    runBtn.textContent = 'AIが直しています…';
    $('#tidyAiNumberOnly').disabled = true;
    try {
      const aiText = await fetchAiTidy(src);
      const aiLines = aiText.split('\n').map((line) => line.trim()).filter(Boolean);
      if (!aiLines.length) throw new Error('ai empty');
      const pseudo = aiLines.map((line, i) => {
        const orig = srcLines[Math.min(i, srcLines.length - 1)] || {};
        const warn = !!orig.warn || /^\s*(?:⚠️|⚠|！)/.test(line);
        return {
          text: (warn && !/^[⚠！]/.test(line) ? '⚠ ' : '') + line,
          head: i === 0, warn, red: !!orig.red, bold: !!orig.bold,
        };
      });
      /* AIの文は読点で割らず、そのまま番号だけ付ける
       * （例「フレコンを切り、パレットの上にセットする。」を2行にしない） */
      showConfirm(buildTidySaved(pseudo, (line) => line),
        'AIが直しました。意味が変わっていないか、製品名などが安全な言い方になっているか確認してください。');
    } catch (e) {
      const quota = e && (e.code === 'ai quota' || e.code === 'rate limited');
      body.innerHTML = `
        <p class="hint">${quota
          ? '今日のAIの無料分を使い切りました。番号付けだけを行えます。'
          : 'AIで直せませんでした。ネット接続を確認してください。番号付けだけを行えます。'}</p>
        <div class="tidy-ai-btns">
          <button class="btn ghost" id="tidyAiClose" type="button">元に戻す</button>
          <button class="btn primary" id="tidyAiNumberOnly2" type="button">番号だけ付ける</button>
        </div>`;
      $('#tidyAiClose').onclick = closeModal;
      $('#tidyAiNumberOnly2').onclick = showNumberOnly;
    }
  };
}

function tidyStep(stepId) {
  const s = findStep(stepId);
  if (!s) return;
  const src = (s.desc || '').trim();
  if (!src) return toast('手順欄にメモを書いてから押してください');
  const before = { desc: s.desc, descItems: JSON.parse(JSON.stringify(descItemsOf(s))), warn: s.warn };
  const res = formatMemo(src);
  if (!res.items.length) return toast('整えられる文章が見つかりませんでした');
  s.descItems = res.items.map((text) => ({ text, red: false, bold: false }));
  syncDesc(s);
  s.warn = mergeSafety(s.warn, res.safety);
  touch(editManual());
  saveNow();
  renderSteps();
  toast(
    res.safety.length ? `整えました（注意 ${res.safety.length}件）` : '① ② に整えました',
    '元に戻す',
    () => {
      s.desc = before.desc;
      s.descItems = before.descItems;
      s.warn = before.warn;
      saveNow();
      if (state.screen === 'editor') renderSteps();
    }
  );
}

/* ---------- まとめてポイント作成 ----------
 * 上限：一括入力20000文字・生成ポイント200件・各desc1000文字。
 * 切り捨て・切り詰め件数は bulkLastTruncated に残し、呼び出し側でトーストする */
let bulkLastTruncated = { dropped: 0, clipped: 0 };
function bulkCreateSteps(text) {
  bulkLastTruncated = { dropped: 0, clipped: 0 };
  const m = editManual();
  if (!m) return 0;
  const items = splitMemoItems(String(text || '').slice(0, 20000));
  if (!items.length) return 0;
  let last = null;
  let count = 0;
  items.forEach((rawIt) => {
    let it = rawIt;
    const safeShort = hasSafetyWord(it) && it.length <= 12;
    if (safeShort && last) {
      last.warn = mergeSafety(last.warn, [it]);
      return;
    }
    if (count >= 200) { bulkLastTruncated.dropped++; return; }
    if (it.length > 1000) { it = it.slice(0, 1000); bulkLastTruncated.clipped++; }
    const st = {
      id: uid('s_'),
      title: it.length > 16 ? it.slice(0, 16) : it,
      desc: it,
      warn: '',
      photos: [],
      photo: null,
      checks: []
    };
    m.steps.push(st);
    last = st;
    count++;
  });
  if (count) {
    touch(m);
    saveNow();
    renderSteps();
  }
  return count;
}

/* ---------- AI用プロンプト ---------- */
const AI_PROMPT_HEAD =
  '以下の型替えメモを、新人向けに分かりやすい手順と安全注意点に整理してください。\n' +
  '・1ポイント1動作で「① ② ③」の箇条書きにする\n' +
  '・危険なところは「⚠」で分けて書く\n' +
  '・専門用語には短い補足をつける\n' +
  '※会社名や機密情報は伏せて貼り付けてください。\n\n【型替えメモ】\n';

async function copyText(t) {
  try {
    await navigator.clipboard.writeText(t);
    return true;
  } catch (e) { /* fallback */ }
  const ta = document.createElement('textarea');
  ta.value = t;
  ta.setAttribute('readonly', '');
  ta.style.position = 'fixed';
  ta.style.top = '0';
  ta.style.opacity = '0';
  document.body.appendChild(ta);
  ta.select();
  let ok = false;
  try { ok = document.execCommand('copy'); } catch (e) { /* noop */ }
  ta.remove();
  return ok;
}

async function copyPrompt(stepId) {
  const s = findStep(stepId);
  if (!s) return;
  const memo = stepMemoText(s).trim();
  const text = AI_PROMPT_HEAD + (memo || '（ここにメモ）');
  const ok = await copyText(text);
  toast(ok ? 'プロンプトをコピーしました（AIに貼り付けてね）' : 'コピーできませんでした');
}

async function copyManualPrompt(id) {
  const m = manualById(id);
  if (!m || m.qrView) return toast('QRから開いているため、コピーはできません');
  const parts = [`製品名：${m.title || '（無題）'}`];
  if (m.target) parts.push(`対象：${m.target}`);
  m.steps.forEach((s, i) => {
    parts.push(`\nポイント${i + 1}`);
    if (stepMemoText(s)) parts.push(stepMemoText(s));
    (s.checks || []).forEach((c) => c.label && parts.push(`チェック：${c.label}`));
  });
  const ok = await copyText(AI_PROMPT_HEAD + parts.join('\n'));
  toast(ok ? 'プロンプトをコピーしました（AIに貼り付けてね）' : 'コピーできませんでした');
}

/* =========================================================================
   ガイド（閲覧・実施）
   ========================================================================= */
function pushBackGuard() {
  try { history.pushState({ katagae: true }, ''); } catch (e) {}
}
let wakeLock = null;
async function requestWakeLock() {
  try {
    if ('wakeLock' in navigator && !wakeLock) {
      wakeLock = await navigator.wakeLock.request('screen');
      wakeLock.addEventListener('release', () => { wakeLock = null; });
    }
  } catch (e) { /* 対応していない端末では何もしない */ }
}
async function openGuide(id) {
  const m = manualById(id);
  if (!m) return;
  /* QRメモリーを開く時は、必ずQR表示として開く（編集ロックON） */
  if (m.qrView) { state.qrView = true; state.qrGuideId = id; markQrSession(false); }
  /* QRのタブでは、別のメモリー（自分のメモリー）を開けない */
  else if (qrSessionActive() && id !== state.qrGuideId) { showQrEnded(); return; }
  state.qrEnded = false;
  m.viewLocked = false; m.viewExpired = false; /* 閲覧できる時間は廃止 */
  state.guideId = id;
  /* メモリーは一覧のみ。全ポイントを上から下に並べてスクロールで見る */
  state.guideMode = 'list';
  /* ガイドは閉じて開き直したら最初から。チェック済み表示も最初に戻す */
  if (m.progress && Object.keys(m.progress).length) { m.progress = {}; saveNow(); }
  state.guideIndex = 0;
  requestWakeLock();
  pushBackGuard();
  syncGuideTopTitle(m);
  showScreen('guide');
  renderGuide();
  /* パソコン分割表示では左の一覧も出し、選んだカードに印を付ける */
  if (pcSplitActive()) renderHome();
  saveResume();
  /* QRコードがあるメモリーは、閲覧パスワードを確認してから、
   * サーバーに残っている確認記録も読み込む */
  ensureViewUnlock(m).then((ok) => { if (ok) { startViewTimer(m); fetchConfirmLog(m); } });
}

const DEFAULT_FIRST_STANDARD =
  '【判定基準の例】\n' +
  '・外観：キズ・バリ・ヒケ・色ムラ・異物がない\n' +
  '・寸法：図面・検査基準の公差内\n' +
  '・ゲート処理：糸引き・突起なし\n' +
  '・重量：標準重量の許容範囲内\n' +
  '※自社の基準に書き換えて使ってください。';

function safetyBlock(m) {
  return '';
}
/* 見出しの件数：置き場は空の1件を数えない。QR読み込み中は断定しない */
function qrLoadSettled(m) {
  return !!(m && (m.serverFetched || m.viewLocked || m.qrOldUnavailable
    || m.qrNotFound || m.offlineNote || m.qrLoadFailed));
}
function isBlankDisplayStep(st) {
  return !String(st.title || '').trim()
    && !descItemsOf(st).some((x) => String(x.text || '').trim())
    && !stepPhotos(st).length;
}
function guideHeadSubText(m) {
  if (!m) return '';
  const steps = basicMachineSteps(m);
  if (m.toolsOnly) {
    const n = steps.filter((st) => !isBlankDisplayStep(st)).length;
    if (n) return `${n}件`;
    return (m.qrView && m.photoServer && !qrLoadSettled(m)) ? '読み込んでいます…' : '';
  }
  if (!steps.length || steps.every(isBlankDisplayStep)) {
    return (m.qrView && m.photoServer && !qrLoadSettled(m))
      ? '読み込んでいます…' : '';
  }
  const cm = clampMode(m);
  return `${steps.length}ポイント${cm ? ' ・ ' + cm.short : ''}`;
}
function guideHeadTitleText(m) {
  const t = displayTitle(m);
  /* 読み込み中の仮題名は、読み終わった後・止まった後に残さない */
  if (!t || (t === '読み込んでいます…' && qrLoadSettled(m))) {
    return '金型メモリー';
  }
  return t;
}

/* ガイド上部：クランプ方式（手締め／オートクランプ）を一目でわかるように */
function conditionLineHTML(m) {
  if (!m) return '';
  const parts = [];
  if (String(m.moldingCondition || '').trim()) parts.push(`成形条件：${m.moldingCondition.trim()}`);
  if (String(m.takeoutCondition || '').trim()) parts.push(`取り出し機：${m.takeoutCondition.trim()}`);
  return parts.join(' ・ ');
}
/* 一番上の情報：箱の形。項目ごとに違う薄い色。線は使わず色の塗りつぶし */
const SPEC_CHIP_CLASS = { '中子': 'core', 'ホットランナー': 'hot', 'バルブゲート': 'valve' };
/* v275: 仕様表示は案145。全体が1つの枠、項目ごとに色分け（薄い背景＋左の色帯）、
 * クランプは大きく1つの枠、番号は丸チップ（白地に色文字）。
 * 表示だけの変更で、QRの中の文字・1000文字カウント・保存形式は変えない */
function specNumChip(n) {
  return `<span class="spec-num">${esc(n)}</span>`;
}
function specItemHTML(cls, name, valueHTML, off) {
  return `<div class="spec-item ${cls}${off ? ' off' : ''}"><b>${esc(name)}</b><div class="spec-val">${valueHTML}</div></div>`;
}
function hotValueHTML(m) {
  const sp = (m && m.specs) || {};
  const cells = (sp.hotTemps || []).map((t, i) => {
    const v = specLimitVal('hot', t);
    return v ? `<span class="spec-cell">${specNumChip(i + 1)}<span>${esc(v)}℃</span></span>` : '';
  }).filter(Boolean);
  if (!cells.length) return esc(sp.hotOmitted ? '温度省略…（全文で確認）' : 'あり');
  return `<span class="spec-grid">${cells.join('')}</span>`
    + (sp.hotOmitted ? '<span class="spec-note">温度省略…</span>' : '');
}
function valveValueHTML(m) {
  const sp = (m && m.specs) || {};
  const show = valveShowCount(sp);
  const items = valveItemsOf(sp).slice(0, show);
  if (!items.some((it) => it.open || it.close)) {
    return esc(show + 'ヶ所' + (sp.valveOmitted ? '・秒数省略…（全文で確認）' : ''));
  }
  const cells = items.map((it, i) => {
    const lines = [];
    if (it.open) lines.push('開' + esc(it.open));
    if (it.close) lines.push('閉' + esc(it.close));
    return `<span class="spec-cell valve-cell">${specNumChip(i + 1)}<span class="spec-valve-lines">${lines.map((l) => `<span>${l}</span>`).join('')}</span></span>`;
  });
  return `<span class="spec-grid">${cells.join('')}</span>`
    + (sp.valveOmitted ? '<span class="spec-note">秒数省略…</span>' : '');
}
function specBoxHTML(m, showAll, withCond) {
  const sp = (m && m.specs) || {};
  const cm = clampMode(m);
  const width = cm && (cm.key === 'auto' || cm.key === 'both') && sp.clampWidth
    ? `<span class="spec-clamp-width">${esc(sp.clampWidth)}mm</span>` : '';
  const parts = cm
    ? [`<div class="spec-clamp ${cm.key}"><span>${esc(cm.short)}</span>${width}</div>`]
    : [];
  const detail = specDetailLines(m);
  const temp = moldTempText(m);
  if (temp) parts.push(specItemHTML('temp', '金型温度', esc(temp.replace(/^金型温度\s*/, ''))));
  else if (showAll) parts.push(specItemHTML('temp', '金型温度', 'なし', true));
  const drying = dryingText(m);
  if (drying) parts.push(specItemHTML('drying', '乾燥', esc(drying.replace(/^乾燥\s*/, ''))));
  else if (showAll) parts.push(specItemHTML('drying', '乾燥', '未設定', true));
  ['中子', 'ホットランナー', 'バルブゲート'].forEach((name) => {
    const d = detail.find((x) => x.name === name);
    const cls = SPEC_CHIP_CLASS[name];
    if (!d) {
      if (showAll) parts.push(specItemHTML(cls, name, 'なし', true));
      return;
    }
    if (name === '中子') {
      parts.push(specItemHTML(cls, name, esc(d.value.replace(/（.*）$/, ''))));
    } else if (name === 'ホットランナー') {
      parts.push(specItemHTML(cls, name, hotValueHTML(m)));
    } else {
      parts.push(specItemHTML(cls, name, valveValueHTML(m)));
    }
  });
  return `<div class="spec-box">${parts.join('')}</div>`;
}
/* 仕様が1つでも入っているか。クランプ方法は、選んだ時だけ入っていると
 * みなす。全部空なら仕様の枠自体を出さない（ホームのカードとメモリー画面の両方） */
function hasAnySpec(m) {
  if (!m) return false;
  const sp = m.specs || {};
  if (sp.clamp === 'hand' || sp.clamp === 'auto' || sp.clamp === 'both') return true;
  if (moldTempText(m)) return true;
  if (dryingText(m)) return true;
  if (specDetailLines(m).length) return true;
  if (String(m.moldingCondition || '').trim()) return true;
  if (String(m.takeoutCondition || '').trim()) return true;
  return false;
}
function clampBarHTML(m) {
  if (!m || !hasAnySpec(m)) return '';
  /* 成形条件・取り出し条件は枠なし・色背景なし、項目名と値を別の行で大きく太く。
   * 表示だけの変更で、QRの中の文字・1000文字カウントは変えない */
  let cond = '';
  if (String(m.moldingCondition || '').trim()) {
    cond += `<div class="cond-text"><b>成形条件</b><span>${esc(m.moldingCondition.trim())}</span></div>`;
  }
  if (String(m.takeoutCondition || '').trim()) {
    cond += `<div class="cond-text"><b>取り出し条件</b><span>${esc(m.takeoutCondition.trim())}</span></div>`;
  }
  return `<div class="g-clamp">${specBoxHTML(m, true)}${cond}</div>`;
}
function cardChipsHTML(m) {
  if (!m || !m.specs || !hasAnySpec(m)) return '';
  /* ない項目も「項目名＋なし」で固定表示する（文字数は数えない） */
  return `<span class="card-spec">${specBoxHTML(m, true)}</span>`;
}
function completedCount(m) {
  return (m.steps || []).filter((s) => m.progress && m.progress[s.id] && m.progress[s.id].done).length;
}
function stepCheckState(m, s) {
  const rec = (m.progress && m.progress[s.id]) || {};
  const checks = (s.checks || []).filter((c) => c.label.trim());
  const done = checks.filter((c) => rec.checks && rec.checks[c.id]).length;
  return { total: checks.length, done };
}
function hazardsBlock(s) {
  const list = (s.hazards || []).filter(Boolean);
  if (!list.length) return '';
  return `<div class="g-danger"><b>× 危険・立入禁止</b><ul>${list.map((h) => `<li>${esc(h)}</li>`).join('')}</ul></div>`;
}
/* 基本の型替え：注意（事前安全確認・危険・安全注意）はポイントの下に1つにまとめる。
 * メモリーと確認チェックの流れを止めないためで、内容自体は消さない。 */
function cautionsBottomBlock(m, s, i) {
  if (!isBasicManual(m)) return '';
  const danger = (s.hazards || []).filter(Boolean).map((h) => String(h).trim()).filter(Boolean);
  const notes = [];
  if (s.warn) {
    String(s.warn).split('\n').forEach((line) => {
      const t = line.trim();
      if (t) notes.push(t);
    });
  }
  /* メモリーの中の⚠注意点も下の注意にまとめる */
  descItemsOf(s).filter((x) => x.warn).forEach((x) => {
    const t = String(x.text || '').trim();
    if (t) notes.push(t);
  });
  const seen = new Set();
  const items = [];
  danger.forEach((t) => { if (!seen.has(t)) { seen.add(t); items.push({ t, danger: true }); } });
  notes.forEach((t) => { if (!seen.has(t)) { seen.add(t); items.push({ t, danger: false }); } });
  if (!items.length) return '';
  return `<div class="g-cautions-bottom"><b>⚠ 注意</b><ul>${items.map((x) =>
    `<li class="${x.danger ? 'is-danger' : ''}">${x.danger ? '× ' : '・'}${esc(x.t)}</li>`).join('')}</ul></div>`;
}
function firstArticleBlock(m, s) {
  if (!s.first) return '';
  const rec = (m.progress && m.progress[s.id]) || {};
  return `<div class="g-first">
    <b>初品確認の判定基準</b>
    <p>${nl2br(s.standard || DEFAULT_FIRST_STANDARD)}</p>
  </div>`;
}

/* ---------- 品質基準・不良サンプル（ガイドから見る） ---------- */
function qualityBarHTML(m) {
  return ''; /* 品質基準・不良サンプルは表示しない（データは残す） */
}

function openQualityView() {
  const m = manualById(state.guideId) || editManual();
  if (!m) return;
  renderQualityView(m);
  $('#qualityModal').hidden = false;
}

function renderQualityView(m) {
  const body = $('#qualityBody');
  if (!body) return;
  const list = (m && m.quality) || [];
  $('#qualityTitle').textContent = '品質基準・不良サンプル';
  $('#qualitySub').textContent = `${(m && m.title) || ''}${list.length ? ' ・ ' + list.length + '件' : ''}`;
  if (!list.length) {
    body.innerHTML = '<p class="q-empty">このメモリーにはまだ登録されていません。</p>';
    return;
  }
  body.innerHTML = list.map((q) => {
    const t = qualityType(q.type);
    const photos = q.photos || [];
    return `<article class="qv-item">
      <span class="q-badge ${t.key}">${esc(t.label)}</span>
      ${q.title ? `<h3 class="qv-title">${esc(q.title)}</h3>` : ''}
      ${photos.length
        ? `<div class="qv-photos">${photos.map((p) => `<button class="qv-photo" type="button" data-zoom="${esc(p.id)}" aria-label="写真を拡大">
            <img data-img="${esc(p.id)}" data-size="full" alt="${esc(q.title || t.label)}の写真"></button>`).join('')}</div>`
        : '<p class="qv-nophoto">写真なし（文章の基準のみ）</p>'}
      ${q.criteria ? `<p class="qv-criteria">${nl2br(q.criteria)}</p>` : ''}
    </article>`;
  }).join('');
  hydrateImages(body);
}
function updateNextLock() {
  const m = manualById(state.guideId);
  if (!m) return;
  const btn = $('#gNext');
  if (!btn) return;
  let total = 0, done = 0;
  (m.steps || []).forEach((st) => { const c = stepCheckState(m, st); total += c.total; done += c.done; });
  const rest = total - done;
  const msgs = $$('.g-lock');
  if (strictLockOn() && total > 0 && rest > 0) {
    btn.disabled = true;
    btn.textContent = `未チェック ${rest}件`;
    msgs.forEach((msg) => {
      msg.hidden = false;
      msg.textContent = `チェック必須ONです。安全・確認チェックをすべて入れると「完了」が押せます（残り ${rest}件）`;
    });
  } else {
    btn.disabled = false;
    btn.textContent = '完了';
    msgs.forEach((msg) => { msg.hidden = true; });
  }
}

/* 閉じるボタンの出し入れ：上にスワイプ（下へスクロール）で隠し、
 * 下にスワイプ（上へスクロール）と一番下・一番上では出す */
let guideNavLastY = 0;
/* v223: 「次へ／前へ」ボタンで動いたスクロールでは固定バーを隠さない。
 * ボタンで下へ進んだのを「上にスワイプした」と判定して隠れていた。
 * 移動中は出し続け、着いたら通常のスワイプ判定に戻す */
let guideNavJumpTargetY = null;
let guideNavJumpUntil = 0;
let guideNavShowTimer = null;
function updateGuideNavOnScroll() {
  const nav = $('#guideNav');
  const screen = $('#screenGuide');
  if (!nav || !screen || nav.hidden) return;
  const pane = guideScrollEl();
  if (!pane && screen.hidden) return;
  /* スクロール中は下の固定を出さない。止まったら出す */
  if (!nav.classList.contains('nav-hidden')) nav.classList.add('nav-hidden');
  guideNavLastY = Math.max(0, guideScrollY());
  clearTimeout(guideNavShowTimer);
  guideNavShowTimer = setTimeout(() => { nav.classList.remove('nav-hidden'); }, 700);
}
function resetGuideNav() {
  const nav = $('#guideNav');
  clearTimeout(guideNavShowTimer);
  if (nav) nav.classList.remove('nav-hidden');
  guideNavLastY = Math.max(0, guideScrollY());
  guideNavJumpTargetY = null;
}

/* 手袋でも押しやすいページ送り：1画面分ずつ進む／戻る。スワイプ読みもそのまま */
/* 次／前のポイントの頭から表示する（途中で止まってズレない） */
function guidePageJump(dir) {
  const steps = Array.from(document.querySelectorAll('#screenGuide .g-step'));
  if (!steps.length) return;
  const pane = guideScrollEl();
  const y = guideScrollY();
  const baseTop = pane ? pane.getBoundingClientRect().top : 0;
  const tops = steps.map((el) => el.getBoundingClientRect().top - baseTop + y - (pane ? 84 : 76)); /* 上部バーの下に頭が隠れないように */
  let target = null;
  if (dir > 0) {
    target = tops.find((t) => t > y + 10);
    if (target === undefined) target = pane ? pane.scrollHeight : document.documentElement.scrollHeight;
  } else {
    const before = tops.filter((t) => t < y - 10);
    target = before.length ? before[before.length - 1] : 0;
  }
  const maxY = pane
    ? Math.max(0, pane.scrollHeight - pane.clientHeight)
    : Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
  const destY = Math.min(maxY, Math.max(0, target));
  const nav = $('#guideNav');
  if (nav) nav.classList.remove('nav-hidden');
  guideNavLastY = y;
  guideNavJumpTargetY = Math.abs(destY - y) <= 4 ? null : destY;
  guideNavJumpUntil = Date.now() + 1000;
  setGuideScrollY(destY, true);
}
/* ページボタン表示の設定（デフォルトOFF＝スワイプで閲覧） */
const PAGE_BTN_KEY = 'katagae.pageButtons';
function pageButtonsOn() {
  try { return localStorage.getItem(PAGE_BTN_KEY) === 'on'; } catch (e) { return false; }
}
function setGuidePageNav(nav, opts) {
  /* 閉じるボタンは常に入れる。出入りはスクロール方向で決める
   * （下にスワイプで出て、上にスワイプで隠れる）。
   * 空QRの登録画面では、登録ボタンが主役なので閉じるは静かにする */
  nav.hidden = false;
  nav.classList.remove('nav-hidden');
  nav.classList.toggle('only-close', !pageButtonsOn() && !(opts && opts.showAdd));
  /* 下に固定の「追加」：スクロールしなくても気軽に追加できる。
   * 「閉じる」の方を強調し、「追加」は静かな見た目で押しやすさは保つ */
  const addBtn = (opts && opts.showAdd)
    ? '<button class="btn quiet grow page-btn g-add-btn" type="button" id="gAdd">＋ 追加</button>' : '';
  const closeBtn = `<button class="btn ${(opts && opts.quietClose) ? 'quiet' : 'primary'} grow page-btn g-close-btn" type="button" id="gClose">閉じる</button>`;
  nav.innerHTML = pageButtonsOn()
    ? '<button class="btn ghost grow page-btn" type="button" id="gPagePrev">▲ 前へ</button>' + addBtn + closeBtn +
      '<button class="btn ghost grow page-btn" type="button" id="gPageNext">次へ ▼</button>'
    : addBtn + closeBtn;
}
function renderGuide() {
  const m = manualById(state.guideId);
  if (!m) return goHome();
  /* 閲覧できる時間は廃止。古い期限切れ印が残っていても表示を止めない */
  m.viewExpired = false;
  m.viewLocked = false;
  /* 全文を読み込んだ後に題名が変わる場合（新形式QRで要約が落ちた時）も追随する */
  try { syncGuideTopTitle(m); } catch (e) { /* noop */ }
  try { syncPcGuideHead(m); } catch (e) { /* noop */ }
  /* 見出しのポイント数も追随する。要約が落ちた読み取りでは開いた時点で
   * 0ポイントのため、全文読み込み後に直さないと本文と食い違う。
   * 読み込み中は「0ポイント」と断定せず、空の置き場は「1件」と出さない */
  if (!pcGuideSplit(m)) {
    try { $('#topSub').textContent = guideHeadSubText(m); } catch (e) { /* noop */ }
  }
  resetGuideNav();
  const qrScroll = !!state.qrView || !!m.qrView;
  if (qrScroll && !state.qrView) { state.qrView = true; state.qrGuideId = m.id; syncEditLock(); }
  const guideHead = $('.guide-head');
  if (guideHead) guideHead.hidden = qrScroll;

  /* 基本の型替えは、選んだ機械に合わせた表示用ポイントで出す。
   * 置き場は空の項目を出さず、見出しの件数と末尾の件数をそろえる */
  const displaySteps = m.toolsOnly
    ? basicMachineSteps(m).filter((st) => !isBlankDisplayStep(st))
    : basicMachineSteps(m);
  const total = displaySteps.length;
  $('#progText').textContent = total ? (m.toolsOnly ? `1 / ${total}件` : `1 / ${total}`) : '';

  const body = $('#guideBody');
  const nav = $('#guideNav');
  body.innerHTML = '';
  nav.innerHTML = '';
  nav.hidden = true;

  /* 置き場はQRコードを先に作るため、内容がまだ空のままQRで開かれることがある。
   * 全文を読み込んだ後で中身が空なら、読み込み中ではなく
   * 「まだ内容がありません」と編集ボタンを出す（あとから内容を入れるため） */
  const blankSteps = displaySteps.every((s) => !String(s.title || '').trim()
    && !descItemsOf(s).some((x) => String(x.text || '').trim())
    && !stepPhotos(s).length);
  /* 全文を読み込んだ後で中身が空（置き場を先にQR化した場合など） */
  const emptyFetchedQr = !!(qrScroll && m.photoServer && m.serverFetched && blankSteps);
  const emptyToolsQr = !!(m.toolsOnly && emptyFetchedQr);
  if (!total || emptyFetchedQr) {
    /* 置き場かどうか分からない読み込み中は、安全注意・基本カード等を出さない */
    const unknownKind = !!(qrScroll && m.qrPathOnly && !m.serverFetched);
    const emptyHtml = emptyFetchedQr
      ? `<div class="empty qr-empty-panel"><p class="empty-title">まだ内容がありません</p>
        <p class="empty-text">${m.emptyRecheck
          ? '登録したばかりの場合は、少し待つと内容が出ます。自動で読み直しています…'
          : m.toolsOnly
          ? '道具名と置き場を入れられます。入れた内容はこのQRコードにそのまま反映されます。'
          : '注意ポイントを入れられます。入れた内容はこのQRコードにそのまま反映されます。'}</p></div>`
      : m.qrOldUnavailable
      ? `<div class="empty"><p class="empty-title">古いQRコードです</p>
        <p class="empty-text">このQRコードの内容はサーバーにありません。新しいQRコードを読み取ってください。</p></div>`
      : m.qrView
      ? `<div class="empty"><p class="empty-title">${m.offlineNote ? 'まだ表示できません' : '読み込んでいます…'}</p>
        <p class="empty-text">${esc(m.offlineNote || '全文と写真を読み込んでいます。少し待ってください。')}</p></div>`
      : `<div class="empty"><p class="empty-title">${m.toolsOnly ? '道具・部品がありません' : 'ポイントがありません'}</p>
      <p class="empty-text">右上の ⋯ から「このメモリーを編集する」で追加できます。</p></div>`;
    body.innerHTML = qrCheckBannerHTML(m) + (isBasicManual(m) && !unknownKind ? basicMachineSelectorHTML() : '')
      + (unknownKind ? '' : safetyBlock(m) + (emptyFetchedQr ? '' : clampBarHTML(m) + guideTargetHtml(m))) + emptyHtml
      + (emptyFetchedQr ? (state.qrEdit
        ? '<button class="btn wide" type="button" id="btnQrEdit">編集に戻る</button>'
        : '<div class="qr-empty-actions">'
          + '<button class="btn primary wide qr-empty-choice" type="button" id="btnQrPhoto"><b>写真・イラストで登録</b><span>写真を撮る・選ぶ、イラストを選んで、そのまま残す</span></button>'
          + '<button class="btn wide qr-empty-choice" type="button" id="btnQrChuck"><b>チャック位置を追加</b><span>タッチして選んで、そのまま残す</span></button>'
          + '<button class="btn wide qr-empty-choice" type="button" id="btnQrNew"><b>新規登録</b><span>注意点や写真・イラストを残す</span></button>'
          + '<p class="qr-empty-note">困ったらここ。あとから写真もイラストも文字も追加できます。</p></div>') : '')
      + (unknownKind || m.qrOldUnavailable || emptyFetchedQr ? '' : failuresBlockHTML(m) + confirmBlockHTML(m))
      + (qrScroll && !unknownKind && !m.qrOldUnavailable && !emptyFetchedQr ? qrBasicCardHTML(m) : '')
      + (unknownKind || emptyFetchedQr ? '' : qualityBarHTML(m));
    setGuidePageNav(nav, { quietClose: emptyFetchedQr });
    /* 読み込み中・まだ表示できない画面でも「アプリは動いている」と知らせる。
     * 知らせないと、別ページ側の受け皿が3.5秒後に「QRコードの中の文字が
     * 届いていません」という診断画面を重ねてしまい、読み込み中画面も
     * パスワード画面も隠れて最初から開けなくなる（実機で発生）。
     * 要約文字が届いている場合はアプリ自身が要約を表示するので、
     * 受け皿を止めても作った内容は見える */
    if (qrScroll) signalQrShown();
    return;
  }

  if (qrScroll) {
    /* QR表示：全ポイントを上から順に並べ、スクロールだけで最後まで見られる。
       確認ボタン・チェック必須は出さない */
    const targetHtml = guideTargetHtml(m);
    const toolsOnly = !!m.toolsOnly;
    const safetyHtml = toolsOnly ? '' : safetyBlock(m);
    body.innerHTML = qrCheckBannerHTML(m) + (isBasicManual(m) ? basicMachineSelectorHTML() : '') +
      safetyHtml + oldQrHtml(m) + clampBarHTML(m) + targetHtml +
      (m.offlineNote ? `<div class="g-target">${esc(m.offlineNote)}</div>` : '') +
      `<div class="g-scroll-steps">${displaySteps.map((s, i) => stepHTML(m, s, i, true, total)).join('')}</div>` +
      failuresBlockHTML(m) +
      `<p class="g-scroll-end">ここまでです（全${total}${toolsOnly ? '件' : 'ポイント'}）</p>` +
      thanksBlockHTML(m) +
      (m.qrOldUnavailable ? '' : confirmBlockHTML(m) + qrBasicCardHTML(m)) +
      /* 追加は下固定「＋ 追加」があるので、下の追加・編集ボタンは出さない（編集は一覧から） */
      (m.photoServer && !m.qrOldUnavailable && !m.qrNotFound && state.qrEdit ? '<button class="btn wide" type="button" id="btnQrEdit">編集に戻る</button>' : '') +
      ((m.qrOldUnavailable || m.qrNotFound) ? '' : `<button class="btn wide req-btn" type="button" id="btnEditRequest">編集依頼を送る</button>`) + qualityBarHTML(m);
    hydrateImages(body);
    syncGuidePhotoOrientation(body);
    setGuidePageNav(nav, {
      showAdd: !!(m.photoServer && !m.qrOldUnavailable && !m.qrNotFound),
    });
    if (qrScroll) signalQrShown();
    return;
  }

  /* 一覧のみ：全ポイントを上から下に並べ、スクロールで見られる。
   * チェック必須ONの時は、全部チェックするまで「完了」を押せない */
  const targetHtml = guideTargetHtml(m);
  const toolsOnly = !!m.toolsOnly;
  const stepsHtml = `<div class="g-scroll-steps">${displaySteps.map((st, i) => stepHTML(m, st, i, false, total)).join('')}</div>` +
    failuresBlockHTML(m) +
    `<p class="g-scroll-end">ここまでです（全${total}${toolsOnly ? '件' : 'ポイント'}）</p>` +
    (m.example ? '' : thanksBlockHTML(m)) +
    (confirmBlockHTML(m) +
    (m.example ? '' : `<button class="btn wide req-btn" type="button" id="btnEditRequest">編集依頼を送る</button>`) + qualityBarHTML(m));
  body.innerHTML = (isBasicManual(m) ? basicMachineSelectorHTML() : '') +
    safetyBlock(m) + clampBarHTML(m) + targetHtml + stepsHtml;
  hydrateImages(body);
  syncGuidePhotoOrientation(body);
  setGuidePageNav(nav, { showAdd: !m.example && !m.builtin && !isProtectedBasicManual(m) });
  if (qrScroll) signalQrShown();
}

/* 古いQRコードかどうか：QRを作った時の版より、サーバー側の版が
 * 新しければ、編集で内容が更新された後に古いQRを読み取っている。
 * ネットが無くてサーバー側を読めていない時は比べられないので警告しない */
function isOldQr(m) {
  /* サーバーから最新を読み込めた時だけ古いと判定する。
   * オフライン再読込・再開記録だけでは最新かどうか分からないため、
   * 未編集のQRでも「古いQRコードです」と誤判定しない */
  return !!(m && m.serverFetched && m.qrRev && m.rev && m.rev > m.qrRev);
}
function oldQrHtml(m) {
  if (m && m.qrOldUnavailable) {
    return '<div class="g-warn g-oldqr" role="alert"><b>⚠ 古いQRコードです</b>' +
      '<p>QRコードの中の文字だけ表示しています。新しいQRコードを読み取ってください。</p></div>';
  }
  /* 内容が更新された後の再読み込みでは注意を出さない（最新内容が表示される） */
  return '';
}

/* ガイド上部の見本表示：「見本・見本です」と重ならないようにする */
/* 過去の失敗例：書いてある時だけ、メモリーの下に出す */
function failuresBlockHTML(m) {
  const text = String((m && m.failures) || '').trim();
  if (!text) return '';
  return `<div class="g-failures"><b>過去の失敗例</b><p>${nl2br(text)}</p></div>`;
}

/* 確認記録：メモリーを見た人が名前を入れて「確認しました」を押すと、
 * 日付と名前が残る。最後にいつ・誰が確認したかを表示する。
 * QRコードがあるメモリーは、暗号化してサーバーにも残すので、
 * 次にQRコードを読み取った人にも表示される。
 * 名前は自己申告で、本人確認ではない */
function mergeConfirmLogs(a, b) {
  const seen = new Set();
  const out = [];
  normalizeConfirmLog(a).concat(normalizeConfirmLog(b)).forEach((e) => {
    const k = e.at + '|' + e.by + '|' + e.rev;
    if (!seen.has(k)) { seen.add(k); out.push(e); }
  });
  out.sort((x, y) => String(x.at).localeCompare(String(y.at)));
  return out.slice(-100);
}
function confirmBlockHTML(m) {
  /* 確認記録は画面に出さない（2026-12-16 ユーザー指示「確認いらんな。消して」）。
   * 既存の確認記録データ自体は消さず、表示だけやめる。 */
  return '';
}
function confirmTarget(m) {
  if (m && m.photoServer) {
    const base = photoServerBase();
    return { id: serverIdOfUrl(m.photoServer.url), key: m.photoServer.key, base };
  }
  const list = serverQrRegistry().filter((x) => x.manualId === (m && m.id));
  const last = list[list.length - 1];
  return last ? { id: last.id, key: last.key, base: photoServerBase() } : null;
}
/* サーバーに残っている確認記録を読み込んで合わせる。
 * 読めない時（ネットなし・旧サーバー）は、今の表示のままにする */
async function fetchConfirmLog(m) {
  if (m && m.viewLocked) return false;
  const target = confirmTarget(m);
  if (!target || !target.id || !target.key) return false;
  try {
    const vt = viewTokenFor(m);
    const res = await fetch(target.base + '/confirm/' + target.id,
      { cache: 'no-store', headers: viewViewerHeaders(vt ? { 'X-View-Token': vt } : null) });
    if (res.status === 410) qrSummaryCacheRemove(target.id);
    if (!res.ok) return false;
    const out = await res.json();
    const items = [];
    for (const r of (out.confirms || [])) {
      try {
        const bin = atob(r.data);
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        const obj = await decryptPhotoBundle(bytes, target.key);
        if (obj && obj.at && obj.by) items.push(obj);
      } catch (e) { /* 読めない記録は飛ばす */ }
    }
    const before = JSON.stringify(normalizeConfirmLog(m.confirmLog));
    m.confirmLog = mergeConfirmLogs(m.confirmLog, items);
    if (JSON.stringify(m.confirmLog) === before) return false;
    if (!m.qrView && !m.qrEdit) saveNow();
    if (state.guideId === m.id && state.screen === 'guide') {
      const y = guideScrollY();
      renderGuide();
      setGuideScrollY(y);
      saveResume();
    }
    return true;
  } catch (e) { return false; }
}
let checkedBusy = false;
async function markChecked() {
  if (checkedBusy) return;
  const m = manualById(state.guideId);
  if (!m) return;
  if (m.qrView && m.photoServer && !m.serverFetched) {
    return toast('全文を読み込んでから確認してください');
  }
  const by = pickedName();
  if (!by) {
    toast('確認した人の名前を選んでください');
    const input = $('#checkedName');
    if (input && !input.hidden) input.focus();
    return;
  }
  addRegisteredName(by);
  const entry = { at: nowISO(), by, rev: m.rev || 1 };
  const target = confirmTarget(m);
  checkedBusy = true;
  const restoreCheckedBtn = pressFeedback($('#btnChecked'), '記録中…');
  try {
    if (target && target.id && target.key) {
      busy(true, '記録しています…');
      try {
        const blob = await encryptWithKeyText(entry, target.key);
        const vt = viewTokenFor(m);
        const res = await fetch(target.base + '/confirm/' + target.id,
          { method: 'POST', body: blob, headers: viewViewerHeaders(vt ? { 'X-View-Token': vt } : null) });
        if (res.status === 410) qrSummaryCacheRemove(target.id);
        if (!res.ok) throw new Error('confirm ' + res.status);
      } catch (e) {
        if (m.qrView) {
          toast('記録できませんでした。ネット接続を確認してください');
          return;
        }
        /* 自分のメモリーは端末に残し、送れなかったことを正直に伝える */
        m.confirmLog = mergeConfirmLogs(m.confirmLog, [entry]);
        state.checkedNameDraft = null;
        rememberChangerName(by);
        saveNow();
        renderGuide();
        toast('この端末に記録しました。サーバーには送れませんでした');
        return;
      } finally { busy(false); }
    }
    m.confirmLog = mergeConfirmLogs(m.confirmLog, [entry]);
    state.checkedNameDraft = null;
    rememberChangerName(by);
    if (!m.qrView && !m.qrEdit) saveNow();
    const y = guideScrollY();
    renderGuide();
    setGuideScrollY(y);
    saveResume();
    toast('確認を記録しました（' + dtimeStr(entry.at) + ' ・ ' + by + '）');
  } finally { checkedBusy = false; restoreCheckedBtn(); }
}


/* 「助かった！」ボタン：見る側が名前なしで押せて、作った人に
 * 回数だけが伝わる。回数はメモリーごとにサーバーで数える。
 * 同じ端末からは同じメモリーに1日1回まで（端末の記録＋サーバー側の
 * 匿名端末トークンのハッシュによる判定）。名前・個人情報は集めない。
 * 空QR（中身なし）と、オフライン表示（QRの中の文字だけ）の時は出さない */
const THANKS_DEVICE_KEY = 'katagae.thanksDevice.v1';
const THANKS_PRESSED_KEY = 'katagae.thanksPressed.v1';
const thanksStateById = new Map();
function thanksTodayJst() {
  return new Date(Date.now() + 9 * 60 * 60 * 1000).toISOString().slice(0, 10);
}
function thanksDeviceToken() {
  try {
    let token = localStorage.getItem(THANKS_DEVICE_KEY) || '';
    if (!/^[A-Za-z0-9_-]{16,64}$/.test(token)) {
      const buf = new Uint8Array(16);
      crypto.getRandomValues(buf);
      token = bytesToB64url(buf);
      localStorage.setItem(THANKS_DEVICE_KEY, token);
    }
    return token;
  } catch (e) { return ''; }
}
function thanksPressedMap() {
  try {
    const raw = JSON.parse(localStorage.getItem(THANKS_PRESSED_KEY) || '{}');
    return raw && typeof raw === 'object' ? raw : {};
  } catch (e) { return {}; }
}
function thanksPressedToday(id) {
  return thanksPressedMap()[id] === thanksTodayJst();
}
function markThanksPressed(id) {
  try {
    const map = thanksPressedMap();
    const today = thanksTodayJst();
    Object.keys(map).forEach((k) => { if (map[k] !== today) delete map[k]; });
    map[id] = today;
    localStorage.setItem(THANKS_PRESSED_KEY, JSON.stringify(map));
  } catch (e) { /* 端末に残せなくてもサーバー側で止める */ }
}
function thanksHasContent(m) {
  if (!m) return false;
  if (String(m.target || '').trim() || String(m.failures || '').trim()
      || String(m.moldingCondition || '').trim() || String(m.takeoutCondition || '').trim()) return true;
  if ((m.steps || []).some((st) => !isEmptyStep(st))) return true;
  const sp = m.specs || {};
  if (moldTempText(m) || dryingText(m) || sp.core || sp.hot || sp.valve) return true;
  if (Array.isArray(sp.clampMethods) && sp.clampMethods.length) return true;
  if (String(sp.clampMethod || '').trim()) return true;
  return false;
}
function thanksTarget(m) {
  if (!m || m.qrOldUnavailable || m.qrNotFound || m.offlineNote) return null;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return null;
  /* QRから開いて全文がまだ届いていない（オフライン要約だけ）時は出さない */
  if (m.qrView && m.photoServer && !m.serverFetched) return null;
  if (!thanksHasContent(m)) return null;
  const target = confirmTarget(m);
  return target && target.id ? target : null;
}
function thanksStateFor(id) {
  let st = thanksStateById.get(id);
  if (!st) {
    st = { count: null, loading: false, loaded: false, error: false, busy: false, justPressed: false };
    thanksStateById.set(id, st);
  }
  return st;
}
function thanksBlockInnerHTML(id) {
  const st = thanksStateFor(id);
  const pressed = thanksPressedToday(id) || st.justPressed;
  const countText = st.count !== null
    ? '助かった ' + st.count + '回'
    : st.error ? '助かった回数を読み込めませんでした' : '助かった回数を読み込んでいます…';
  const disabled = pressed || st.busy;
  const label = st.busy ? '記録中…' : pressed ? 'ありがとう！' : '助かった！';
  return '<div class="g-thanks-text"><b>' + esc(countText) + '</b></div>'
    + '<button class="btn primary g-thanks-btn" type="button" id="btnThanks"'
    + (disabled ? ' disabled' : '') + '>' + esc(label) + '</button>';
}
function updateThanksBlock(id) {
  const el = document.getElementById('thanksBlock');
  if (el && el.dataset.thanksId === id) el.innerHTML = thanksBlockInnerHTML(id);
}
async function fetchThanksCountById(id) {
  try {
    const res = await fetch(photoServerBase() + '/thanks/' + id, { cache: 'no-store' });
    if (!res.ok) return null;
    const out = await res.json();
    return Number.isFinite(Number(out.count)) ? Number(out.count) : null;
  } catch (e) { return null; }
}
function ensureThanksCount(id) {
  const st = thanksStateFor(id);
  if (st.loaded || st.loading) return;
  st.loading = true;
  fetchThanksCountById(id).then((count) => {
    st.loading = false;
    if (count === null) { st.error = true; }
    else { st.count = count; st.loaded = true; st.error = false; }
    updateThanksBlock(id);
  });
}
function thanksBlockHTML(m) {
  const target = thanksTarget(m);
  if (!target) return '';
  ensureThanksCount(target.id);
  return '<section class="g-thanks" id="thanksBlock" data-thanks-id="' + esc(target.id)
    + '" aria-label="助かったボタン">' + thanksBlockInnerHTML(target.id) + '</section>';
}
let thanksBusy = false;
async function pressThanks() {
  if (thanksBusy) return;
  const m = manualById(state.guideId);
  const target = thanksTarget(m);
  if (!target) return;
  if (thanksPressedToday(target.id)) { toast('今日はもう押しています'); return; }
  const st = thanksStateFor(target.id);
  thanksBusy = true;
  st.busy = true;
  updateThanksBlock(target.id);
  try {
    const res = await fetch(target.base + '/thanks/' + target.id, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ device: thanksDeviceToken() }),
    });
    const out = await res.json().catch(() => ({}));
    if (!res.ok || !out.ok) throw new Error('thanks ' + res.status);
    if (Number.isFinite(Number(out.count))) st.count = Number(out.count);
    st.loaded = true;
    st.error = false;
    st.justPressed = true;
    markThanksPressed(target.id);
    toast(out.added ? 'ありがとう！助かった回数を記録しました' : '今日はもう押しています');
  } catch (e) {
    /* 通信失敗時は回数が増えたように見せない */
    toast('記録できませんでした。ネット接続を確認してください');
  } finally {
    thanksBusy = false;
    st.busy = false;
    updateThanksBlock(target.id);
  }
}

/* 基本の型替えの機械の選択：成形機A／B・取り出し機スター／ユーシン・
 * 冷却は温調機とチラーの両方（両方選べる）。
 * 選んだ機械に合わせて、対応が変わるポイントだけを差し替えて表示する。
 * 選択はこの端末にだけ保存し、メモリーの保存内容・QR・文字数には入れない。
 * 既に端末に入っている基本の型替えにも効くよう、表示の時に組み立てる */
function basicMachineSel() {
  const def = { molding: 'A', takeout: 'star', cooling: ['temp', 'chiller'] };
  try {
    const raw = JSON.parse(localStorage.getItem('katagae.basicMachines.v1') || 'null');
    if (!raw || typeof raw !== 'object') return def;
    const cooling = Array.isArray(raw.cooling)
      ? ['temp', 'chiller'].filter((v) => raw.cooling.includes(v))
      : def.cooling;
    return {
      molding: raw.molding === 'B' ? 'B' : 'A',
      takeout: raw.takeout === 'yushin' ? 'yushin' : 'star',
      cooling: cooling.length ? cooling : def.cooling
    };
  } catch (e) { return def; }
}
function setBasicMachineSel(key, value) {
  const sel = basicMachineSel();
  if (key === 'cooling') {
    /* 冷却は温調機のみ／チラーのみ／両方を1回押して選べる。
     * 以前の2つのボタン（temp／chiller）も、その「のみ」として受け付ける */
    if (value === 'both') sel.cooling = ['temp', 'chiller'];
    else if (value === 'temp' || value === 'chiller') sel.cooling = [value];
  } else {
    sel[key] = value;
  }
  try { localStorage.setItem('katagae.basicMachines.v1', JSON.stringify(sel)); } catch (e) { /* noop */ }
  return sel;
}
function basicMachineSelectorHTML() {
  const sel = basicMachineSel();
  const groups = [
    ['成形機', 'molding', [['A', 'A'], ['B', 'B']]],
    ['取り出し機', 'takeout', [['star', 'スター'], ['yushin', 'ユーシン']]],
    ['冷却', 'cooling', [['temp', '温調機のみ'], ['chiller', 'チラーのみ'], ['both', '両方']]]
  ];
  const coolingMode = sel.cooling.length > 1 ? 'both' : sel.cooling[0];
  const isOn = (key, value) => key === 'cooling' ? coolingMode === value : sel[key] === value;
  return `<div class="g-machine-sel" aria-label="機械の選択">
    <b class="g-machine-title">扱う機械</b>
    ${groups.map(([label, key, opts]) => `<div class="g-machine-row${key === 'cooling' ? ' g-machine-row-cooling' : ''}">
      <span class="g-machine-label">${esc(label)}</span>
      <span class="g-machine-opts${key === 'cooling' ? ' g-machine-opts-cooling' : ''}">${opts.map(([value, text]) =>
        `<button type="button" class="g-machine-btn${isOn(key, value) ? ' is-on' : ''}" data-basic-machine="${key}:${value}" aria-pressed="${isOn(key, value) ? 'true' : 'false'}">${esc(text)}</button>`).join('')}</span>
    </div>`).join('')}
    <small class="g-machine-note">選んだ機械に合わせて手順が変わります（冷却は「のみ」か「両方」を選べます）</small>
  </div>`;
}
function basicMachineStep(title, desc, warn, checks, tag, kind, power) {
  /* 基本の型替えは最低限のシンプルな内容にするため、差し込み分にも
   * イラストは付けない。表示専用で保存・QRには入らない */
  return normalizeStep({ title, desc, warn, checks: checks.map((label) => ({ label })), tag, kind: kind || 'check', power, ill: false });
}
/* 選んだ機械のポイントを、対応する場所の後ろに入れた表示用ポイント一覧。
 * 元のメモリーは書き換えない */
function basicMachineSteps(m) {
  const steps = ((m && m.steps) || []).slice();
  if (!isBasicManual(m) || !steps.length) return steps;
  const sel = basicMachineSel();
  /* 見出しを編集しても安全順序を崩さないよう、タグ・危険表示・確認項目でも
   * アンカーを探す。前の方の見出しにアンカー語が入っているだけの誤認を避けるため、
   * 見出しの先頭に近い一致を優先し、「〜の前に」等の言及は弱く扱う */
  const findAnchor = (words, preferLast) => {
    let best = -1;
    let bestScore = 0;
    steps.forEach((st, idx) => {
      const title = String(st.title || '');
      const tag = String(st.tag || '');
      const rest = (st.hazards || []).join(' ') + ' ' + (st.checks || []).map((c) => c.label).join(' ');
      words.forEach((w) => {
        let score = 0;
        if (title === w || title.startsWith(w)) score = 5;
        else if (title.includes(w)) score = /の前|までに|の後|準備/.test(title) ? 2 : 4;
        else if (tag.includes(w)) score = 3;
        else if (rest.includes(w)) score = 1;
        if (score > bestScore || (score === bestScore && score >= 4 && preferLast)) {
          bestScore = score;
          best = idx;
        }
      });
    });
    return bestScore >= 3 ? best : -1;
  };
  const origLen = steps.length;
  /* アンカーが無い要約でも、動力遮断→冷却→取り出し機の安全な順序を守る。
   * 末尾にまとめて付けると試し成形の後になってしまうため、割合で入れる */
  const clampPos = (pos, minPos) => Math.max(minPos, Math.min(pos, steps.length));
  /* 成形機A／B：選んだ成形機の動力遮断を確認する（ゼロエネルギー確認の後） */
  const zeroIdx = findAnchor(['ゼロエネルギー確認', '圧力計0'], false);
  const moldingPos = clampPos(zeroIdx >= 0 ? zeroIdx + 1 : Math.ceil(origLen * 0.35), 0);
  steps.splice(moldingPos, 0,
    basicMachineStep(`成形機（${sel.molding}）の遮断箇所を確認する`,
      `成形機${sel.molding}側の遮断箇所が、自社の決まり通りの状態か確認する。`,
      '遮断が終わる前に可動部に触らない。',
      [`成形機${sel.molding}の遮断箇所OK`], `成形機・${sel.molding}`, 'lockout',
      { power: 'off', heater: 'off', hydraulic: 'off', air: 'off' }));
  /* 冷却：温調機とチラーの両方を選べる。選んだ方の水抜きを入れる
   * （冷却水を止めるポイントの後、温調機→チラーの順） */
  const coolingSteps = [];
  if (sel.cooling.includes('temp')) {
    coolingSteps.push(basicMachineStep('水抜き（温調機）',
      '温調機の循環を止め、温調機側の元バルブを閉める。',
      '熱い水に注意し、圧が残ったまま一気に外さない。',
      ['温調機停止・温調機側の元バルブ閉'], '温調機・水抜き', 'water',
      { power: 'off', heater: 'off', hydraulic: 'off', air: 'off' }));
  }
  if (sel.cooling.includes('chiller')) {
    coolingSteps.push(basicMachineStep('水抜き（チラー）',
      'チラーの循環を止め、チラー側の元バルブを閉める。',
      '床の水を拭き取り、電気部品に水を落とさない。',
      ['チラー停止・元バルブ閉・床を拭いた'], 'チラー・水抜き', 'water',
      { power: 'off', heater: 'off', hydraulic: 'off', air: 'off' }));
  }
  const coolIdx = findAnchor(['冷却水を止め', '元バルブを閉め、ホース内の水を抜いた'], false);
  const coolingPos = clampPos(coolIdx >= 0 ? coolIdx + 1 : Math.ceil(origLen * 0.45) + 1, moldingPos + 1);
  steps.splice(coolingPos, 0, ...coolingSteps);
  /* 取り出し機スター／ユーシン：試し成形の前に原点とチャックを確認する */
  const takeoutName = sel.takeout === 'yushin' ? 'ユーシン' : 'スター';
  const takeoutStep = basicMachineStep(`取り出し機（${takeoutName}）の原点復帰を確認する`,
    `${takeoutName}の原点復帰が完了していることを確認する。`,
    '取り出し機が動く範囲に手を入れない。',
    ['原点復帰OK'], `取り出し機・${takeoutName}`, 'check',
    { power: 'on', hydraulic: 'on', air: 'on' });
  const trialIdx = findAnchor(['試し成形', '試運転・試打ち'], true);
  const takeoutPos = clampPos(trialIdx >= 0 ? trialIdx : Math.max(steps.length - 1, coolingPos + coolingSteps.length),
    coolingPos + coolingSteps.length);
  steps.splice(takeoutPos, 0, takeoutStep);
  return steps;
}

/* QR表示の下に出す基本の型替えカード：アプリの中にある基本の型替えを
 * そのまま出すだけなので、QRコードの中にも文字数カウントにも入らない。
 * カードを押すと、その場で基本の型替えのメモリーが開く（QR表示は終わらない）。
 * QR自体が基本の型替えの時と、置き場の時は出さない */
function qrBasicManual(m) {
  const candidates = state.manuals.filter((x) => x && !x.qrView && !x.qrEdit && x.id !== (m && m.id) && isBasicManual(x));
  const own = candidates.find((x) => x.id === DEFAULT_MANUAL_ID)
    || candidates.find((x) => x.basicEdited === false)
    || candidates[0];
  if (own) return own;
  try { return seedTemplates()[0] || null; } catch (e) { return null; }
}
function qrBasicCardHTML(m) {
  /* 基本の型替えは一旦なし：QR表示の下にも出さない（データは端末内に残す） */
  return '';
  if (!m || m.toolsOnly || isBasicManual(m)) return '';
  const basic = qrBasicManual(m);
  if (!basic || !(basic.steps || []).length) return '';
  const basicSteps = basicMachineSteps(basic);
  const steps = basicSteps.map((s, i) =>
    stepHTML(basic, s, i, true).replace(`id="gstep-${i}"`, `id="gstep-basic-${i}"`)).join('');
  return `<section class="g-basic-card-wrap" aria-label="基本の型替え">
    <article class="card g-basic-card">
      <button class="card-main" type="button" data-basic-toggle aria-expanded="false">
        <span class="card-body">
          <span class="card-title">${esc(displayTitle(basic)) || '基本の型替え'}</span>
          ${cardChipsHTML(basic)}
        </span>
      </button>
      <div class="card-actions">
        <button type="button" class="mini-btn go" data-basic-toggle aria-expanded="false">見る</button>
      </div>
    </article>
    <div class="g-basic-body" hidden>
      ${basicMachineSelectorHTML()}${safetyBlock(basic)}${clampBarHTML(basic)}${guideTargetHtml(basic)}
      <div class="g-scroll-steps">${steps}</div>
      ${failuresBlockHTML(basic)}
      <p class="g-scroll-end">基本の型替えはここまでです（全${basicSteps.length}ポイント）</p>
      <button class="btn wide" type="button" data-basic-toggle aria-expanded="true">基本の型替えを閉じる</button>
    </div>
  </section>`;
}
function guideTargetHtml(m) {
  if (m.example) {
    return `<div class="g-target"><b>作例</b>です。書き方の見本で、実際の金型・置き場の内容ではありません。読み取り専用です。</div>`;
  }
  if (!m.sample && !m.target) return '';
  if (m.sample && m.target === SAMPLE_TARGET) {
    return `<div class="g-target"><b>見本</b>です。コピーして自分の現場用に編集してください。</div>`;
  }
  return `<div class="g-target">${m.sample ? '<b>見本</b>' : ''}${m.sample && m.target ? ' ・ ' : ''}${m.target ? esc(m.target) : ''}</div>`;
}
const photoOrientationById = new Map();
function stepHTML(m, s, i, readOnly, total) {
  const checks = (s.checks || []).filter((c) => c.label.trim());
  const basic = isBasicManual(m);
  /* 基本の型替えは⚠注意点をメモリーの中に出さず、下の注意にまとめる */
  const photos = stepPhotos(s);
  const samplePhoto = basic && photos.some((ph) => String(ph.id || '').startsWith('sample-photo-'));
  const lines = stepMemoLines(s);
  const memoHtml = lines.length ? `<div class="g-memo">${lines.map((x) => `<p class="g-memo-line${x.head ? ' is-head' : ''}${x.warn ? ' is-warn' : ''}${x.red ? ' is-red' : ''}${x.bold ? ' is-bold' : ''}"><span class="g-memo-text">${esc(x.text)}</span></p>`).join('')}</div>` : '';
  const totalCount = total || 0;
  const scrollHint = '';
  /* 題名とポイント数は上部バーに出ているので、ポイント内では繰り返さない */
  const badgeHtml = `<span class="g-no-badge" aria-label="ポイント${i + 1}">${i + 1}</span>${s.tag ? `<span class="g-tag">${esc(s.tag)}</span>` : ''}`;
  const photoBtn = (ph, pi, cls) => `<button class="g-photo ${cls || ''}" type="button" data-zoom="${esc(ph.id)}" aria-label="写真${pi + 1}を拡大">
        <img class="${cls === 'g-hero-photo' ? 'g-hero-img' : ''}" ${ph.src ? `src="${esc(ph.src)}"` : `data-img="${esc(ph.id)}" data-size="full"`} alt="${m.toolsOnly ? '道具・部品' : 'ポイント'}の写真${pi + 1}"></button>`;
  const extraHtml = [
    powerChips(s),
    hazardsBlock(s),
    checks.length ? `<div class="g-confirm"><b>確認</b><ul>${checks.map((c) => `<li>・${esc(c.label)}</li>`).join('')}</ul></div>` : '',
    readOnly ? '' : firstArticleBlock(m, s)
  ].filter(Boolean).join('');
  const extraBlock = extraHtml ? `<div class="g-step-extra">${extraHtml}</div>` : '';
  const longText = lines.reduce((n, x) => n + String(x.text || '').length, 0) > 110;

  if (!photos.length) {
    return `<article class="g-step is-text-only${longText ? ' is-long' : ''}" id="gstep-${i}">
      <div class="g-text-panel">
        <div class="g-hero-top">${badgeHtml}</div>
        <div class="g-hero-text">${memoHtml}${scrollHint}</div>
      </div>
      ${extraBlock}
    </article>`;
  }

  const hero = photos[0];
  const rest = photos.slice(1);
  /* 写真の向きで画像の高さを切り替える（縦は高く、横は幅いっぱい）。
     大きさが分からない写真は、読み込めた時に向きを直す */
  const known = (hero.w && hero.h) ? (hero.w > hero.h) : photoOrientationById.get(String(hero.id));
  const landscape = !!known;
  const restHtml = rest.length
    ? `${samplePhoto ? '<p class="g-photo-count">見本写真</p>' : ''}<div class="g-photos g-rest-photos">${rest.map((ph, pi) => photoBtn(ph, pi + 1)).join('')}</div>`
    : (samplePhoto ? '<p class="g-photo-count">見本写真</p>' : '');
  /* 画像を大きく出し、その下（もしくは上）に文字を出す。
   * 文字は写真に重ねない。並び選択で上下が決まる */
  const photoBlock = `<div class="g-main-photo">${photoBtn(hero, 0, 'g-hero-photo')}</div>`;
  const textBlock = `<div class="g-main-text"><div class="g-hero-top">${badgeHtml}</div><div class="g-hero-text">${memoHtml}${scrollHint}</div></div>`;
  return `<article class="g-step ${landscape ? 'is-landscape' : 'is-portrait'}${s.photoFirst ? ' is-photo-first' : ' is-text-first'}${longText ? ' is-long' : ''}" id="gstep-${i}">
    ${s.photoFirst ? photoBlock + textBlock : textBlock + photoBlock}
    ${restHtml}
    ${extraBlock}
  </article>`;
}

/* 大きさが保存されていない写真は、読み込めた実寸で縦・横を直す */
function syncGuidePhotoOrientation(root) {
  $$('.g-hero-img', root || document).forEach((img) => {
    const fix = () => {
      if (!img.naturalWidth || !img.naturalHeight) return;
      const step = img.closest('.g-step');
      if (!step) return;
      const land = img.naturalWidth > img.naturalHeight;
      const btn = img.closest('[data-zoom]');
      if (btn) photoOrientationById.set(String(btn.dataset.zoom), land);
      if (land === step.classList.contains('is-landscape')) return;
      /* 向きが変わったら作り直す（案1と案2で組み立てが違うため） */
      if (state.screen === 'guide' && state.guideId) {
        const y = guideScrollY();
        renderGuide();
        setGuideScrollY(y);
      }
    };
    if (img.complete && img.naturalWidth) fix();
    else img.addEventListener('load', fix, { once: true });
  });
}

function guideNext() {
  if (state.qrView) return;
  const m = manualById(state.guideId);
  if (!m) return;
  let total = 0, done = 0;
  (m.steps || []).forEach((st) => { const c = stepCheckState(m, st); total += c.total; done += c.done; });
  if (strictLockOn() && total > 0 && done < total) {
    toast(`安全・確認チェックがまだ ${total - done}件 あります`);
    updateNextLock();
    return;
  }
  m.progress = m.progress || {};
  (m.steps || []).forEach((st) => {
    const rec = m.progress[st.id] || {};
    rec.done = nowISO();
    m.progress[st.id] = rec;
  });
  scheduleSave();
  state.guideIndex = m.steps.length;
  renderGuide();
  setGuideScrollY(0, true);
}

async function resetGuideChecks() {
  if (state.qrView) return;
  const m = manualById(state.guideId);
  if (!m) return;
  const ok = await ask('このメモリーの確認チェックと実施記録（初品の記録を含む）をすべてリセットして、最初から始めますか？', { ok: 'リセット' });
  if (!ok) return;
  m.progress = {};
  state.guideIndex = 0;
  state.guideMode = 'list';
  saveNow();
  renderGuide();
  setGuideScrollY(0);
  toast('チェックをリセットしました');
}

let zoomPhotoId = null;
let zoomList = [];
let zoomIndex = 0;
/* 拡大表示の前後移動：今開いているメモリーの写真を、ポイント順→品質基準の順に並べる。
 * QR表示でも通常表示でも同じ。1枚だけの時はボタンを出さない */
function collectZoomPhotos(photoId) {
  const m = manualById(state.guideId) || editManual();
  if (!m) return [{ id: photoId, label: '' }];
  /* ポイントの写真と品質基準・不良サンプルの写真は混ぜない。
   * 開いた写真がどちら側かで、前後移動の範囲をその側だけにする */
  const stepList = [];
  const qualityList = [];
  const seenStep = new Set();
  const seenQuality = new Set();
  basicMachineSteps(m).forEach((st, i) => {
    stepPhotos(st).forEach((ph) => {
      if (!ph || !ph.id || seenStep.has(ph.id)) return;
      seenStep.add(ph.id);
      stepList.push({ ...ph, label: `${m.toolsOnly ? '道具・部品' : 'ポイント'}${i + 1}${st.title ? '：' + st.title : ''}` });
    });
  });
  (m.quality || []).forEach((q) => {
    (q.photos || []).forEach((ph) => {
      if (!ph || !ph.id || seenQuality.has(ph.id)) return;
      seenQuality.add(ph.id);
      qualityList.push({ ...ph, label: `品質基準・不良サンプル${q.title ? '：' + q.title : ''}` });
    });
  });
  if (stepList.some((ph) => ph.id === photoId)) return stepList;
  if (qualityList.some((ph) => ph.id === photoId)) return qualityList;
  return [{ id: photoId, label: '' }];
}
function syncZoomNav() {
  const nav = $('#zoomNav');
  if (!nav) return;
  /* 一番下の「閉じる」は1枚だけでも出す。前へ／次へ／枚数は複数枚の時だけ */
  const many = zoomList.length > 1;
  nav.hidden = false;
  nav.classList.toggle('single', !many);
  $('#zoomCount').hidden = !many;
  $('#zoomPrev').hidden = !many;
  $('#zoomNext').hidden = !many;
  const cap0 = $('#zoomCaption');
  if (cap0) {
    const label0 = (zoomList[zoomIndex] && zoomList[zoomIndex].label) || '';
    cap0.textContent = label0;
    cap0.hidden = !label0;
  }
  if (!many) return;
  const cap = $('#zoomCaption');
  if (cap) {
    const label = (zoomList[zoomIndex] && zoomList[zoomIndex].label) || '';
    cap.textContent = label;
    cap.hidden = !label;
  }
  $('#zoomCount').textContent = `${zoomIndex + 1} / ${zoomList.length}`;
  $('#zoomPrev').disabled = zoomIndex <= 0;
  $('#zoomNext').disabled = zoomIndex >= zoomList.length - 1;
}
function zoomStep(dir) {
  const next = zoomIndex + dir;
  if (next < 0 || next >= zoomList.length) return;
  openZoom(zoomList[next].id, true);
}
function closeZoom() {
  zoomPhotoId = null;
  zoomList = [];
  zoomIndex = 0;
  $('#zoomModal').hidden = true;
  saveResume();
}
function showZoom(src) {
  const img = $('#zoomImg');
  img.onload = () => {
    /* 小さい画像（QRの写真）は、認識しやすい大きさまで広げるが
       引き伸ばしすぎてぼやけさせない。元の大きさの4倍までを上限にする */
    const maxW = img.naturalWidth ? img.naturalWidth * 4 : 0;
    img.style.width = maxW ? `min(92vw, ${maxW}px)` : '';
    /* QRの小さい写真は、拡大時に輪郭を立てて見やすくする（表示だけの処理） */
    if (img.naturalWidth && img.naturalWidth <= 256 && !img.dataset.enhanced) {
      try {
        const scale = 4;
        const c = document.createElement('canvas');
        c.width = img.naturalWidth * scale;
        c.height = img.naturalHeight * scale;
        const ctx = c.getContext('2d');
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(img, 0, 0, c.width, c.height);
        const id = ctx.getImageData(0, 0, c.width, c.height);
        const d = id.data;
        const srcData = new Uint8ClampedArray(d);
        const W = c.width, H = c.height;
        for (let y = 0; y < H; y++) {
          for (let x = 0; x < W; x++) {
            const at = (y * W + x) * 4;
            for (let ch = 0; ch < 3; ch++) {
              const center = srcData[at + ch];
              const up = srcData[Math.max(0, y - 1) * W * 4 + x * 4 + ch];
              const down = srcData[Math.min(H - 1, y + 1) * W * 4 + x * 4 + ch];
              const left = srcData[y * W * 4 + Math.max(0, x - 1) * 4 + ch];
              const right = srcData[y * W * 4 + Math.min(W - 1, x + 1) * 4 + ch];
              const v = center + (center * 4 - up - down - left - right) * 0.22;
              d[at + ch] = Math.max(0, Math.min(255, (v - 128) * 1.05 + 128));
            }
          }
        }
        ctx.putImageData(id, 0, 0);
        img.dataset.enhanced = '1';
        img.src = c.toDataURL('image/png');
      } catch (e) { /* 失敗しても元の画像を表示する */ }
    }
  };
  delete img.dataset.enhanced;
  img.src = src;
  $('#zoomModal').hidden = false;
}
function openZoom(photoId, keepList) {
  zoomPhotoId = photoId;
  if (!keepList || !zoomList.length) zoomList = collectZoomPhotos(photoId);
  zoomIndex = Math.max(0, zoomList.findIndex((ph) => ph.id === photoId));
  syncZoomNav();
  saveResume();
  const inList = zoomList[zoomIndex];
  if (inList && inList.src) {
    showZoom(inList.src);
    syncZoomNav();
    return;
  }
  const gm = manualById(state.guideId) || editManual();
  const qrPhoto = gm
    ? [...(gm.steps || []).flatMap((st) => stepPhotos(st)),
       ...(gm.quality || []).flatMap((q) => q.photos || [])]
        .find((ph) => ph.id === photoId && ph.src)
    : null;
  if (qrPhoto) {
    showZoom(qrPhoto.src);
    syncZoomNav();
    return;
  }
  photoUrl(photoId, 'full').then(async (u) => {
    /* 見本写真は端末内への取り込み前でも拡大表示できるようにする */
    if (!u) u = await samplePhotoSrc(photoId).catch(() => '');
    if (!u || zoomPhotoId !== photoId) return;
    showZoom(u);
    syncZoomNav();
  });
}

/* =========================================================================
   書き出し / 読み込み
   ========================================================================= */
function blobToDataUrl(blob) {
  return new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(String(r.result));
    r.onerror = () => rej(r.error);
    r.readAsDataURL(blob);
  });
}
function dataUrlToBlob(u) {
  const m = /^data:([^;,]+)?(;base64)?,(.*)$/s.exec(String(u));
  if (!m) throw new Error('bad data url');
  const mime = m[1] || 'image/jpeg';
  if (!m[2]) return new Blob([decodeURIComponent(m[3])], { type: mime });
  const bin = atob(m[3]);
  const arr = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
  return new Blob([arr], { type: mime });
}

async function exportManuals(list, filename) {
  if ((list || []).some((m) => m && m.qrView)) return toast('QRから開いているため、書き出しはできません');
  if (!list || !list.length) return toast('書き出すメモリーがありません');
  for (const m of list) { if (!(await requireEditPassword(m))) return; }
  /* パスワードは書き出さない。読み込んだ先で無くなることを先に伝える */
  if (list.some((m) => m.pw)) {
    const okPw = await ask('編集パスワードは書き出されません。読み込んだ先では、編集パスワードなしのメモリーになります。書き出しますか？',
      { ok: '書き出す', cancel: 'やめる' });
    if (!okPw) return;
  }
  busy(true, '書き出し中…');
  try {
    const out = { format: 'katagae-manual-note', version: 3, exportedAt: nowISO(), editLock: editLockOn(), manuals: [] };
    let missingPhotos = 0;
    for (const m of list) {
      const dm = {
        title: m.title,
        moldingCondition: m.moldingCondition || '',
        takeoutCondition: m.takeoutCondition || '',
        target: m.target,
        safety: stripDuplicateSafetyLine(m.safety || ''),
        failures: m.failures || '',
        tags: normalizeTags(m.tags),
        toolsOnly: !!m.toolsOnly,
        basicDefault: !!m.basicDefault,
        basicEdited: m.basicEdited === true,
        sample: !!m.sample,
        viewMinutes: 0,
        confirmLog: normalizeConfirmLog(m.confirmLog),
        rev: m.rev,
        updatedBy: m.updatedBy,
        approver: m.approver,
        changeLog: m.changeLog || [],
        specs: m.specs || null,
        steps: [],
        quality: []
      };
      for (const s of m.steps) {
        const photos = [];
        for (const ph of stepPhotos(s)) {
          const rec = await photoGet(ph.id).catch(() => null);
          if (!rec || !rec.full) { missingPhotos++; continue; }
          photos.push({
            mime: 'image/jpeg',
            w: rec.w || 0,
            h: rec.h || 0,
            marked: !!rec.orig,
            dataUrl: await blobToDataUrl(rec.full)
          });
        }
        const photo = photos[0] || null;
        dm.steps.push({
          title: s.title,
          titleFmt: normalizeFmt(s.titleFmt),
          desc: s.desc,
          descItems: descItemsOf(s).filter((x) => String(x.text || '').trim()),
          other: s.other || '',
          warn: s.warn,
          kind: s.kind,
          power: s.power || {},
          hazards: s.hazards || [],
          first: !!s.first,
          standard: s.standard || '',
          ill: !!s.ill,
          tag: s.tag || '',
          checks: (s.checks || []).map((c) => c.label).filter((x) => x.trim()),
          photo,
          photos
        });
      }
      for (const q of m.quality || []) {
        const dq = { type: q.type, title: q.title, criteria: q.criteria, ill: q.ill || '', photos: [] };
        for (const p of q.photos || []) {
          const rec = await photoGet(p.id).catch(() => null);
          if (!rec || !rec.full) { missingPhotos++; continue; }
          dq.photos.push({
            mime: 'image/jpeg',
            w: rec.w || 0,
            h: rec.h || 0,
            marked: !!rec.orig,
            dataUrl: await blobToDataUrl(rec.full)
          });
        }
        dm.quality.push(dq);
      }
      out.manuals.push(dm);
    }
    const json = JSON.stringify(out);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    toast(missingPhotos ? `${list.length}件のメモリーを書き出しました（読めない写真${missingPhotos}枚は含まれていません）` : `${list.length}件のメモリーを書き出しました`);
  } catch (e) {
    console.error(e);
    toast('書き出しに失敗しました');
  } finally {
    busy(false);
  }
}
/* 編集済みの基本の型替えか（未編集の本体だけを全書き出しから外す） */
function isEditedBasicManual(m) {
  return !!(m && isBasicManual(m) && !isPristineBasicForQr(m));
}
/* 編集済みのサンプルか。通常は確定時に sample が外れて通常メモリーになるが、
 * 履歴復元など sample が残ったまま内容が変わった場合も拾う */
function isEditedSampleManual(m) {
  if (!m || m.example || !m.sample || isBasicManual(m)) return false;
  if ((m.changeLog || []).length || (m.rev || 1) > 1) return true;
  const photoEdited = (m.steps || []).some((st) =>
    stepPhotos(st).some((ph) => ph && ph.id && !String(ph.id).startsWith('sample-photo-')))
    || (m.quality || []).some((q) => (q.photos || []).length);
  if (photoEdited) return true;
  try {
    const def = sampleManualDefs().find((d) => d.id === m.id) || sampleManualDefs()[0];
    if (!def) return false;
    const fresh = normalizeManual({
      ...def, steps: def.steps.map((s) => normalizeStep(s)), quality: []
    });
    return basicContentKey(m) !== basicContentKey(fresh);
  } catch (e) { return false; }
}
function exportAll() {
  const stamp = new Date().toISOString().slice(0, 10);
  /* 未編集の基本の型替え・サンプルは全書き出しに入れない（読み込み先で重複するため）。
   * 編集済みの基本・サンプルは、編集内容が消えないよう含める。
   * 読み込み側は基本・見本と同名のものを名前を変えて追加するので、本体は上書きされない */
  return exportManuals(
    visibleManuals().filter((m) => !m.example && !m.builtin &&
      (!isBasicManual(m) || isEditedBasicManual(m)) &&
      (!m.sample || isEditedSampleManual(m) || isEditedBasicManual(m))),
    `katagae-all-${stamp}.json`);
}
function exportOne(id) {
  const m = manualById(id);
  if (!m || m.example) return;
  const stamp = new Date().toISOString().slice(0, 10);
  return exportManuals([m], `katagae-${stamp}.json`);
}

/* 読み込み上限（細工・巨大ファイルで固まらない／保存を壊さないため） */
const IMPORT_LIMITS = {
  fileBytes: 64 * 1024 * 1024, /* 64MiB */
  manuals: 300,
  steps: 200,
  quality: 50,
  photosPerManual: 60,
  photosTotal: 2000,
  photoDataUrlChars: 8000000,
  photoBlobBytes: 6 * 1024 * 1024,
  photoPixels: 40000000
};
async function importFromFile(file) {
  if (editLockOn()) return editLockedToast();
  if (!file) return;
  /* パース前に大きさで拒否する */
  if (typeof file.size === 'number' && file.size > IMPORT_LIMITS.fileBytes) {
    return toast('ファイルが大きすぎます（64MBまで）。読み込めませんでした');
  }
  busy(true, '読み込み中…');
  try {
    const text = await file.text();
    let data;
    try { data = JSON.parse(text); } catch (e) { busy(false); return toast('JSONとして読めませんでした'); }
    const isLegacyArray = Array.isArray(data);
    if (!isLegacyArray) {
      if (!data || typeof data !== 'object' || data.format !== 'katagae-manual-note') {
        busy(false);
        return toast('金型メモリーの書き出しファイルではありません。読み込めませんでした');
      }
      if (data.version !== undefined && data.version !== null
        && (!Number.isFinite(Number(data.version)) || Number(data.version) > 3)) {
        busy(false);
        return toast('このファイルは新しい形式（version ' + String(data.version) + '）のため読み込めません。アプリを新しくしてください');
      }
    }
    const list = isLegacyArray ? data : (Array.isArray(data.manuals) ? data.manuals : null);
    if (!list || !list.length) { busy(false); return toast('このファイルにはメモリーが入っていません'); }
    if (list.length > IMPORT_LIMITS.manuals) {
      busy(false);
      return toast(`メモリーが多すぎます（${list.length}件／上限${IMPORT_LIMITS.manuals}件）。読み込めませんでした`);
    }

    busy(false);
    const dupNote = list.some((raw) => raw && typeof raw === 'object' && (raw.basicDefault || raw.sample
      || ['基本の型替え', '基本の型替え手順', 'サンプル型替え（見本）'].includes(String(raw.title || '').trim())))
      ? '\n基本・見本と同名のものは、名前を変えて読み込みます（今ある基本・見本は上書きしません）。' : '';
    /* 編集ロックONの書き出しで、今OFFの時だけ3択で確認する。ON化は保存成功後 */
    const wantEditLock = !isLegacyArray && !!(data && data.editLock) && !editLockOn();
    let lockChoice = false;
    if (wantEditLock) {
      const r = await ask(
        `${list.length}件のメモリーを読み込みます。今あるメモリーは残したまま追加します。${dupNote}\n`
        + 'このファイルでは「編集できない」設定がONでした。読み込み後にこの端末でもONにしますか？',
        { ok: 'ONにして読み込む', cancel: 'ONにせず読み込む', third: '読み込まない', key: 'import-editlock' });
      if (r === 'third' || r === undefined) return;
      lockChoice = (r === true);
    } else {
      const ok = await ask(`${list.length}件のメモリーを読み込みます。今あるメモリーは残したまま追加します。${dupNote}`,
        { ok: '読み込む', key: 'import-confirm' });
      if (!ok) return;
    }
    busy(true, `読み込み中… 0/${list.length}件`);

    const report = {
      done: 0, skippedManuals: 0, skippedPhotos: 0,
      droppedItems: 0, clippedTexts: 0, renamed: 0
    };
    const clip = (value, max) => {
      const t = String(value ?? '');
      if (t.length > max) { report.clippedTexts++; return t.slice(0, max); }
      return t;
    };
    const addedIds = [];
    const addedPhotoIds = [];
    let photosSeenTotal = 0;

    /* 写真1枚：上限・形式を通ったものだけ変換して保存する。
     * 変換に失敗したら元のblobは保存せず、スキップとして数える */
    const importOnePhoto = async (rp, manualPhotoState) => {
      photosSeenTotal++;
      manualPhotoState.seen++;
      if (photosSeenTotal > IMPORT_LIMITS.photosTotal
        || manualPhotoState.seen > IMPORT_LIMITS.photosPerManual) {
        report.skippedPhotos++;
        report.droppedItems++;
        return null;
      }
      const dataUrl = rp && rp.dataUrl;
      if (typeof dataUrl !== 'string' || !dataUrl
        || dataUrl.length > IMPORT_LIMITS.photoDataUrlChars
        || !safePhotoSrc(dataUrl)) {
        report.skippedPhotos++;
        return null;
      }
      try {
        const blob = dataUrlToBlob(safePhotoSrc(dataUrl));
        if (!blob || blob.size > IMPORT_LIMITS.photoBlobBytes) {
          report.skippedPhotos++;
          return null;
        }
        const img = await loadImage(blob);
        const [iw, ih] = dims(img);
        /* canvasへ描く前に画素数で止める */
        if (!iw || !ih || iw * ih > IMPORT_LIMITS.photoPixels) {
          if (img && typeof img.close === 'function') img.close();
          report.skippedPhotos++;
          return null;
        }
        const fullC = drawScaled(img, MAX_FULL);
        if (img && typeof img.close === 'function') img.close();
        const full = await canvasBlob(fullC, 0.88);
        const thumb = await canvasBlob(drawScaled(fullC, MAX_THUMB), 0.82);
        if (!full || !thumb) { report.skippedPhotos++; return null; }
        const rec = { id: uid('ph_'), full, thumb, orig: null, origThumb: null, w: fullC.width, h: fullC.height, ts: Date.now() };
        await photoPut(rec);
        addedPhotoIds.push(rec.id);
        manualPhotoState.added.push(rec.id);
        return { id: rec.id, w: rec.w, h: rec.h };
      } catch (e) {
        console.warn('写真の読み込みをスキップ', e);
        report.skippedPhotos++;
        return null;
      }
    };

    for (let idx = 0; idx < list.length; idx++) {
      busy(true, `読み込み中… ${idx + 1}/${list.length}件`);
      if (idx > 0 && idx % 3 === 0) {
        /* 数件ごとに描画へ譲って、進捗表示と画面を固まらせない */
        await new Promise((r) => setTimeout(r, 0));
      }
      const raw = list[idx];
      const manualPhotoState = { seen: 0, added: [] };
      try {
        if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
          throw new Error('manual is not an object');
        }
        const rawSteps = Array.isArray(raw.steps) ? raw.steps : [];
        const rawQuality = Array.isArray(raw.quality) ? raw.quality : [];
        if (rawSteps.length > IMPORT_LIMITS.steps) {
          report.droppedItems += rawSteps.length - IMPORT_LIMITS.steps;
        }
        if (rawQuality.length > IMPORT_LIMITS.quality) {
          report.droppedItems += rawQuality.length - IMPORT_LIMITS.quality;
        }
        const changeLog = Array.isArray(raw.changeLog)
          ? raw.changeLog.map((e) => (e && typeof e === 'object'
            ? { ...e, by: clip(e.by, 30), note: clip(e.note, 120), old: clip(e.old, 6000) }
            : e))
          : raw.changeLog;
        const m = normalizeManual({
          title: clip(raw.title || '（読み込んだメモリー）', 120),
          moldingCondition: clip(raw.moldingCondition, 120),
          takeoutCondition: clip(raw.takeoutCondition, 120),
          target: clip(raw.target, 300),
          safety: clip(raw.safety, 600),
          failures: clip(raw.failures, 2000),
          tags: raw.tags,
          toolsOnly: !!raw.toolsOnly,
          viewMinutes: raw.viewMinutes,
          confirmLog: raw.confirmLog,
          rev: raw.rev,
          updatedBy: clip(raw.updatedBy, 30),
          approver: clip(raw.approver, 30),
          changeLog,
          specs: raw.specs,
          steps: []
        });
        for (const rsRaw of rawSteps.slice(0, IMPORT_LIMITS.steps)) {
          const rs = (rsRaw && typeof rsRaw === 'object') ? rsRaw : {};
          const descItems = Array.isArray(rs.descItems)
            ? rs.descItems.map((x) => {
              if (x && typeof x === 'object') return { ...x, text: clip(x.text, 1000) };
              return clip(x, 1000);
            })
            : rs.descItems;
          const st = normalizeStep({
            title: clip(rs.title, 1000),
            titleFmt: rs.titleFmt,
            desc: clip(rs.desc, 3000),
            descItems,
            other: clip(rs.other, 1000),
            warn: clip(rs.warn, 1000),
            kind: clip(rs.kind, 120),
            power: rs.power || {},
            hazards: Array.isArray(rs.hazards)
              ? rs.hazards.map((h) => clip(h, 120)) : rs.hazards,
            first: !!rs.first,
            standard: clip(rs.standard, 1000),
            ill: !!rs.ill,
            tag: clip(rs.tag, 120),
            checks: Array.isArray(rs.checks)
              ? rs.checks.map((label) => ({
                label: clip(label && typeof label === 'object' ? label.label : label, 80)
              }))
              : []
          });
          /* メモ全体は編集画面の上限3000文字に合わせる */
          const memoText = stepMemoText(st);
          if (memoText.length > 3000) {
            report.clippedTexts++;
            setStepMemoText(st, memoText.slice(0, 3000));
          }
          const stepPhotoSrcs = Array.isArray(rs.photos) && rs.photos.length
            ? rs.photos : (rs.photo ? [rs.photo] : []);
          for (const rp of stepPhotoSrcs) {
            const added = await importOnePhoto(rp, manualPhotoState);
            if (added) setStepPhotos(st, stepPhotos(st).concat([added]));
          }
          m.steps.push(st);
        }
        for (const rqRaw of rawQuality.slice(0, IMPORT_LIMITS.quality)) {
          const rq = (rqRaw && typeof rqRaw === 'object') ? rqRaw : {};
          const q = normalizeQuality({
            type: rq.type, title: clip(rq.title, 60),
            criteria: clip(rq.criteria, 1200), ill: clip(rq.ill, 120)
          });
          const srcs = Array.isArray(rq.photos) ? rq.photos : (rq.photo ? [rq.photo] : []);
          for (const rp of srcs) {
            const added = await importOnePhoto(rp, manualPhotoState);
            if (added) q.photos.push(added);
          }
          m.quality.push(q);
        }
        m.qualitySeeded = true;
        /* 基本・サンプルを個別に書き出して読み込んだ場合：
         * 同名で重複しないよう名前を変える。基本のコピーは機械選択が出るよう
         * 基本の印だけ引き継ぎ、編集済み扱いにして本体と区別する */
        const rawTitle = clip(String(raw.title || '').trim(), 120);
        const isBasicImport = !!raw.basicDefault
          || rawTitle === '基本の型替え' || rawTitle === '基本の型替え手順';
        const isSampleImport = !!raw.sample || rawTitle === 'サンプル型替え（見本）';
        if (isBasicImport || isSampleImport) {
          const taken = new Set(state.manuals.map((x) => String(x.title || '').trim()));
          const baseName = rawTitle || (isBasicImport ? '基本の型替え' : 'サンプル型替え');
          let name = (baseName + '（読み込み）').slice(0, 120);
          let suffix = 2;
          while (taken.has(name)) {
            name = (baseName + '（読み込み' + (suffix++) + '）').slice(0, 120);
            if (suffix > 1000) break;
          }
          if (m.title !== name) report.renamed++;
          m.title = name;
        }
        m.sample = false;
        m.basicBody = false; /* 読み込み分は本体にしない */
        m.basicDefault = isBasicImport;
        if (isBasicImport) m.basicEdited = true;
        m.builtin = false;
        state.manuals.push(m);
        addedIds.push(m.id);
        report.done++;
      } catch (e) {
        /* 失敗したメモリーだけ飛ばし、そのメモリーの写真だけ巻き戻す */
        console.warn('メモリーの読み込みをスキップ', e);
        report.skippedManuals++;
        for (const pid of manualPhotoState.added) {
          await photoDel(pid).catch(() => {});
          bustUrl(pid);
          const ai = addedPhotoIds.indexOf(pid);
          if (ai >= 0) addedPhotoIds.splice(ai, 1);
        }
      }
    }

    const notes = [];
    if (report.skippedManuals) notes.push(`${report.skippedManuals}件は読めず飛ばしました`);
    if (report.skippedPhotos) notes.push(`写真${report.skippedPhotos}枚は読めませんでした`);
    if (report.droppedItems) notes.push(`上限を超えた${report.droppedItems}件は切り捨てました`);
    if (report.clippedTexts) notes.push(`長すぎる文字${report.clippedTexts}項目は切り詰めました`);
    if (report.renamed) notes.push(`基本・見本と同名の${report.renamed}件は名前を変えました`);

    if (!report.done) {
      busy(false);
      toast(`0件読み込みました${notes.length ? `（${notes.join('／')}）` : ''}`);
      return;
    }
    /* 保存できなければ追加分を巻き戻し、編集ロックもONにしない */
    if (!saveNow()) {
      state.manuals = state.manuals.filter((x) => !addedIds.includes(x.id));
      for (const pid of addedPhotoIds) { await photoDel(pid).catch(() => {}); bustUrl(pid); }
      renderHome();
      busy(false);
      toast('保存できませんでした（空き容量を確認してください）。読み込んだメモリーは追加していません');
      return;
    }
    let lockApplied = false;
    if (lockChoice) {
      try {
        localStorage.setItem(EDITLOCK_KEY, 'on');
        lockApplied = true;
      } catch (e) {
        console.error(e);
        bigAlert('警告：「編集できない」設定を保存できませんでした（空き容量を確認してください）。メモリーの読み込みは完了しています。');
      }
      syncEditLock();
    }
    if (lockApplied) notes.push('編集できない設定ON');
    state.search = ''; const si = $('#searchInput'); if (si) si.value = '';
    goHome();
    toast(`${report.done}件読み込みました${notes.length ? `（${notes.join('／')}）` : ''}`);
  } catch (e) {
    console.error(e);
    toast('読み込みに失敗しました');
  } finally {
    busy(false);
  }
}

/* =========================================================================
   メモリーの複製・削除
   ========================================================================= */
/* メモリーが参照する写真ID（ポイント・品質基準・変更履歴の古い内容） */
function manualPhotoIds(m, includeHistory) {
  const ids = new Set();
  (m.steps || []).forEach((st) => stepPhotos(st).forEach((ph) => { if (ph && ph.id) ids.add(String(ph.id)); }));
  (m.quality || []).forEach((q) => (q.photos || []).forEach((ph) => { if (ph && ph.id) ids.add(String(ph.id)); }));
  if (includeHistory) {
    (m.changeLog || []).forEach((e) => {
      const d = e && e.oldData;
      if (!d) return;
      (d.steps || []).forEach((st) => {
        (st.photos || []).forEach((ph) => { if (ph && ph.id) ids.add(String(ph.id)); });
        if (st.photo && st.photo.id) ids.add(String(st.photo.id));
      });
      (d.quality || []).forEach((q) => (q.photos || []).forEach((ph) => { if (ph && ph.id) ids.add(String(ph.id)); }));
    });
  }
  return ids;
}
/* 変更履歴の古い内容の写真参照を、複製した写真の新しいIDへ書き換える。
 * 対応する写真が複製できていない参照は外す（壊れた写真を残さない） */
function remapHistoryPhotoIds(changeLog, photoIdMap) {
  const log = normalizeChangeLog(JSON.parse(JSON.stringify(changeLog || [])));
  const remapList = (list) => (Array.isArray(list) ? list : [])
    .filter((ph) => ph && ph.id && photoIdMap.has(String(ph.id)))
    .map((ph) => ({ id: photoIdMap.get(String(ph.id)), w: +ph.w || 0, h: +ph.h || 0}));
  log.forEach((e) => {
    const d = e.oldData;
    if (!d) return;
    (d.steps || []).forEach((st) => {
      st.photos = remapList(st.photos && st.photos.length ? st.photos : (st.photo ? [st.photo] : []));
      st.photo = st.photos[0] || null;
    });
    (d.quality || []).forEach((q) => { q.photos = remapList(q.photos); });
  });
  return log;
}
async function duplicateManual(id, openAfter) {
  if (editLockOn()) return editLockedToast();
  const m = manualById(id);
  if (!m || m.qrView) return editLockedToast();
  if (m.example) return toast('作例は読み取り専用です');
  if (!(await requireEditPassword(m))) return;
  if (m.pw) {
    const okPw = await ask('複製したメモリーには、編集パスワードは付きません。変更履歴と確認記録は複製先にも移ります。複製後に必要なら設定してください。複製しますか？',
    { ok: '複製する', cancel: 'やめる' });
    if (!okPw) return '';
  }
  busy(true, '複製中…');
  let newId = '';
  let missingPhotos = 0;
  const copiedPhotoIds = [];
  const photoIdMap = new Map(); /* 旧写真ID → 複製した写真の新ID */
  try {
    /* 見本写真の実データが端末内に無ければ、取り込みを待ってから複製する
     * （取り込み前だと見本写真だけコピーできずに欠けてしまう） */
    const refIds = Array.from(manualPhotoIds(m, true));
    if (refIds.some((pid) => pid.startsWith('sample-photo-'))) {
      let sampleMissing = false;
      for (const pid of refIds.filter((x) => x.startsWith('sample-photo-'))) {
        if (!(await photoGet(pid).catch(() => null))) { sampleMissing = true; break; }
      }
      if (sampleMissing) await importSamplePhotos().catch(() => false);
    }
    /* サーバーに残っている確認記録も、取れる時は複製前に取り込む */
    await fetchConfirmLog(m).catch(() => false);
    const copy = normalizeManual({
      title: (m.sample || m.builtin)
      ? (m.title || '').replace(/^[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]\s*/u, '').replace(/^【サンプル】/, '').trim() + '（自分用）'
      : (m.title || '無題') + ' のコピー',
      moldingCondition: m.moldingCondition,
      takeoutCondition: m.takeoutCondition,
      target: m.target,
      safety: stripDuplicateSafetyLine(m.safety || ''),
      failures: m.failures || '',
      toolsOnly: !!m.toolsOnly,
      viewMinutes: m.viewMinutes,
      updatedBy: m.updatedBy,
      approver: m.approver,
      /* Rev・変更履歴・確認記録も引き継ぐ（履歴の写真参照は複製後に書き換える） */
      rev: m.rev || 1,
      changeLog: m.changeLog || [],
      confirmLog: m.confirmLog || [],
      specs: m.specs,
      steps: []
    });
    const copyPhoto = async (ph) => {
      const rec = await photoGet(ph.id).catch(() => null);
      if (!rec || !rec.full) { missingPhotos++; return null; }
      const nrec = { ...rec, id: uid('ph_'), ts: Date.now()};
      await photoPut(nrec);
      copiedPhotoIds.push(nrec.id);
      if (!photoIdMap.has(String(ph.id))) photoIdMap.set(String(ph.id), nrec.id);
      return { id: nrec.id, w: nrec.w, h: nrec.h};
    };
    for (const s of m.steps) {
      const st = normalizeStep({
        title: s.title, titleFmt: s.titleFmt, desc: s.desc, descItems: descItemsOf(s), other: s.other || '', warn: s.warn,
        kind: s.kind, power: s.power, hazards: s.hazards,
        first: s.first, standard: s.standard, ill: s.ill, tag: s.tag,
        checks: s.checks.map((c) => ({ label: c.label }))
      });
      for (const ph of stepPhotos(s)) {
        const copied = await copyPhoto(ph);
        if (copied) setStepPhotos(st, stepPhotos(st).concat([copied]));
      }
      copy.steps.push(st);
    }
    for (const q of m.quality || []) {
      const nq = normalizeQuality({ type: q.type, title: q.title, criteria: q.criteria, ill: q.ill });
      nq.photos = [];
      for (const ph of q.photos || []) {
        const copied = await copyPhoto(ph);
        if (copied) nq.photos.push(copied);
      }
      copy.quality.push(nq);
    }
    copy.changeLog = remapHistoryPhotoIds(m.changeLog, photoIdMap);
    copy.confirmLog = normalizeConfirmLog(m.confirmLog);
    copy.qualitySeeded = true;
    copy.sample = false;
    copy.builtin = false;
    copy.basicBody = false; /* 複製は本体にしない */
    /* 基本の型替えのコピーでも機械選択（成形機・取り出し機・冷却）が出るよう
     * 基本の印を引き継ぐ。編集済み扱いにして、未編集本体のQR扱いにしない */
    copy.basicDefault = !!m.basicDefault;
    if (copy.basicDefault) copy.basicEdited = true;
    copy.sortOrder = null;
    copy.imagesSeeded = true;
    state.manuals.push(copy);
    newId = copy.id;
    state.search = ''; const si2 = $('#searchInput'); if (si2) si2.value = '';
    saveNow();
    renderHome();
    if (openAfter) openEditor(newId);
    else toast(missingPhotos? `複製しました（読めない写真${missingPhotos}枚はコピーできていません）`: '複製しました。新しい金型用にどうぞ');
  } catch (e) {
    for (const pid of copiedPhotoIds) { await photoDel(pid).catch(() => {}); bustUrl(pid); }
    toast('複製に失敗しました');
  } finally {
    busy(false);
  }
  return newId;
}

const deleteManualRunning = new Set();
async function deleteManual(id) {
  if (deleteManualRunning.has(id)) return;
  deleteManualRunning.add(id);
  try { return await deleteManualInner(id); }
  finally { deleteManualRunning.delete(id); }
}
async function deleteManualInner(id) {
  if (editLockOn()) return editLockedToast();
  const m = manualById(id);
  if (!m || m.qrView) return editLockedToast();
  if (m.example) return toast('作例は読み取り専用です。削除はできません');
  if (m.builtin || isProtectedBasicManual(m)) return toast('基本の型替えは消せません');
  if (!(await requireEditPassword(m))) return;
  /* QRの部屋: 一覧・QR編集のセッション、またはこの端末で発行した記録 */
  const session = (state.qrEdit && state.editingId === id) ? state.qrEdit : null;
  const reg = session
    ? (serverQrRegistry().find((x) => x.id === session.id) || { id: session.id, key: session.key, manualId: id })
    : lastServerQrEntry(m.id);
  const delToken = reg ? serverDeleteTokens()[reg.id] : '';
  const editToken = (session && session.token) || pwEditTokens.get(id) || '';
  const hasRoom = !!(reg && reg.key && (delToken || editToken));
  const isBasicCopy = isBasicManual(m) || String(m.title || '').trim().startsWith('基本の型替え');
  const ok = await ask(`「${m.title || '無題のメモリー'}」を削除しますか？\n内容と写真は消えます。${isBasicCopy ? '\nこれは基本の型替え本体ではありません。' : ''}${hasRoom ? '\nQRコードの部屋は残ります。削除後は空のQRに戻り、同じQRを読み取って新しいメモリーを登録できます。' : ''}`, { ok: '削除', danger: true, key: 'delete:' + id });
  if (!ok) return;
  busy(true, '削除中…');
  try {
    if (hasRoom) {
      /* 部屋を空に戻す: 空の内容で上書きし、編集パスワードを外して
       * 空QRの印を付け直す。追加分・編集依頼・確認記録・助かった回数は
       * サーバー側で消え、新しいメモリーに引き継がない */
      const empty = normalizeManual({ title: '', emptyQr: true, qrOrigin: true, toolsOnly: !!m.toolsOnly, steps: [normalizeStep({})] });
      empty.id = m.id;
      const { blob } = await encryptPhotoBundle([], serverManualOf(empty), reg.key);
      const headers = { 'X-Edit-Verifier': 'none', 'X-Empty-Claim': '1' };
      if (delToken) headers['X-Delete-Token'] = delToken;
      if (editToken) headers['X-Edit-Token'] = editToken;
      const baseVer = (session && session.version) || reg.version || m.serverVersion || 0;
      if (baseVer) headers['X-Base-Version'] = String(baseVer);
      let res = await fetch(photoServerBase() + '/p/' + reg.id, { method: 'PUT', body: blob, headers });
      if (res.status === 409) {
        /* サーバー側が新しい時は、今の版を取り直して一度だけやり直す */
        const metaRes = await fetch(photoServerBase() + '/p/' + reg.id + '/meta', { cache: 'no-store' }).catch(() => null);
        const meta = metaRes && metaRes.ok ? await metaRes.json().catch(() => null) : null;
        if (meta && meta.version) {
          headers['X-Base-Version'] = String(meta.version);
          res = await fetch(photoServerBase() + '/p/' + reg.id, { method: 'PUT', body: blob, headers });
        }
      }
      if (!res.ok) { toast('削除できませんでした。ネット接続を確認してください'); return; }
      const out = await res.json().catch(() => ({}));
      qrSummaryCacheRemove(reg.id);
      rememberServerQr({ ...reg, title: '', manualId: m.id, pwSalt: null, at: nowISO(), version: out.version || reg.version || 1 });
    }
    /* 残るメモリー（変更履歴の中も含む）が参照する写真と見本写真は消さない */
    const keepIds = new Set();
    state.manuals.filter((x) => x.id !== id)
      .forEach((x) => manualPhotoIds(x, true).forEach((pid) => keepIds.add(pid)));
    for (const pid of manualPhotoIds(m, true)) {
      if (keepIds.has(pid) || pid.startsWith('sample-photo-')) continue;
      await photoDel(pid); bustUrl(pid);
    }
    if (hasRoom) {
      /* 部屋は残す: 端末内も空のQRとして残し、一覧では空QRとして見える */
      const keepPhotoServer = m.photoServer || null;
      Object.assign(m, normalizeManual({ title: '', emptyQr: true, qrOrigin: true, toolsOnly: !!m.toolsOnly, steps: [normalizeStep({})] }));
      m.id = id;
      if (keepPhotoServer) m.photoServer = keepPhotoServer;
      m.qrEdit = false; m.qrView = false;
      state.qrEdit = null;
      saveNow();
      if (listEditReturn) { await returnToListFromEdit(null); toast('削除しました。QRは空のQRに戻りました'); return; }
      if (state.screen === 'editor' && state.editingId === id) { goHome(); toast('削除しました。QRは空のQRに戻りました'); return; }
      if (state.screen === 'guide' && state.guideId === id) { goHome(); toast('削除しました。QRは空のQRに戻りました'); return; }
      renderHome();
      toast('削除しました。QRは空のQRに戻りました');
      return;
    }
    state.manuals = state.manuals.filter((x) => x.id !== id);
    saveNow();
    if (state.screen === 'editor' && state.editingId === id) {
      if (listEditReturn) { await returnToListFromEdit(null); } else { goHome(); }
      return;
    }
    if (state.screen === 'guide' && state.guideId === id) { goHome(); return; }
    renderHome();
    toast('削除しました');
  } finally {
    busy(false);
  }
}

async function addTemplates() {
  if (editLockOn()) return editLockedToast();
  const ok = await ask('見本テンプレート「基本の型替え」を写真つきで追加します。今あるメモリーは残ります。', { ok: '追加する' });
  if (!ok) return;
  busy(true, '追加中…');
  try {
    const fresh = seedTemplates();
    state.manuals.push(...fresh);
    state.search = ''; const si3 = $('#searchInput'); if (si3) si3.value = '';
    saveNow();
    /* 見本写真の取り込みと図の用意が終わってから完了表示にする */
    await seedSampleManuals(true).catch(() => {});
    await attachSampleImages().catch(() => {});
    await attachSampleQualityImages().catch(() => {});
    saveNow();
    goHome();
    toast('見本テンプレートを追加しました');
  } finally {
    busy(false);
  }
}

async function deleteAll() {
  if (editLockOn()) return editLockedToast();
  const body = state.manuals.find((m) => isProtectedBasicManual(m)) || null;
  /* 本体の編集パスワードでは全削除を止めない（本体は残るため）。
   * 他のメモリーに編集パスワードがある時は従来通り中止する */
  if (state.manuals.some((m) => m.pw && m !== body)) return toast('編集パスワード付きのメモリーがあります。先に1つずつ消してください');
  const others = state.manuals.filter((m) => m !== body && !m.example);
  if (!others.length) return toast(body ? '消せるメモリーがありません。基本の型替えは残ります' : '消せるメモリーがありません');
  const ok = await ask(body
  ? '基本の型替え（編集内容・写真・変更履歴・確認記録・QR登録を含む）だけ残し、他のすべてのメモリーと写真をこの端末から削除します。元に戻せません。'
  : 'すべてのメモリーと写真をこの端末から削除し、基本の型替えを新しく作ります。元に戻せません。',
  { ok: 'すべて削除', danger: true, key: 'delete-all' });
  if (!ok) return;
  busy(true, '削除中…');
  try {
    /* 本体が参照する写真（変更履歴の中も含む）と見本写真だけ残し、
     * それ以外の写真は参照のないものも含めて消す */
    const keepIds = body ? manualPhotoIds(body, true): new Set();
    let allIds = [];
    try { allIds = await photoAllIds(); } catch (e) { allIds = []; }
    if (!allIds.length) {
      const seen = new Set();
      state.manuals.forEach((m) => manualPhotoIds(m, true).forEach((pid) => seen.add(pid)));
      allIds = Array.from(seen);
    }
    for (const pid of allIds) {
      if (keepIds.has(pid) || pid.startsWith('sample-photo-')) continue;
      await photoDel(pid).catch(() => {});
      bustUrl(pid);
    }
    await offlineClear().catch(() => {});
    /* QR登録簿・削除トークン・要約保存は本体分だけ残す。
     * 他のメモリーのQRを編集できる鍵は端末に残さない */
    const keptRegistry = body
    ? serverQrRegistry().filter((x) => x.manualId === body.id): [];
    const keptServerIds = new Set(keptRegistry.map((x) => x.id));
    try { localStorage.setItem('katagaeServerQrRegistry', JSON.stringify(keptRegistry)); } catch (e) { /* noop */}
    try {
      const tokens = serverDeleteTokens();
      const keptTokens = {};
      keptServerIds.forEach((sid) => { if (tokens[sid]) keptTokens[sid] = tokens[sid]; });
      localStorage.setItem('katagaePhotoDeleteTokens', JSON.stringify(keptTokens));
    } catch (e) { /* noop */}
    try {
      const cache = qrSummaryCacheAll();
      Object.keys(cache).forEach((sid) => { if (!keptServerIds.has(sid)) delete cache[sid]; });
      localStorage.setItem(QR_SUMMARY_CACHE_KEY, JSON.stringify(cache));
    } catch (e) { /* noop */}
    ['katagae.viewUnlock.v1', VIEW_SESSION_KEY, RESUME_KEY, QR_RESUME_KEY,
    'katagaeRequestEmail', 'katagae.changerName']
      .forEach((k) => { try { localStorage.removeItem(k); } catch (e) { /* noop */} });
    try { sessionStorage.removeItem(QR_SESSION_KEY); } catch (e) { /* noop */}
    try { sessionStorage.removeItem(RESUME_KEY); } catch (e) { /* noop */}
    state.qrSession = false;
    state.qrSessionStartedAt = 0;
    state.qrEdit = null;
    state.checkedNameDraft = null;
    /* 本体は編集内容・写真・履歴・確認記録・Rev・QR登録ごとそのまま残す。
     * 本体がない時だけ新しく作り、見本写真の実データ登録を待つ */
    state.manuals = body ? [body] : [];
    let createdBody = false;
    if (!body) {
      ensureDefaultManual();
      createdBody = true;
      await importSamplePhotos().catch(() => false);
    }
    seedExamples();
    state.search = '';
    $('#searchInput').value = '';
    saveNow();
    goHome();
    toast(createdBody
    ? 'すべて削除し、基本の型替えを新しく作りました'
    : '基本の型替えだけ残して、他のメモリーを削除しました');
  } finally {
    busy(false);
  }
}

/* =========================================================================
   QRコード（金型に貼る用）
   - メモリーの文字と、写真の小さい画像をURLの中に入れてQRにする
   - 読み取るとそのメモリーのガイドが開き、編集ロックONで編集できない
   - QRから開いたメモリーは端末に保存しない
   ========================================================================= */
/* QRの行き先は毎回、写真サーバーの別ページにする。
 * yhide917.github.io/hide/ 以下を直接QRにすると、成形クイズの
 * ホーム画面アプリ（/hide/ 全体が範囲）に取り込まれて、ブラウザの
 * 別ページではなくホーム画面のアプリで開いてしまうため。
 * 別ページの中身は同じアプリで、#以降（メモリーの文字・写真の番号と鍵）は
 * そのまま渡る。古い行き先のQRをホーム画面アプリで開いた時は、
 * bounceQrToSeparatePage が別ページへ送り直すので作り直しは要らない。 */
const QR_BASE = 'https://katagae-photos.pages.dev/view';
/* 写真置き場サーバー（Cloudflare Workers + KV）。
 * 写真は暗号化して置き、復号の鍵はQRの中だけに入れる。
 * サーバー側では中身を読めず、URLと鍵が両方ないと開けない。
 * 送り先はここに固定する。QRの中に書かれた別のサーバーへは、
 * パスワードの確認も依頼文も一切送らない（細工したQRで
 * パスワードを盗まれないため）。localStorageでの上書きは、
 * 自分のパソコンでのテスト（localhost）の時だけ効く。 */
const PHOTO_SERVER_DEFAULT = 'https://katagae-photos.pages.dev';
function photoServerBase() {
  try {
    const host = location.hostname;
    if (host === 'localhost' || host === '127.0.0.1') {
      const override = localStorage.getItem('katagaePhotoServer');
      if (override) return override.replace(/\/$/, '');
    }
  } catch (e) { /* noop */ }
  return PHOTO_SERVER_DEFAULT.replace(/\/$/, '');
}
/* QRに書かれた写真置き場のURLは、決まったサーバーの /p/<番号> の形だけ受け付ける。
 * それ以外は無効として、QRの中の文字だけを表示する */
function safePhotoServerUrl(url) {
  try {
    const u = new URL(String(url || ''));
    /* 本番は決まったサーバーだけ。ローカル確認時（localhostで
     * 写真置き場を差し替えた時）だけ、その差し替え先も受け付ける */
    const allowed = photoServerBase();
    if (u.origin !== allowed) return null;
    const hit = u.pathname.match(/^\/p\/([A-Za-z0-9_-]{8,64})$/);
    if (!hit) return null;
    return allowed + '/p/' + hit[1];
  } catch (e) { return null; }
}
/* サーバーへ伝えるメモリーごとの設定：編集依頼の送り先、編集パスワードの塩。
 * 閲覧できる時間は廃止したため、古いサーバーでも閉じない値だけ送る */
function serverMetaHeaders(m, includeEmail) {
  const h = { 'X-View-Minutes': '0' };
  h['X-View-Exempt'] = '1';
  try {
    const email = includeEmail === false ? '' : (localStorage.getItem('katagaeRequestEmail') || '').trim();
    if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) h['X-Request-Email'] = email;
  } catch (e) { /* noop */ }
  if (m && m.pw && m.pw.salt) h['X-Edit-Salt'] = m.pw.salt;
  /* 空のQR：最初の登録で編集パスワードを設定できる印 */
  if (m && m.emptyQr && !m.pw) h['X-Empty-Claim'] = '1';
  return h;
}
let qrCurrentUrl = '';
let qrCurrentTitle = '';
let qrCurrentCaption = '困ったらここ';
/* 通常QRの下の文字は金型・置き場とも「困ったらここ」に統一（空QRと同じ） */
function qrCaptionOf(m) { return '困ったらここ'; }
/* メニューのQR表記：1回QRを作ったメモリー（発行記録があり、同じ番号・鍵で
 * 作り直せる状態）は「QRコードを再発行」、初めて作るメモリーは
 * 「QRコードを作る」。判定は makeServerQrUrl の作り直し判定と同じ */
function qrMenuLabel(manualId) {
  const prev = manualId ? lastServerQrEntry(manualId) : null;
  return (prev && serverDeleteTokens()[prev.id]) ? 'QRコードを再発行' : 'QRコードを作る';
}
/* QRコードの上の名前：通常は上136px・下75px。長い名前は最大2行までとし、
 * 2行でも入るよう文字を小さくする（QRの大きさは変えない）。
 * 入力中のプレビューと保存するQR画像で、同じ改行・同じ文字の大きさを使う */
let qrTitleMeasure = null;
function qrTitleLayout(title) {
  const text = String(title || '').trim() || '金型メモリー';
  if (!qrTitleMeasure) qrTitleMeasure = document.createElement('canvas').getContext('2d');
  const widthAt = (value, fontSize) => {
    qrTitleMeasure.font = '800 ' + fontSize + 'px "Noto Sans JP", sans-serif';
    return qrTitleMeasure.measureText(value).width;
  };
  const MAX_W = 1100;
  const BASE_FONT = 124;
  const TWO_LINE_MAX_FONT = 104;
  const MIN_FONT = 12;
  const explicit = text.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  const fitFontSize = (lines, maxFontSize) => {
    for (let size = maxFontSize; size >= MIN_FONT; size -= 4) {
      if (lines.every((line) => widthAt(line, size) <= MAX_W)) return size;
    }
    return MIN_FONT;
  };
  /* 2行に分ける時は、行の長さがそろう分け方を選ぶ */
  const splitTwoLines = (value) => {
    const chars = Array.from(value);
    let best = null;
    for (let i = 1; i < chars.length; i++) {
      const left = chars.slice(0, i).join('').trim();
      const right = chars.slice(i).join('').trim();
      if (!left || !right) continue;
      const score = Math.max(widthAt(left, 56), widthAt(right, 56))
        + (/^[ーゃゅょっャュョッ、。，．）」』]/.test(right) ? 160 : 0);
      if (!best || score < best.score) best = { lines: [left, right], score };
    }
    return best ? best.lines : [value];
  };
  let lines;
  let fontSize;
  if (explicit.length === 2) {
    lines = explicit;
    fontSize = fitFontSize(lines, TWO_LINE_MAX_FONT);
  } else {
    /* 改行が3つ以上あっても、表示は最大2行に収める */
    const oneLine = explicit.join(' ');
    if (widthAt(oneLine, BASE_FONT) <= MAX_W) {
      lines = [oneLine];
      fontSize = BASE_FONT;
    } else if (widthAt(oneLine, 112) <= MAX_W) {
      lines = [oneLine];
      fontSize = fitFontSize(lines, BASE_FONT - 4);
    } else {
      lines = splitTwoLines(oneLine);
      fontSize = fitFontSize(lines, TWO_LINE_MAX_FONT);
    }
  }
  return { lines, fontSize, lineHeight: Math.round(fontSize * 1.12) };
}
function bytesToB64url(bytes) {
  /* 1バイトずつ足すと写真数枚で目に見えて遅くなるため、まとめて変換する */
  let bin = '';
  const CH = 0x8000;
  for (let i = 0; i < bytes.length; i += CH) {
    bin += String.fromCharCode.apply(null, bytes.subarray(i, i + CH));
  }
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function b64Pad(b64) { return b64 + '='.repeat((4 - (b64.length % 4)) % 4); }
function b64urlToBytes(s) {
  const b64 = s.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (s.length % 4)) % 4);
  const bin = atob(b64);
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}
async function deflateBytes(bytes) {
  if (typeof CompressionStream === 'undefined') return null;
  try {
    const stream = new Blob([bytes]).stream().pipeThrough(new CompressionStream('deflate-raw'));
    return new Uint8Array(await new Response(stream).arrayBuffer());
  } catch (e) { return null; }
}
async function inflateBytes(bytes) {
  if (typeof DecompressionStream === 'undefined') return null;
  try {
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
    return new Uint8Array(await new Response(stream).arrayBuffer());
  } catch (e) { return null; }
}


/* 読める文字のまま入れるQR：
 * URLの後ろ（#から先）にメモリーの文字をそのまま入れる。
 * アプリがなくなっても、QRを読み取った画面で文字だけは読める。
 * 写真は小さい画像のデータとして文字の後ろに入れる。
 * 文字は一生残すため、圧縮形式には切り替えない。
 * 1つのQRに入るのは最大2953バイトまでなので、入りきらない時は
 * 写真を小さくする・外す。それでも文字だけで入らない時はQRを作らない。 */
function qrByteLength(text) {
  return new TextEncoder().encode(String(text || '')).length;
}
function qrPlainEscape(text) {
  /* 読み取り側（カメラ・ギャラリー・ブラウザ）で途中で切れたり
   * 形が変わったりしやすい記号も逃がす。読む時は元に戻る。
   * 欄の中の改行は見出し行と混ざらないよう「␤」にする
   * （%0Aにすると読み取り時に本当の改行になり、2行目が別項目になる） */
  return String(text || '')
    .replace(/␤/g, '␤␤')
    .replace(/%/g, '%25').replace(/ /g, '%20').replace(/\r\n|\r|\n/g, '␤')
    .replace(/#/g, '%23').replace(/"/g, '%22').replace(/</g, '%3C').replace(/>/g, '%3E')
    .replace(/\\/g, '%5C').replace(/\^/g, '%5E').replace(/`/g, '%60')
    .replace(/\{/g, '%7B').replace(/\|/g, '%7C').replace(/\}/g, '%7D');
}

function qrPlainUnescapeLine(line) {
  return String(line || '')
    .replace(/␤␤/g, '\u0003').replace(/␤/g, '\n').replace(/\u0003/g, '␤');
}

/* iPhone等（canvasでWebPが作れない端末）でも写真5枚入れるための工夫：
 * JPEGはどんなに小さくしても、表（量子化・ハフマン）などのヘッダが約600バイトある。
 * その表は標準の表なので、QRには画像データ本体（SOSから先）だけを入れ、
 * 読み取る時に標準の表を付け直して元のJPEGに戻す。
 * 端末のJPEGが標準の表を使っていない場合は、削らずにそのまま入れる（壊れない）。 */
const JPEG_DHT_HEX = [
  '0000010501010101010100000000000000000102030405060708090a0b',
  '100002010303020403050504040000017d01020300041105122131410613516107227114328191a1082342b1c11552d1f02433627282090a161718191a25262728292a3435363738393a434445464748494a535455565758595a636465666768696a737475767778797a838485868788898a92939495969798999aa2a3a4a5a6a7a8a9aab2b3b4b5b6b7b8b9bac2c3c4c5c6c7c8c9cad2d3d4d5d6d7d8d9dae1e2e3e4e5e6e7e8e9eaf1f2f3f4f5f6f7f8f9fa',
  '0100030101010101010101010000000000000102030405060708090a0b',
  '1100020102040403040705040400010277000102031104052131061241510761711322328108144291a1b1c109233352f0156272d10a162434e125f11718191a262728292a35363738393a434445464748494a535455565758595a636465666768696a737475767778797a82838485868788898a92939495969798999aa2a3a4a5a6a7a8a9aab2b3b4b5b6b7b8b9bac2c3c4c5c6c7c8c9cad2d3d4d5d6d7d8d9dae2e3e4e5e6e7e8e9eaf2f3f4f5f6f7f8f9fa'
];
/* 小さい低画質写真用に調整したハフマン表（実写真の出現頻度から作成）。
 * 標準の表より約1割小さくなる。表自体はアプリ側にあるのでQRには入れない。
 * 新形式J3の写真だけがこの表を使う。旧形式J2は標準の表のまま読める。 */
const JPEG_DHT_TUNED_HEX = [
  '0001010101010100000600000000000000000102030405060708090a0b',
  '100002020004030603050504020401017800010211031221314151610413227181913252a114334262f02372b1c1d1345392e143820544a2f16354060708090a15161718191a2425262728292a35363738393a45464748494a55565758595a6465666768696a737475767778797a838485868788898a939495969798999aa3a4a5a6a7a8a9aab2b3b4b5b6b7b8b9bac2c3c4c5c6c7c8c9cad2d3d4d5d6d7d8d9dae2e3e4e5e6e7e8e9eaf2f3f4f5f6f7f8f9fa',
  '010101010100000602000000000000000000010203060708090a0b0405',
  '1101010100000205040400006e2200000000110112214151617181023191f022a1b1c1434445464748494a52535455565758595a62636465666768696a72737475767778797a82838485868788898a92939495969798999aa2a3a4a5a6a7a8a9aab2b3b4b5b6b7b8b9bac2c3c4c5c6c7c8c9cad1d2d3d4d5d6d7d8d9dae1e2e3e4e5e6e7e8e9eaf1f2f3f4f5f6f7f8f9fa030405060708090a131415161718191a232425262728292a32333435363738393a42'
];
const JPEG_DQT_BASE_HEX = [
  '100b0c0e0c0a100e0d0e1211101318281a181616183123251d283a333d3c3933383740485c4e404457453738506d51575f626768673e4d71797064785c656763',
  '1112121815182f1a1a2f634238426363636363636363636363636363636363636363636363636363636363636363636363636363636363636363636363636363'
];
function hexToBytes(hex) {
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(hex.substr(i * 2, 2), 16);
  return out;
}
function bytesToHex(bytes) {
  return Array.from(bytes).map((b) => b.toString(16).padStart(2, '0')).join('');
}
function jpegScaledDqt(baseHex, quality) {
  const base = hexToBytes(baseHex);
  const q = Math.max(1, Math.min(100, quality));
  const scale = q < 50 ? Math.floor(5000 / q) : 200 - q * 2;
  return base.map((v) => Math.max(1, Math.min(255, Math.floor((v * scale + 50) / 100))));
}
/* t2: 低画質でも機械の輪郭が残るよう調整した量子化表。
 * 標準表をそのまま粗くすると低周波まで潰れてモザイク状になるため、
 * 低周波（輪郭の骨格）を守り、高周波と色を強めに捨てる */
function jpegQuantTable(id, quality, tuned, chromaX) {
  const q = Math.max(1, Math.min(100, Math.round(quality)));
  if (tuned === 2) {
    const base = hexToBytes(JPEG_DQT_BASE_HEX[id]);
    const factor = q < 50 ? Math.pow(50 / q, 0.8) : (200 - q * 2) / 100;
    return base.map((v, i) => {
      const raster = JPEG_ZIGZAG[i];
      const d = (raster % 8) + Math.floor(raster / 8);
      const shape = d <= 2 ? 0.6 : d <= 5 ? 1.0 : 1.6;
      const mult = id === 1 ? 1.0 : 1;
      return Math.max(1, Math.min(255, Math.round((10 + v * 0.6) * factor * shape * mult)));
    });
  }
  let table = jpegScaledDqt(JPEG_DQT_BASE_HEX[id], q);
  if (id === 1 && chromaX && chromaX !== 1) {
    table = table.map((v) => Math.max(1, Math.min(255, Math.round(v * chromaX))));
  }
  return table;
}
/* JPEGのヘッダを削る。標準の表と一致した時だけ削り、それ以外はnull（削らない） */
function jpegStripHeader(bytes) {
  try {
    if (!bytes || bytes.length < 100 || bytes[0] !== 0xFF || bytes[1] !== 0xD8) return null;
    const dqt = {};
    const dht = [];
    let sof = null;
    let sosAt = -1;
    let i = 2;
    while (i + 3 < bytes.length) {
      if (bytes[i] !== 0xFF) return null;
      const marker = bytes[i + 1];
      if (marker === 0xDA) { sosAt = i; break; }
      const len = (bytes[i + 2] << 8) + bytes[i + 3];
      if (len < 2 || i + 2 + len > bytes.length) return null;
      const data = bytes.slice(i + 4, i + 2 + len);
      if (marker === 0xDB) {
        let p = 0;
        while (p + 65 <= data.length) {
          if (data[p] > 1) return null;
          dqt[data[p]] = data.slice(p + 1, p + 65);
          p += 65;
        }
        if (p !== data.length) return null;
      } else if (marker === 0xC4) {
        let p = 0;
        while (p < data.length) {
          const counts = data.slice(p + 1, p + 17);
          const n = counts.reduce((a, b) => a + b, 0);
          if (p + 17 + n > data.length) return null;
          dht.push(bytesToHex(data.slice(p, p + 17 + n)));
          p += 17 + n;
        }
      } else if (marker === 0xC0) {
        sof = data;
      } else if (marker !== 0xE0 && marker !== 0xE1 && marker !== 0xDD) {
        return null;
      }
      i += 2 + len;
    }
    if (sosAt < 0 || !sof || sof.length !== 15 || sof[0] !== 8 || sof[5] !== 3) return null;
    const h = (sof[1] << 8) + sof[2];
    const w = (sof[3] << 8) + sof[4];
    if (!w || !h || w > 999 || h > 999) return null;
    const comps = [0, 1, 2].map((k) => [sof[6 + k * 3], sof[7 + k * 3], sof[8 + k * 3]]);
    if (comps[0][0] !== 1 || comps[1][0] !== 2 || comps[2][0] !== 3) return null;
    if (comps[0][2] !== 0 || comps[1][2] !== 1 || comps[2][2] !== 1) return null;
    const stdDht = JPEG_DHT_HEX.slice().sort().join(',');
    if (dht.slice().sort().join(',') !== stdDht) return null;
    if (!dqt[0] || !dqt[1]) return null;
    let quality = 0;
    for (let q = 1; q <= 100; q++) {
      if (bytesToHex(jpegScaledDqt(JPEG_DQT_BASE_HEX[0], q)) === bytesToHex(dqt[0]) &&
          bytesToHex(jpegScaledDqt(JPEG_DQT_BASE_HEX[1], q)) === bytesToHex(dqt[1])) { quality = q; break; }
    }
    if (!quality) return null;
    const sampling = comps.map((c) => c[1].toString(16).padStart(2, '0')).join('');
    return { meta: `${w}x${h}q${quality}s${sampling}`, scan: bytes.slice(sosAt) };
  } catch (e) { return null; }
}
/* 削ったJPEGに標準の表を付け直して、元のJPEGに戻す */
function jpegRestoreHeader(meta, scan) {
  try {
    const hit = /^(\d+)x(\d+)q(\d+)s([0-9a-f]{6})(t[12])?(c(\d+))?$/.exec(String(meta || ''));
    if (!hit || !scan || scan.length < 10 || scan[0] !== 0xFF || scan[1] !== 0xDA) return null;
    const w = Number(hit[1]);
    const h = Number(hit[2]);
    const q = Number(hit[3]);
    const sampling = hexToBytes(hit[4]);
    const seg = (marker, data) => {
      const out = new Uint8Array(4 + data.length);
      out[0] = 0xFF; out[1] = marker;
      out[2] = (data.length + 2) >> 8; out[3] = (data.length + 2) & 255;
      out.set(data, 4);
      return out;
    };
    const parts = [new Uint8Array([0xFF, 0xD8])];
    parts.push(seg(0xE0, hexToBytes('4a46494600010100000100010000')));
    const chromaX = hit[7] ? Number(hit[7]) / 10 : 1;
    const tuned = hit[5] === 't2' ? 2 : hit[5] ? 1 : 0;
    [0, 1].forEach((id) => {
      const table = jpegQuantTable(id, q, tuned, chromaX);
      const data = new Uint8Array(65);
      data[0] = id;
      data.set(table, 1);
      parts.push(seg(0xDB, data));
    });
    parts.push(seg(0xC0, new Uint8Array([8, h >> 8, h & 255, w >> 8, w & 255, 3,
      1, sampling[0], 0, 2, sampling[1], 1, 3, sampling[2], 1])));
    (hit[5] ? JPEG_DHT_TUNED_HEX : JPEG_DHT_HEX).forEach((hex) => parts.push(seg(0xC4, hexToBytes(hex))));
    parts.push(scan);
    const total = parts.reduce((a, p) => a + p.length, 0);
    const out = new Uint8Array(total);
    let at = 0;
    parts.forEach((p) => { out.set(p, at); at += p.length; });
    return out;
  } catch (e) { return null; }
}

/* 写真データの文字化：QRの英数字モードで表せる43文字だけを使う。
 * base64をバイトモードで入れるより約2割小さくなる。
 * 空白と%はURLで化けるので使わない。 */
const QR_PHOTO_ALPHABET = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ$*+-./:';
function bytesToQrPhotoText(bytes) {
  let out = '';
  for (let i = 0; i < bytes.length; i += 2) {
    if (i + 1 < bytes.length) {
      let v = (bytes[i] << 8) | bytes[i + 1];
      const c2 = QR_PHOTO_ALPHABET[v % 43]; v = Math.floor(v / 43);
      const c1 = QR_PHOTO_ALPHABET[v % 43]; v = Math.floor(v / 43);
      out += QR_PHOTO_ALPHABET[v] + c1 + c2;
    } else {
      const v = bytes[i];
      out += QR_PHOTO_ALPHABET[Math.floor(v / 43)] + QR_PHOTO_ALPHABET[v % 43];
    }
  }
  return out;
}
function qrPhotoTextToBytes(text, length) {
  const out = new Uint8Array(length);
  let pos = 0;
  for (let i = 0; i < text.length && pos < length; i += 3) {
    const chunk = text.slice(i, i + 3);
    const vals = Array.from(chunk).map((ch) => QR_PHOTO_ALPHABET.indexOf(ch));
    if (vals.some((v) => v < 0)) return null;
    if (chunk.length === 3) {
      const v = vals[0] * 1849 + vals[1] * 43 + vals[2];
      if (v > 65535) return null;
      out[pos++] = v >> 8;
      if (pos < length) out[pos++] = v & 255;
    } else if (chunk.length === 2) {
      const v = vals[0] * 43 + vals[1];
      if (v > 255) return null;
      out[pos++] = v;
    } else return null;
  }
  return pos === length ? out : null;
}

/* 自前のJPEG化（標準の表・4:2:0）。
 * ブラウザのJPEGは表が標準と違うことがあり、その場合はヘッダを削れず
 * 写真1枚でQRがいっぱいになる（実機で写真が1枚しか入らなかった原因）。
 * 自分で作れば、どの端末でもヘッダなしの小さい写真データにできる。 */
const JPEG_ZIGZAG = [0,1,8,16,9,2,3,10,17,24,32,25,18,11,4,5,12,19,26,33,40,48,41,34,27,20,13,6,7,14,21,28,35,42,49,56,57,50,43,36,29,22,15,23,30,37,44,51,58,59,52,45,38,31,39,46,53,60,61,54,47,55,62,63];
let jpegHuffTables = null;
let jpegHuffTunedTables = null;
function jpegHuffmanCodes(tuned) {
  if (tuned && jpegHuffTunedTables) return jpegHuffTunedTables;
  if (!tuned && jpegHuffTables) return jpegHuffTables;
  const tables = (tuned ? JPEG_DHT_TUNED_HEX : JPEG_DHT_HEX).map((hex) => {
    const bytes = hexToBytes(hex);
    const counts = bytes.slice(1, 17);
    const symbols = bytes.slice(17);
    const codes = new Map();
    let code = 0;
    let at = 0;
    for (let len = 1; len <= 16; len++) {
      for (let i = 0; i < counts[len - 1]; i++) {
        codes.set(symbols[at++], { code, len });
        code++;
      }
      code <<= 1;
    }
    return codes;
  });
  if (tuned) jpegHuffTunedTables = tables; else jpegHuffTables = tables;
  return tables;
}
/* tuned: 小さい低画質写真用に調整したハフマン表＋色を強めに圧縮する新形式。
 * 色の細部より輪郭（明るさ）に容量を回す方が、何が写っているか分かりやすい。 */
function jpegEncodeScan(imageData, quality, tuned) {
  const w = imageData.width;
  const h = imageData.height;
  const data = imageData.data;
  const q = Math.max(1, Math.min(100, Math.round(quality)));
  const quant = [0, 1].map((id) => {
    const zig = jpegQuantTable(id, q, tuned === true ? 1 : tuned, tuned ? 0.6 : 1);
    const raster = new Uint8Array(64);
    JPEG_ZIGZAG.forEach((pos, i) => { raster[pos] = zig[i]; });
    return raster;
  });
  const huff = jpegHuffmanCodes(tuned);
  const cos = [];
  for (let u = 0; u < 8; u++) {
    cos.push([]);
    for (let x = 0; x < 8; x++) cos[u].push(Math.cos(((2 * x + 1) * u * Math.PI) / 16));
  }
  const sample = (x, y, comp) => {
    const cx = Math.min(w - 1, Math.max(0, x));
    const cy = Math.min(h - 1, Math.max(0, y));
    const at = (cy * w + cx) * 4;
    const r = data[at], g = data[at + 1], b = data[at + 2];
    if (comp === 0) return 0.299 * r + 0.587 * g + 0.114 * b;
    if (comp === 1) return -0.16873589 * r - 0.33126411 * g + 0.5 * b + 128;
    return 0.5 * r - 0.41868759 * g - 0.08131241 * b + 128;
  };
  const blockCoeffs = (bx, by, comp, step) => {
    const vals = new Float64Array(64);
    for (let y = 0; y < 8; y++) {
      for (let x = 0; x < 8; x++) {
        /* t2では色を2x2平均して取る。1点だけ拾うと色モザイクが強く出る */
        vals[y * 8 + x] = (tuned === 2 && comp > 0 && step === 2)
          ? (sample(bx + x * 2, by + y * 2, comp) + sample(bx + x * 2 + 1, by + y * 2, comp)
            + sample(bx + x * 2, by + y * 2 + 1, comp) + sample(bx + x * 2 + 1, by + y * 2 + 1, comp)) / 4 - 128
          : sample(bx + x * step, by + y * step, comp) - 128;
      }
    }
    const tmp = new Float64Array(64);
    for (let y = 0; y < 8; y++) {
      for (let u = 0; u < 8; u++) {
        let sum = 0;
        for (let x = 0; x < 8; x++) sum += vals[y * 8 + x] * cos[u][x];
        tmp[y * 8 + u] = sum * (u === 0 ? Math.SQRT1_2 : 1) * 0.5;
      }
    }
    const out = new Int32Array(64);
    const table = quant[comp === 0 ? 0 : 1];
    for (let v = 0; v < 8; v++) {
      for (let u = 0; u < 8; u++) {
        let sum = 0;
        for (let y = 0; y < 8; y++) sum += tmp[y * 8 + u] * cos[v][y];
        const coeff = sum * (v === 0 ? Math.SQRT1_2 : 1) * 0.5;
        out[v * 8 + u] = Math.round(coeff / table[v * 8 + u]);
      }
    }
    return out;
  };
  const bytes = [0xFF, 0xDA, 0x00, 0x0C, 0x03, 0x01, 0x00, 0x02, 0x11, 0x03, 0x11, 0x00, 0x3F, 0x00];
  let bitBuf = 0;
  let bitLen = 0;
  const pushBits = (code, len) => {
    bitBuf = (bitBuf << len) | code;
    bitLen += len;
    while (bitLen >= 8) {
      const byte = (bitBuf >> (bitLen - 8)) & 255;
      bytes.push(byte);
      if (byte === 0xFF) bytes.push(0x00);
      bitLen -= 8;
      bitBuf &= (1 << bitLen) - 1;
    }
  };
  const category = (v) => {
    let n = Math.abs(v);
    let c = 0;
    while (n) { c++; n >>= 1; }
    return c;
  };
  const encodeBlock = (coeffs, comp, dcPred) => {
    const dcTable = huff[comp === 0 ? 0 : 2];
    const acTable = huff[comp === 0 ? 1 : 3];
    const diff = coeffs[0] - dcPred;
    const cat = category(diff);
    const dcCode = dcTable.get(cat);
    pushBits(dcCode.code, dcCode.len);
    if (cat) pushBits(diff > 0 ? diff : diff + (1 << cat) - 1, cat);
    let run = 0;
    for (let i = 1; i < 64; i++) {
      const v = coeffs[JPEG_ZIGZAG[i]];
      if (!v) { run++; continue; }
      while (run > 15) {
        const zrl = acTable.get(0xF0);
        pushBits(zrl.code, zrl.len);
        run -= 16;
      }
      const catAc = category(v);
      const acCode = acTable.get((run << 4) | catAc);
      pushBits(acCode.code, acCode.len);
      pushBits(v > 0 ? v : v + (1 << catAc) - 1, catAc);
      run = 0;
    }
    if (run) {
      const eob = acTable.get(0x00);
      pushBits(eob.code, eob.len);
    }
    return coeffs[0];
  };
  let dcY = 0, dcCb = 0, dcCr = 0;
  for (let my = 0; my < h; my += 16) {
    for (let mx = 0; mx < w; mx += 16) {
      dcY = encodeBlock(blockCoeffs(mx, my, 0, 1), 0, dcY);
      dcY = encodeBlock(blockCoeffs(mx + 8, my, 0, 1), 0, dcY);
      dcY = encodeBlock(blockCoeffs(mx, my + 8, 0, 1), 0, dcY);
      dcY = encodeBlock(blockCoeffs(mx + 8, my + 8, 0, 1), 0, dcY);
      dcCb = encodeBlock(blockCoeffs(mx, my, 1, 2), 1, dcCb);
      dcCr = encodeBlock(blockCoeffs(mx, my, 2, 2), 2, dcCr);
    }
  }
  if (bitLen) {
    const byte = ((bitBuf << (8 - bitLen)) | ((1 << (8 - bitLen)) - 1)) & 255;
    bytes.push(byte);
    if (byte === 0xFF) bytes.push(0x00);
  }
  bytes.push(0xFF, 0xD9);
  return { meta: `${w}x${h}q${q}s221111` + (tuned === 2 ? 't2c10' : tuned ? 't1c6' : ''), scan: new Uint8Array(bytes) };
}

function plainQrUrlOf(m, photoData, opts) {
  const photoOnly = !!(opts && opts.photoOnly);
  const serverLine = (opts && opts.serverLine) || '';
  /* 新形式（v230）：番号と鍵と版はパスの英数字部分に入れる。
   * 「画像から」QRを読み取る経路では #以降がブラウザに届かないことが
   * 実機で確定したため、オンライン表示に必要な番号と鍵を # に依存させない。
   * #以降には今まで通り読める要約文字を残す（オフライン・アプリ消滅時用）。
   * 鍵はパスに入るため読み取り時にサーバーへ送られるが、サーバーには
   * 保存しない。別ページは Referrer-Policy: no-referrer で、鍵入りの
   * アドレスが外部（github.io・フォント等）へ漏れないようにしている */
  const serverRef = (opts && opts.serverRef) || null;
  const lines = ['型替えメモリー'];
  /* 置き場モードの印。オフラインでQR内の文字だけでも置き場の形で表示できる */
  if (m.toolsOnly) lines.push('置き場');
  /* 基本の型替え・見本の印。QRで開いても機械選択と差し込みポイントが
   * 消えず、下に基本カードが重複しないようにする */
  if (m.basicDefault) lines.push('基本');
  if (m.sample) lines.push('見本');
  const add = (label, value) => {
    const v = String(value || '').trim();
    if (v) lines.push(label + ':' + qrPlainEscape(v));
  };
  add('製品', m.title);
  if (!photoOnly) {
    add('条件', m.moldingCondition);
    add('取出し', m.takeoutCondition);
  }
  /* 仕様の行は1000文字カウントと共通（qrSpecLines）。置き場には入れない */
  qrSpecLines(m).forEach((x) => lines.push(x.label + ':' + qrPlainEscape(x.value)));
  (m.steps || []).forEach((st, si) => {
    /* 写真だけQRでは、メモリーの文字は入れず製品名とポイント名だけ残す。
     * その分を全部写真の画質に回す */
    const memoLines = stepMemoLines(st);
    if (photoOnly) {
      if (memoLines.length) lines.push((si + 1) + ':' + qrPlainEscape(memoLines[0].text));
      return;
    }
    /* 「注意点・その他」の文章をそのまま入れる。1行目はポイント行、
     * 2行目以降は「・」を付けて、読み取り時に同じ文章へ戻す。
     * ポイント名が空で注意点だけの時は、注意点をポイント名にせず
     * 「・」の行として残す（要約で注意点だけ残した場合など） */
    const hasHead = memoLines.length && memoLines[0].head;
    const headMarks = hasHead
      ? [memoLines[0].red ? '赤字' : '', memoLines[0].bold ? '太字' : ''].filter(Boolean).join('・')
      : '';
    lines.push((si + 1) + ':' + (headMarks ? '(' + headMarks + ')' : '')
      + qrPlainEscape(hasHead ? memoLines[0].text : ''));
    (hasHead ? memoLines.slice(1) : memoLines).forEach((x) => {
      const marks = [x.red ? '赤字' : '', x.bold ? '太字' : ''].filter(Boolean).join('・');
      const body = (marks ? '(' + marks + ')' : '') + qrPlainEscape(x.text);
      lines.push('・' + body);
    });
  });
  /* 過去の失敗例もQRの中の文字に残す。1行目は「失敗:」、2行目以降は「失敗・」。
   * サーバーが消えても読める大事な文字として扱う */
  if (!photoOnly) {
    String(m.failures || '').split('\n').map((line) => line.trim()).filter(Boolean)
      .forEach((line, li) => lines.push((li === 0 ? '失敗:' : '失敗・') + qrPlainEscape(line)));
  }
  /* 写真置き場サーバーの番号と鍵（serverLineは行全体）。
   * 4cmに収めるため、既定の置き場では住所を省いて「写真:番号#鍵」だけにする。
   * 文字は読める形のまま残り、写真はネットからダウンロードして復号する。
   * サーバーが消えたら写真は見えなくなるが、文字だけは残る */
  /* 版をQRの中に入れる。編集で版が上がった後、古いQRを読み取ると
   * サーバー側の版と比べて「古いQRコードです」と警告できる。
   * 作り直したQRには新しい版が入るので警告は出ない */
  if (serverLine) lines.push('版:' + Math.max(1, parseInt(m.rev, 10) || 1));
  if (serverLine) lines.push(serverLine);
  /* 新形式では版・番号・鍵はパス側にあるので、#側の文字には入れない */
  if (photoData) {
    photoData.forEach((list, si) => (list || []).forEach((ph) => {
      if (!ph) return;
      /* 写真の行は短くする（その分を写真の画質に回す）。
       * 旧形式（写真:ポイント1:JPEG2:…）も読み取り側で受け付ける */
      if (ph[0] === 3) {
        /* J4は定数のサンプリング等を省いた短い形。その分を写真に回す */
        const meta = String(ph[1] || '').toUpperCase().replace(/S221111(T2)?C\d+$/, (m0, t2) => t2 || '');
        lines.push('写真:' + (si + 1) + ':J4:' + meta + ':' + ph[2].length + ':' + bytesToQrPhotoText(ph[2]));
      } else if (ph[0] === 2) {
        const meta = String(ph[1] || '').toUpperCase().replace(/S221111$/, '');
        lines.push('写真:' + (si + 1) + ':J2:' + meta + ':' + ph[2].length + ':' + bytesToQrPhotoText(ph[2]));
      } else if (ph[0] === 1) {
        lines.push('写真:' + (si + 1) + ':J1:' + ph[1].length + ':' + bytesToQrPhotoText(ph[1]));
      } else {
        lines.push('写真:' + (si + 1) + ':W2:' + ph[1].length + ':' + bytesToQrPhotoText(ph[1]));
      }
    }));
  }
  if (serverRef) {
    const rev = Math.max(1, parseInt(m.rev, 10) || 1);
    return QR_BASE + '/' + serverRef.id + '.' + serverRef.key + '.' + rev +
      '#' + lines.join('%0A');
  }
  return QR_BASE + '#' + lines.join('%0A');
}
/* 新形式QRのパス（/view/<番号>.<鍵>.<版>）から番号と鍵を取り出す。
 * ?i=<番号>&k=<鍵>&r=<版> の形も受け取る（読み取り経路の違いに備える）。
 * 番号と鍵は英数字だけなので、画像からの読み取りでも落ちにくい */
function serverQrRefFromLocation() {
  try {
    const hit = /^\/(?:view|dougu)\/([A-Za-z0-9_-]{16,64})\.([A-Za-z0-9_-]{16,64})(?:\.(\d+))?\/?$/
      .exec(location.pathname || '');
    if (hit) return { id: hit[1], key: hit[2], rev: hit[3] ? parseInt(hit[3], 10) : null };
    const q = new URLSearchParams(location.search || '');
    const id = q.get('i') || '';
    const key = q.get('k') || '';
    if (/^[A-Za-z0-9_-]{16,64}$/.test(id) && /^[A-Za-z0-9_-]{16,64}$/.test(key)) {
      const r = parseInt(q.get('r') || '', 10);
      return { id, key, rev: r > 0 ? r : null };
    }
  } catch (e) { /* noop */ }
  return null;
}
function manualFromPlainQrText(text) {
  const lines = normalizePlainQrText(text).split('\n')
    .map((line) => (/^写真:/.test(line) ? line : qrPlainUnescapeLine(line)));
  if (!lines.length || lines[0].trim() !== '型替えメモリー') return null;
  const data = { title: '', moldingCondition: '', takeoutCondition: '', safety: '', failures: '', toolsOnly: false,
    basicDefault: false, sample: false, steps: [] };
  const specs = { clamp: null, clampWidth: null, core: false, hot: false, valve: false,
    moldTempMode: 'both', moldTempBoth: null, moldTempFixed: null, moldTempMoving: null,
    moldTempKind: null, drying: null, dryingTemp: null };
  let hasSpecs = false;
  let step = null;
  let lastOther = null;
  let lastField = null; /* 製品・条件・取出しの2行目以降を捨てないため */
  let photoServer = null;
  let qrRev = null;
  const ensureStep = (n) => {
    while (data.steps.length < n) data.steps.push({ title: '', descItems: [], other: '', photos: [] });
    return data.steps[n - 1];
  };
  lines.slice(1).forEach((line) => {
    let hit;
    if (line.trim() === '置き場' && !step && !data.steps.length) { data.toolsOnly = true; lastOther = null; lastField = null; }
    else if (line.trim() === '基本' && !step && !data.steps.length) { data.basicDefault = true; lastOther = null; lastField = null; }
    else if (line.trim() === '見本' && !step && !data.steps.length) { data.sample = true; lastOther = null; lastField = null; }
    else if ((hit = /^(?:製品名|製品):([\s\S]*)$/.exec(line))) { data.title = hit[1]; lastOther = null; lastField = 'title'; }
    else if ((hit = /^(?:成形条件|条件):([\s\S]*)$/.exec(line))) { data.moldingCondition = hit[1]; lastOther = null; lastField = 'moldingCondition'; }
    else if ((hit = /^(?:取り出し機|取出し):([\s\S]*)$/.exec(line))) { data.takeoutCondition = hit[1]; lastOther = null; lastField = 'takeoutCondition'; }
    else if ((hit = /^(?:事前安全確認|安全):([\s\S]*)$/.exec(line))) { data.safety = hit[1]; lastOther = null; lastField = null; }
    else if ((hit = /^安全・([\s\S]*)$/.exec(line))) { data.safety += (data.safety ? '\n' : '') + hit[1]; lastOther = null; lastField = null; }
    else if ((hit = /^クランプ:([\s\S]*)$/.exec(line))) { lastField = null;
      hasSpecs = true;
      specs.clamp = hit[1].indexOf('オート') >= 0 && hit[1].indexOf('手締め') >= 0 ? 'both' : hit[1].indexOf('オート') >= 0 ? 'auto' : 'hand';
      const w = /(\d+(?:\.\d+)?)mm/.exec(hit[1]);
      specs.clampWidth = w ? Number(w[1]) : null;
      lastOther = null;
    }
    else if ((hit = /^仕様:([\s\S]*)$/.exec(line))) {
      hasSpecs = true;
      /* 新形式は項目名なしで「中子の値/ホットランナーの値/バルブゲートの値」
       * （ない項目は空欄）。項目名入りの古いQRも今まで通り読む */
      const specFields = hit[1].split('/');
      const newSpecForm = specFields.length > 1
        || /^(?:\d+(?:\.\d+)?セット|あり)$/.test(hit[1].trim());
      specs.core = hit[1].indexOf('中子') >= 0 || (newSpecForm && !!specFields[0]);
      specs.hot = hit[1].indexOf('ホットランナー') >= 0 || (newSpecForm && !!specFields[1]);
      specs.valve = hit[1].indexOf('バルブゲート') >= 0 || (newSpecForm && !!specFields[2]);
      if (hit[1].indexOf('秒数省略') >= 0) specs.valveOmitted = true;
      if (hit[1].indexOf('温度省略') >= 0) specs.hotOmitted = true;
      const cc = /(?:中子\s*)?(\d+(?:\.\d+)?)(?:セット|つ)/.exec(hit[1]);
      if (cc && specs.core) specs.coreCount = specLimitVal('core', cc[1]);
      const vc = /(?:バルブゲート\s*)?(\d+(?:\.\d+)?)(?:ヶ所|つ)/.exec(hit[1]);
      if (vc) specs.valveCount = Number(vc[1]);
      /* 番号ごとの形（例：1番 開2秒 閉2.5秒・2番 閉2秒・3番 開1秒）。
       * 開だけ・閉だけの番号も読む。「秒」が必須なので、ホットランナーの
       * 「1番 205℃」とは干渉しない */
      let vm;
      const vre = /(\d+)番\s*(?:開\s*(\d+(?:\.\d+)?)秒(?:\s*閉\s*(\d+(?:\.\d+)?)秒)?|閉\s*(\d+(?:\.\d+)?)秒)/g;
      const vItems = [];
      let vMax = 0;
      while ((vm = vre.exec(hit[1]))) {
        const idx = Number(vm[1]) - 1;
        if (idx >= 0 && idx < 10) {
          vItems[idx] = {
            open: vm[2] ? specLimitVal('valve', vm[2]) : null,
            close: vm[3] ? specLimitVal('valve', vm[3]) : (vm[4] ? specLimitVal('valve', vm[4]) : null)
          };
          vMax = Math.max(vMax, idx + 1);
        }
      }
      if (vMax) {
        specs.valveItems = Array.from({ length: 10 }, (_, i) => vItems[i] || { open: null, close: null });
        specs.valveShow = Math.min(10, Math.max(specs.valveCount || 0, vMax, 1));
        specs.valveOpenSec = specs.valveItems[0].open;
        specs.valveCloseSec = specs.valveItems[0].close;
      } else {
        const vo = /開\s*(\d+(?:\.\d+)?)秒/.exec(hit[1]);
        if (vo) specs.valveOpenSec = specLimitVal('valve', vo[1]);
        const vcl = /閉じ?\s*(\d+(?:\.\d+)?)秒/.exec(hit[1]);
        if (vcl) specs.valveCloseSec = specLimitVal('valve', vcl[1]);
      }
      specs.hotTemps = Array.from({ length: 10 }, () => null);
      let hm;
      const hre = /(\d+)番\s*(\d+(?:\.\d+)?)℃/g;
      while ((hm = hre.exec(hit[1]))) {
        const idx = Number(hm[1]) - 1;
        if (idx >= 0 && idx < 10) specs.hotTemps[idx] = specLimitVal('hot', hm[2]);
      }
      lastOther = null;
    }
    else if ((hit = /^乾燥:([\s\S]*)$/.exec(line))) {
      hasSpecs = true;
      if (hit[1].indexOf('なし') >= 0) { specs.drying = 'no'; specs.dryingTemp = null; }
      else if (hit[1].indexOf('あり') >= 0) {
        specs.drying = 'yes';
        const dt = /(\d+(?:\.\d+)?)\s*℃/.exec(hit[1]);
        specs.dryingTemp = dt ? dryingTempVal(dt[1]) : null;
      }
      lastOther = null;
    }
    else if ((hit = /^(?:金型温度|温度):([\s\S]*)$/.exec(line))) {
      hasSpecs = true;
      const hasChiller = hit[1].indexOf('チラー') >= 0;
      const hasController = hit[1].indexOf('温調機') >= 0;
      specs.moldTempKind = hasChiller && hasController ? 'both'
        : hasChiller ? 'chiller' : hasController ? 'controller' : null;
      const fixed = /固定\s*(\d+(?:\.\d+)?)/.exec(hit[1]);
      const moving = /可動\s*(\d+(?:\.\d+)?)/.exec(hit[1]);
      const both = /両側\s*(\d+(?:\.\d+)?)/.exec(hit[1]);
      if (fixed || moving) {
        specs.moldTempMode = 'split';
        specs.moldTempFixed = fixed ? moldTempVal(fixed[1]) : null;
        specs.moldTempMoving = moving ? moldTempVal(moving[1]) : null;
      } else if (both) specs.moldTempBoth = moldTempVal(both[1]);
      lastOther = null;
    }
    else if ((hit = /^(?:ポイント)?(\d+):(?:\((赤字|太字|赤字・太字)\))?([\s\S]*)$/.exec(line))) {
      lastField = null;
      step = ensureStep(Number(hit[1]));
      step.title = hit[3];
      step.titleFmt = {
        red: !!(hit[2] && hit[2].indexOf('赤字') >= 0),
        bold: !!(hit[2] && hit[2].indexOf('太字') >= 0),
        warn: /^\s*[⚠！]/.test(hit[3] || '')
      };
      lastOther = null;
    }
    else if ((hit = /^写真:(\d+):J4:([0-9]+X[0-9]+Q[0-9]+(T2)?):(\d+):([0-9A-Z$*+\-./:]+)$/.exec(line))) {
      const target = ensureStep(Number(hit[1]));
      const scan = qrPhotoTextToBytes(hit[5], Number(hit[4]));
      const restored = scan ? jpegRestoreHeader((hit[2].replace(/T2$/, '') + 'S221111' + (hit[3] ? 'T2C10' : 'T1C6')).toLowerCase(), scan) : null;
      if (restored) {
        target.photos.push({ id: 'qr-photo-' + target.photos.length + '-' + hit[5].slice(-12),
          src: 'data:image/jpeg;base64,' + b64Pad(bytesToB64url(restored).replace(/-/g, '+').replace(/_/g, '/')) });
      }
      lastOther = null;
    }
    else if ((hit = /^写真:(\d+):J3:([0-9]+X[0-9]+Q[0-9]+S[0-9A-F]+T1C[0-9]+):(\d+):([0-9A-Z$*+\-.\/:]+)$/.exec(line))) {
      const target = ensureStep(Number(hit[1]));
      const scan = qrPhotoTextToBytes(hit[4], Number(hit[3]));
      const restored = scan ? jpegRestoreHeader(hit[2].toLowerCase(), scan) : null;
      if (restored) {
        target.photos.push({ id: 'qr-photo-' + target.photos.length + '-' + hit[4].slice(-12),
          src: 'data:image/jpeg;base64,' + b64Pad(bytesToB64url(restored).replace(/-/g, '+').replace(/_/g, '/')) });
      }
      lastOther = null;
    }
    else if ((hit = /^写真:(\d+):J2:([0-9]+X[0-9]+Q[0-9]+(?:S[0-9A-F]+)?):(\d+):([0-9A-Z$*+\-.\/:]+)$/.exec(line))) {
      const target = ensureStep(Number(hit[1]));
      const scan = qrPhotoTextToBytes(hit[4], Number(hit[3]));
      const meta = /S[0-9A-F]+$/.test(hit[2]) ? hit[2] : hit[2] + 'S221111';
      const restored = scan ? jpegRestoreHeader(meta.toLowerCase(), scan) : null;
      if (restored) {
        target.photos.push({ id: 'qr-photo-' + target.photos.length + '-' + hit[4].slice(-12),
          src: 'data:image/jpeg;base64,' + b64Pad(bytesToB64url(restored).replace(/-/g, '+').replace(/_/g, '/')) });
      }
      lastOther = null;
    }
    else if ((hit = /^写真:(\d+):(W2|J1):(\d+):([0-9A-Z$*+\-.\/:]+)$/.exec(line))) {
      const target = ensureStep(Number(hit[1]));
      const bytes = qrPhotoTextToBytes(hit[4], Number(hit[3]));
      if (bytes) {
        const mime = hit[2] === 'W2' ? 'image/webp' : 'image/jpeg';
        target.photos.push({ id: 'qr-photo-' + target.photos.length + '-' + hit[4].slice(-12),
          src: 'data:' + mime + ';base64,' + b64Pad(bytesToB64url(bytes).replace(/-/g, '+').replace(/_/g, '/')) });
      }
      lastOther = null;
    }
    else if ((hit = /^写真:ポイント(\d+):JPEG2:([0-9]+X[0-9]+Q[0-9]+S[0-9A-F]+):(\d+):([0-9A-Z$*+\-.\/:]+)$/.exec(line))) {
      const target = ensureStep(Number(hit[1]));
      const scan = qrPhotoTextToBytes(hit[4], Number(hit[3]));
      const restored = scan ? jpegRestoreHeader(hit[2].toLowerCase(), scan) : null;
      if (restored) {
        target.photos.push({ id: 'qr-photo-' + target.photos.length + '-' + hit[4].slice(-12),
          src: 'data:image/jpeg;base64,' + b64Pad(bytesToB64url(restored).replace(/-/g, '+').replace(/_/g, '/')) });
      }
      lastOther = null;
    }
    else if ((hit = /^写真:ポイント(\d+):(WEBP2|JPEG1):(\d+):([0-9A-Z$*+\-.\/:]+)$/.exec(line))) {
      const target = ensureStep(Number(hit[1]));
      const bytes = qrPhotoTextToBytes(hit[4], Number(hit[3]));
      if (bytes) {
        const mime = hit[2] === 'WEBP2' ? 'image/webp' : 'image/jpeg';
        target.photos.push({ id: 'qr-photo-' + target.photos.length + '-' + hit[4].slice(-12),
          src: 'data:' + mime + ';base64,' + b64Pad(bytesToB64url(bytes).replace(/-/g, '+').replace(/_/g, '/')) });
      }
      lastOther = null;
    }
    else if ((hit = /^写真:ポイント(\d+):jpeg2:([0-9xqs a-f]+):([A-Za-z0-9_-]+)$/.exec(line))) {
      const target = ensureStep(Number(hit[1]));
      const restored = jpegRestoreHeader(hit[2].replace(/ /g, ''), b64urlToBytes(hit[3]));
      if (restored) {
        target.photos.push({ id: 'qr-photo-' + target.photos.length + '-' + hit[3].slice(-12),
          src: 'data:image/jpeg;base64,' + b64Pad(bytesToB64url(restored).replace(/-/g, '+').replace(/_/g, '/')) });
      }
      lastOther = null;
    }
    else if ((hit = /^写真:ポイント(\d+):(webp|jpeg):([A-Za-z0-9_-]+)$/.exec(line))) {
      const target = ensureStep(Number(hit[1]));
      const b64 = hit[3].replace(/-/g, '+').replace(/_/g, '/');
      const src = 'data:image/' + hit[2] + ';base64,' + b64 + '='.repeat((4 - (b64.length % 4)) % 4);
      target.photos.push({ id: 'qr-photo-' + target.photos.length + '-' + hit[3].slice(-12), src });
      lastOther = null;
    }
    else if ((hit = /^写真:ポイント(\d+):(data:image\/(?:webp|jpeg);base64,[A-Za-z0-9+/=]+)$/.exec(line))) {
      const target = ensureStep(Number(hit[1]));
      target.photos.push({ id: 'qr-photo-' + target.photos.length + '-' + hit[2].slice(-12), src: hit[2] });
      lastOther = null;
    }
    else if ((hit = /^・(?:\((赤字|太字|赤字・太字)\))?([\s\S]*)$/.exec(line)) && step) {
      const warn = /^\s*[⚠！]/.test(hit[2]);
      step.descItems.push({ text: stripWarnMark(hit[2]), warn, red: !!(hit[1] && hit[1].indexOf('赤字') >= 0), bold: !!(hit[1] && hit[1].indexOf('太字') >= 0) });
      lastOther = null;
    }
    else if ((hit = /^注意:(?:\((赤字|太字|赤字・太字)\))?([\s\S]*)$/.exec(line)) && step) {
      step.descItems.push({ text: hit[2], warn: true, red: !!(hit[1] && hit[1].indexOf('赤字') >= 0), bold: !!(hit[1] && hit[1].indexOf('太字') >= 0) });
      lastOther = null;
    }
    else if ((hit = /^\d+\.(?:\((赤字|太字|赤字・太字)\))?(.*)$/.exec(line)) && step) {
      step.descItems.push({ text: hit[2], warn: false, red: !!(hit[1] && hit[1].indexOf('赤字') >= 0), bold: !!(hit[1] && hit[1].indexOf('太字') >= 0) });
      lastOther = null;
    }
    else if ((hit = /^失敗:([\s\S]*)$/.exec(line))) {
      data.failures = hit[1];
      lastOther = null;
    }
    else if ((hit = /^失敗・([\s\S]*)$/.exec(line))) {
      data.failures += (data.failures ? '\n' : '') + hit[1];
      lastOther = null;
    }
    else if ((hit = /^版:(\d+)$/.exec(line))) {
      qrRev = Math.max(1, parseInt(hit[1], 10) || 1);
      lastOther = null;
    }
    else if ((hit = /^写真置き場:(https?:\/\/\S+?)#([A-Za-z0-9_-]+)$/.exec(line))) {
      /* 決まったサーバー以外は受け付けない（細工QRでパスワードを盗ませない）。
       * 受け付けない時はQRの中の文字だけを表示する */
      const url = safePhotoServerUrl(hit[1]);
      if (url) photoServer = { url, key: hit[2] };
      lastOther = null;
    }
    else if ((hit = /^写真:([A-Za-z0-9_-]{16,64})#([A-Za-z0-9_-]+)$/.exec(line))) {
      /* 短い形：住所は既定の写真置き場。番号と鍵だけがQRに入っている */
      photoServer = { url: PHOTO_SERVER_DEFAULT + '/p/' + hit[1], key: hit[2] };
      lastOther = null;
    }
    else if ((hit = /^その他:([\s\S]*)$/.exec(line)) && step) {
      step.other = hit[1];
      lastOther = step;
    }
    else if (lastOther && line) {
      lastOther.other += '\n' + line;
    }
    else if (lastField && line && !step) {
      /* 製品名・条件・取出しの2行目以降 */
      data[lastField] += '\n' + line;
    }
  });
  if (!data.steps.length) data.steps.push({ title: '', descItems: [], other: '', photos: [] });
  /* 旧QR（基本・見本の印が無い要約）でも、題名から基本・見本として扱い、
   * 機械選択と差し込みが消えたり、基本カードが重複したりしないようにする */
  if (!data.toolsOnly && !data.basicDefault
    && ['基本の型替え', '基本の型替え手順'].includes(String(data.title || '').trim())) {
    data.basicDefault = true;
  }
  if (!data.toolsOnly && !data.sample
    && String(data.title || '').trim() === 'サンプル型替え（見本）') {
    data.sample = true;
  }
  const m = normalizeManual({ id: 'qr-view', title: data.title, moldingCondition: data.moldingCondition,
    takeoutCondition: data.takeoutCondition, safety: data.safety, failures: data.failures, toolsOnly: !!data.toolsOnly,
    basicDefault: !!data.basicDefault, sample: !!data.sample,
    specs: hasSpecs && !data.toolsOnly ? specs : null, steps: data.steps });
  m.qrView = true;
  if (photoServer) m.photoServer = photoServer;
  /* QRを作った時の版。版の行が無い旧QRは分からないので警告しない */
  m.qrRev = qrRev;
  return m;
}
/* 読み取り側で形が変わっても内容を表示できるよう、受け取り側で整える。
 * 二重に%化されたもの、改行がCRLFになったもの、先頭に空白やBOMが
 * 付いたもの、改行が消えて1行にくっついたものにも対応する */
function normalizePlainQrText(text) {
  let t = String(text || '').replace(/^\uFEFF/, '').replace(/^[ \t]+/, '');
  t = t.replace(/\r\n|\r/g, '\n');
  if (t.indexOf('型替えメモリー') === 0 && t.indexOf('\n') < 0 && t.length > '型替えメモリー'.length) {
    /* 改行が消えた形：見出しの境目で切り直す */
    t = t.replace(/^型替えメモリー/, '型替えメモリー\n')
      .replace(/(置き場)(製品:)/, '$1\n$2')
      .replace(/([^\n])(製品:|クランプ:|金型温度:|温度:|乾燥:|仕様:|中子:|ホットランナー:|バルブゲート:|版:|写真:)/g, '$1\n$2')
      .replace(/([^\n])(\d+[:：])/g, '$1\n$2')
      .replace(/([^\n])(・)/g, '$1\n$2');
  }
  return t;
}
function decodeQrPayloadRaw(raw) {
  if (!raw) return '';
  let t = raw;
  try { t = decodeURIComponent(raw); } catch (e) {
    /* 本文に生の%が混ざっている等で全体が戻せない時は、
     * 壊れた%だけを逃がしてから戻す */
    try { t = decodeURIComponent(raw.replace(/%(?![0-9A-Fa-f]{2})/g, '%25')); }
    catch (e2) { t = raw; }
  }
  /* 二重に%化されていたら、もう1回だけ戻す（%を含む本文は壊さない） */
  if (t.indexOf('型替えメモリー') !== 0 && /%[0-9A-Fa-f]{2}/.test(t)) {
    try {
      const t2 = decodeURIComponent(t);
      if (t2.indexOf('型替えメモリー') === 0) t = t2;
    } catch (e) { /* そのまま */ }
  }
  return normalizePlainQrText(t);
}
function plainQrTextFromHash() {
  return decodeQrPayloadRaw(String(location.hash || '').replace(/^#/, ''));
}
/* QRの読み取り経路（画像からの読み取り等）によっては、#以降が
 * ブラウザに届かないことがある。その場合に備え、?以降（クエリ）に
 * 入ったQRの文字も受け取る。?q=... と ?型替えメモリー... の両方。 */
function plainQrTextFromSearch() {
  let raw = String(location.search || '').replace(/^\?/, '');
  if (raw.indexOf('q=') === 0) raw = raw.slice(2);
  return decodeQrPayloadRaw(raw);
}
function plainQrText() {
  const fromHash = plainQrTextFromHash();
  if (fromHash.indexOf('型替えメモリー') === 0) return fromHash;
  return plainQrTextFromSearch();
}
function isQrHash() {
  return /^(#qr=|#builtin$|#dougu$)/.test(location.hash || '') ||
    plainQrText().indexOf('型替えメモリー') === 0 ||
    !!serverQrRefFromLocation();
}

/* 古いQR（行き先が yhide917.github.io/hide/katagae/ のもの）は、
 * ホーム画面アプリの範囲内なので、読み取るとブラウザではなく
 * ホーム画面のアプリで開いてしまう。新しいQRの行き先は別ページだが、
 * アプリを更新する前に作ったQRや、開きっぱなしの旧版アプリで作ったQRは
 * 古い行き先のままになる。その場合でも毎回ブラウザの別ページで開くよう、
 * ホーム画面アプリでQRを開いた時は別ページへ送り直す（#以降はそのまま渡す）。
 * 別ページの中（iframe）や通常のブラウザタブでは送らない（無限ループ防止）。
 * オフライン時は別ページを開けないため送らず、このアプリで文字を表示する。 */
/* QRは毎回、別ブラウザページで開く。
 * ホーム画面アプリで開かれたかどうか（standalone判定）は端末や
 * 開き方で外れることがあるため、判定には頼らない。
 * アプリのページ自体を最上位でQR付きで開いたら、ネットがある時は
 * 必ず別ページへ送り直す。別ページの中（iframe）では送らない。
 * ネットが無い時は送らず、QRの中の文字をそのまま表示する。 */
/* 別ページ（QRの行き先）へ本当に届くか確かめる。
 * navigator.onLine が true でも、電波が弱い・Wi-Fiだけつながって
 * ネットに出られない・行き先が止まっている時は届かない。
 * そのまま送ると真っ白／エラーで内容が出ないため、届く時だけ送り、
 * 届かない時はこのアプリでQRの中の文字を表示する */
async function separatePageReachable() {
  try {
    const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = ctrl ? setTimeout(() => ctrl.abort(), 2500) : null;
    await fetch('https://katagae-photos.pages.dev/view',
      { mode: 'no-cors', cache: 'no-store', signal: ctrl ? ctrl.signal : undefined });
    if (timer) clearTimeout(timer);
    return true;
  } catch (e) {
    return false;
  }
}
function bounceQrToSeparatePage() {
  if (!isQrHash()) return false;
  /* 別ページ（pages.dev）の中で直接動いている時は、もう別ページなので送らない */
  if (window.__katagaeSeparatePage) return false;
  if (window.top !== window.self) return false;
  if (navigator.onLine === false) return false;
  const ref = serverQrRefFromLocation();
  const base = location.hash === '#dougu'
    ? 'https://katagae-photos.pages.dev/dougu'
    : ref ? QR_BASE + '/' + ref.id + '.' + ref.key + (ref.rev ? '.' + ref.rev : '')
    : QR_BASE;
  const hash = location.hash;
  const search = ref ? '' : (location.search || '');
  /* 確認している間、ホーム画面を見せない */
  try { busy(true, '開いています…'); } catch (e) { /* noop */ }
  separatePageReachable().then((ok) => {
    if (ok) {
      location.replace(base + search + hash);
    } else {
      try { busy(false); } catch (e) { /* noop */ }
      /* 届かない時は送らず、この場で内容を表示する */
      if (location.hash === hash && isQrHash()) openFromQrHash();
    }
  });
  return true;
}

/* 旧形式QR（圧縮形式）の読み取り用。新しいQRは作らない。
 * 文字を一生残すため、新しいQRは上の読める文字の形式だけにする。 */
function manualFromQrPayload(a) {
  if (!Array.isArray(a)) return null;
  if (a[0] === 2 || a[0] === 3) {
    const m2 = normalizeManual({
      id: 'qr-view',
      title: qrDecodeText(a[1] || ''),
      moldingCondition: qrDecodeText(a[2] || ''),
      takeoutCondition: qrDecodeText(a[3] || ''),
      specs: (a[4] || a[7] || a[8]) ? { core: !!(a[7] & 1), hot: !!(a[7] & 2), valve: !!(a[7] & 4), clamp: a[4] === 'auto' ? 'auto' : 'hand', clampWidth: Number(a[5]) > 0 ? Number(a[5]) : null, moldTempMode: a[8] && a[8][0] ? 'split' : 'both', moldTempBoth: a[8] ? moldTempVal(a[8][1]) : null, moldTempFixed: a[8] ? moldTempVal(a[8][2]) : null, moldTempMoving: a[8] ? moldTempVal(a[8][3]) : null } : null,
      steps: (Array.isArray(a[6]) ? a[6] : []).map((st) => normalizeStep({
        title: qrDecodeText((st && st[0]) || ''),
        descItems: (Array.isArray(st && st[1]) ? st[1] : []).map((x) => ({
          text: qrDecodeText((x && x[0]) || ''),
          red: !!((x && x[1]) & 1), bold: !!((x && x[1]) & 2), warn: !!((x && x[1]) & 4)
        })),
        other: qrDecodeText((st && st[2]) || ''),
        photos: (Array.isArray(st && st[3]) ? st[3] : []).map((ph, pi) => ({
          id: `qr-photo-${pi}-${String((ph && ph[1]) || '').slice(0, 12)}`,
          src: `data:${ph && ph[0] === 1 ? 'image/jpeg' : 'image/webp'};base64,${String((ph && ph[1]) || '').replace(/-/g, '+').replace(/_/g, '/')}`
        })).filter((ph) => ph.src.length > 30)
      }))
    });
    m2.qrView = true;
    return m2;
  }
  if (a[0] !== 1) return null;
  const m = normalizeManual({
    id: 'qr-view',
    title: String(a[1] || ''),
    moldingCondition: String(a[2] || ''),
    takeoutCondition: String(a[3] || ''),
    specs: (a[4] || a[9]) ? { core: !!(a[9] & 1), hot: !!(a[9] & 2), valve: !!(a[9] & 4), clamp: a[4] === 'auto' ? 'auto' : 'hand', clampWidth: Number(a[5]) > 0 ? Number(a[5]) : null } : null,
    safety: String(a[6] || ''),
    target: String(a[7] || ''),
    steps: (Array.isArray(a[8]) ? a[8] : []).map((st) => normalizeStep({
      title: String((st && st[0]) || ''),
      descItems: (Array.isArray(st && st[1]) ? st[1] : []).map((x) => ({
        text: String((x && x[0]) || ''),
        red: !!((x && x[1]) & 1), bold: !!((x && x[1]) & 2), warn: !!((x && x[1]) & 4)
      })),
      other: String((st && st[2]) || ''),
      warn: String((st && st[3]) || ''),
      hazards: Array.isArray(st && st[4]) ? st[4] : [],
      checks: (Array.isArray(st && st[5]) ? st[5] : []).map((label) => ({ label: String(label || '') })),
      standard: String((st && st[6]) || ''),
      first: !!(st && st[7]),
      power: (st && st[8]) || {},
      tag: String((st && st[9]) || ''),
      kind: String((st && st[10]) || '')
    }))
  });
  m.qrView = true;
  return m;
}

let qrPhotoInfo = { included: 0, total: 0, plain: false, side: 0 };
function canvasBlobType(canvas, type, q) {
  return new Promise((res) => canvas.toBlob(res, type, q));
}
/* この端末で写真をQRに入る大きさまで小さくできるか、小さい画像で実際に試す。
 * WebPが作れない端末（iPhone等）でも、自前のJPEG化でヘッダなしにできる。 */
async function detectQrPhotoMode() {
  try {
    const c = document.createElement('canvas');
    c.width = 24; c.height = 18;
    const ctx = c.getContext('2d');
    const grad = ctx.createLinearGradient(0, 0, 24, 18);
    grad.addColorStop(0, '#c0392b'); grad.addColorStop(0.5, '#f1c40f'); grad.addColorStop(1, '#2471a3');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 24, 18);
    ctx.fillStyle = '#1a1a1a';
    ctx.fillRect(4, 4, 7, 5);
    const webp = await canvasBlobType(c, 'image/webp', 0.15);
    qrPhotoMode = (webp && webp.type === 'image/webp') ? 'webp' : 'jpeg-own';
  } catch (e) {
    qrPhotoMode = 'jpeg-own';
  }
  renderQrGauge();
  if (state.screen === 'editor') renderSteps();
}
/* WebPの余分な情報（色の情報など）を削る。
 * ブラウザが作るWebPは、小さい画像でも余分な情報が約500バイト付くことがあり、
 * そのままだと写真がQRに入らなくなる。画像そのものは変えない。 */
function webpStripMetadata(bytes) {
  try {
    const tag = (o) => String.fromCharCode(bytes[o], bytes[o + 1], bytes[o + 2], bytes[o + 3]);
    if (bytes.length < 20 || tag(0) !== 'RIFF' || tag(8) !== 'WEBP') return bytes;
    const keep = [];
    let off = 12;
    while (off + 8 <= bytes.length) {
      const name = tag(off);
      const size = bytes[off + 4] | (bytes[off + 5] << 8) | (bytes[off + 6] << 16) | (bytes[off + 7] << 24);
      const total = 8 + size + (size % 2);
      if (off + total > bytes.length) return bytes;
      if (name !== 'ICCP' && name !== 'EXIF' && name !== 'XMP ') {
        const chunk = bytes.slice(off, off + total);
        if (name === 'VP8X' && chunk.length > 8) chunk[8] &= ~(0x20 | 0x08 | 0x04);
        keep.push(chunk);
      }
      off += total;
    }
    if (!keep.length) return bytes;
    const bodyLen = keep.reduce((sum, x) => sum + x.length, 0);
    const out = new Uint8Array(12 + bodyLen);
    out.set(bytes.slice(0, 12), 0);
    const riffSize = 4 + bodyLen;
    out[4] = riffSize & 255; out[5] = (riffSize >> 8) & 255;
    out[6] = (riffSize >> 16) & 255; out[7] = (riffSize >> 24) & 255;
    let pos = 12;
    keep.forEach((chunk) => { out.set(chunk, pos); pos += chunk.length; });
    return out;
  } catch (e) { return bytes; }
}
/* 写真1枚をQR用の小さい画像データにする。
 * WebP（余分な情報を削ったもの）と自前のJPEG化の両方を作り、小さい方を使う。
 * ブラウザのJPEGは表が標準と違うことがあり、ヘッダを削れないと
 * 写真1枚でQRがいっぱいになるため、ブラウザのJPEGには頼らない。 */
/* QR用写真の下ごしらえ：段階的に縮小して輪郭を残し、
 * コントラストと色を少し強めて、小さい写真でも何が写っているか分かるようにする */
function drawScaledForQr(img, side) {
  let src = img;
  let [w, h] = dims(src);
  while (Math.max(w, h) > side * 2) {
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(w / 2));
    c.height = Math.max(1, Math.round(h / 2));
    const ctx = c.getContext('2d');
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(src, 0, 0, c.width, c.height);
    src = c; w = c.width; h = c.height;
  }
  const c = drawScaled(src, side);
  try {
    const ctx = c.getContext('2d');
    const W = c.width, H = c.height;
    const id = ctx.getImageData(0, 0, W, H);
    const d = id.data;
    /* 輪郭を残すノイズ除去（バイラテラル）。細かいノイズを消すと
     * 同じ容量で写真を大きくできる。色を壊す単純なぼかしは使わない。
     * シャープネスは符号化前に入れると容量が増えるので、表示側でかける。 */
    const srcData = new Uint8ClampedArray(d);
    const sigmaR2 = 2 * 20 * 20 * 3;
    if (!drawScaledForQr.rangeLut) {
      drawScaledForQr.rangeLut = new Float32Array(3 * 255 * 255 + 1);
      for (let i = 0; i < drawScaledForQr.rangeLut.length; i++) {
        drawScaledForQr.rangeLut[i] = Math.exp(-i / sigmaR2);
      }
    }
    const rangeLut = drawScaledForQr.rangeLut;
    const spatial = [0.3679, 0.6065, 0.3679, 0.6065, 1, 0.6065, 0.3679, 0.6065, 0.3679];
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const at = (y * W + x) * 4;
        let rSum = 0, gSum = 0, bSum = 0, wSum = 0;
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            const nx = Math.min(W - 1, Math.max(0, x + dx));
            const ny = Math.min(H - 1, Math.max(0, y + dy));
            const nat = (ny * W + nx) * 4;
            const dr = srcData[nat] - srcData[at];
            const dg = srcData[nat + 1] - srcData[at + 1];
            const db = srcData[nat + 2] - srcData[at + 2];
            const wgt = spatial[(dy + 1) * 3 + dx + 1]
              * rangeLut[dr * dr + dg * dg + db * db];
            rSum += srcData[nat] * wgt;
            gSum += srcData[nat + 1] * wgt;
            bSum += srcData[nat + 2] * wgt;
            wSum += wgt;
          }
        }
        d[at] = rSum / wSum;
        d[at + 1] = gSum / wSum;
        d[at + 2] = bSum / wSum;
        d[at + 3] = 255;
      }
    }
    const contrast = 1.05;
    const sat = 1.04;
    for (let i = 0; i < d.length; i += 4) {
      let r = d[i], g = d[i + 1], b = d[i + 2];
      const gray = 0.299 * r + 0.587 * g + 0.114 * b;
      r = gray + (r - gray) * sat;
      g = gray + (g - gray) * sat;
      b = gray + (b - gray) * sat;
      d[i] = Math.max(0, Math.min(255, (r - 128) * contrast + 128));
      d[i + 1] = Math.max(0, Math.min(255, (g - 128) * contrast + 128));
      d[i + 2] = Math.max(0, Math.min(255, (b - 128) * contrast + 128));
    }
    ctx.putImageData(id, 0, 0);
  } catch (e) { /* 下ごしらえに失敗しても元の縮小画像を使う */ }
  return c;
}
const qrPrepCache = new WeakMap();
function qrPrepCanvas(img, side) {
  let bySide = qrPrepCache.get(img);
  if (!bySide) { bySide = new Map(); qrPrepCache.set(img, bySide); }
  if (!bySide.has(side)) bySide.set(side, drawScaledForQr(img, side));
  return bySide.get(side);
}
let qrWebpSupported = null;
async function qrWebpOk() {
  if (qrWebpSupported !== null) return qrWebpSupported;
  try {
    const c = document.createElement('canvas');
    c.width = 4; c.height = 4;
    const blob = await canvasBlobType(c, 'image/webp', 0.5);
    qrWebpSupported = !!(blob && blob.type === 'image/webp');
  } catch (e) { qrWebpSupported = false; }
  return qrWebpSupported;
}
async function encodeQrPhoto(img, side, quality) {
  const c = qrPrepCanvas(img, side);
  /* WebPが使える端末ではWebPを優先する。同じ容量でもJPEGのような
   * ブロック状のモザイクが出ず、配管やラベルの形が認識しやすい（実測）。
   * WebPを作れない端末（iPhone等）では自前JPEGに落とす */
  let webp = null;
  if (await qrWebpOk()) {
    const blob = await canvasBlobType(c, 'image/webp', quality);
    if (blob && blob.type === 'image/webp') {
      webp = [0, webpStripMetadata(new Uint8Array(await blob.arrayBuffer()))];
      /* 目標容量は小さく、写真はどちらでも小さい。
       * その場合は小さい方を選んで枚数を落とさない */
      if (qrPrintSize !== '4cm') return webp;
    }
  }
  try {
    const ctx = c.getContext('2d');
    const imageData = ctx.getImageData(0, 0, c.width, c.height);
    const enc = jpegEncodeScan(imageData, Math.round(quality * 100), 2);
    const jpeg = [3, enc.meta, enc.scan];
    if (webp && webp[1].length <= enc.scan.length) return webp;
    return jpeg;
  } catch (e) { if (webp) return webp; /* ブラウザJPEGへ落とす */ }
  const jpeg = await canvasBlobType(c, 'image/jpeg', quality);
  if (!jpeg) return null;
  const bytes = new Uint8Array(await jpeg.arrayBuffer());
  const stripped = jpegStripHeader(bytes);
  return stripped ? [2, stripped.meta, stripped.scan] : [1, bytes];
}
function qrBitsOf(url) {
  if (typeof katagaeQR === 'function' && katagaeQR.bitLength) return katagaeQR.bitLength(url, QR_TARGET_LEVEL);
  return qrByteLength(url) * 8;
}
/* 写真置き場サーバー方式：
 * 写真を元の画質のまま暗号化してサーバーに置き、QRには文字と
 * 写真のURL＋鍵を入れる。文字は一生残り、写真はネットから
 * ダウンロードして復号する。オフラインでは文字だけ読める。
 * 会社の機械の写真が外部サーバーに置かれるため、暗号化して置き、
 * サーバー側では読めない形にする。QRを撮られた人は写真も見られる。 */
async function encryptPhotoBundle(photos, manual, existingKeyText) {
  /* 鍵はAES-128（16バイト・22文字）。256ビットより短く、QRの文字に回せる。
   * 旧QRの43文字の鍵も復号側でそのまま読める。
   * 書き換えの時はQRの中の鍵をそのまま使う（貼り替えが要らない） */
  const keyRaw = existingKeyText ? b64urlToBytes(existingKeyText) : crypto.getRandomValues(new Uint8Array(16));
  const key = await crypto.subtle.importKey('raw', keyRaw, 'AES-GCM', false, ['encrypt', 'decrypt']);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  /* v3: 写真はbase64の文字にせず、そのままのバイトで入れる。
   * 文字にすると約3割大きくなるため、保存・読み込みがその分遅かった。
   * 形は「K3」＋見出しの長さ(4バイト)＋見出しJSON＋写真バイトの並び。
   * 読み取り側は旧形式（JSON）も今まで通り読める */
  const photoBytes = (photos || []).map((ph) => b64urlToBytes(String(ph.data || '')));
  const head = new TextEncoder().encode(JSON.stringify({
    v: 3, createdAt: nowISO(), manual: manual || null,
    photos: (photos || []).map((ph, i) => ({
      ...(ph.quality !== undefined && ph.quality !== null ? { quality: ph.quality } : { step: ph.step || 0 }),
      mime: ph.mime || 'image/jpeg', len: photoBytes[i].length,
    })),
  }));
  const total = 2 + 4 + head.length + photoBytes.reduce((a, b) => a + b.length, 0);
  const plain = new Uint8Array(total);
  plain[0] = 0x4B; plain[1] = 0x33; /* 'K3' */
  new DataView(plain.buffer).setUint32(2, head.length);
  plain.set(head, 6);
  let off = 6 + head.length;
  photoBytes.forEach((b) => { plain.set(b, off); off += b.length; });
  const cipher = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, plain));
  const blob = new Uint8Array(iv.length + cipher.length);
  blob.set(iv);
  blob.set(cipher, iv.length);
  return { blob, keyText: existingKeyText || bytesToB64url(keyRaw) };
}
async function decryptPhotoBundle(blob, keyText) {
  const keyRaw = b64urlToBytes(keyText);
  const key = await crypto.subtle.importKey('raw', keyRaw, 'AES-GCM', false, ['decrypt']);
  const plain = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: blob.slice(0, 12) }, key, blob.slice(12)));
  if (plain[0] === 0x4B && plain[1] === 0x33 && plain.length >= 6) {
    const headLen = new DataView(plain.buffer, plain.byteOffset).getUint32(2);
    const head = JSON.parse(new TextDecoder().decode(plain.slice(6, 6 + headLen)));
    let off = 6 + headLen;
    const photos = (head.photos || []).map((ph) => {
      const bytes = plain.slice(off, off + (ph.len || 0));
      off += ph.len || 0;
      return {
        ...(ph.quality !== undefined && ph.quality !== null ? { quality: ph.quality } : { step: ph.step || 0 }),
        mime: ph.mime || 'image/jpeg', data: bytesToB64url(bytes),
      };
    });
    return { v: 3, createdAt: head.createdAt, manual: head.manual || undefined, photos };
  }
  return JSON.parse(new TextDecoder().decode(plain));
}
/* QRに入れる写真置き場の行。既定の置き場では住所を省いて短くする
 * （その分を文字に回す）。別の置き場の時だけ住所も入れる */
function serverQrLine(base, id, keyText) {
  /* 番号と鍵の間の#は %23 にする。QRの中に#が2つあると、読み取り経路
   * （画像からの読み取り等）で2つ目の#以降が切れたり、#以降全体が
   * 落ちたりする恐れがあるため。読む時は %23 が#に戻ってから解釈する。
   * 既存QR（生の#）も今まで通り読める */
  return base === PHOTO_SERVER_DEFAULT
    ? '写真:' + id + '%23' + keyText
    : '写真置き場:' + base + '/p/' + id + '%23' + keyText;
}

/* サーバーに置く全文（写真の実データは photos 側に分ける）。
 * 4cm QRには大事な文字だけを残し、全文は暗号化してサーバー＋端末保存に置く。
 * QR内の文字だけが50年残る部分で、サーバー側の文字はサーバーが消えると読めない。 */
function serverManualOf(m) {
  return {
    title: m.title || '', moldingCondition: m.moldingCondition || '',
    takeoutCondition: m.takeoutCondition || '', specs: m.specs || null,
    target: m.target || '', safety: stripDuplicateSafetyLine(m.safety || ''), failures: m.failures || '',
    tags: normalizeTags(m.tags),
    toolsOnly: !!m.toolsOnly,
    emptyQr: !!m.emptyQr,
    basicDefault: !!m.basicDefault,
    sample: !!m.sample,
    updatedBy: m.updatedBy || '', approver: m.approver || '',
    /* 一覧を新しい順にするため、作成・更新日時もサーバー全文に残す */
    created: m.created || '', updated: m.updated || '',
    rev: m.rev || 1, changeLog: m.changeLog || [],
    confirmLog: normalizeConfirmLog(m.confirmLog),
    /* 編集パスワードは塩だけを置く。ハッシュは置かないので、
     * QRを持っているだけではパスワードを試し打ちで調べられない。
     * 合っているかどうかはサーバー側の照合でだけ分かる */
    pwSalt: m.pw ? m.pw.salt : (m.qrPwSalt || null),
    /* 閲覧パスワードも塩だけを置く。合っているかはサーバー側の照合でだけ分かる */
    viewPwSalt: m.viewPw ? m.viewPw.salt : (m.qrViewPwSalt || null),
    viewMinutes: 0,
    manualId: m.qrManualId || (m.qrView ? null : m.id),
    quality: (m.quality || []).map((q) => ({ type: q.type, title: q.title || '', criteria: q.criteria || '', ill: q.ill || '' })),
    steps: (m.steps || []).map((st) => ({
      title: st.title || '', titleFmt: normalizeFmt(st.titleFmt),
      descItems: descItemsOf(st).filter((x) => String(x.text || '').trim())
        .map((x) => ({ text: String(x.text).trim(), warn: !!x.warn, red: !!x.red, bold: !!x.bold })),
      other: st.other || '', warn: st.warn || '',
      /* 写真と文字の並びもサーバー全文に残す（落とすとQR表示で文字が上に戻る） */
      photoFirst: !!st.photoFirst,
      kind: st.kind || '', power: st.power || null, hazards: st.hazards || [],
      first: !!st.first, standard: st.standard || '', ill: !!st.ill, tag: st.tag || '',
      checks: (st.checks || []).filter((c) => String(c.label || '').trim()).map((c) => ({ label: c.label }))
    }))
  };
}
function cloneManualForQr(m) {
  return normalizeManual(JSON.parse(JSON.stringify(serverManualOf(m))));
}
/* QRに入り切らない時は、大事な順に文字を残した要約を作る。
 * QRの中の約100文字が、オフライン・アプリ消滅時に残る大事な文字なので、
 * 全欄記入でも 製品名・クランプ・温度・中子・注意点の要点 が切れずに入るよう、
 * まずその最小限だけを入れてから、条件・仕様の詳細・ポイント名・その他の順に
 * 入る分だけ足していく。長い文章は要点（先頭）だけを「…」付きで残し、
 * 入り切らなかった文字はサーバー側の全文にだけある（案内で正直に伝える）。 */
function qrHeadManual(m, qrOpts, targetBits) {
  const full = cloneManualForQr(m);
  const fits = (x) => qrBitsOf(plainQrUrlOf(x, null, qrOpts || {})) <= targetBits;
  /* 要約（head）はQRの中の文字だけにする。品質基準・目標・標準・危険・
   * 変更履歴・確認記録などQRに入らない欄は、容量判定（QR内文字だけを
   * 見る）の対象外なので、ここで落とさないと再開記録などheadを
   * そのまま保存する側へ全文が漏れる。全文はサーバー側にだけ置く */
  const stripNonQrFields = (x) => {
    x.target = ''; x.tags = []; x.updatedBy = ''; x.approver = '';
    x.changeLog = []; x.confirmLog = []; x.quality = [];
    (x.steps || []).forEach((st) => {
      st.kind = ''; st.power = null; st.hazards = []; st.first = false;
      st.standard = ''; st.ill = false; st.tag = ''; st.checks = [];
      st.photos = []; st.photo = null;
    });
    return x;
  };
  if (fits(full)) return { head: stripNonQrFields(full), overflow: false };
  const head = stripNonQrFields(cloneManualForQr(m));
  const chars = (t) => Array.from(String(t || ''));
  /* 短くして入れた欄は、後で余りがあれば優先順に伸ばし直す */
  const expanders = [];
  const addField = (get, set, text, cap, minLen) => {
    const t = String(text || '').trim();
    if (!t) return false;
    const total = chars(t).length;
    const put = (n) => {
      set(chars(t).slice(0, n).join('') + (n < total ? '…' : ''));
      return fits(head);
    };
    const want = Math.min(total, cap || total);
    if (put(want)) {
      if (want < total) expanders.push({ get, set, text: t });
      return true;
    }
    let lo = minLen || 1;
    let hi = want - 1;
    let best = 0;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (put(mid)) { best = mid; lo = mid + 1; } else { hi = mid - 1; }
    }
    if (best) {
      put(best);
      expanders.push({ get, set, text: t });
      return true;
    }
    set('');
    return false;
  };
  const expandAll = () => {
    for (const ex of expanders) {
      const total = chars(ex.text).length;
      const cur = String(ex.get() || '');
      const curLen = chars(cur).length - (cur.endsWith('…') ? 1 : 0);
      if (curLen >= total) continue;
      const put = (n) => {
        ex.set(chars(ex.text).slice(0, n).join('') + (n < total ? '…' : ''));
        return fits(head);
      };
      let lo = curLen + 1;
      let hi = total;
      let best = curLen;
      while (lo <= hi) {
        const mid = (lo + hi) >> 1;
        if (put(mid)) { best = mid; lo = mid + 1; } else { hi = mid - 1; }
      }
      put(best);
    }
  };
  const blankStep = (st) => {
    const s = normalizeStep(JSON.parse(JSON.stringify(st || {})));
    s.title = ''; s.descItems = []; s.desc = ''; s.other = ''; s.warn = '';
    s.checks = []; s.photos = []; s.photo = null;
    /* QRに入らない欄も残さない（全文が要約へ漏れないように） */
    s.kind = ''; s.power = null; s.hazards = []; s.first = false;
    s.standard = ''; s.ill = false; s.tag = '';
    return s;
  };
  const ensureStep = (si) => {
    while (head.steps.length <= si) head.steps.push(blankStep(full.steps[head.steps.length]));
    return head.steps[si];
  };
  const addDesc = (si, item, cap, minLen) => {
    const step = ensureStep(si);
    const obj = { text: '', warn: !!item.warn, red: !!item.red, bold: !!item.bold };
    step.descItems.push(obj);
    /* stepMemoLines は注意点に「⚠ 」を付けているので、外してから入れる（二重防止） */
    return addField(() => obj.text, (v) => { obj.text = v; syncDesc(step); },
      stripWarnMark(item.text), cap, minLen);
  };
  const pruneTrailingEmptySteps = () => {
    while (head.steps.length > 1) {
      const last = head.steps[head.steps.length - 1];
      if (String(last.title || '').trim() || descItemsOf(last).length) break;
      head.steps.pop();
    }
  };

  /* 最小限：製品名・クランプ・温度・中子だけ先に入れる。
   * ホットランナー・バルブゲートの詳細は後で入る分だけ足す */
  head.moldingCondition = '';
  head.takeoutCondition = '';
  head.failures = '';
  head.safety = '';
  const fullSpecs = head.specs ? JSON.parse(JSON.stringify(head.specs)) : null;
  if (head.specs && !head.toolsOnly) {
    /* ホットランナー有無とバルブゲートのヶ所数は最小限として最初から残す。
     * 温度・秒数は後で入る分だけ足す（ヶ所数が減って嘘にならないように） */
    if (head.specs.hot) {
      head.specs.hotOmitted = (head.specs.hotTemps || []).some((t) => posNum(t));
      head.specs.hotTemps = Array(10).fill(null);
    }
    if (head.specs.valve) {
      head.specs.valveOmitted = valveItemsOf(head.specs).some((it) => it.open || it.close);
      head.specs.valveItems = Array.from({ length: 10 }, () => ({ open: null, close: null }));
      head.specs.valveOpenSec = null;
      head.specs.valveCloseSec = null;
    }
  }
  /* 仕様詳細を入る分だけ足す。優先順位はクランプ幅・金型温度・中子数・
   * バルブゲート数（ここまでは最小限に含む）・ホットランナー温度、
   * その後に安全・注意点を残す。バルブゲート秒数は後で足す */
  const trySpecs = (mut) => {
    if (!fullSpecs || !head.specs) return false;
    const before = JSON.stringify(head.specs);
    mut(head.specs);
    if (fits(head)) return true;
    head.specs = JSON.parse(before);
    return false;
  };
  const addHotTemps = () => {
    if (!fullSpecs || !head.specs) return;
    if (fullSpecs.hot) {
      const hotHas = (fullSpecs.hotTemps || []).some((t) => posNum(t));
      let done = trySpecs((s) => { s.hot = true; s.hotTemps = fullSpecs.hotTemps; s.hotOmitted = false; });
      for (let keep = 9; keep >= 1 && !done; keep--) {
        done = trySpecs((s) => {
          s.hot = true;
          s.hotTemps = Array.from({ length: 10 }, (_, i) => (i < keep ? (fullSpecs.hotTemps || [])[i] : null));
          s.hotOmitted = hotHas && (fullSpecs.hotTemps || []).some((t, i) => i >= keep && posNum(t));
        });
      }
      if (!done) trySpecs((s) => { s.hot = true; s.hotTemps = Array(10).fill(null); s.hotOmitted = hotHas; });
    }
  };
  const addValveSeconds = () => {
    if (!fullSpecs || !head.specs) return;
    if (fullSpecs.valve) {
      const valveHas = valveItemsOf(fullSpecs).some((it) => it.open || it.close);
      let done = trySpecs((s) => {
        s.valve = true; s.valveItems = fullSpecs.valveItems; s.valveShow = fullSpecs.valveShow;
        s.valveOmitted = false;
      });
      for (let keep = 9; keep >= 1 && !done; keep--) {
        done = trySpecs((s) => {
          s.valve = true;
          /* ヶ所数は減らさない（減らすとQRの文字が嘘になる）。秒数だけ落とす。
           * 落とした時は「秒数省略…」と明示し、未設定に見せない */
          s.valveShow = fullSpecs.valveShow || keep;
          s.valveItems = Array.from({ length: 10 }, (_, i) => (i < keep
            ? (fullSpecs.valveItems || [])[i] || { open: null, close: null }
            : { open: null, close: null }));
          s.valveOmitted = valveHas && valveItemsOf(fullSpecs)
            .some((it, i) => i >= keep && (it.open || it.close));
        });
      }
      if (!done) {
        trySpecs((s) => {
          s.valve = true;
          s.valveShow = fullSpecs.valveShow || 1;
          s.valveItems = Array.from({ length: 10 }, () => ({ open: null, close: null }));
          s.valveOmitted = valveHas;
        });
      }
    }
  };
  head.steps = (full.steps || []).length ? [blankStep(full.steps[0])] : [];
  if (!addField(() => head.title, (v) => { head.title = v; }, full.title, 32, 12)) {
    head.title = chars(full.title).slice(0, 12).join('') + '…';
  }
  /* ホットランナー温度は安全・注意点より先に残す（要約の優先順位） */
  if (!head.toolsOnly) addHotTemps();
  if (!fits(head) && head.specs && head.specs.coreCount) head.specs.coreCount = null;

  if (head.toolsOnly) {
    /* 置き場：道具名と置き場を組で残す */
    (full.steps || []).forEach((st, si) => {
      const step = ensureStep(si);
      const lines = stepMemoLines(st);
      if (lines.length) {
        addField(() => step.title, (v) => { step.title = v; }, lines[0].text, 20, 4);
        lines.slice(1).forEach((x) => addDesc(si, x, 20, 4));
      }
    });
    expandAll();
    pruneTrailingEmptySteps();
    return { head, overflow: true };
  }

  const isBasicHead = isBasicManual(full);
  if (isBasicHead) {
    /* 基本の型替えの要約は薄くならないよう、まず全ポイント名の骨格を入れる */
    (full.steps || []).forEach((st, si) => {
      const lines = stepMemoLines(st);
      if (!lines.length) return;
      const step = ensureStep(si);
      addField(() => step.title, (v) => { step.title = v; }, lines[0].text, 7, 4);
    });
  }
  /* 注意点の要点を最優先で入れる（長い注意点も先頭の要点は残す） */
  let warnCount = 0;
  (full.steps || []).forEach((st, si) => {
    stepMemoLines(st).filter((x) => x.warn && !x.head).forEach((x) => {
      const cap = isBasicHead ? 16 : (warnCount === 0 ? 36 : 24);
      const minLen = isBasicHead ? 6 : (warnCount === 0 ? 10 : 8);
      if (!addDesc(si, x, cap, minLen) && si > 0) addDesc(0, x, cap, minLen);
      warnCount++;
    });
  });
  /* 条件の要点 */
  addField(() => head.moldingCondition, (v) => { head.moldingCondition = v; }, full.moldingCondition, 18, 6);
  addField(() => head.takeoutCondition, (v) => { head.takeoutCondition = v; }, full.takeoutCondition, 12, 6);
  /* メモリーの骨格としてポイント名を次に入れる */
  if (!isBasicHead) {
    (full.steps || []).forEach((st, si) => {
      const lines = stepMemoLines(st);
      if (!lines.length) return;
      const step = ensureStep(si);
      addField(() => step.title, (v) => { step.title = v; }, lines[0].text, 12, 4);
    });
  }
  /* 過去の失敗例も大事な文字として入れる */
  String(full.failures || '').split('\n').map((line) => line.trim()).filter(Boolean)
    .forEach((line) => {
      const base = head.failures;
      addField(
        () => (base ? head.failures.slice(base.length + 1) : head.failures),
        (v) => { head.failures = v ? (base ? base + '\n' + v : v) : base; },
        line, 20, 8
      );
    });
  /* バルブゲート秒数は入る分だけ足す */
  addValveSeconds();
  /* その他の文章を最後に足す */
  (full.steps || []).forEach((st, si) => {
    stepMemoLines(st).filter((x) => !x.warn && !x.head)
      .forEach((x) => addDesc(si, x, 24, 6));
  });
  expandAll();
  pruneTrailingEmptySteps();
  return { head, overflow: true };
}
function serverIdOfUrl(url) {
  const hit = /\/p\/([A-Za-z0-9_-]{16,64})(?:[?#]|$)/.exec(String(url || ''));
  return hit ? hit[1] : '';
}
function serverQrRegistry() {
  try { return JSON.parse(localStorage.getItem('katagaeServerQrRegistry') || '[]'); }
  catch (e) { return []; }
}
function rememberServerQr(entry) {
  try {
    const list = serverQrRegistry().filter((x) => x.id !== entry.id);
    list.push(entry);
    localStorage.setItem('katagaeServerQrRegistry', JSON.stringify(list.slice(-500)));
  } catch (e) { /* noop */ }
}
function applyServerBundle(m, bundle) {
  if (bundle && bundle.manual) {
    const full = normalizeManual(bundle.manual);
    m.title = full.title; m.moldingCondition = full.moldingCondition;
    m.takeoutCondition = full.takeoutCondition; m.specs = full.specs;
    m.target = full.target; m.safety = full.safety; m.failures = full.failures; m.tags = full.tags;
    m.toolsOnly = !!full.toolsOnly;
    /* 基本・見本の印は全文側を正とする（旧QRで要約に印が無くても戻る） */
    if (bundle.manual.basicDefault !== undefined) m.basicDefault = !!full.basicDefault;
    else if (bundle.manual.manualId === DEFAULT_MANUAL_ID) m.basicDefault = true;
    if (bundle.manual.sample !== undefined) m.sample = !!full.sample;
    else if (bundle.manual.manualId === 'sample-katagae-v1') m.sample = true;
    m.updatedBy = full.updatedBy; m.approver = full.approver;
    /* 日時が入っていない旧全文は、サーバーへ保存した日時で代用する */
    if (bundle.manual.created) m.created = String(bundle.manual.created);
    else if (bundle.createdAt) m.created = String(bundle.createdAt);
    if (bundle.manual.updated) m.updated = String(bundle.manual.updated);
    else if (bundle.createdAt) m.updated = String(bundle.createdAt);
    m.rev = full.rev; m.changeLog = full.changeLog;
    /* 確認記録は、サーバー側の確認記録と合わせて新しい方まで残す */
    m.confirmLog = mergeConfirmLogs(m.confirmLog, full.confirmLog);
    m.steps = full.steps;
    m.quality = full.quality || [];
    m.qrPwSalt = bundle.manual.pwSalt || null;
    m.qrViewPwSalt = bundle.manual.viewPwSalt || null;
    m.viewMinutes = 0; /* 閲覧できる時間は廃止。古い設定は使わない */
    if (bundle.manual.manualId) m.qrManualId = bundle.manual.manualId;
  }
  let added = 0;
  (m.steps || []).forEach((st) => { st.photos = []; st.photo = null; });
  (m.quality || []).forEach((q) => { q.photos = []; });
  ((bundle && bundle.photos) || []).forEach((ph, i) => {
    if (!ph || !ph.data) return;
    /* 細工した内容で勝手な処理を実行させない。写真の種類と中身の形を確かめる */
    const mime = String(ph.mime || 'image/jpeg');
    if (!['image/jpeg', 'image/png', 'image/webp', 'image/gif'].includes(mime)) return;
    const data = String(ph.data);
    if (!/^[A-Za-z0-9_-]+$/.test(data)) return;
    const b64 = b64Pad(data.replace(/-/g, '+').replace(/_/g, '/'));
    const src = safePhotoSrc('data:' + mime + ';base64,' + b64);
    if (!src) return;
    const item = { id: 'server-photo-' + i, src };
    if (ph.illustrationKind === 'chuck-square' && Array.isArray(ph.annStrokes)) {
      item.illustrationKind = 'chuck-square';
      item.annStrokes = ph.annStrokes.filter((st) => st && ['chuck-circle', 'chuck-hose', 'chuck-side'].includes(st.type)).slice(0, 500);
    }
    if (ph.quality !== undefined && ph.quality !== null) {
      const q = (m.quality || [])[ph.quality];
      if (!q) return;
      q.photos = q.photos || [];
      q.photos.push(item);
    } else {
      const step = (m.steps || [])[ph.step] || (m.steps || [])[0];
      if (!step) return;
      step.photos = step.photos || [];
      step.photos.push(item);
    }
    added++;
  });
  (m.steps || []).forEach((st) => { st.photo = (st.photos || [])[0] || null; });
  return added;
}
/* 必要な時に読み込むだけ。スマホには保存しない。 */
async function fetchServerBundle(entry, viewToken, extraHeaders) {
  /* 決まったサーバー以外へは取りに行かない（細工QR対策） */
  const url = safePhotoServerUrl(entry && entry.url);
  if (!url) { const err = new Error('bad server url'); err.status = 0; throw err; }
  const headers = viewViewerHeaders(extraHeaders);
  if (viewToken) headers['X-View-Token'] = viewToken;
  const res = await fetch(url, { cache: 'no-store', headers });
  if (!res.ok) {
    const err = new Error('download ' + res.status);
    err.status = res.status;
    if (res.status === 410) qrSummaryCacheRemove(serverIdOfUrl(url));
    if (res.status === 403) {
      const out = await res.json().catch(() => ({}));
      if (out && out.error === 'view-expired') err.code = 'view-expired';
    }
    throw err;
  }
  const version = parseInt(res.headers.get('X-Version') || '1', 10) || 1;
  const blob = new Uint8Array(await res.arrayBuffer());
  const bundle = await decryptPhotoBundle(blob, entry.key);
  bundle._version = version;
  bundle._viewDeadline = parseInt(res.headers.get('X-View-Deadline') || '0', 10) || 0;
  return bundle;
}
/* サーバーに置く写真を集める。端末内の写真（IndexedDB）と、
 * QRから読み込んだ写真（data URL）の両方に対応する */
function photoUnreadableText(e, action) {
  const hit = /^photo unreadable:(\d+)\/(\d+)$/.exec(String((e && e.message) || ''));
  const n = hit ? hit[1] : '';
  return `読めない写真が${n ? n + '枚' : ''}あるため${action}できませんでした。壊れた写真を削除するか、写真を入れ直してからもう一度試してください`;
}
function uploadLimitText(e) {
  const hit = /^upload-limit:(\d+)$/.exec(String((e && e.message) || ''));
  const sec = hit ? Number(hit[1]) : 0;
  if (sec > 3600) return `保存できる1日の上限に達しました。明日また試してください（約${Math.ceil(sec / 3600)}時間後から作れます）`;
  if (sec > 60) return `保存できる上限に達しました。約${Math.ceil(sec / 60)}分待ってから、もう一度押してください`;
  if (sec > 0) return `保存できる上限に達しました。約${sec}秒待ってから、もう一度押してください`;
  return '保存できる上限に達しました。しばらく待ってから、もう一度押してください';
}
async function collectServerPhotos(m) {
  const refs = [];
  (m.steps || []).forEach((st, si) => stepPhotos(st).forEach((ph) => refs.push({ si, ph })));
  (m.quality || []).forEach((q, qi) => (q.photos || []).forEach((ph) => refs.push({ qi, ph })));
  /* 写真は並行して集める（1枚ずつ待つと枚数分だけ遅くなる） */
  const photos = await Promise.all(refs.map(async (ref) => {
    let bytes = null; let mime = 'image/jpeg'; let chuckMeta = null;
    if (ref.ph.src && ref.ph.src.startsWith('data:')) {
      const hit = /^data:([^;]+);base64,(.*)$/.exec(ref.ph.src);
      if (!hit) return null;
      mime = hit[1];
      bytes = Uint8Array.from(atob(hit[2]), (c) => c.charCodeAt(0));
      if (ref.ph.illustrationKind === 'chuck-square' && Array.isArray(ref.ph.annStrokes)) {
        chuckMeta = { illustrationKind: 'chuck-square', annStrokes: ref.ph.annStrokes };
      }
    } else {
      const rec = await photoGet(ref.ph.id).catch(() => null);
      if (rec && rec.full) {
        mime = rec.full.type || 'image/jpeg';
        bytes = new Uint8Array(await rec.full.arrayBuffer());
        if (rec.illustrationKind === 'chuck-square' && Array.isArray(rec.annStrokes)) {
          chuckMeta = { illustrationKind: 'chuck-square', annStrokes: rec.annStrokes };
        }
      } else {
        /* 見本写真（基本の型替え）が端末内へ取り込まれる前でもQRを作れるよう、
         * 表示と同じく見本写真データから直接取る */
        const src = await samplePhotoSrc(ref.ph.id).catch(() => '');
        const hit = /^data:([^;]+);base64,(.*)$/.exec(src || '');
        if (!hit) return null;
        mime = hit[1];
        bytes = Uint8Array.from(atob(hit[2]), (c) => c.charCodeAt(0));
      }
    }
    return ref.qi !== undefined
      ? { quality: ref.qi, mime, data: bytesToB64url(bytes), ...(chuckMeta || {}) }
      : { step: ref.si, mime, data: bytesToB64url(bytes), ...(chuckMeta || {}) };
  }));
  const got = photos.filter(Boolean);
  if (got.length !== refs.length) throw new Error('photo unreadable:' + (refs.length - got.length) + '/' + refs.length);
  return got;
}
function serverDeleteTokens() {
  try { return JSON.parse(localStorage.getItem('katagaePhotoDeleteTokens') || '{}'); }
  catch (e) { return {}; }
}
function lastServerQrEntry(manualId) {
  const list = serverQrRegistry().filter((x) => x.manualId === manualId);
  return list[list.length - 1] || null;
}
/* 作った人の端末から、同じIDのままサーバー側を書き換える。
 * 戻り値: 'none'（QR未作成）/ 'ok' / 'conflict'（サーバー側が新しい）/ 'failed' */
async function syncServerManual(m, opts) {
  const entry = lastServerQrEntry(m && m.id);
  const token = entry && serverDeleteTokens()[entry.id];
  if (!entry || !token) return 'none';
  try {
    const photos = await collectServerPhotos(m);
    const { blob } = await encryptPhotoBundle(photos, serverManualOf(m), entry.key);
    const headers = { 'X-Delete-Token': token, ...serverMetaHeaders(m) };
    if (!(opts && opts.force) && entry.version) headers['X-Base-Version'] = String(entry.version);
    const verifier = await pwVerifierOf(m);
    if (verifier !== null) headers['X-Edit-Verifier'] = verifier;
    const viewVerifier = await viewVerifierOf(m);
    if (viewVerifier !== null) {
      headers['X-View-Verifier'] = viewVerifier;
      if (m.viewPw) headers['X-View-Salt'] = m.viewPw.salt;
    }
    const res = await fetch(photoServerBase() + '/p/' + entry.id, { method: 'PUT', body: blob, headers });
    if (res.status === 410) qrSummaryCacheRemove(entry.id);
    if (res.status === 409) return 'conflict';
    if (!res.ok) return 'failed';
    const out = await res.json().catch(() => ({}));
    rememberServerQr({ ...entry, title: m.title || '', manualId: m.id, pwSalt: m.pw ? m.pw.salt : (entry.pwSalt || null), at: nowISO(), version: out.version || entry.version || 1 });
    return 'ok';
  } catch (e) {
    return 'failed';
  }
}
/* QRを作る時の登録簿整理。古いQRは無効にせず、警告のみにする */
function forgetServerQr(id) {
  try {
    const list = serverQrRegistry().filter((x) => x.id !== id);
    localStorage.setItem('katagaeServerQrRegistry', JSON.stringify(list));
    const map = serverDeleteTokens();
    delete map[id];
    localStorage.setItem('katagaePhotoDeleteTokens', JSON.stringify(map));
  } catch (e) { /* noop */ }
}
async function makeServerQrUrl(m, printSize) {
  /* ゲージと同じ共通判定。アップロード・同期の前に容量を確認する。
   * 既存QRの更新は1000文字を超えても止めないが、新規発行は止める */
  const issue = qrIssueCheck(m);
  if (!issue.canIssue) return null;
  const base = photoServerBase();
  if (!base) return null;
  /* 編集パスワード付きなら、QRから編集できる形で作るため先に確認する */
  if (m.pw && !(await ensurePwEditToken(m))) throw new Error('pw-cancel');
  if (m.viewPw && !(await ensurePwViewToken(m))) throw new Error('pw-cancel');
  const refs = [];
  (m.steps || []).forEach((s, si) => stepPhotos(s).forEach((ph) => refs.push({ si, ph })));
  (m.quality || []).forEach((q, qi) => (q.photos || []).forEach((ph) => refs.push({ qi, ph })));
  qrPhotoInfo = { included: 0, total: refs.length, plain: true, side: 0, textOnly: false, photoOnly: false, server: true };
  /* アップロード・同期する前に、要約が目標容量（H・版20、最大97マス）に
   * 入るか確かめる。既存QRを更新する時は実際の番号・鍵で、新規発行の時は
   * 同じ長さ（22文字）の仮の番号・鍵で判定する。実際の番号・鍵は
   * 小文字混じりで英数字モードに入らないため、仮の行も小文字で作って
   * 容量を甘く見積もらない。入らないのにアップロードして置き場に
   * 残る、ということがないようにする。 */
  const targetBits = qrTargetBits();
  /* 本番サーバーでは新形式（パスに番号と鍵、#に読める要約）。
   * ローカルテスト用の別サーバーでは今まで通りの行形式にする */
  const usePathRef = base === PHOTO_SERVER_DEFAULT;
  const prev = lastServerQrEntry(m.id);
  const willSync = !!(prev && serverDeleteTokens()[prev.id]);
  const headOpts = willSync
    ? (usePathRef
      ? { serverRef: { id: prev.id, key: prev.key } }
      : { serverLine: serverQrLine(base, prev.id, prev.key) })
    : (usePathRef
      ? { serverRef: { id: 'a'.repeat(22), key: 'b'.repeat(22) } }
      : { serverLine: serverQrLine(base, 'a'.repeat(22), 'b'.repeat(22)) });
  /* QRには大事な文字だけ残し、全文は暗号化してサーバーに置く。
   * 必要な時にQRを読んで読み込む。 */
  const headInfo = qrHeadManual(m, headOpts, targetBits);
  qrPhotoInfo.overflowText = headInfo.overflow;
  qrPhotoInfo.qrChars = qrCharCount(headInfo.head);
  qrPhotoInfo.totalChars = qrCharCount(m);
  /* 要約が入り切らなければ、アップロードも同期もせず生成失敗にする */
  if (qrBitsOf(plainQrUrlOf(headInfo.head, null, headOpts)) > targetBits) return null;
  const photos = await collectServerPhotos(m);
  /* 前に作ったQRがある時は、同じ番号・同じ鍵のまま中身だけ書き換える。
   * 古いQRコードは無効にしない。内容が更新された後に古いQRを読み取ると、
   * 最新の全文と写真を表示した上で「古いQRコードです」と警告する */
  if (prev && serverDeleteTokens()[prev.id]) {
    let r = await syncServerManual(m);
    if (r === 'conflict') {
      const ok = await ask('サーバー側の内容が新しくなっています（QRから編集された可能性があります）。\n今この端末の内容で上書きしますか？', { ok: '上書きする', cancel: 'やめる' });
      if (!ok) throw new Error('pw-cancel');
      r = await syncServerManual(m, { force: true });
    }
    if (r === 'ok') {
      const url = plainQrUrlOf(headInfo.head, null, usePathRef
        ? { serverRef: { id: prev.id, key: prev.key } }
        : { serverLine: serverQrLine(base, prev.id, prev.key) });
      if (qrBitsOf(url) > targetBits) return null;
      qrPhotoInfo.included = photos.length;
      qrPhotoInfo.editable = !!m.pw;
      return url;
    }
    /* 書き換えられない時は、勝手に新しいQRへ切り替えない。
     * サーバー側が既に無い（404・410）時だけ、新しく作る */
    let gone = false;
    try {
      const metaRes = await fetch(base + '/p/' + prev.id + '/meta', { cache: 'no-store' });
      if (metaRes.status === 410) qrSummaryCacheRemove(prev.id);
      gone = metaRes.status === 404 || metaRes.status === 410;
    } catch (e) { gone = false; }
    if (!gone) throw new Error('upload sync');
  }
  /* ここから先は新規発行。仕様を含めて1000文字を超えていたら止める
   * （既存QRへの全文同期は syncServerManual 側で止めない） */
  if (issue.overLimit) return null;
  if (prev) {
    /* 見る人が残した確認記録を、新しいQRへ引き継ぐため先に合わせる */
    await fetchConfirmLog(m).catch(() => false);
  }
  const { blob, keyText } = await encryptPhotoBundle(photos, serverManualOf(m));
  const upHeaders = { ...serverMetaHeaders(m) };
  const verifier = await pwVerifierOf(m);
  if (verifier && verifier !== 'none') upHeaders['X-Edit-Verifier'] = verifier;
  const viewVerifier = await viewVerifierOf(m);
  if (viewVerifier && viewVerifier !== 'none' && m.viewPw) {
    upHeaders['X-View-Verifier'] = viewVerifier;
    upHeaders['X-View-Salt'] = m.viewPw.salt;
  }
  const res = await fetch(base + '/upload', { method: 'POST', body: blob, headers: upHeaders });
  if (res.status === 429) {
    const out429 = await res.json().catch(() => ({}));
    throw new Error('upload-limit:' + (Number(out429.retryAfter) || 0));
  }
  if (!res.ok) throw new Error('upload ' + res.status);
  const out = await res.json();
  if (!out || !out.ok || !out.id) throw new Error('upload response');
  /* 削除トークンはこの端末にだけ残す（QRには入れない）。
   * 保存に失敗すると後でQRを消せなくなるので、黙らず警告する */
  try {
    const key = 'katagaePhotoDeleteTokens';
    const map = JSON.parse(localStorage.getItem(key) || '{}');
    map[out.id] = out.deleteToken;
    localStorage.setItem(key, JSON.stringify(map));
  } catch (e) {
    console.error(e);
    bigAlert('警告：QRの削除トークンをこの端末に保存できませんでした（空き容量を確認してください）。このままでは、後でこのQRを消せない場合があります。');
  }
  rememberServerQr({ id: out.id, key: keyText, title: m.title || '', manualId: m.id, pwSalt: m.pw ? m.pw.salt : null, at: nowISO(), version: out.version || 1 });
  qrPhotoInfo.editable = !!m.pw;
  const url = plainQrUrlOf(headInfo.head, null, usePathRef
    ? { serverRef: { id: out.id, key: keyText } }
    : { serverLine: serverQrLine(base, out.id, keyText) });
  if (qrBitsOf(url) > targetBits) {
    /* 新しいQRが作れない時は、新しく置いた分を消し、古いQRはそのまま使えるようにする */
    await fetch(base + '/p/' + out.id, { method: 'DELETE', headers: { 'X-Delete-Token': out.deleteToken } }).catch(() => null);
    forgetServerQr(out.id);
    return null;
  }
  qrPhotoInfo.included = photos.length;
  /* 古いQRコードは消さない。読み取った時は警告のみにする */
  return url;
}
/* 編集依頼：見るだけの人が、間違いや直してほしい所を匿名で送れる。
 * 依頼文はQRの鍵で暗号化してサーバーに置き、アプリでは
 * QRを作った端末（削除トークンを持つ端末）だけが読める。
 * あわせて、作った人のメールアドレスへ匿名でメールが届く。
 * 送り先アドレスはアプリやQRには出さず、サーバー側で変更できる。 */
async function encryptWithKeyText(obj, keyText) {
  const key = await crypto.subtle.importKey('raw', b64urlToBytes(keyText), 'AES-GCM', false, ['encrypt']);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const plain = new TextEncoder().encode(JSON.stringify(obj));
  const cipher = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, plain));
  const blob = new Uint8Array(iv.length + cipher.length);
  blob.set(iv); blob.set(cipher, iv.length);
  return blob;
}
function editRequestTarget(m) {
  if (m && m.photoServer) {
    return { id: serverIdOfUrl(m.photoServer.url), key: m.photoServer.key, base: photoServerBase() };
  }
  const list = serverQrRegistry().filter((x) => x.manualId === (m && m.id));
  const last = list[list.length - 1];
  return last ? { id: last.id, key: last.key, base: photoServerBase() } : null;
}
/* QRから編集：編集パスワードが合えば、その場で編集画面に入れる。
 * 編集した内容は同じIDのままサーバーに保存され、同じQRに反映される */
/* 「写真で登録」：編集画面に入ったら、まず写真を撮る／選ぶシートを開く */
function startPhotoFirst(category) {
  if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
  const m = editManual();
  if (!m || !m.steps || !m.steps.length) return;
  /* 「写真で登録」の流れ：写真を選んだ後に「追加する」「完了」を出す */
  state.photoRegisterStepId = m.steps[0].id;
  if (category === 'チャック位置') addFactoryIllustration(CHUCK_ITEM, m.steps[0].id, { photoRegister: true });
  else if (category) openFactoryIllustrationPicker(m.steps[0].id, { photoRegister: true, category });
  else openPhotoSheet(m.steps[0].id, { photoRegister: true });
}
/* 「写真で登録」で写真を選んだ後：次の写真か、登録を終えるかを選ばせる */
function showPhotoRegisterNext(step, added) {
  if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
  const count = stepPhotos(step).length;
  const box = $('#sheetItems');
  box.innerHTML = '';
  const note = document.createElement('p');
  note.className = 'sheet-lock-note';
  note.textContent = `${added}枚追加しました（今${count}枚／10枚まで）`;
  box.appendChild(note);
  /* 写真で登録する時もタグを付けられる（空欄でもOK。ボタンは小さく） */
  const tagBox = document.createElement('div');
  tagBox.id = 'photoRegisterTags';
  tagBox.className = 'editor-tags photo-register-tags';
  tagBox.innerHTML = editorTagChipsHTML(editManual());
  box.appendChild(tagBox);
  const tagChoices = document.createElement('div');
  tagChoices.id = 'photoRegisterTagChoices';
  tagChoices.className = 'editor-tag-choices photo-register-tag-choices';
  tagChoices.innerHTML = editorTagChoicesHTML(editManual());
  box.appendChild(tagChoices);
  const tagRow = document.createElement('div');
  tagRow.className = 'editor-tag-row photo-register-tag-row';
  const tagInp = document.createElement('input');
  tagInp.id = 'photoTagInput';
  tagInp.className = 'inp sm editor-tag-input';
  tagInp.type = 'text';
  tagInp.maxLength = 120;
  tagInp.placeholder = 'タグ（空欄でもOK）';
  tagInp.autocomplete = 'off';
  const tagAdd = document.createElement('button');
  tagAdd.type = 'button';
  tagAdd.className = 'btn ghost editor-tag-add';
  tagAdd.textContent = '追加';
  tagAdd.addEventListener('click', (e) => { e.stopPropagation(); flushEditorTagInput(); });
  tagInp.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); flushEditorTagInput(); }
  });
  tagInp.addEventListener('blur', () => flushEditorTagInput());
  tagRow.append(tagInp, tagAdd);
  box.appendChild(tagRow);
  const done = sheetItem('この内容で登録する', () => finishPhotoRegister());
  done.classList.add('primary-action');
  box.appendChild(done);
  if (count < 10) {
    box.appendChild(sheetItem('もう1枚追加（写真・イラスト）', () => openPhotoSheet(step.id, { photoRegister: true })));
  }
  box.appendChild(sheetItem('文字も書く（編集に戻る）', () => {
    state.photoRegisterStepId = '';
    const card = $(`.step-card[data-step="${CSS.escape(String(step.id))}"]`);
    if (card) card.scrollIntoView({ block: 'center' });
  }));
  showSheetModal(false);
}
/* 「完了」：登録して「登録しました！」を出す。
 * 「確認する」で内容画面、「閉じる」で画面を閉じる */
async function finishPhotoRegister() {
  const fromList = listEditReturn;
  const m = await commitEdit();
  if (!m) return;
  if (fromList) return; /* 一覧へ戻り済み */
  state.photoRegisterStepId = '';
  const t = $('#toast');
  if (t) t.hidden = true;
  clearTimeout(toastTimer);
  const check = await ask('同じQRコードに反映されます。', {
    title: '登録しました！', ok: '確認する', cancel: '閉じる', noDismiss: true,
  });
  if (check) {
    if (state.screen !== 'guide' || state.guideId !== m.id) await openGuide(m.id);
  } else if (pcSplitActive()) {
    goHome(false, null, true);
  } else {
    goHome();
  }
}

/* 写真・ポイントの追加はパスワードなし。削除・書き換えだけパスワード必須 */
async function unlockQrAdd() {
  const m = manualById(state.guideId);
  if (!m || !m.photoServer) return;
  if (m.qrOldUnavailable) return toast('古いQRコードのため追加できません。新しいQRコードを読み取ってください');
  const id = serverIdOfUrl(m.photoServer.url);
  const base = photoServerBase();
  busy(true, '読み込んでいます…');
  try {
    const okDl = await downloadServerPhotos(m);
    if (!okDl) { toast('ネット接続を確認してください。追加にはネットが必要です'); return; }
    const imported = [];
    const importPhoto = async (ph) => {
      if (!ph.src) return ph;
      const blob = await (await fetch(ph.src)).blob();
      const chuck = ph.illustrationKind === 'chuck-square' && Array.isArray(ph.annStrokes);
      const rec = { id: uid('ph_'), full: blob, thumb: blob, orig: chuck ? blob : null, origThumb: chuck ? blob : null, annStrokes: chuck ? ph.annStrokes : null, illustrationKind: chuck ? 'chuck-square' : undefined, w: ph.w || 0, h: ph.h || 0, ts: Date.now() };
      await photoPut(rec); imported.push(rec.id);
      return { id: rec.id, w: rec.w, h: rec.h };
    };
    for (const st of m.steps || []) {
      const list = [];
      for (const ph of stepPhotos(st)) list.push(await importPhoto(ph));
      setStepPhotos(st, list);
    }
    state.qrImportedPhotoIds = imported;
    state.qrEdit = { id, key: m.photoServer.key, base, token: '', version: m.serverVersion || 1, addOnly: true };
    m.qrEdit = true; m.viewLocked = false; m.viewExpired = false;
    syncEditLock();
    await openEditor(m.id, false, { startAtLast: true });
    toast('写真・ポイントの追加はパスワードなしでできます。削除・書き換えはパスワードが必要です');
  } catch (e) {
    toast('読み込めませんでした。ネット接続を確認してください');
  } finally { busy(false); }
}
async function unlockQrEdit(startWithPhoto, category) {
  const m = manualById(state.guideId);
  if (!m || !m.photoServer) return;
  if (m.qrOldUnavailable) return toast('古いQRコードのため編集できません。新しいQRコードを読み取ってください');
  const id = serverIdOfUrl(m.photoServer.url);
  const base = photoServerBase();
  busy(true, '読み込んでいます…');
  let meta = null;
  try {
    const res = await fetch(base + '/p/' + id + '/meta', { cache: 'no-store' });
    if (res.status === 410) {
      qrSummaryCacheRemove(id);
      m.qrOldUnavailable = true;
      m.qrLoadFailed = true;
      m.offlineNote = '';
      if (state.guideId === m.id && state.screen === 'guide') renderGuide();
      toast('古いQRコードのため編集できません。新しいQRコードを読み取ってください');
      return;
    }
    if (res.status === 404) {
      m.qrNotFound = true;
      m.qrLoadFailed = true;
      if (state.guideId === m.id && state.screen === 'guide') renderGuide();
      toast('このQRコードの内容はサーバーに見つかりませんでした。新しいQRコードを作り直してください');
      return;
    }
    if (res.status >= 500) {
      toast('サーバー側でエラーが起きています（' + res.status + '）。少し待ってからもう一度押してください');
      return;
    }
    if (res.ok) meta = await res.json().catch(() => null);
  } catch (e) { meta = null; } finally { busy(false); }
  if (meta && meta.hasEdit === false && meta.claimable) {
    /* 空のQR：パスワードなしで中身を入れる画面へ。編集パスワードは
     * 登録ボタンを押した時に設定する（commitQrEdit側） */
    busy(true, '読み込んでいます…');
    try {
      /* 全文を読み込み済み（空表示）なら読み直さない */
      const okDl = m.serverFetched || await downloadServerPhotos(m);
      if (!okDl) { toast('ネット接続を確認してください。中身を入れるにはネットが必要です'); return; }
      m.viewLocked = false;
      m.viewExpired = false;
      state.qrImportedPhotoIds = [];
      state.qrEdit = { id, key: m.photoServer.key, base, token: '', version: meta.version || m.serverVersion || 1, claim: true };
      m.qrEdit = true;
      syncEditLock();
      await openEditor(m.id, false, { skipTitleFocus: true });
      if (startWithPhoto) startPhotoFirst(category);
    } catch (e) {
      toast('読み込めませんでした。ネット接続を確認してください');
    } finally { busy(false); }
    return;
  }
  if (meta && meta.hasEdit === false) {
    toast('このQRは編集パスワード付きで作られていないため、編集できません。作った人が編集パスワードを設定してQRを作り直してください');
    return;
  }
  let salt = (meta && meta.editSalt) || m.qrPwSalt || '';
  if (!salt) {
    /* 古いQRで塩がサーバーに無い時は、先に最新を読み込む */
    busy(true, '読み込んでいます…');
    try {
      const okDl = await downloadServerPhotos(m);
      if (!okDl) { toast('ネット接続を確認してください。編集にはネットが必要です'); return; }
    } finally { busy(false); }
    salt = m.qrPwSalt || '';
  }
  if (!salt) {
    toast('このQRは編集パスワード付きで作られていないため、編集できません。作った人が編集パスワードを設定してQRを作り直してください');
    return;
  }
  const pw = await pwAsk('編集パスワード', '「' + (displayTitle(m) || '無題のメモリー') + '」を編集するにはパスワードが要ります。', false);
  if (pw === null) return;
  busy(true, '確認しています…');
  try {
    const token = await pwEditToken(pw, salt);
    const res = await fetch(base + '/p/' + id + '/check', { method: 'POST', headers: { 'X-Edit-Token': token } });
    if (res.status === 429) { toast('パスワードの試しすぎのため、しばらく待ってください'); return; }
    if (res.status === 403) { toastWrongPassword(); return; }
    if (res.status === 404) { toast('このQRは編集パスワード付きで作られていないため、編集できません。作った人がQRを作り直してください'); return; }
    if (!res.ok) { toast('確認できませんでした。ネット接続を確認してください'); return; }
    const out = await res.json().catch(() => ({}));
    /* 最新を読み直す（古い内容を上書きしないため。閲覧時間の対象外） */
    const okDl = await downloadServerPhotos(m, { 'X-Edit-Token': token });
    if (!okDl) { toast('ネット接続を確認してください。編集にはネットが必要です'); return; }
    m.viewLocked = false;
    m.viewExpired = false;
    /* 写真を端末側に写して、編集画面・線引きでそのまま使えるようにする */
    const imported = [];
    const importPhoto = async (ph) => {
      if (!ph.src) return ph;
      const blob = await (await fetch(ph.src)).blob();
      const chuck = ph.illustrationKind === 'chuck-square' && Array.isArray(ph.annStrokes);
      const rec = { id: uid('ph_'), full: blob, thumb: blob, orig: chuck ? blob : null, origThumb: chuck ? blob : null, annStrokes: chuck ? ph.annStrokes : null, illustrationKind: chuck ? 'chuck-square' : undefined, w: ph.w || 0, h: ph.h || 0, ts: Date.now() };
      await photoPut(rec);
      imported.push(rec.id);
      return { id: rec.id, w: rec.w, h: rec.h };
    };
    for (const st of m.steps || []) {
      const list = [];
      for (const ph of stepPhotos(st)) list.push(await importPhoto(ph));
      setStepPhotos(st, list);
    }
    for (const q of m.quality || []) {
      const list = [];
      for (const ph of q.photos || []) list.push(await importPhoto(ph));
      q.photos = list;
    }
    state.qrImportedPhotoIds = imported;
    state.qrEdit = { id, key: m.photoServer.key, base, token, version: out.version || m.serverVersion || 1 };
    m.qrEdit = true;
    pwUnlocked.add(m.id);
    syncEditLock();
    await openEditor(m.id, false, { skipTitleFocus: !!startWithPhoto });
    if (startWithPhoto) startPhotoFirst(category);
  } catch (e) {
    toast('確認できませんでした。ネット接続を確認してください');
  } finally { busy(false); }
}
/* 編集依頼のメールはサーバー側だけで送る。
 * 送り先アドレスをスマホやQR側に出すと、QRを読んだ人に
 * アドレスが知られてしまうため、直接送信はしない */
/* 編集依頼・不具合報告の共通送信。宛先アドレスはアプリやQRに出さず、
 * サーバー側で登録アドレスへ匿名メールが送られる既存経路を使う */
async function sendRequestMessage(target, text, title) {
  const at = nowISO();
  const blob = await encryptWithKeyText({ text, title, at }, target.key);
  const res = await fetch(target.base + '/req/' + target.id, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      text, title, at,
      encrypted: bytesToB64url(blob),
    }),
  });
  if (res.status === 410) qrSummaryCacheRemove(target.id);
  if (!res.ok) throw new Error('send ' + res.status);
  const out = await res.json().catch(() => ({}));
  return out.mail;
}
function openEditRequest() {
  const m = manualById(state.guideId);
  const target = editRequestTarget(m);
  const body = $('#reqBody');
  const titleEl = $('#reqTitle');
  if (titleEl) titleEl.textContent = '編集依頼';
  if (!target || !target.id) {
    body.innerHTML = '<p class="hint">このメモリーはまだQRコードが作られていないため、依頼を送れません。作った人がQRコードを作ると送れるようになります。</p>';
    $('#reqModal').hidden = false;
    return;
  }
  body.innerHTML = `<p class="hint">間違いや、直してほしい所を書いて送ってください。名前は送られず、匿名で作った人のメールアドレスに届きます。</p>
    <textarea id="reqText" class="inp" rows="4" maxlength="500" placeholder="例：ポイント3の温度は60℃ではなく65℃です"></textarea>
    <button class="btn primary wide" id="reqSend" type="button">編集依頼を送る</button>`;
  $('#reqModal').hidden = false;
  setTimeout(() => { const t = $('#reqText'); if (t) t.focus(); }, 60);
  $('#reqSend').onclick = async () => {
    const text = ($('#reqText').value || '').trim();
    if (!text) return toast('依頼内容を書いてください');
    busy(true, '送信中…');
    try {
      const mail = await sendRequestMessage(target, text, displayTitle(m) || m.title || '');
      $('#reqModal').hidden = true;
      toast(mail === 'sent'
        ? '編集依頼を匿名でメールに送りました'
        : '編集依頼を送りました。メールはまだ届かない場合があります');
    } catch (e) {
      toast('送れませんでした。ネット接続を確認してください');
    } finally { busy(false); }
  };
}
/* 不具合報告の宛先：表示中メモリーのQR宛先 → 端末のQR登録簿の最新宛先。
 * どちらも無い端末では、サーバー側に宛先を決める材料が無く送れない
 * （送り先アドレスをアプリに埋め込むと誰でも見えてしまうため）。
 * その場合は内容をコピーして、別の方法で渡せるようにする */
function bugReportTarget() {
  const cur = state.screen === 'editor' ? editManual() : manualById(state.guideId);
  const direct = cur ? editRequestTarget(cur) : null;
  if (direct && direct.id && direct.key) return { ...direct, manual: cur, via: 'current' };
  const list = serverQrRegistry().filter((x) => x && x.id && x.key);
  const last = list[list.length - 1];
  if (last) {
    return { id: last.id, key: last.key, base: photoServerBase(),
      manual: cur || null, registryTitle: last.title || '', via: 'registry' };
  }
  return null;
}
function openBugReport() {
  const target = bugReportTarget();
  const body = $('#reqBody');
  const titleEl = $('#reqTitle');
  if (titleEl) titleEl.textContent = '不具合を報告';
  const cur = target && target.manual;
  const screenLabel = state.screen === 'editor' ? '編集画面'
    : state.screen === 'guide' ? 'メモリーの表示画面' : 'ホーム画面';
  const manualLabel = cur ? (displayTitle(cur) || cur.title || '') : '';
  body.innerHTML = `<p class="hint">おかしい所・困った所を書いて送ってください。名前は送られず、匿名で編集依頼の送り先メールアドレスに届きます。</p>
    <textarea id="bugText" class="inp" rows="5" maxlength="400" placeholder="例：QRコードを読み直しても、内容が表示されませんでした"></textarea>
    <button class="btn primary wide" id="bugSend" type="button">不具合を報告する</button>
    ${target ? '' : '<p class="hint">この端末ではまだQRコードが作られていないため、メールでは送れません。内容をコピーして、作った人に別の方法で渡してください。</p><button class="btn wide" id="bugCopy" type="button">内容をコピーする</button>'}`;
  $('#reqModal').hidden = false;
  setTimeout(() => { const t = $('#bugText'); if (t) t.focus(); }, 60);
  const bugTextOf = (withPrefix) => {
    const text = (($('#bugText') || {}).value || '').trim();
    if (!text) return '';
    /* 題名側に【不具合報告】を付けるので、本文には付けない（二重表示防止）。
     * コピー用だけ、題名が無いので本文の先頭に付ける */
    return (withPrefix ? '【不具合報告】\n' : '') + text +
      '\n\n（画面：' + screenLabel +
      (manualLabel ? '／メモリー：' + manualLabel : '') +
      '／アプリ：' + APP_VERSION + '）';
  };
  const copyBtn = $('#bugCopy');
  if (copyBtn) copyBtn.onclick = async () => {
    const text = bugTextOf(true);
    if (!text) return toast('不具合の内容を書いてください');
    toast(await copyText(text) ? '内容をコピーしました' : 'コピーできませんでした');
  };
  $('#bugSend').onclick = async () => {
    const text = bugTextOf();
    if (!text) return toast('不具合の内容を書いてください');
    if (!target) {
      toast('この端末ではまだQRコードが作られていないため、メールでは送れません。内容をコピーして渡してください');
      return;
    }
    busy(true, '送信中…');
    try {
      const title = '【不具合報告】' + (manualLabel || (target.registryTitle || '金型メモリー'));
      const mail = await sendRequestMessage(target, text, title);
      $('#reqModal').hidden = true;
      toast(mail === 'sent'
        ? '不具合報告を匿名でメールに送りました'
        : '不具合報告を送りました。メールはまだ届かない場合があります');
    } catch (e) {
      toast('送れませんでした。ネット接続を確認してください');
    } finally { busy(false); }
  };
}
/* 編集依頼を見る・送り先を変えるには、編集パスワードの確認が要る。
* 端末を触れるだけの人が、作った人として依頼を読んだり送り先を
* 変えたりできないようにする。サーバー側でも、編集パスワード付きの
* メモリーは削除トークンだけでは依頼を渡さない。
* 編集パスワードが無いメモリーの依頼はアプリでは開けない（メールでは届く）。
* 開くには、編集パスワードを設定してQRコードを作り直す。 */
async function verifyEditRequestEntry(entry) {
const local = entry.manualId? manualById(entry.manualId): null;
const salt = (local && local.pw && local.pw.salt) || entry.pwSalt || '';
if (!salt) return { ok: false, reason: 'no-pw'};
const title = (local && displayTitle(local)) || entry.title || 'メモリー';
const pw = await pwAsk('編集パスワード',
'編集依頼を見るには、「' + title + '」の編集パスワードが要ります。', false);
if (pw === null) return { ok: false, reason: 'cancel'};
const token = await pwEditToken(pw, salt);
try {
const res = await fetch(photoServerBase() + '/p/' + entry.id + '/check',
{ method: 'POST', headers: { 'X-Edit-Token': token}});
if (res.status === 410) qrSummaryCacheRemove(entry.id);
if (res.status === 429) { toast('パスワードの試しすぎのため、しばらく待ってください'); return { ok: false, reason: 'rate'};}
if (!res.ok) { toastWrongPassword(); return { ok: false, reason: 'wrong'};}
} catch (e) {
toast('確認できませんでした。ネット接続を確認してください');
return { ok: false, reason: 'net'};
}
if (local) { pwUnlocked.add(local.id); pwEditTokens.set(local.id, token);}
return { ok: true, token};
}
async function openEditRequests() {
if (qrSessionActive()) return toast('QRから開いているため、編集依頼は見られません');
const body = $('#reqBody');
const reqTitleEl = $('#reqTitle');
if (reqTitleEl) reqTitleEl.textContent = '編集依頼';
let tokens = {};
try { tokens = JSON.parse(localStorage.getItem('katagaePhotoDeleteTokens') || '{}');} catch (e) {}
const entries = serverQrRegistry().filter((x) => tokens[x.id]);
if (!entries.length) {
body.innerHTML = '<p class="hint">QRコードを作ると、編集依頼がここに表示されます。見る時と送り先を変える時は、編集パスワードの確認が要ります。</p>';
$('#reqModal').hidden = false;
return;
}
body.innerHTML = '<p class="hint">読み込み中…</p>';
$('#reqModal').hidden = false;
/* メモリーごとに編集パスワードを確認する（同じメモリーのQRが複数あっても1回だけ） */
const verified = new Map(); /* entry.id -> edit token */
const askedSalt = new Map(); /* salt -> token or null */
let lockedNoPw = 0;
for (const entry of entries) {
const local = entry.manualId? manualById(entry.manualId): null;
const salt = (local && local.pw && local.pw.salt) || entry.pwSalt || '';
if (!salt) { lockedNoPw++; continue;}
if (askedSalt.has(salt)) {
const t = askedSalt.get(salt);
if (t) verified.set(entry.id, t);
continue;
}
const r = await verifyEditRequestEntry(entry);
askedSalt.set(salt, r.ok? r.token: null);
if (r.ok) verified.set(entry.id, r.token);
}
body.innerHTML = '<p class="hint">読み込み中…</p>';
$('#reqModal').hidden = false;
const items = [];
let reqFetchFailed = 0;
for (const entry of entries) {
if (!verified.has(entry.id)) continue;
try {
const res = await fetch(photoServerBase() + '/req/' + entry.id,
{ headers: { 'X-Delete-Token': tokens[entry.id], 'X-Edit-Token': verified.get(entry.id)}, cache: 'no-store'});
if (res.status === 410) qrSummaryCacheRemove(entry.id);
if (!res.ok) { reqFetchFailed++; continue; }
const out = await res.json();
for (const r of (out.requests || [])) {
try {
const bin = atob(r.data);
const bytes = new Uint8Array(bin.length);
for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
const obj = await decryptPhotoBundle(bytes, entry.key);
items.push({ title: obj.title || entry.title || '', text: obj.text || '', at: obj.at || ''});
} catch (e) { /* 読めない依頼は飛ばす */}
}
} catch (e) { reqFetchFailed++; /* ネットなしは飛ばす */ }
}
items.sort((a, b) => String(b.at).localeCompare(String(a.at)));
/* 編集依頼メールの送り先。あとから変更できる。
* 変更できるのは、編集パスワードで確認できた作った人だけ */
const verifiedEntries = entries.filter((x) => verified.has(x.id));
let currentEmail = '';
if (verifiedEntries.length) {
try {
const e0 = verifiedEntries[0];
const res = await fetch(photoServerBase() + '/config/request-email?id=' + encodeURIComponent(e0.id),
{ headers: { 'X-Delete-Token': tokens[e0.id], 'X-Edit-Token': verified.get(e0.id)}, cache: 'no-store'});
if (res.ok) currentEmail = (await res.json()).email || '';
} catch (e) { /* 読めない時は空欄 */}
}
const lockedNote = lockedNoPw
? '<p class="hint">編集パスワードが設定されていないメモリーへの依頼は、ここでは開けません（メールでは届きます）。開くには、編集パスワードを設定してQRコードを作り直してください。</p>'
: '';
const emailHtml = verifiedEntries.length
? `<div class="req-item"><b>編集依頼の送り先メールアドレス</b>
<p class="hint">${currentEmail ? '編集依頼は匿名で、このアドレスにメールで届きます。あとから変更できます。' : '送り先はまだ設定されていません。未設定の間は既定の送り先に届きます。変える場合はアドレスを入れてください。'}</p>
<input id="reqEmail" class="inp" type="email" inputmode="email" autocomplete="email" value="${esc(currentEmail)}" placeholder="メールアドレス">
<button class="btn wide" id="reqEmailSave" type="button">送り先を変更する</button></div>`
: '<p class="hint">編集パスワードで確認できていないため、編集依頼と送り先は表示できません。</p>';
body.innerHTML = lockedNote + emailHtml + (verifiedEntries.length
? (items.length
? items.map((x) => `<div class="req-item"><b>${esc(x.title || 'メモリー')}</b><small>${esc(dstr(x.at))}</small><p>${nl2br(x.text)}</p></div>`).join('')
  + (reqFetchFailed ? '<p class="hint">一部の編集依頼は読み込めませんでした。ネット接続を確認してください。</p>' : '')
: (reqFetchFailed
  ? '<p class="hint">編集依頼を読み込めませんでした。ネット接続を確認してください。</p>'
  : '<p class="hint">編集依頼はまだありません。QRコードを作ったメモリーへの依頼が、ここに表示されます。</p>'))
: '');
const saveBtn = $('#reqEmailSave');
if (saveBtn) saveBtn.onclick = async () => {
const email = ($('#reqEmail').value || '').trim();
if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return toast('メールアドレスを正しく入れてください');
busy(true, '変更中…');
try {
/* 送り先はメモリーごとに持つ。確認できた自分のメモリーすべてに反映し、
 * これから作るQRにも使うため端末にも覚える */
let okCount = 0;
let mail = '';
for (const entry of verifiedEntries) {
try {
const res = await fetch(photoServerBase() + '/config/request-email', {
method: 'PUT',
headers: { 'Content-Type': 'application/json', 'X-Delete-Token': tokens[entry.id], 'X-Edit-Token': verified.get(entry.id)},
body: JSON.stringify({ id: entry.id, email}),
});
if (!res.ok) continue;
const out = await res.json().catch(() => ({}));
okCount++;
if (!mail) mail = out.mail || '';
} catch (e) { /* 次のメモリーへ */ }
}
if (!okCount) throw new Error('save failed');
try { localStorage.setItem('katagaeRequestEmail', email); } catch (e) { /* noop */ }
toast(mail === 'activation'
? '送り先を変更しました。確認メール内のリンクを押してください'
: mail === 'sent'
? '送り先を変更しました。確認メールを送りました'
: '送り先を変更しました。確認メールは送れませんでした');
} catch (e) {
toast('変更できませんでした。ネット接続を確認してください');
} finally { busy(false);}
};
}
/* QRから開いたメモリーの全文と写真を表示する。
 * 必要な時にサーバーから読み込むだけ。スマホには保存しない。
 * ネットが無い時はQR内の文字だけ表示する。 */
async function downloadServerPhotos(m, extraHeaders, opts) {
  if (!m || !m.photoServer) return false;
  /* 編集中に読み込みが終わっても、入力中の内容をサーバーの内容で
   * 上書きしない（登録・追加の画面を開いた後の遅れた読み込み対策） */
  if (state.qrEdit && state.editingId === m.id) return false;
  /* 閲覧パスワードが合うまでは、全文と写真を読み込まない。
   * 編集パスワードで入る時（extraHeadersあり）は、その確認を先にする */
  if (!extraHeaders && !(await ensureViewUnlock(m))) return false;
  const id = serverIdOfUrl(m.photoServer.url);
  const entry = { id, url: m.photoServer.url, key: m.photoServer.key, title: m.title || '' };
  const headers = { ...(extraHeaders || {}) };
  /* 作った人の端末では閲覧時間の対象外にする */
  if (!headers['X-Edit-Token'] && serverDeleteTokens()[id]) {
    headers['X-Delete-Token'] = serverDeleteTokens()[id];
  }
  try {
    const bundle = await fetchServerBundle(entry, viewTokenFor(m), headers);
    /* 読み込み中に登録・追加の画面へ進んでいたら、入力中の内容を
     * サーバーの内容で上書きしない */
    if (state.qrEdit && state.editingId === m.id) return false;
    m.serverFetched = true;
    m.serverViewDeadline = 0;
    const added = applyServerBundle(m, bundle);
    const addedExtra = await fetchAndMergeAdditions(m);
    m.serverVersion = bundle._version || 1;
    m.qrOldUnavailable = false;
    m.qrNotFound = false;
    m.qrLoadFailed = false;
    m.offlineNote = '';
    m.qrPathOnly = false;
    /* 次にオフラインで #が落ちた読み取りをしても要約が出るよう保存する */
    qrSummaryCacheSaveManual(m);
    /* サーバー側の閲覧できる時間で、タイマーを合わせ直す */
    startViewTimer(m);
    /* 登録直後は、サーバー側の反映が遅れて別端末で一度「空」に見えることがある。
     * 空の内容を受け取ったら、少し待って自動で読み直す（最大3回）。
     * 本当に空のQRなら、読み直しても空のまま登録画面が出る */
    const fetchedEmpty = !String(m.title || '').trim() && !String(m.failures || '').trim()
      && (m.steps || []).every((st) => !String(st.title || '').trim()
        && !descItemsOf(st).some((x) => String(x.text || '').trim())
        && !stepPhotos(st).length);
    const emptyRetry = (opts && opts.emptyRetry) || 0;
    if (fetchedEmpty && m.qrView && state.guideId === m.id && state.screen === 'guide' && emptyRetry < 3) {
      m.emptyRecheck = true;
      if (state.guideId === m.id && state.screen === 'guide') { renderGuide(); saveResume(); }
      setTimeout(() => {
        if (state.guideId === m.id && state.screen === 'guide' && !state.qrEdit) {
          downloadServerPhotos(m, null, { silent: true, emptyRetry: emptyRetry + 1 }).catch(() => {});
        }
      }, [5000, 10000, 20000][emptyRetry]);
      return true;
    }
    m.emptyRecheck = false;
    if (state.guideId === m.id && state.screen === 'guide') { renderGuide(); saveResume(); }
    if (!(opts && opts.silent) && !fetchedEmpty) {
      toast('全文と写真を表示しました（写真' + (added + addedExtra) + '枚）');
    }
    return true;
  } catch (e) {
    if (e && e.status === 410) {
      /* 無効化されたQRがオフラインで復活しないよう、保存した要約も消す */
      qrSummaryCacheRemove(id);
      /* 以前に無効化された古いQRでも、警告のみにしてQRの中の文字を表示する */
      m.qrOldUnavailable = true;
      m.qrLoadFailed = true;
      m.offlineNote = '';
      if (state.guideId === m.id && state.screen === 'guide') { renderGuide(); saveResume(); }
      toast('古いQRコードです。QRコードの中の文字だけ表示しています');
      return false;
    }
    if (e && e.status === 404) {
      /* サーバーに無い＝ネットの問題ではない。オフライン誤案内をしない */
      m.qrNotFound = true;
      m.qrLoadFailed = true;
      m.offlineNote = 'このQRコードの内容はサーバーに見つかりませんでした。QRコードの中の文字だけ表示しています。新しいQRコードを作り直してください。';
      if (state.guideId === m.id && state.screen === 'guide') { renderGuide(); saveResume(); }
      toast('QRコードの内容がサーバーに見つかりませんでした');
      return false;
    }
    if (e && e.code === 'view-expired') {
      /* 閲覧できる時間は廃止。古いサーバー応答でも期限切れ表示にはしない */
      m.viewLocked = false;
      m.viewExpired = false;
      m.qrLoadFailed = true;
      m.offlineNote = '全文と写真を読み込めませんでした。QRの中の文字だけ表示しています。少し待ってからQRコードを読み直してください。';
      if (state.guideId === m.id && state.screen === 'guide') renderGuide();
      toast('全文と写真を読み込めませんでした。QRの中の文字だけ表示しています');
      return false;
    }
    if (e && e.status === 403) {
      /* 閲覧パスワードは廃止。403でも止めず、QRの中の文字を表示する */
      m.qrLoadFailed = true;
      m.offlineNote = '全文と写真を読み込めませんでした。QRの中の文字だけ表示しています。少し待ってからQRコードを読み直してください。';
      if (state.guideId === m.id && state.screen === 'guide') { renderGuide(); saveResume(); }
      toast('全文と写真を読み込めませんでした');
      return false;
    }
    m.qrLoadFailed = true;
    if (e && e.status >= 400) {
      /* 500等はサーバー側の問題。ネットなしと誤案内しない */
      m.offlineNote = 'サーバー側でエラーが起きています（' + e.status + '）。'
        + (m.qrPathOnly ? 'まだ表示できません。' : 'QRの中の文字だけ表示しています。')
        + '少し待ってからQRコードを読み直してください。';
      if (state.guideId === m.id && state.screen === 'guide') renderGuide();
      toast('サーバー側でエラーが起きています。少し待ってから読み直してください');
      return false;
    }
    m.offlineNote = m.qrPathOnly
      ? 'ネットがないため、まだ表示できません。ネットがある時にQRコードを読み直すと、全文と写真が表示されます。'
      : m.qrSummaryCachedAt
        ? 'ネットがないため、端末に保存した要約だけ表示しています。ネットがある時に読み直すと、全文と写真が表示されます。'
        : 'ネットがないため、QRの中の文字だけ表示しています。ネットがある時に読み直すと、全文と写真が表示されます。';
    if (state.guideId === m.id && state.screen === 'guide') renderGuide();
    toast(m.qrPathOnly ? 'ネット接続を確認してください' : 'QRの中の文字だけ表示しています');
    return false;
  }
}
async function makeQrUrl(m, mode, printSize) {
  if (qrCharLimitExceeded(m)) return null;
  /* mode: 'text'（文字だけ）/ 'photo'（写真入り）/ 'photoOnly'（写真だけ）。
   * 旧呼び出しの true は写真入りとして扱う */
  const qrMode = mode === true ? 'photo' : (mode || 'text');
  const includePhotos = qrMode !== 'text';
  const photoOnly = qrMode === 'photoOnly';
  qrPhotoInfo = { included: 0, total: 0, plain: true, side: 0, textOnly: !includePhotos, photoOnly };
  const refs = [];
  (m.steps || []).forEach((s, si) => stepPhotos(s).forEach((ph) => refs.push({ si, ph })));
  qrPhotoInfo.total = refs.length;
  /* 文字は読める形のままQRの中に入れる（一生残す）。
   * 日本語はQRの漢字モードで入るので、読み取った文字は元のまま戻る。
   * 圧縮形式には切り替えない。文字だけで入らない時はQRを作らない。 */
  const plainTextOnly = plainQrUrlOf(m, null, { photoOnly });
  /* 通常QRもサーバー方式と同じ目標容量（H・版20、最大97マス）。
   * 入り切らなければ生成失敗にする（誤り訂正を落として入れない） */
  const targetBits = qrTargetBits();
  if (qrBitsOf(plainTextOnly) > targetBits) return null;
  /* 文字だけQR（おすすめ）：写真は入れない。メモリー自体の写真は消さない */
  if (!includePhotos || !refs.length) return plainTextOnly;
  const loaded = [];
  for (const ref of refs) {
    try {
      const rec = await photoGet(ref.ph.id);
      if (!rec || !rec.full) continue;
      loaded.push({ si: ref.si, img: await loadImage(rec.full) });
    } catch (e) { /* 読めない写真はQRに入れない */ }
  }
  if (!loaded.length) return plainTextOnly;
  /* 大きさ×画質の組み合わせを探す。
   * 機械の写真（配管・配線・バルブ・ラベル・目盛り）で実測した結果、
   * 大きい写真を低画質（q8以下）にするとブロックノイズで細部が潰れて
   * 読めなくなり、少し小さくても画質q16以上を守った方が
   * 細部までハッキリ見えた。そのため画質の下限を守りながら
   * 一番大きいサイズを探し、余った容量は画質を上げるのに使う。
   * 目標は300文字＋写真3枚で細部まで認識できること（大きく印刷前提）。 */
  const textBits = qrBitsOf(plainTextOnly);
  const perPhotoBytes = Math.max(40, ((targetBits - textBits) / loaded.length - 160) / 8.5);
  const sideEstimate = Math.sqrt(perPhotoBytes / 0.048);
  const allSides = [320, 288, 256, 224, 208, 192, 176, 160, 144, 136, 128, 120, 112, 104, 96, 88, 80, 72, 64, 56, 48, 40, 32, 24, 16, 10];
  /* 大きく印刷では、大きい写真を少し低い画質で入れる方が
   * 小さい写真を高い画質で入れるより機械の細部が認識しやすい（実測）。
   * そのため画質の下限を守れる範囲で一番大きいサイズを探す。
   * 4cm印刷では容量が小さいので、見積もりの範囲から探す */
  let sides = allSides.filter((side) => side <= Math.max(64, sideEstimate * 1.7));
  if (!sides.length) sides = [10];
  let minData = null;
  let minSide = 0;
  const encodeCache = new Map();
  const encodeAt = async (side, quality) => {
    const key = side + '|' + quality;
    if (encodeCache.has(key)) return encodeCache.get(key);
    const photoData = (m.steps || []).map(() => []);
    for (const item of loaded) {
      const enc = await encodeQrPhoto(item.img, side, quality);
      if (enc) photoData[item.si].push(enc);
    }
    const plain = plainQrUrlOf(m, photoData, { photoOnly });
    const got = { photoData, plain, bits: qrBitsOf(plain) };
    encodeCache.set(key, got);
    return got;
  };
  /* 画質の下限を守りながら一番大きいサイズを探す。
   * 実測では、機械の写真は画質q5以上で大きいサイズの方が
   * 細部（配管・ラベルの形）まで認識しやすかった。
   * q4以下はブロックノイズで細部が潰れるため、最後の手段にする。
   * 入りきらない時だけ段階的に下げ、最後は枚数を減らす */
  /* WebPは低画質でもモザイクが出にくいので、大きいサイズを優先できる。
   * JPEGしか作れない端末では、モザイクが目立つ画質を避けて
   * 画質の下限を高めにし、その分サイズを小さくする */
  const webpOk = await qrWebpOk();
  const qFloors = webpOk ? [0.015, 0.008, 0.004] : [0.08, 0.06, 0.05, 0.04, 0.03, 0.02];
  for (const qFloor of qFloors) {
    for (const side of sides) {
      const got = await encodeAt(side, qFloor);
      minData = got.photoData;
      minSide = side;
      if (got.bits <= targetBits) {
        /* 余った容量は画質を上げて使い切る（刻みは細かく） */
        let best = got;
        let lo = qFloor;
        let hi = 0.65;
        for (let i = 0; i < 7; i++) {
          const mid = Math.round(((lo + hi) / 2) * 1000) / 1000;
          if (mid <= lo) break;
          const up = await encodeAt(side, mid);
          if (up.bits <= targetBits) { best = up; lo = mid; } else { hi = mid; }
        }
        qrPhotoInfo.included = loaded.length;
        qrPhotoInfo.side = side;
        return best.plain;
      }
    }
  }
  const flat = [];
  minData.forEach((list, si) => list.forEach((ph) => flat.push({ si, ph })));
  for (let keep = flat.length - 1; keep >= 1; keep--) {
    const photoData = (m.steps || []).map(() => []);
    flat.slice(0, keep).forEach((x) => photoData[x.si].push(x.ph));
    const plain = plainQrUrlOf(m, photoData, { photoOnly });
    if (qrBitsOf(plain) <= targetBits) {
      qrPhotoInfo.included = keep;
      qrPhotoInfo.side = minSide;
      return plain;
    }
  }
  return plainTextOnly;
}

let qrCurrentId = '';
let qrCurrentMode = 'text';
let qrPrintSize = '4cm';
let qrSheetSizeCm = 3; /* 9個シートのQR本体。3cmか5cm、初期値は3cm */
let qrCurrentModules = 0;
/* 作成するQRコードは全部、注文メモリーと同じ21番の形にする。
 * 点は丸で半径が1マスの0.43倍、色は中の四角が明るいオレンジ（#cd5200）、
 * 外へ急に黒（#111111）になる。3つの目印は黒（#111111）。
 * 真ん中のアイコンは必須で、読めなければQRを作らない。
 * アイコンは別ページでも欠けないよう、アプリの中に埋め込む */
const QR_PATTERN21_INNER = [205, 82, 0]; /* #cd5200（金型メモリーのオレンジ） */
const QR_PATTERN21_OUTER = [17, 17, 17]; /* #111111 */
const QR_PATTERN21_FINDER_COLOR = '#111111';
const QR_PATTERN21_BG = '#ffffff';
const QR_LOGO_SRC = 'data:image/webp;base64,' +
  'UklGRiwmAABXRUJQVlA4ICAmAABwuwCdASrAAZkBPikSiEKhoSESit2MGAKEs7dHcA2Ac8VD1i1skfRvxb/on/a/zvTe7Dd2vyhy+/wj8N/rH9K/bL+u' +
  '/////94rzAP4B/DP89/Uusp5gP2z/arsR+gB/Ef5j/5OwA9AD94fVq/03/a/2P7////7P/2g/5v+W/f////Rf/j//ZrMvV78Xfhf5F/g/7n/gP8r+4PV' +
  'Qe1ugR/FPrv+Q/qH7QfmDz9/GfUL/D/5n/lfyG/rX/P/z3L7AC+t395/J/mW+0P2zfQB/J/6R/tf7/+4n7//U3+98Jn6//0vYB/n/+B/4X3pfSj/G/8z' +
  '/G/3/9qvaz+e/2H/gf3P/Eftj9g/8o/pn+W/vn+S/9P+V////g+4v//+0796PY0/VT/3lsbnvVf4vpbrZLbowslh7I7A3lRXA2pUHy/FDYsbeBNdhEs8' +
  'bdqA/l6BGT8060C6S/3//yM/95W6hGlS6wY4Qd5n0tK/xJxPWciHwSMbvtzPNhKz8Q43MbB9/yjfU9qFfNxw8vJ7J/8X0t12Q1m7LdCqG3TtdB+G7eQj' +
  '880VAi28+urUX+T1mXwwPfAhi0ZwwwwwFZXf126agJ95PnRSYiyhFRTuJf9m/fUM1V2O4lncd5nemoy42qfmtMkegCYTTH46GS09VctPf9zevNqLwaIf' +
  'qpRiIJNLt6/vp2rHClt+Y4/LWTcj2cN5S73o4s1tVk7WTtfs5vBu7WMr7zGtGm3qEkVILvBmLKewxKd63zs4eZhvvyDf8WWAqDYWeQiMKhb+wQnNStQR' +
  'CD28tltCR9MtRXG2F/tH0jFLxuph6jfS3Mkp7Be8OaMuuTGn6IAyW8kD8dfMIuKA3t2J64QqNYJbLOMKdoeEuo6arO5V8sZ61RGq8Z9vrI7rcRQCf6OI' +
  'x9knHEGUXnrBNJh+JZHm/0ixaKRDT8D3mKmb2iefF10OLceLrzNWarUT23IIHNDQWc3q8qLhUdhkwrDkNlBC8El+UxVzikjaCVbv89zeCFsTRINFZoif' +
  'x82EOAiEmFSL255NvP7had4SsZQYQob+9LQdLye/QPa/c0n23ylPStRI/4AEppNTaKR3sN+IDfPzW1k1ZHqLXRSxd9ggkWYSEOPKCSjLVNagSRorie4E' +
  'qdqsEsyVQg+O09NfVeHH+i0oh7BgjMhdR6TVOj8SUZpXcpj6LSBhd9+7irM4BSCo8X9vN9TlioVF8zgUonQDsn+wkyOOdcrsTkJwxHbIPMO05j5UBEfe' +
  '5LDbVDmoHE2nIYxOnQ0jCLxXxWnpIx3FmogUg1yAtecX8TkDeJnLzYLs7O+K8xp9n5Zakvz/9VEbY2Eo2puPelwEaFvsp9BAbRLTju61gw0Qj7d2TiwP' +
  'msr4RSyqZG9Cu1nMPfLn5WIe2Ktm7sP3OUdDPzsRg9FQfvlH7BnVEWg2boODybkIEK82EQlhdSFzQ0HCX4P0ab2oEOKekKsPZ0IAs9mjcFjTCh1W0/o4' +
  'EDOSxbluK9At6qG64eK/5nGdF+Ty4P+w2fzIHsF5LFTqYuAvsaa/lHzya5CsEelOGQR+LWVYf6jEIE/1BFInQXEVXa4EDU1VVNLuRUtmevcJBNM6woXL' +
  'XVVUqUVh4nErdHMtfkIbXda10EsUecqqutCdXEf5IsFuoSdkWsRYnCbuAjnzas+OtZQvDExaj5iGfP4TFyyn9eiGEUEowZ+egNKwowlU4g3jO+Nhjof+' +
  'v0OYtf//Zj4bWyFE3rVG7uo3zRQ0d5RyKxbij2XH7gy7kImd6XiTkGPG3Oa5d0eZIkXPRap47wXz8XT6p+EcTBdqSL9r3uDdUuERQRYC+Rw8GlRrO6cM' +
  'MMMMMEuNfTo6UgTq7mmU8ociQfHeIskMDUMnpnDZk2/zxXq1W86dQjAUohoXaqSh7khaPMZpnBHr6dycEuPJrIjxIhELX4ExGOT+trKe8UTKeGHyoZfU' +
  '63ZJrsIlnjaMuupsnrQ0SkgdqHksPQWQlo4o5fXpFo4kw4eXlDAnCf4he2FiJ2kmAAD+/ve6jK0mKLNTkP3E7LxFgk7u6cerFqeEQ2/xGxD86+4Wyj5R' +
  'B9WNcD0h3/fTyIa6hus09mCeFrpqpjyY3zzY0Z0CL8FRxTZqMKWm6Kp/2/wGdNSmwpxGbIoDsAia36el7u/jBdzYO5dMNVYwKVqaAgbkQnJvR/M2y8lD' +
  'lzOccm3kqpoVNr4ftrjPKvsGZA0its/1I9dyP0fEqzPTPqrdea6BkEUNv5CbCSbJ5+XmQzjHsZLTgwp5pmT6BMBzSS2KtXVmsfnsa5cD84T35NcBxRqF' +
  'APjMaGToOswvzE/IPKuHuAAPnu1y5hnfyAUHFTMVuZSS2sJfGk/3k9P0gkzn18tRWw8I1eeCXlflnbbnb79llrJ+6NOrY0kunkDllnhj2nktci0HHnq4' +
  'HVY6PYn6icoSX2uwrqdPtG08WJgNpHYMjCSlrmz6OrFhPUfJXB/D9OZQtgphvltvbizTJt8SSVAH0NW8H+5ci0RDN/0mF04lxZywHQ3pqKlNM+sQYfsI' +
  'MsUkAF+aOnfT5PB878pqqpI1IPTrNxdNEiiZEOh4NXFeBoJUYMpkOQeKR0PWqJNyjQeHlq15rBbpX2k8VJHQvrYvV4coCmWjEhI8XUULuGjq7xuoFdrg' +
  'uawcM51B0o4Aq00miThVxkwqZ9lR9Rx8XQJgAADTmS7EbFSlG16RofTtvjeclUs+RS/5SfSd++RknGbVf4f6i4Tq3MgyAHP+Jc77A1j47aO/alPODk+K' +
  'We+IMrsHIAL2+CbfRCSLPWJRIamJBpmeT9piBX1V4Bo8O3CmsbYvFQqBkQ630+TBrUddN78zcegp1s++b0R56L6FKoMJq/JVgmqRyln43jGxVGfd7bL4' +
  'JePAvxUJPRV2+WDn+j7NzEZI2io8tZZuBuzxz0FhQzo6BT2EN9G+4BplMgAanNZrdDFObQ99rdzpQrk4bkKDIyZGxTPr4B4nkKUHaJo6wfFxdWroJQQS' +
  'Kg4LZ5qg1ACkl2sm97ZRozd52+ngMPVO2LRCtKvFxp1OiwhAmljByxfaV1dp+c/0p2vzP1z351aQNyA1CaKU+OwbeT5N/1iYqATND8xk4N0Tx7eVLJL1' +
  'sH7LD/nr23biT+IBLWBl/zcWoxJf5dxYp6gvvXFw4Hl4KObSl5g1ypB5c62T66f0l44wwnxptNVPUsolFeqX/MwHQNkELvM96QQGPWCUZdk5/xWrDlkG' +
  'Lo6GwCzIuDMpzIC+TwMWflP9Ppmoh7yvt9avLqa31vhE9nMEjKG6620elAFhKCBgdjssQjWgHmDipkq4fqGwdeL1KrNzNmT17I57uzeYTB4ZQ8BcApTd' +
  'mkYEeQI3pq1nI1PRcy9aT1nVPK5kwCokxo6a//g9arlX56UOx0Z33jYb2RY3VLjvXmzWbYy1zA28a+3wYLtc7/zbWKG6XSdUiGCSp7HqJDTaqTwz3w8W' +
  'V3ZCWZs/8957bern44p07DwcQDHmGdkrz63c/R5ePqPxRyCv3l4oyVK0Q4DEPhK86v2WBvT/GdfsweiEiXXtX6YuNMqK+sHm1vZ0rT32bx2HRHe+r+Du' +
  '8tu0WRnE7EvyhgyQFsiDlmwBYRpl9piT6LDi4bhGfnX23X0+leQz7//8SY6eM3cGlNrRxBvNcS7tcsE/jBGLPP5U2RUQCPWzNmEv7L+UznmKeDPT+bev' +
  'eiUmmdnU8Xw0QnPB5aQi+rR1Mr9l6Wtuuw31G8eyJv3ALyLYlEJtb5LseaPdIM+w3j+ceYkybCJRyJAHPuVnTq/RR+JP6eU7fPpNwbyXGAbkKjnemSXw' +
  'mLaxeb9Ikjq7f66hGnnwuQoocryuKxJ2Dv2NN5rwz4FCBock3xfR1rpvDQZcPz5fqwRfCVMoxC0lTLirxRJ9tFh7slGXJkngSnYx+TEuJXEFyxr3Uho3' +
  'A3Da0+QF9GaQkUBlAbEyKYcUpYSsBpNyqikGMWn7rhPQ/sz9DPUNjRIWUihN0GM/KwJ0werFo8tuagEhsPbSf7E8YAgYZgRxWe9c4ZTAKO9qZR4GAA0V' +
  '2eYgIMzgVlrxhoAFC43B2JSH+zAJ3TL+dT/ffo7b4ojs2LbiKd0tL8GQv3kTP11wE0GIci+8hRGhrwISPge2NhDUsPYK1e5mox24VMBSak8onRLsCnSt' +
  'pQR1cnlmqXrWXZhkWUJ5qhL10FiaxI8KC4cOJbzb3voNOPM8DF2zTlZYbzqf6pBSr4RhMusz159pS+RFvLVF8FIKTf8hD5AmDwRagpRwXdOlhHfyq9op' +
  'koNjmH8nBtDORKeF8/LQhn5JKNfEoDDw+bQw/7w8xrFp4fSXR/InFBMj+vkRQSe36tkWMeA9KSbhEu9JyOIoCcEMW4nBYRdqFrAsvwrXl06Sf3Zzfy2E' +
  'TF+JnkkH6Tlys4BpMo4ZD9ipVdMr7dmPk4ro+MOcgCGbcDJeqK6HO8bXnrtUcdOwFlOlXRxKxYJppHZpr5wNQXomHm7mhPtJVkCFN+W9z/ZE1YUtR6Dx' +
  'vBBxiOPt0RYHPfw3LrEcYJB7bUZ8uVj/StxIEkV8AACFHrwhQnIuHrnr4NDzTZe9GlPOHURXwdvaJ8QkvQhE4j5TitczCos0DfbLx9iflEv902hz7/7s' +
  'VFZlpohQf/WLcZ5OiMPwHvum3dor7MTMQsaXWUgIeecl/wo4pk2MC7vg11nnM6EmLKnkbwfHgQzZGFYBlK11/nzK5/DGkO4XgTdeR5nSP9IwU5hWwnEY' +
  '3/ALtzK1ssMgtTeNGnWuOuTVVCZbr8/YqPWmb3YI67cHdoKsVlsexJeQvJPtzbsGMht5sbLvI2bVAlNu7eAah8AuZ74sP6Ppu2Dv0lXfVEA/Ki/EGOdG' +
  'LFhZZkudkemZ76Y8dvYGSXiYaYv/rqaez1qwyrzBTpiWDBaw9y58omdhxS4vQMrPi9XYVfaAx/ISW7IBd2Ei9fGU8TEjfGz1epxz/uzAc7tj0NFO6wPH' +
  'TmxZKfubz4nCsc2MULBKSg6LgwSz7yAnIcQm6YGA9/WDrjtPpa7FQk5zklbPj1w6rvVXH4vWNWbeVtXwHr9mWwPCL703oOKnQWtaIBJEyqGNA38ei52M' +
  '+U7/L25VGBUaO6zc6+9jAa/9bdG1wY1W5bbikiB5kb/FYaoRmhl4JshpbzHtG7Ac4oPbp+DOruzrv+uR2iYLrRfs4l+hw7eIOGqz5injgGGyLOBi1mkl' +
  'ugq3M1Rq/QIoAuTWR/eccEwaMDIZ5wD2YTtFV65/2+84idXbZPqVdxkxOsAmbGHDRUbDaAwVhgyXHuk4PmjqMGKm4vConAoFrBEoaIaW+wlnRHYF24lc' +
  'Uar2jZxCwlf929aumUhWJH+TxCvYDpA1Hihy3zp6QV/WSY73ikcPHtC94C/0EitoYfV95BX1VTriIWPFCq1W69ULw8DQLDGH+TYMqPG+gvbYXYdJxBn/' +
  'eNou9r6oAr4wCv7RTDVcTlDPYKftXxWksucxg5Iq/M8cnaRH7reBjNs7ctwlBKhZmqASet4LgB1ZMCHX9PxHbOJY7pfxsGk5tJz6LySRgZ1IdTWzeWT1' +
  '4fs5HtZxjX20GHMvX32lt27vpvPWpr1nn8mXF3bJZzsmAmgzoNafZV8ud8bddHxO7SU7h7HOFgdvzS2CbCfcoAhJk2gIthGrN0XV2pyLNKKwr3zermTv' +
  'AQZNtJBSLVl6LvGLpd7HKdB1/C7hlLfXmwPudei91gi9Mj20YUiNoBktTSBuB9fKHj1EBVCYKpkH+3oziSz54w+uxnCdOBLfifBrOHwHv+zdLxEwW2In' +
  '4UJZzz7yCXjxALUrzDVBtX5GkrGeO8EAMPr71yGmS8MWXcQWfnCMYDkPp4c65CQq2Gm2YRQtXBd0ePHf9GjDHRJ089A27UhQEHNK5i5XCnAsxVo4O0aq' +
  '3SfqfEKP3Pb69z6ROJTitForGgXHE44XHg8xZvGK7L7vMN2lNyKK/WI+Fm4gul15G/7mqQbubNeKle3QBmoR6oBJegqSpXK/xQnFkhDb8fGb5O25+V8s' +
  'MyRlI988NLuUXOFImQQk3BKb0tHk4BEyYMhbvuHwmNmRZvxZe8yp0abKa5IJCulS2LrvsFZKLF7zOK9ZOH3191JZUB4DuPZFttkbiYD1nyh0sPfV/z93' +
  'QAiFh+r9V7tR+QaXxLaCb8y7A/rKAtxU+03yQtDLUpITk5x2N3f9hqLT5fkOl57h3N7RduV9QLZSmQWtJ8pcZ3Qy2IfnAvLdYLEAeQggIU9yxnt6GWAT' +
  'Vcq6Z077bMh62oJQG1YKFzgrRNZl5/z34CtvaXFD9Xd7EOtgsOjS1T5BsmC6gvMN/+9uT0xAdP3dGJrpbLY8by2Da/GwG70bFuuGI9ACFLj6O+fSvoDX' +
  'eRGaQFyXYgvUAV6IlGDBCHUXA4c+IlloD6Ijswqu1Vp1pjkM8STi25bLZ1P30EEJmfyepz8j31B1Xm2gXg/qozIpLZDYGeZ7VULZdcrEmwjQqCoEusGZ' +
  'mHp1rZAf+H3iPyee0DtPqir2uTc9V93MUs36HPGXg7gcV4oSjLXu0B9+5mAOCsF4lEPQBPSTeiQ7t3spemAJwENGP74FHePn0exmdgfc94fIgPiitoR4' +
  'fc1phURaI9sT/6CJQ23nEeUrFKGG7l7kWAZx5ZeEp+EPLAGmwQT1NdyQ+6kKuZIfrCRpdgO9GqKhxDTOOYsi1T/gJ+IzR2t27jxlGcJfn9BrOiEmugsS' +
  'fp/KHzA1NLl3Uap9zeCMdTiK6hSEfU87j/1GhWygMn/uhPkraPGsOnYOXVRygDhxsJWHvx6ERAuz6DvVIama50kwYu97YNZiLTErk1llLbGRWy2ipUaK' +
  'LmVOVhRjoWbDcprmxJJmGoq9ehAUgUSN7NxQnMCetjEfltKbDYNcWWxbmCcv+ZfAGQflLYT7C1t8ziiAge+x5ZCCJY047RUGnLzLN7bIy3EPZ0k1qyhy' +
  'n3MM+rIzm7jMqkUAVuLYn6RIqyID/Dq3mQQYJw29XxtPEQnxC3q0oaKb2iGqDcbTAOjO2bSV/+foBA/NHYfNHyh6/83uE6/+LvcXozrkxXZ007qhSQog' +
  '00soJ296hS1MQ33PP8Z9+c2iC6L42lA7g7KvXkFe2eEUvmY++5d79x44Q8eOU9WwwsbUQdkALdUQjez95SA52vwmdVx/P8I7dZe+BSo3jqlJIbds4W2r' +
  'sJOsy3wSVM8M8aVi8v34Oc7SZYd/xhVDIgNLgh9Orffg0htbMEsV0Cp4TE6Z/xMGcJqL3SMrVbA7OAsZwlB0YN10Z2kc81/mtRD5Cc0WwEdqNQILz0ZS' +
  '4z+tCScB3OE+e17y+i2LatXg36oRLdQCn4UVmUBjqPuehiEngXQuZP7UPG7V4SwFVz6Tzmhk9r/KohgIrsxAEkKBCJW/8FxxA5M7vegy1HXGXj3YGvf0' +
  'xmyIbADGcBxjJbHebe1Ch0TqapRbh5hs/t/g/RZHunQ099ep1C64NlHd495WS5aDl7EprMLB9sJ8H3wKfaWr89L83FWn+EyfbRplWYed8QXyPoOYY3yj' +
  'XRdiLzh5o9bM7eef8UaNpqzSPJulsOHqQwvnbTmv+9CUARaJz6LMFAkAfGB6PuFphk6eq/6MoETS79VWqbnE/W9iaZm+Abc67v3DGov2nEro0TVmcftX' +
  'hBXnb53BHmaMtbHsso4OKzjVa/Q9Wc15f4tY3KWPubQuhcWEQThDiuNBEi7auRNZjKvwZHtTayK91aPKiJkjeCssNe3ydmva/UBV6jrEfYOIqin1yHGO' +
  'C3GegUClTIleVD7bLF0d/mCH/X7mvkDSTWtRvUSkV+SJSn8V6OpkjOmJFXYhM9ecaGth4PQBk6MTyVDdB4YVdqAoOkVQ4fzyrie1Cpm5RNrbnaYbVkYC' +
  '+9EO45fbcoVOws/Jep1RY5J68MTZ5y7zw3Zs9qzKhW5vtUf3hQW98oRZYTB6vEbDSWhuKXbIIQPqqbUyGA0dbc0wznCHoILRWF29//XnrYJNGxbmSuyP' +
  'U9Y6YfyvM7ffriYMZDb2IxTokHlwq5PlUvbjBUj+psBgMrYrWwdpJYNmN7zE6dA26egUnKAgzBTHBcwkq0XzWMtYe2/f3c4KGVCe1sS3E7I96LQu1aQR' +
  'ABW3yXad247x3ys0/tuE4EGSBS3Xgujwfij5F6hrP3tGseAGdse0ATouPxDYIL9cBX/w3r44fW5tvffROLUiU0dRc6CVvGWHX8fIFlEiPRnKlUcZQ4NI' +
  '7rdpy6E5CsJx8wrNXy+PbRmMHJSNVqw4/qx6WFwqkFxwdUhhB1jnxnQl9n60eTzB7QCs3HhsrGKNZhRhcHrn/BrU/e2lSYMd+4yxR/Q5cn6jFHSyCfH3' +
  'yhsya2X9VZWW35kIVUQqzZWHFPiuhXjt0e0ESbfCiWZjC/HscwPvmidC8ODS7F/WBwkvE/OFEveb7M5+UDzUVF7LLPnMJWn1YVG00YiBWZjp/iQVOE96' +
  'KWGEU+AxAfTWzSp+H0j/h9iFIoLqUoCY0etxAWCXOcdJTgWWZmgUpfADO2PZlxwzpHVBNWfObwpj4igjRfwfPFIyqQoJTdp+TjQm4jdoHADkG1ob2XjU' +
  'cFw8hNq2HksMphOod2BRPNYC5qwYcON4QXUQL/W5J2YBDE6OOA09VroTdC3jPnh0jhasmab6fl6umaw4W4p6Zefviw+hwhkdGJsXcZ9vTmLtzlSvlNDA' +
  'Xz+yZ5MzDduxurMT12YOdHOp91UoeP3EXdxom+XI2efI0MnN1ieh9dX6WXxJv1nOYpJU+gmdhFbjp2ga1ckkJHfzMJlAA7oUgbEYZgcw/4Ln8HZN2RaI' +
  'uvlZQUYAd1iRxNeauz0OMlO6w/JPSLCVfY6MOqxoOMlXynDlozFB5KfQ6m0gCG//+PO77Qfh5YOfEmAEUie2VyPrSCiC6oIPAyDckzGmUwjZp8IaKBtP' +
  'XCUVzMwl0Gb1B2NpDJHXnzAtav3LivF23S/K/kBWNTyNPAiY+QoLI72RwsKpguW01HqyPNH87+MvRIFT9GVPX6S3lI9R7FTsjc5Kq0G7Kxsn7gbmIxSj' +
  'f7vVgDKk2rR7ilg2P/LXTqDwfM2ge1RYJwgFRv50CoQa4GOHOw8Slps3PVZKjpr2Umk5yMrCg3G988CAt9zl7ZPSd73m5EiuTUtjQhaYEE9hdO/8r1GG' +
  '3L8Xt9JyHeigkPp59hB+FZWrrwzqSmfQ+E+VP3TB1f5xdBYzTWgGTrys2zc7ihlCUJpJMyY1GqwBlZv+k/GmcH3OsZMuzKWS6DmM4gzsJahON2Yrq2kH' +
  'jePleQFrS8hDHzwwlErBSSxmgKfzzKVXoBRgeRjIwWL/c5WHIw2Wc6oN1b/Hs3RQu58fhN6JWcXIViKoMvtXD8Xtl+urGXYYzZMtVfQaXKZdoLFu8aHH' +
  'MG5xargOByPDo5qqYSVbr1X/rZVB4+BxDxj54Dn0bke+edTqjwc//++KiszS/OeTDeIokxcdUCS0TYIJEVHe4T1pPoXnyRASHnuJE0eprLk45URjuh2r' +
  'twHeUfTXMRYn+RVcBGryI/t3n6gZASolvjAs6scxGzPu5JhJxBehDJkwjdpkl/3k4vIPPIdEfW6MRAqrod21sA5Z8cwRFqM7HELE5vrCCaXTIKPVQ3u9' +
  '04FgV5nriPHMBoyjY5exupXrO/Kiip5mXpgjEf8PDFUVZTpBUfHQ/Tn96CPSLO7YIu1apJZxPsfakY3VOwtCQ+E/P0NKmpjNR5VqpJ5Ikam1PKxoYnQI' +
  'iaBXKDqXE6G/y2AxLASPDT2GLPG1QdmB5z7LEU1Zr/oOuFG95bvoFGLNv3VZ4ZRqrQ8gf8F1Q2fAfefNqID0Ry/LJ4rcpS738d784MXxU653v58URIuQ' +
  'Ne0LyynDiLhckO/WK/2jj7fG22DgbRP5LbLEEDsHnXSrVB1UADjjrruH+i/2VN1VHf++Ogz0Gf+Gia0cuhKNPKs++XCeBlUm2ZinXowCLWuahXmYiCok' +
  'McvVZ50suIsbfZxcyRc3kpOKpfWib6gyChn8d+g8KW3FHh51cCC7d9LjrFBHDRXWX1RpvY2Gpjx///G1WRypuDrHALG2rHNgbHWfVhhfg1jC0gyiGfuL' +
  'ua3sPJuTmQr0FY6gFRVYAN1TSIucG8Lopv1B1D/L/hYx+KeRYq/MYxkp33OBz0KdSNuQtdNLtLiVtcYFYBZyCw09LgnxSbWDY73remVSy4wWZtZauCC5' +
  'PfhHvoApIgOnGCGqpvgiUeCKvcIzE2Ma7543XUV9W6HAGG5yjdT3GTE5LqvSalU1FcGuc6qEOoG+veCfjvHmx5OtULy7LkZFX3nTOoCSpZEFJYgNp8H5' +
  'wfDywc+JMir9FScaF6iQEMYQb7i21MZ8jQ8h5hFoQZytaUdILLSYpvj1mzMNcvbJZQuvyvM7lvvXAQbyJEJyFrpaYJHnDFJBYvt7xW26ZnWpDevRN5Z8' +
  'xczDHnuHYmzFB38pMONq5ePvr88vUUdIUtuUfYM0lxWAgknFAeNJ5YNjeJC0hN3dFEQCsWP6lumSIRo5dqHrjtvZgamY9f6iapbwMbQi7v6Rq5r5bsip' +
  '2tkRxirMVKgAkQlkLnPW7Tl09A7iHqakA7yNmv64dMFazDIFsxRtOTQGNdxsA2ILtFFBuZXCXdCfAhpvRC1T/e5BH6KERwNWky/8gejhN3AaBw1+isiV' +
  'n1MhOSygE4dxf3hI/BPKXw3E7W73FnE7QxyYddiDa5nLJdpxEAh6ZhzS26GGuJWG3hL/fDjJVTCyuYDx8K2bOJWasz078mgK2fEGyEsU9a+50bDcp/uY' +
  'cjRZH62n7ocfiCqHMsC/HsjVCFIWkYhfGaTdql9g/mnnlRkhF0aFyE/7wDjFem9En4DaFhRKLG87WAStCzYw5HOsYdPLg7rzE+N5rsMahYsKgvwjgy4v' +
  't4bp5/7Zg/92rscMIKoL5nMyiftjmuA3Bx+O7L97vaG+N3iJii1wug7tQgyFyZTnOZ7SwrJoHRh/a0MWqajMl6PqGlRjobDJjFvM1tCCNGuJiXtVa5rC' +
  'Iz1jiqx4JegU5mJeD04ncWhroQVTRtgQANOK3tqMKXlc5uz6SeXZFs4nUIU87j8S9v8GJh94Qw1yKAB1w9WczC8BVMzHnezXLO8jz46PNCmQhhd420oy' +
  '+UGiPLNX/Dtr2R94eegFCz7Cspv7xgjy44LEfw8CYV+f45nu46DDWkLYXPgSrWJu4OxQDD7P+89jDFfyJo/iyx6AfSopY2Uj5npVtlQWTiV0AuPTiR53' +
  'lQ3UnLKNKQoyhpl+gP/MTtoAWdelyzWZuTraegDcBEmOF5S4F3nqIfPRWOcVOrTtPL5FNSOirtBWBblpuvn9ZqJ2ldj2XEsLRytrQDzZ14UP4+Q7gWKo' +
  'URZHR1Lm/csqYXxtuR6BziFUz3nlhwosO4TrRofDwVLaW5PHg//jzu+4P4eWDnxJkTJa5KD1wL0X+tmm5INRbt2yK3Q2FdAP9/VPPwmypdEu+fbmfRBu' +
  'McXonDGBuOeDWV2+wpS7B+s67L+/3DcCGW9s9BMYfHxNfuRhMAAS4CL4IX3LFpR50KLkNFh62FX9j2wrPcAKBGGo/f2l0eThbSo2MQ4jFRkbC/kxNYH6' +
  'ol+hvIb3nACT+onBdmUklxXVsNsRwsLPyn89+AppOqAm69smXct14Ej36/zwf1tRx73ZhiReUyheP/PMJmSrgMf/Rbm9+2/oewuzA7nfLc+M20n5uohk' +
  '6JD0yyVmm9BKP0dYBkil0hk3tqt8Z1saNXlE1rTq7uwi/oOoMCLE10D6LITHg8DytKUFkKNJO9vTBPCx0Rmye+PvF239yQG0CRNtczZ6WQb9bji69Gg1' +
  'eptq2mIqOmbxXjcT9WqOtWDETIPVX31kwwFelG9mxehlcJB3XFKw6FKlDabbg3VT9bIsN5GQUpR0lEfIBsZ5zx0bKo38RCoUp6N/XlVxEelBtSyteBsI' +
  'tzPZJMu+yRxjYd9HqaA+FVvnAy20qII0jjckXCzdLWdHcsj9EwfuxVhLHbvS/df64mGi3kMIprw9an2nCaWEJKosHj6VDeFD9cTiaOMiyRRERNNF8X2G' +
  'Gt8tlK8zX0aVrXlf53yaGtUlkgWeFqWCqydYIxhXpsXQhESgnnzaWJjLfSgfB09i5BjACyQTbpM/2QKuTM4E6E5vPPGTh6LXhIZhWXLA5J8/4FRBg3y0' +
  'Akflacei4w4OiKBliOdfyjZzbrdOvXih5RirLsI876gALiLOA5fa1QLqoVhaywd5OxEbuQEqZ/epc/vFZ+vF1+dL9ATJp+Bl1VLjjt+mJYl/NGBLdYrR' +
  'OF0bzuPz9+FfQ/wEJAZnv9a1OKKdyBCtKigeWM3WV/D3vX7dCuh4sJM5BkSJrT3yEfiwWzJywHHAySfksPeyJwjoKLPwE1MjyMTA2lk4exZOFE4gHaj2' +
  'xQwC4frzvt3keDQmO7uZZLUjjWpeX0iyNNLizUun8wmoi2g0QhNN8bzZQ1wvLjFpZBla05KZ1aENe9O4Sh8s3Q0humjWNDfLgnwcJYUHr0u2NmgLs97s' +
  'yrPEcRXvrSXAJJW2qbYk6eq5RJt1wWDPPWV1TV1FFC5gdxZVT7Z6zk8F3P0DbX5KhR8tVe6AdQh0Q6niLY5ZXAmpPFnL1dIZsk5q3vl4k96Cc0aGpsJ5' +
  'R+bWu/e9YjfJKvBlaKMOPWdSLZWySlx64GZ6nSBZFDFpz6+iO9dKFTyYnZuLfP8vmS4ZYL3L6nAJaPwOUJ0wicyEIB0WI8LJ+HykhGewlZimdvlhDZIh' +
  'RwDe2eMr4Zkp5ij8O5PEcKOza3LZ3tmAE8RSIo+uy6SJV6w1cu9hTpCUexypy0kMbLcUhPbBJGPP1GunyYOZ+6YXbxbkwAMQkJNIUBaNkxFKhYCv6UyZ' +
  '6Ruc/Iu6AvNWu0ukEaDixYrVDzHFtm3mIIxlbPtEkUa/bpBGtD6TWwyze6WyJwaK89Jd75B/9Dwg+mDz6YWe5UkE65xgu8302vI4Ai4KnXTOR6gsgW0N' +
  '6y2HNu2etbD4UfZ5/8LZGMG0ycxCMxmmREQrRhDXGqxAAAAA';
/* 左上のアイコンにも同じ絵を使う */
const topIconEl = document.getElementById('topIcon');
if (topIconEl) topIconEl.src = QR_LOGO_SRC;
let qrLogoImage = null;
let qrLogoReady = null;
function loadQrLogo() {
  if (!qrLogoReady) {
    qrLogoReady = new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        if (img.naturalWidth > 0 && img.naturalHeight > 0) {
          qrLogoImage = img;
          resolve(true);
        } else {
          qrLogoImage = null;
          resolve(false);
        }
      };
      img.onerror = () => { qrLogoImage = null; resolve(false); };
      img.src = QR_LOGO_SRC;
      if (img.complete && img.naturalWidth > 0 && img.naturalHeight > 0) {
        qrLogoImage = img;
        resolve(true);
      }
    });
  }
  return qrLogoReady;
}
loadQrLogo();
function drawQrLogo(ctx, canvas, qr, top, qrPx, opts) {
  if (!ctx || !canvas || !qrLogoImage
      || !(qrLogoImage.naturalWidth > 0) || !(qrLogoImage.naturalHeight > 0)
      || !(qrPx > 0)) return false;
  /* QRの一辺（周囲の白い余白を含む）に対して白い正方形は28.3%、
   * アイコンはその88%以内。アイコン無しのQRは出さない。
   * 空QRラベルだけ、白い正方形の大きさを指定できる（opts.boxPx） */
  const box = Math.round((opts && opts.boxPx) || qrPx * 0.283);
  const boxX = (canvas.width - box) / 2;
  const boxY = top + (qrPx - box) / 2;
  const max = box * 0.88;
  const ratio = Math.min(max / qrLogoImage.naturalWidth, max / qrLogoImage.naturalHeight);
  const w = qrLogoImage.naturalWidth * ratio;
  const h = qrLogoImage.naturalHeight * ratio;
  if (!(box > 0) || !(w > 0) || !(h > 0) || !isFinite(w) || !isFinite(h)) return false;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(boxX, boxY, box, box);
  ctx.drawImage(qrLogoImage, (canvas.width - w) / 2, top + (qrPx - h) / 2, w, h);
  return true;
}
function qrRoundedRectPath(ctx, x, y, w, h, r) {
  const radius = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.arcTo(x + w, y, x + w, y + radius, radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.arcTo(x + w, y + h, x + w - radius, y + h, radius);
  ctx.lineTo(x + radius, y + h);
  ctx.arcTo(x, y + h, x, y + h - radius, radius);
  ctx.lineTo(x, y + radius);
  ctx.arcTo(x, y, x + radius, y, radius);
  ctx.closePath();
}
/* 注文メモリーと同じ21番：丸い点を半径1マスの0.43倍で描く。
 * 色は中心からの四角い距離
 * d = max(|x-cx|, |y-cy|) / (N/2) とし、t = max(0, (d - 0.38) / 0.62) を
 * 0〜1に収めて、明るいオレンジ #cd5200 から黒 #111111 へ混ぜる。
 * 中の四角は明るいオレンジのまま、外へ急に黒くなる。
 * 3つの目印は黒 #111111 で、外側の丸い四角の角丸は1.7マス分、
 * 白い内側は1.2マス分、真ん中の丸は半径1.5マス分。
 * QRの一辺760pxの中に周囲4マス分の白い余白を含め、誤り訂正Hのまま描く。
 * 中身・行き先・容量判定は変えず、見た目だけを変える */
function drawQrPattern21(ctx, qr, left, top, qrPx, opts) {
  if (!ctx || !qr || !Array.isArray(qr.modules) || !(qr.size > 0) || !(qrPx > 0)) return false;
  const size = qr.size;
  if (qr.modules.length !== size
      || qr.modules.some((row) => !Array.isArray(row) || row.length !== size)) return false;
  const cell = qrPx / (size + 8);
  const originX = left + cell * 4;
  const originY = top + cell * 4;
  const isFinder = (x, y) => (x < 7 && y < 7)
    || (x >= size - 7 && y < 7)
    || (x < 7 && y >= size - 7);
  const cx = (size - 1) / 2;
  const cy = (size - 1) / 2;
  const dotColor = (x, y) => {
    const d = Math.max(Math.abs(x - cx), Math.abs(y - cy)) / (size / 2);
    const t = Math.min(1, Math.max(0, (d - 0.38) / 0.62));
    const rgb = QR_PATTERN21_INNER.map((v, i) =>
      Math.round(v + (QR_PATTERN21_OUTER[i] - v) * t));
    return 'rgb(' + rgb.join(',') + ')';
  };
  qr.modules.forEach((row, y) => {
    row.forEach((dark, x) => {
      if (!dark || isFinder(x, y)) return;
      ctx.fillStyle = dotColor(x, y);
      ctx.beginPath();
      ctx.arc(originX + (x + 0.5) * cell, originY + (y + 0.5) * cell,
        cell * 0.43, 0, Math.PI * 2);
      ctx.fill();
    });
  });
  [[0, 0], [size - 7, 0], [0, size - 7]].forEach(([fx, fy]) => {
    const x0 = originX + fx * cell;
    const y0 = originY + fy * cell;
    ctx.fillStyle = QR_PATTERN21_FINDER_COLOR;
    qrRoundedRectPath(ctx, x0, y0, cell * 7, cell * 7, cell * 1.7);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    qrRoundedRectPath(ctx, x0 + cell, y0 + cell, cell * 5, cell * 5, cell * 1.2);
    ctx.fill();
    ctx.fillStyle = QR_PATTERN21_FINDER_COLOR;
    ctx.beginPath();
    ctx.arc(x0 + cell * 3.5, y0 + cell * 3.5, cell * 1.5, 0, Math.PI * 2);
    ctx.fill();
  });
  return true;
}
function syncQrSegButtons() { /* QR作成の選択肢はなくした。ボタン1回でサーバー方式のQRを表示する */ }
/* 閲覧できる時間は廃止。QR作成画面にも選択肢は出さない */
function syncQrViewMinutes(m) { return; }
/* QRコードを作った直後に、QRの行き先を別タブで強制的に開く。
 * 一度オンラインで開いた端末でないと、オフラインで約100文字が
 * 表示されないため、開き忘れをなくす（確認作業も兼ねる）。
 * ブラウザにブロックされた時は false を返し、画面のボタンで開いてもらう */
function forceOpenQrPage(url) {
  try {
    /* 確認のため開いた別ページだと分かる印を付ける（QR自体の行き先は変えない）。
     * 別ページ側で「別ページで開いている／オフラインで約100文字表示可能／
     * このページを閉じても大丈夫」と表示し、戻るボタンも出すため。
     * 戻るボタンで元のタブへ戻れるよう、opener は残す（行き先は自分の別ページ） */
    const hashAt = String(url).indexOf('#');
    const base = hashAt >= 0 ? String(url).slice(0, hashAt) : String(url);
    const hash = hashAt >= 0 ? String(url).slice(hashAt) : '';
    const checkUrl = /[?&]check=/.test(base) ? url
      : base + (base.indexOf('?') >= 0 ? '&' : '?') + 'check=1' + hash;
    const w = window.open(checkUrl, '_blank');
    if (!w) return false;
    return true;
  } catch (e) { return false; }
}
/* 印刷案内：実際のマス数から、QR本体は最低3cm（65マスで3cmが
 * 実物で読み取り確認済みの目安）、マスが多い場合は1マス約0.46mmを
 * 保つようそれ以上（97マスならQR本体4.5cm以上）。
 * QR本体は保存画像の横約75.8%（65マスの場合910/1200）なので、
 * 画像全体の横幅目安も示す */
function qrSheetSizeValue(sizeCm) {
  return Number(sizeCm) === 5 ? 5 : 3;
}
function qrPrintGuideText(size, sizeCm) {
  const modules = Math.max(1, parseInt(size, 10) || 1);
  const selectedCm = qrSheetSizeValue(sizeCm === undefined ? qrSheetSizeCm : sizeCm);
  const recommendedCm = Math.max(3, Math.ceil(modules * 0.046 * 2) / 2);
  const imgCm = Math.ceil((selectedCm / 0.758) * 10) / 10;
  const recommendedText = Number.isInteger(recommendedCm) ? String(recommendedCm) : recommendedCm.toFixed(1);
  const caution = selectedCm < recommendedCm
    ? `このQRは${modules}マスで細かいため、${selectedCm}cmだと読みにくい場合があります。5cmがおすすめです。`
    : '';
  return `9個シートはA4に100%で印刷するとQR本体が${selectedCm}cmになります。読み取り目安はQR本体${recommendedText}cm以上です。${caution}1個保存の画像は、QR本体を${selectedCm}cmにするなら全体の横幅は約${imgCm.toFixed(1)}cmです。周りの白い余白は切らないでください。`;
}
function syncQrSizeUi() {
  qrSheetSizeCm = qrSheetSizeValue(qrSheetSizeCm);
  document.querySelectorAll('[data-qr-size]').forEach((btn) => {
    const on = Number(btn.dataset.qrSize) === qrSheetSizeCm;
    btn.classList.toggle('on', on);
    btn.setAttribute('aria-pressed', on ? 'true' : 'false');
  });
  const hint = $('#qrSave9Hint');
  if (hint) hint.textContent = `A4に100%で印刷するとQR本体が${qrSheetSizeCm}cmになります。切って貼れます。`;
  const pickHint = $('#qrPickHint');
  if (pickHint) {
    pickHint.textContent = `並べたいメモリーを最大9個まで選んでください。QR作成済みのメモリーだけ選べます（まだのメモリーは、先にカードの「⋯」→「QRコードを作る」で作ってください）。保存する時に、各QRの中身は今の内容に更新されます。A4に100%で印刷するとQR本体が${qrSheetSizeCm}cmになります。`;
  }
  const printHint = $('#qrPrintHint');
  if (printHint && qrCurrentModules) printHint.textContent = qrPrintGuideText(qrCurrentModules);
}
function setQrSheetSizeCm(sizeCm) {
  qrSheetSizeCm = qrSheetSizeValue(sizeCm);
  syncQrSizeUi();
  return qrSheetSizeCm;
}
/* QRを作れなかった時は、画面を開いたまま生成失敗と分かる表示にする */
function showQrFailure(m, message) {
  qrCurrentUrl = ''; /* 前に作ったQRのURLを残さない */
  $('#qrName').textContent = displayTitle(m) || '金型メモリー';
  $('#qrName').hidden = false;
  qrCurrentCaption = qrCaptionOf(m);
  if ($('#qrCaption')) {
    $('#qrCaption').textContent = qrCurrentCaption;
    $('#qrCaption').hidden = true;
  }
  $('#qrCanvas').hidden = true;
  $('#qrSave').hidden = true;
  if ($('#qrSave9')) $('#qrSave9').hidden = true;
  if ($('#qrSave9Hint')) $('#qrSave9Hint').hidden = true;
  if ($('#qrSizeRow')) $('#qrSizeRow').hidden = true;
  if ($('#qrOpenCheck')) $('#qrOpenCheck').hidden = true;
  $('#qrCopy').hidden = true;
  if ($('#qrPrintHint')) $('#qrPrintHint').hidden = true;
  syncQrViewMinutes(null);
  const hint = $('#qrHint');
  if (hint) {
    hint.textContent = message || 'QRを作れませんでした。文字を短くしてください。';
    hint.hidden = false;
  }
  $('#qrModal').hidden = false;
}
async function openQr(id, mode) {
  busy(true, 'QRコードを作っています…');
  try {
    await nextPaint();
    return await openQrInner(id, mode);
  } finally { busy(false); }
}
async function openQrInner(id, mode) {
  const m = manualById(id);
  if (m && m.example) return toast('作例のQRコードは作れません');
  if (!m || m.qrView || state.qrView) return toast('QRから開いているため、QRコードは作れません');
  const issue = qrIssueCheck(m);
  if (!issue.canIssue) {
    qrCurrentUrl = ''; /* 前に作ったQRのURLを残さない */
    qrCurrentId = '';
    return bigAlert(issue.overLimit
      ? `文字数が仕様を含めて1000文字を超えています（${issue.count}文字）。QRコードは作れません。1000文字以内に短くしてください`
      : '要約もQRに入りきらないため、QRコードは作れません。名前や仕様を短くしてください');
  }
  if (typeof katagaeQR !== 'function') return toast('QRコードを作れませんでした');
  if (!(await loadQrLogo())) return toast('QRコードを作れませんでした');
  /* 未編集の基本の型替えはどの端末のアプリにも入っているので、内容は入れず
   * このアプリを開いて基本の型替えのガイドが開くQRにする。
   * 編集した基本の型替えと、自分で作ったメモリー（製品名が「基本の型替え」でも）は
   * 内容そのものをQRに入れる */
  const builtinQr = false; /* 基本の型替えもサーバー方式。編集依頼と品質基準がQR先に届く */
  const photoTotal = (m.steps || []).reduce((sum, st) => sum + stepPhotos(st).length, 0);
  /* 選択肢は出さない。ボタン1回で、写真は強制的にサーバー方式にしてQRを表示する */
  /* 編集パスワードが無いと、QRからは見るだけになる。
   * 作る時に設定を促す（設定しない選択もできる）。
   * 「やめる」でQR作成自体をやめる。周りを押しても「設定しない」に決まらない */
  if (!m.pw && !m.builtin) {
    /* 個別パスワードは聞かない。共通パスワードにそろえる */
    const common = await fetchCommonPw();
    if (common) {
      const ok = await ask('共通パスワードを付けますか？\n付けると、共通パスワードを知っている人がQRコードから編集・削除できます。写真・ポイントの追加はパスワードなしでできます。',
        { ok: '共通パスワードを入力する', cancel: '付けない', third: 'やめる', noDismiss: true });
      if (ok === 'third') return toast('QRコードを作るのをやめました');
      if (ok) {
        const pw = await pwAsk('共通パスワード', '共通パスワードを入力してください。', false);
        if (pw === null) return toast('QRコードを作るのをやめました');
        if (!(await verifyCommonPw(pw, common))) { toastWrongPassword(); return toast('QRコードを作るのをやめました'); }
        rememberSessionPw(pw);
        pwUnlocked.add('common');
        m.pw = { salt: common.salt, hash: await pwHash(pw, common.salt) };
        pwEditTokens.set(m.id, await pwEditToken(pw, common.salt));
        saveNow();
      }
    } else {
      const ok = await ask('共通パスワードを設定しますか？\n設定すると、全部のメモリーで共通のパスワードになり、知っている人がQRコードから編集・削除できます。写真・ポイントの追加はパスワードなしでできます。',
        { ok: '設定する', cancel: '設定しない', third: 'やめる', noDismiss: true });
      if (ok === 'third') return toast('QRコードを作るのをやめました');
      if (ok) await setCommonPassword();
    }
  }
  qrCurrentId = id;
  qrPrintSize = '4cm';
  qrCurrentMode = builtinQr ? 'text' : 'server';
  /* パスワード入力を先に終わらせる。ローディングを出してから聞くと
   * 入力画面にローディングが被さってしまうため */
  if (qrCurrentMode === 'server') {
    if (m.pw && !(await ensurePwEditToken(m))) return toast('QRコードを作るのをやめました');
  }
  busy(true, photoTotal ? '写真を暗号化してアップロードしています…' : 'QRコードを作っています…');
  let url = null;
  try {
    url = builtinQr ? QR_BASE + '#builtin'
      : qrCurrentMode === 'server' ? await makeServerQrUrl(m, qrPrintSize)
      : await makeQrUrl(m, qrCurrentMode, qrPrintSize);
  } catch (e) {
    busy(false);
    toast(e && String(e.message || '').startsWith('photo unreadable')
      ? photoUnreadableText(e, 'QRを作ることが')
      : e && e.message === 'pw-cancel'
        ? 'QRコードを作るのをやめました'
        : e && String(e.message || '').startsWith('upload-limit')
          ? uploadLimitText(e)
          : 'サーバーにアップロードできませんでした。ネット接続を確認して、もう一度押してください');
    return;
  }
  busy(false);
  if (!url) {
    syncQrSegButtons(builtinQr, photoTotal);
    showQrFailure(m, 'QRを作れませんでした。文字を短くしてください。');
    return;
  }
  $('#qrCanvas').hidden = false;
  $('#qrName').hidden = true;
  if ($('#qrCaption')) $('#qrCaption').hidden = true;
  $('#qrSave').hidden = false;
  if ($('#qrSave9')) $('#qrSave9').hidden = false;
  if ($('#qrSave9Hint')) $('#qrSave9Hint').hidden = false;
  if ($('#qrSizeRow')) $('#qrSizeRow').hidden = false;
  if ($('#qrOpenCheck')) $('#qrOpenCheck').hidden = false;
  $('#qrCopy').hidden = false;
  /* 真ん中のアイコンで隠れる分を補うため、誤り訂正は一番強いH固定にする。
   * Hに入り切らなければQへ落とさず、生成失敗として分かる表示にする */
  qrCurrentUrl = url;
  qrCurrentTitle = displayTitle(m) || '金型メモリー';
  qrCurrentCaption = qrCaptionOf(m);
  $('#qrName').textContent = qrCurrentTitle;
  if ($('#qrCaption')) $('#qrCaption').textContent = qrCurrentCaption;
  syncQrSegButtons(builtinQr, photoTotal);
  const canvas = $('#qrCanvas');
  const qr = drawQrImageCanvas(canvas, qrCurrentTitle, qrCurrentCaption, url);
  qrCurrentModules = qr ? qr.size : 0;
  if (!qr) {
    syncQrSegButtons(builtinQr, photoTotal);
    showQrFailure(m, 'QRを作れませんでした。文字が多すぎてQRに入りきりません。文字を短くしてください。');
    return;
  }
  const printHint = $('#qrPrintHint');

  if (printHint) {
    printHint.textContent = qrPrintGuideText(qr.size);
    syncQrSizeUi();
    printHint.hidden = false;
  }
  const hint = $('#qrHint');
  if (hint) {
    hint.textContent = (qrPhotoInfo.editable
      ? '共通パスワードを知っている人は、QRから編集・削除できます。追加はパスワードなしでできます'
      : 'パスワードが無いため、QRからは編集・削除はできません。追加はパスワードなしでできます');
    hint.hidden = false;
  }
  syncQrViewMinutes(m);
  $('#qrModal').hidden = false;
  /* 作った直後に強制的に開く。QRの画面は残すので、戻れば画像を保存できる。
   * ブロックされた時は、ボタンで開くよう知らせる */
  const opened = forceOpenQrPage(url);
  if (hint) {
    hint.textContent += opened
      ? '。確認のため別ページで開きました。別ページに「オフラインで約100文字表示可能」と出たら、このページに戻って画像を保存してください'
      : '。下の「開いて確認する」を押してください。押さないと、この端末ではネットが無い時に表示されません';
    hint.hidden = false;
  }
}
/* QRの画面を閉じる。置き場をQR先行で作った時は、閉じたら内容の入力へ進む */
function closeQrModal() {
  $('#qrModal').hidden = true;
  if (state.qrFirstEditId) {
    const id = state.qrFirstEditId;
    state.qrFirstEditId = '';
    if (manualById(id)) openEditor(id, true);
  }
}

/* 通常QR画像をキャンバスに描く。空QRとまったく同じ文字にする。
 * 上は「KANAGATA MEMORY」、下は「困ったらここ」。名前はプリントしない。
 * 1個表示・同じQR9個シート・選んだメモリーのシートで同じ絵を使う。
 * QR本体（黒い模様の部分）のピクセル数を canvas._qrBlackPx に残し、
 * シート側でA4・100%印刷で選んだ大きさ（3cm／5cm）になる倍率にする。
 * 描けなければ null */
/* QRラベルの外寸は空QR・通常QRとも全部同じ。
 * QR本体（黒い模様）の幅もマス数によらず910pxにそろえるので、
 * シートでも外寸とQR本体の大きさが同時にそろう */
const QR_LABEL_W = 1200;
const QR_LABEL_H = 1460;
const QR_LABEL_QR_Y = 250;
const QR_LABEL_CAPTION_Y = 1382;
const QR_LABEL_BLACK_PX = 910;
function qrLabelGeometry(qr) {
  const qrPx = QR_LABEL_BLACK_PX * (qr.size + 8) / qr.size; /* 周囲4マス分の白い余白を含む */
  return { qrPx, qrX: (QR_LABEL_W - qrPx) / 2, qrY: QR_LABEL_QR_Y, blackPx: QR_LABEL_BLACK_PX };
}
function drawQrImageCanvas(canvas, title, caption, url, opts) {
  const qr = drawEmptyQrLabelCanvas(canvas, url);
  if (qr) canvas._qrBlackPx = canvas._emptyQrBlackPx;
  return qr;
}
/* QRラベル（通常・空QR共通）。QR本体は注文メモリーと同じ21番のドット柄で、色は金型のオレンジ。
 * 黒背景、上に小さく字間広めの英字「KANAGATA MEMORY」、QR（白い余白を
 * 4マス分残す）、下に小さく字間広め「困ったらここ」（！なし、太字にしない）。
 * 通常QRと同じ1200×1460で描き、QR本体（黒い模様の部分）のピクセル数を
 * canvas._emptyQrBlackPx に残す。9個シート側でこれを使って、
 * A4・100%印刷でQR本体が3.0cmになる倍率にする。描けなければ null */
function drawEmptyQrLabelCanvas(canvas, url) {
  const qr = katagaeQR(url, QR_TARGET_LEVEL);
  if (!qr || qr.size > QR_TARGET_MAX_MODULES) return null;
  canvas.width = QR_LABEL_W;
  canvas.height = QR_LABEL_H;
  const { qrPx, qrX, qrY, blackPx } = qrLabelGeometry(qr);
  canvas._emptyQrBlackPx = blackPx;
  canvas.setAttribute('aria-label', '困ったらここ。真ん中に金型メモリーのロゴが入ったQRコード。');
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#111111';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(qrX, qrY, qrPx, qrPx);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  /* 字間を広げて中央に描く */
  const fillTrackedText = (text, y, font, tracking, color) => {
    ctx.font = font;
    ctx.fillStyle = color;
    const chars = Array.from(text);
    const widths = chars.map((ch) => ctx.measureText(ch).width);
    const total = widths.reduce((a, b) => a + b, 0) + tracking * (chars.length - 1);
    let x = (canvas.width - total) / 2;
    chars.forEach((ch, i) => {
      ctx.fillText(ch, x, y);
      x += widths[i] + tracking;
    });
  };
  /* 英字は通常QRの名前と同じ上部ゾーン中央 */
  fillTrackedText('KANAGATA MEMORY', QR_LABEL_QR_Y / 2,
    '500 56px "Noto Sans JP", sans-serif', 18, '#e8e8e8');
  fillTrackedText('困ったらここ', QR_LABEL_CAPTION_Y,
    '500 76px "Noto Sans JP", sans-serif', 16, '#ffffff');
  if (!drawQrPattern21(ctx, qr, qrX, qrY, qrPx)
      || !drawQrLogo(ctx, canvas, qr, qrY, qrPx, { boxPx: qrPx * 0.283 })) return null;
  return qr;
}
/* 9個シートで選べるか：この端末でQRを作ったメモリーだけ。
 * 未作成・別端末作成（削除トークン無し）は選べない */
function qrPickState(m) {
  const prev = lastServerQrEntry(m.id);
  if (!prev) return { ok: false, note: 'QR未作成' };
  if (!serverDeleteTokens()[prev.id]) return { ok: false, note: 'この端末で作ったQRではありません' };
  if (!qrIssueCheck(m).canIssue) return { ok: false, note: '文字数が多すぎます' };
  return { ok: true, note: '' };
}
function qrPickSelectedIds() {
  return Array.from(document.querySelectorAll('#qrPickList input[type="checkbox"]:checked'))
    .map((el) => el.value);
}
function syncQrPickCount() {
  const n = qrPickSelectedIds().length;
  const el = $('#qrPickCount');
  if (el) el.textContent = n ? n + '個選んでいます（最大9個）' : 'まだ選んでいません';
  const btn = $('#qrPickSave');
  if (btn) btn.disabled = !n;
}
function openQrPick() {
  if (state.qrView) return toast('QRから開いているため、使えません');
  const list = $('#qrPickList');
  if (!list) return;
  list.innerHTML = '';
  visibleManuals().forEach((m) => {
    const st = qrPickState(m);
    const row = document.createElement('label');
    row.className = 'qr-pick-row' + (st.ok ? '' : ' is-off');
    const cb = document.createElement('input');
    cb.type = 'checkbox'; cb.value = m.id; cb.disabled = !st.ok;
    cb.addEventListener('change', () => {
      if (cb.checked && qrPickSelectedIds().length > 9) {
        cb.checked = false;
        toast('最大9個までです');
      }
      syncQrPickCount();
    });
    const name = document.createElement('span');
    name.textContent = displayTitle(m) || '（無題のメモリー）';
    row.appendChild(cb); row.appendChild(name);
    if (!st.ok) {
      const note = document.createElement('span');
      note.className = 'qr-pick-note';
      note.textContent = '（' + st.note + '）';
      row.appendChild(note);
    }
    list.appendChild(row);
  });
  if (!list.children.length) list.textContent = 'メモリーがありません';
  syncQrPickCount();
  syncQrSizeUi();
  $('#qrPickModal').hidden = false;
}
async function saveQrPickSheet() {
  const ids = qrPickSelectedIds().slice(0, 9);
  if (!ids.length) return toast('メモリーを選んでください');
  if (!(await loadQrLogo())) return toast('QRコードを作れませんでした');
  const canvases = [];
  busy(true, 'QRを作っています…');
  try {
    for (const id of ids) {
      const m = manualById(id);
      if (!m) continue;
      /* 既存QRの同じ番号・鍵のまま中身を今の内容に更新してURLを得る */
      const url = await makeServerQrUrl(m, '4cm');
      if (!url) throw new Error('qr-fail:' + (displayTitle(m) || 'メモリー'));
      const canvas = document.createElement('canvas');
      if (!drawQrImageCanvas(canvas, displayTitle(m) || '金型メモリー', qrCaptionOf(m), url)) {
        throw new Error('qr-fail:' + (displayTitle(m) || 'メモリー'));
      }
      canvases.push(canvas);
    }
  } catch (e) {
    busy(false);
    const msg = String((e && e.message) || '');
    toast(msg.startsWith('qr-fail:')
      ? '「' + msg.slice(8) + '」のQRを作れませんでした。文字を短くしてください'
      : msg === 'pw-cancel'
        ? 'やめました'
        : 'サーバーにアップロードできませんでした。ネット接続を確認して、もう一度押してください');
    return;
  }
  busy(false);
  if (!canvases.length) return toast('QRを作れませんでした');
  makeQrSheet9From(canvases, { sizeCm: qrSheetSizeCm }).toBlob((blob) => {
    if (!blob) return toast('画像を保存できませんでした');
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'QR-9個-A4-' + qrSheetSizeCm + 'cm.png';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    $('#qrPickModal').hidden = true;
    toast(canvases.length + '個並べた画像を保存しました。A4に100%で印刷するとQR本体が' + qrSheetSizeCm + 'cmになります');
  }, 'image/png');
}
/* まとめて発行：中身のない別々のQRを9個作ってA4シートで保存する。
 * 先に貼っておき、あとからQRを読んで中身を入れる。編集パスワードは
 * 発行時ではなく、最初に中身を登録する時に設定する（登録した人だけが
 * その後編集できる）。発行した空のQRはホームには出さず、一覧で見る */
let bulkQrBusy = false;
let bulkQrFailed = false;
async function issueBulkQr() {
  if (bulkQrBusy) return;
  if (state.qrView) return toast('QRから開いているため、使えません');
  if (editLockOn()) return editLockedToast();
  bulkQrFailed = false;
  const choice = await ask('中身のないQRコードを9個まとめて発行します。\nQR本体の大きさを選んでください。A4に100%で印刷した時の大きさです。\n印刷して貼っておき、あとからQRを読んで中身を入れられます。\n登録はパスワードなしでできます。削除・書き換えだけ共通パスワードが要ります。',
    { ok: '3cmで発行する', cancel: '5cmで発行する', third: 'やめる', noDismiss: true });
  if (choice === 'third') return;
  setQrSheetSizeCm(choice ? 3 : 5);
  bulkQrBusy = true;
  const made = [];
  const canvases = [];
  busy(true, '空のQRを作っています… 0/9');
  if (!(await loadQrLogo())) { busy(false); bulkQrBusy = false; return toast('QRコードを作れませんでした'); }
  try {
    for (let i = 0; i < 9; i++) {
      busy(true, '空のQRを作っています… ' + i + '/9');
      const m = normalizeManual({ title: '', emptyQr: true, qrOrigin: true, steps: [normalizeStep({})] });
      const url = await makeServerQrUrl(m, '4cm');
      if (!url) throw new Error('qr-fail');
      const canvas = document.createElement('canvas');
      if (!drawEmptyQrLabelCanvas(canvas, url)) {
        throw new Error('qr-fail');
      }
      made.push(m);
      canvases.push(canvas);
    }
  } catch (e) {
    /* 途中まで発行できた分は一覧に残し、シートもその分だけ保存する。
     * 失敗したことは、シート保存の案内で上書きせず最後まで分かる形にする */
    bulkQrFailed = true;
    made.forEach((m) => state.manuals.push(m));
    if (made.length) { saveNow(); renderHome(); }
    if (!canvases.length) {
      busy(false);
      bulkQrBusy = false;
      return bigAlert('空のQRを発行できませんでした。サーバーにアップロードできませんでした。ネット接続を確認して、もう一度押してください');
    }
  }
  if (canvases.length === 9) {
    made.forEach((m) => state.manuals.push(m));
    saveNow();
    renderHome();
  }
  busy(false);
  bulkQrBusy = false;
  makeQrSheet9From(canvases, { emptyLabel: true, sizeCm: qrSheetSizeCm }).toBlob((blob) => {
    if (!blob) return toast('画像を保存できませんでした');
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = '空QR-9個-A4-' + qrSheetSizeCm + 'cm.png';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    if (bulkQrFailed || canvases.length < 9) {
      bigAlert('9個のうち' + canvases.length + '個だけ発行できました。残りは発行できていません。ネット接続を確認して、もう一度「まとめて発行」を押してください。A4に100%で印刷するとQR本体が' + qrSheetSizeCm + 'cmになります');
    } else {
      toast('空のQRを9個発行しました。A4に100%で印刷するとQR本体が' + qrSheetSizeCm + 'cmになります');
    }
  }, 'image/png');
}
function saveQrImage() {
  const canvas = $('#qrCanvas');
  if (!canvas || !qrCurrentUrl) return;
  /* 画面のQRキャンバスには、上の「KANAGATA MEMORY」、QR、
   * 真ん中のアイコン、下の「困ったらここ」が
   * 入っている。そのまま保存し、画面表示と保存画像を同じ形にする */
  canvas.toBlob((blob) => {
    if (!blob) return toast('画像を保存できませんでした');
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    /* 長い名前でもファイル名が255バイトを超えないよう、バイト数で切る */
    let fileBase = qrCurrentTitle.replace(/[\\/:*?"<>|\r\n]/g, '').trim() || 'katagae';
    while (new TextEncoder().encode(fileBase).length > 180) {
      fileBase = Array.from(fileBase).slice(0, -1).join('');
    }
    a.download = fileBase + '-QR.png';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    toast('QRコードの画像を保存しました');
  }, 'image/png');
}
/* A4（2480×3508、300dpi相当）にQR画像を3×3で並べたシートを作る。
 * 通常QRもまとめて発行の空QR（opts.emptyLabel）も、QR本体
 * （黒い模様の部分）が選んだ大きさ（3cm＝354px、5cm＝591px。
 * 1cm=118.11px）になる倍率で描く。黒枠は同じ比率のまま拡大縮小する。
 * 5cmでもラベルは約779×948pxで、3×3の各マス（約827×1169px）に収まる */
function makeQrSheet9From(list, opts) {
  const sizeCm = qrSheetSizeValue(opts && opts.sizeCm);
  const targetBlackPx = Math.round(sizeCm * 118.11);
  const sheet = document.createElement('canvas');
  sheet.width = 2480; sheet.height = 3508;
  sheet._qrSheetSizeCm = sizeCm;
  sheet._qrBlackPx = targetBlackPx;
  const ctx = sheet.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, sheet.width, sheet.height);
  const cellW = sheet.width / 3, cellH = sheet.height / 3;
  const fitScale = (src) => {
    const blackPx = src._qrBlackPx || src._emptyQrBlackPx;
    return blackPx ? targetBlackPx / blackPx : Math.min(targetBlackPx / 910, (cellH - 24) / src.height);
  };
  const items = list.slice(0, 9).map((src, i) => {
    const sc = fitScale(src);
    return { src, i, w: src.width * sc, h: src.height * sc, r: Math.floor(i / 3), c: i % 3 };
  });
  /* 5cmでは通常の3等分だと左右の余白が約2mmしかなく、プリンターの
   * 印刷できない縁で切れる恐れがある。列の間を詰めて左右に約5mm残す */
  const maxW = Math.max(...items.map((x) => x.w), 0);
  const maxH = Math.max(...items.map((x) => x.h), 0);
  const edge = 59; /* 約5mm */
  const compactX = maxW > cellW - edge * 2;
  const compactY = maxH > cellH - edge * 2;
  const gapX = compactX ? Math.max(8, (sheet.width - edge * 2 - maxW * 3) / 2) : 0;
  const gapY = compactY ? Math.max(8, (sheet.height - edge * 2 - maxH * 3) / 2) : 0;
  items.forEach((x) => {
    x.x = compactX ? edge + x.c * (maxW + gapX) + (maxW - x.w) / 2
      : x.c * cellW + (cellW - x.w) / 2;
    x.y = compactY ? edge + x.r * (maxH + gapY) + (maxH - x.h) / 2
      : x.r * cellH + (cellH - x.h) / 2;
    ctx.drawImage(x.src, x.x, x.y, x.w, x.h);
  });
  sheet._qrLabelBoxes = items.map((x) => ({ x: x.x, y: x.y, w: x.w, h: x.h }));
  /* 切り取り線（破線）は黒いラベルの縁に沿わせる。灰色の破線は
   * 黒地でも白地でも見えるので、切り口が分かる */
  ctx.strokeStyle = '#9aa3ab';
  ctx.lineWidth = 3;
  ctx.setLineDash([18, 12]);
  items.forEach((x) => ctx.strokeRect(x.x, x.y, x.w, x.h));
  ctx.setLineDash([]);
  return sheet;
}
function saveQrSheet9() {
  const canvas = $('#qrCanvas');
  if (!canvas || !qrCurrentUrl) return;
  makeQrSheet9From(Array(9).fill(canvas), { sizeCm: qrSheetSizeCm }).toBlob((blob) => {
    if (!blob) return toast('画像を保存できませんでした');
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    let fileBase = qrCurrentTitle.replace(/[\\/:*?"<>|\r\n]/g, '').trim() || 'katagae';
    while (new TextEncoder().encode(fileBase).length > 180) {
      fileBase = Array.from(fileBase).slice(0, -1).join('');
    }
    a.download = fileBase + '-QR-9個-A4-' + qrSheetSizeCm + 'cm.png';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    toast('9個並べた画像を保存しました。A4に100%で印刷するとQR本体が' + qrSheetSizeCm + 'cmになります');
  }, 'image/png');
}
async function copyQrUrl() {
  if (!qrCurrentUrl) return;
  const ok = await copyText(qrCurrentUrl);
  toast(ok ? 'URLをコピーしました' : 'コピーできませんでした');
}

/* QRのデータ（#以降）をアドレスから消す。
 * 残したままだと、リロードするたびにQRのメモリーが再び出てきてしまう。
 * メモリーは読み取り済みで画面の中にあるので、消しても表示は変わらない。
 * 履歴は増やさず、今のアドレスを書き換えるだけにする（戻るボタンでQRに戻らない）。 */
function clearQrHash() {
  try {
    /* 新形式QRはパスに番号と鍵が入っているため、読み込み後はアドレスから消す。
     * ?i=&k= の形も同じ。履歴に鍵を残さない */
    let path = location.pathname || '/';
    if (/^\/(?:view|dougu)\/[A-Za-z0-9_-]{16,64}\.[A-Za-z0-9_-]{16,64}(?:\.\d+)?\/?$/.test(path)) {
      path = path.startsWith('/dougu') ? '/dougu' : '/view';
    }
    const q = new URLSearchParams(location.search || '');
    q.delete('i'); q.delete('k'); q.delete('r'); q.delete('q'); q.delete('check');
    const qs = q.toString();
    history.replaceState(null, '', path + (qs ? '?' + qs : ''));
  } catch (e) { /* noop */ }
}

/* 道具だけバージョン（試し）：使用する道具と置き場だけを残す形の見本。
 * 別ドメインの別ページ（katagae-photos.pages.dev/dougu）から開くと、
 * ホーム画面のアプリではなくブラウザの別ページで同じアプリが開く。
 * （成形クイズのホーム画面アプリが /hide/ 全体を取り込むため、
 *   /hide/dougu/ ではホーム画面のアプリで開いてしまう）
 * 道具名と置き場は見本。 */
function toolsOnlyManual() {
  const m = normalizeManual({
    id: 'qr-view',
    title: '道具だけ（試し）',
    target: '使用する道具と置き場だけを残す形です。道具名と置き場は見本です。',
    sample: true,
    toolsOnly: true,
    steps: [
      { title: '六角レンチセット', desc: '置き場：工具棚の上段（見本）' },
      { title: 'トルクレンチ', desc: '置き場：工具棚の中段（見本）' },
      { title: 'ノギス', desc: '置き場：測定器の引き出し（見本）' },
      { title: 'ウエス', desc: '置き場：成形機の横（見本）' }
    ]
  });
  m.qrView = true;
  return m;
}

/* QRを読み直した時：閲覧できる時間は廃止したため、古い期限で止めない */
function prepareFreshQrManual(m) {
  markQrSession(false);
  state.qrEnded = false;
  if (m) {
    m.qrFreshReset = false;
    m.viewExpired = false;
    m.viewLocked = false;
    m.viewUnlockedAt = null;
    m.viewDeadline = null;
  }
  return m;
}
/* QRコードから開いた時：ガイドを開き、編集ロックON（外せない）にする */
async function openFromQrHash() {
  try {
    return await openFromQrHashInner();
  } catch (e) {
    /* 何が起きてもホームには戻さない。QRの中の文字を表示する */
    showQrTextFallback(plainQrText());
    return false;
  }
}
async function openFromQrHashInner() {
  if (location.hash === '#dougu') {
    /* 道具だけ（試し）：道具名と置き場だけのガイドを開く（編集はできない） */
    clearQrHash();
    const m = prepareFreshQrManual(toolsOnlyManual());
    state.qrView = true;
    state.qrGuideId = m.id;
    state.editingId = null;
    state.editSnapshot = null;
    state.manuals = state.manuals.filter((x) => !x.qrView && x.id !== m.id);
    state.manuals.push(m);
    syncEditLock();
    await openGuide(m.id);
    return true;
  }
  if (location.hash === '#builtin') {
    /* 基本の型替えのQR：このアプリを開いて、基本の型替えのガイドを開く（編集はできない） */
    clearQrHash();
    state.qrView = true;
    state.editingId = null;
    state.editSnapshot = null;
    const basic = prepareFreshQrManual(ensureDefaultManual());
    state.qrGuideId = basic.id;
    syncEditLock();
    await openGuide(basic.id);
    toast('QRから開いています。編集はできません');
    return true;
  }
  const plainText = plainQrText();
  const pathRef = serverQrRefFromLocation();
  if (plainText.indexOf('型替えメモリー') === 0) {
    clearQrHash();
    try {
      const rawManual = manualFromPlainQrText(plainText);
      if (!rawManual) throw new Error('plain');
      /* 新形式QR：番号と鍵はパス側にある。要約文字だけでは全文を取りに行けないため付ける。
       * 閲覧期限のキーが srv:<id> になるよう、期限判定（prepareFreshQrManual）の前に付ける。
       * 後付けだと txt: キーで判定され、期限切れ後に読み直しても復活しなくなる */
      if (!rawManual.photoServer && pathRef) {
        rawManual.photoServer = { url: PHOTO_SERVER_DEFAULT + '/p/' + pathRef.id, key: pathRef.key };
        if (pathRef.rev) rawManual.qrRev = pathRef.rev;
      }
      const m = prepareFreshQrManual(rawManual);
      /* 要約が届いた時は、次に #が落ちた読み取りでも出せるよう保存する */
      if (m.photoServer) {
        qrSummaryCacheSave(serverIdOfUrl(m.photoServer.url), plainText, m.qrRev || m.rev || null);
      }
      state.qrView = true;
      state.qrGuideId = m.id;
      state.editingId = null;
      state.editSnapshot = null;
      state.manuals = state.manuals.filter((x) => !x.qrView && x.id !== m.id);
      state.manuals.push(m);
      syncEditLock();
      await openGuide(m.id);
      toast('QRから開いています。編集はできません');
      if (m.photoServer) downloadServerPhotos(m);
      return true;
    } catch (e) {
      showQrTextFallback(plainText);
      return false;
    }
  }
  if (pathRef) {
    /* #以降（要約文字）が読み取り経路で落ちても、パス側の番号と鍵で
     * 全文と写真を取りに行く。これが新形式QRの本命の経路 */
    clearQrHash();
    try {
      /* オンラインで一度開いた時に保存した要約があれば、先にそれを表示する。
       * オフラインでも約100文字が出るのはこの保存のおかげ */
      const cached = qrSummaryCacheGet(pathRef.id);
      let m = null;
      if (cached) {
        try { m = manualFromPlainQrText(cached.text); } catch (e) { m = null; }
      }
      if (!m) {
        m = normalizeManual({ id: 'qr-view', title: '読み込んでいます…', steps: [] });
        m.qrPathOnly = true;
      }
      m.qrView = true;
      /* 閲覧期限の判定前にサーバー宛先を付ける（期限キーを srv:<id> に揃える） */
      m.photoServer = { url: PHOTO_SERVER_DEFAULT + '/p/' + pathRef.id, key: pathRef.key };
      if (pathRef.rev) m.qrRev = pathRef.rev;
      m = prepareFreshQrManual(m);
      if (cached) m.qrSummaryCachedAt = cached.at || null;
      state.qrView = true;
      state.qrGuideId = m.id;
      state.editingId = null;
      state.editSnapshot = null;
      state.manuals = state.manuals.filter((x) => !x.qrView && x.id !== m.id);
      state.manuals.push(m);
      syncEditLock();
      await openGuide(m.id);
      toast('QRから開いています。編集はできません');
      downloadServerPhotos(m);
      return true;
    } catch (e) {
      showQrTextFallback('');
      return false;
    }
  }
  const hit = /^#qr=([01])\.([A-Za-z0-9_-]+)$/.exec(location.hash || '');
  if (!hit) return false;
  clearQrHash();
  try {
    let bytes = b64urlToBytes(hit[2]);
    if (hit[1] === '1') {
      bytes = await inflateBytes(bytes);
      if (!bytes) throw new Error('inflate');
    }
    const m = prepareFreshQrManual(manualFromQrPayload(JSON.parse(new TextDecoder().decode(bytes))));
    if (!m) throw new Error('payload');
    state.qrView = true;
    state.qrGuideId = m.id;
    state.editingId = null;
    state.editSnapshot = null;
    state.manuals = state.manuals.filter((x) => !x.qrView && x.id !== m.id);
    state.manuals.push(m);
    syncEditLock();
    await openGuide(m.id);
    toast('QRから開いています。編集はできません');
    return true;
  } catch (e) {
    showQrTextFallback('');
    return false;
  }
}
function exitQrView() {
  clearQrHash();
  showQrEnded();
}

/* =========================================================================
   メニュー
   ========================================================================= */
/* シートを開く。汎用の「閉じる」は、写真登録シートのように
 * 選択肢自体が出口になる画面では隠す（迷わないため） */
function showSheetModal(showClose) {
  const close = $('#sheetClose');
  if (close) close.hidden = showClose === false;
  $('#sheetModal').hidden = false;
}
function sheetItem(label, fn, danger, locked) {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'sheet-item' + (danger ? ' danger' : '') + (locked ? ' is-locked' : '');
  b.textContent = label;
  if (locked) {
    b.disabled = true;
    b.setAttribute('aria-disabled', 'true');
  }
  b.addEventListener('click', () => {
    $('#sheetModal').hidden = true;
    if (locked) return;
    fn();
  });
  return b;
}

function sheetLockNote() {
  const p = document.createElement('p');
  p.className = 'sheet-lock-note';
  p.textContent = state.qrView ? 'QRから開いています：編集はできません' : '編集できません：追加・編集・コピー・削除はできません';
  return p;
}

function sheetVersionNote() {
  const p = document.createElement('p');
  p.className = 'sheet-lock-note';
  p.style.textAlign = 'center';
  p.textContent = '金型メモリー ' + APP_VERSION;
  return p;
}

function openDataNote() {
  $('#dataModal').hidden = false;
}

/* 「その他」の中身。JSON・AI清書など、普段使わないものはここへ入れる */
function openOtherMenu(build) {
  const box = $('#sheetItems');
  box.innerHTML = '';
  box.appendChild(sheetItem('‹ 戻る', openMenu));
  build(box);
  box.appendChild(sheetItem('不具合を報告', openBugReport));
  showSheetModal();
}

/* ---------- 共有のメモリー ---------- */
const SHARE_GUIDE_TEXT =
  '【金型メモリーの受け取り方】\n\n' +
  '① 下のURLを開いてください（スマホ・タブレット・PCどれでもOK）\n' +
  'https://yhide917.github.io/hide/katagae/\n\n' +
  '② 画面右上の「⋯」を押して、「その他」→「ファイルから読み込む」を選びます\n\n' +
  '③ 送ってもらったJSONファイル（katagae-all-〇〇.json）を選ぶと、メモリーが入ります\n\n' +
  '写真も、このファイルの中に全部入っています。\n' +
  '読み込んだメモリーはその端末のブラウザの中に保存されます。ホーム画面に追加しておくと、電波がなくても開けます。';

let shareCopyTimer = null;
function openShareGuide() {
  $('#shareModal').hidden = false;
}
async function copyShareGuide() {
  const ok = await copyText(SHARE_GUIDE_TEXT);
  if (!ok) { toast('コピーできませんでした'); return; }
  const b = $('#shareCopy');
  if (b) {
    if (!b.dataset.label) b.dataset.label = b.textContent;
    b.textContent = 'コピーしました';
    clearTimeout(shareCopyTimer);
    shareCopyTimer = setTimeout(() => { b.textContent = b.dataset.label; }, 2000);
  }
  toast('受け取り方の案内文をコピーしました');
}

async function resetManualChecks(id) {
  if (editLockOn()) return editLockedToast();
  const m = manualById(id);
  if (!m || m.qrView) return;
  const ok = await ask('このメモリーの確認チェックと実施記録（初品の記録を含む）をすべてリセットして、最初から始めますか？', { ok: 'リセット' });
  if (!ok) return;
  m.progress = {};
  saveNow();
  if (state.screen === 'guide') {
    state.guideIndex = 0;
    state.guideMode = 'list';
    renderGuide();
    setGuideScrollY(0);
  }
  toast('チェックをリセットしました');
}

/* =========================================================================
   一覧ページ（その他 → 一覧）
   - 開く時に専用パスワードが必須（共通パスワードとは別。ユーザーが決める。
     値はコードに書かず、サーバーにはトークンのハッシュと塩だけ置く）
   - パスワードを知っている人だけ、写真・記録を整理できる
     （登録時のタグも出る。ここで付けたタグはこの端末だけ）
   - この端末のメモリーと、発行したQRへ登録された最新内容を全部出す
   ========================================================================= */
const LIST_TAGS_KEY = 'katagae.listTags.v1';
const LIST_HIDDEN_TAGS_KEY = 'katagae.listHiddenTags.v1';
let listState = null;
let listObjectUrls = [];

function listTagsAll() {
  try {
    const v = JSON.parse(localStorage.getItem(LIST_TAGS_KEY) || '{}');
    return (v && typeof v === 'object' && !Array.isArray(v)) ? v : {};
  } catch (e) { return {}; }
}
function listTagsOf(key) {
  const v = listTagsAll()[key];
  return Array.isArray(v) ? v.map(String).filter(Boolean) : [];
}
function listTagsSave(key, tags) {
  try {
    const all = listTagsAll();
    if (tags.length) all[key] = tags; else delete all[key];
    localStorage.setItem(LIST_TAGS_KEY, JSON.stringify(all));
  } catch (e) { /* noop */ }
}
/* 登録時のタグを一覧で消した分は、この端末だけ隠す（登録内容自体は変えない） */
function listHiddenTagsOf(key) {
  try {
    const all = JSON.parse(localStorage.getItem(LIST_HIDDEN_TAGS_KEY) || '{}');
    const v = all && typeof all === 'object' && !Array.isArray(all) ? all[key] : null;
    return Array.isArray(v) ? v.map(String).filter(Boolean) : [];
  } catch (e) { return []; }
}
function listHiddenTagsSave(key, tags) {
  try {
    const raw = JSON.parse(localStorage.getItem(LIST_HIDDEN_TAGS_KEY) || '{}');
    const all = (raw && typeof raw === 'object' && !Array.isArray(raw)) ? raw : {};
    if (tags.length) all[key] = tags; else delete all[key];
    localStorage.setItem(LIST_HIDDEN_TAGS_KEY, JSON.stringify(all));
  } catch (e) { /* noop */ }
}
/* 一覧に出すタグ：登録時のタグ＋この端末で付けたタグ（隠した分は除く） */
function listEntryTags(entry) {
  if (!entry) return [];
  const hidden = listHiddenTagsOf(entry.key);
  return [...new Set(normalizeTags(entry.manual && entry.manual.tags).concat(listTagsOf(entry.key)))]
    .filter((t) => !hidden.includes(t));
}

async function fetchListPass() {
  try {
    const res = await fetch(photoServerBase() + '/list-pass', { cache: 'no-store' });
    if (!res.ok) return null;
    const out = await res.json().catch(() => ({}));
    return (out.exists && out.salt) ? { salt: out.salt } : null;
  } catch (e) { return undefined; } /* undefined = 通信できず確認できない */
}
/* true=合っている / false=違う / null=通信できず確認できない。
 * トークンは専用ヘッダーではなく本文で送る。専用ヘッダーだと、端末に
 * 残った古い事前確認結果（許可ヘッダー追加前）のせいでブラウザが
 * 通信自体を止め、正しいパスワードでも「違います」になってしまう */
async function verifyListPass(pw, info) {
  try {
    const token = await pwEditToken(String(pw).trim(), info.salt);
    const res = await fetch(photoServerBase() + '/list-pass/check', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token }),
    });
    if (res.ok) return true;
    if (res.status === 403) return false;
    return null;
  } catch (e) { return null; }
}
/* 専用パスワードの設定・変更。文字も使える（四桁制限なし） */
async function setListPasswordFlow(currentInfo) {
  let currentToken = '';
  if (currentInfo) {
    const cur = await pwAsk('一覧のパスワード', '今の一覧専用パスワードを入力してください。', false, { free: true });
    if (cur === null) return false;
    const curOk = await verifyListPass(cur, currentInfo);
    if (curOk === null) { toast('ネット接続を確認してください。パスワードを確認できませんでした'); return false; }
    if (!curOk) { toastWrongPassword(); return false; }
    currentToken = await pwEditToken(String(cur).trim(), currentInfo.salt);
  }
  const pw = await pwAsk(currentInfo ? '一覧のパスワードを変更' : '一覧のパスワードを設定',
    '一覧ページ専用のパスワードを決めてください。文字も使えます（四桁制限なし）。共通パスワードとは別にしてください。忘れたら一覧ページを開けなくなります。',
    false, { free: true });
  if (pw === null) return false;
  const pw2 = await pwAsk('一覧のパスワード', 'もう一度入力してください。', false, { free: true });
  if (pw2 === null) return false;
  /* 前後の空白は付けない（予測変換の空白で入場時とずれるのを防ぐ） */
  const pwTrim = String(pw).trim();
  if (String(pw2).trim() !== pwTrim) { toast('パスワードが合いません。最初から入力してください'); return false; }
  const salt = Array.from(crypto.getRandomValues(new Uint8Array(16)))
    .map((b) => b.toString(16).padStart(2, '0')).join('');
  const token = await pwEditToken(pwTrim, salt);
  try {
    const res = await fetch(photoServerBase() + '/list-pass', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ salt, verifier: await sha256HexText(token), ...(currentToken ? { currentToken } : {}) }),
    });
    if (!res.ok) { toast('パスワードを設定できませんでした。ネット接続を確認してください'); return false; }
  } catch (e) { toast('パスワードを設定できませんでした。ネット接続を確認してください'); return false; }
  /* 設定直後に照合まで通ることを確認する（サーバー反映待ちで
   * 古い内容が返ることがあるため、少し待って数回試す） */
  for (let i = 0; i < 5; i++) {
    const info = await fetchListPass();
    if (info && info.salt === salt && (await verifyListPass(pwTrim, info)) === true) break;
    if (i === 4) { toast('パスワードは設定しましたが、確認がまだ取れていません。少し待ってから開いてください'); return true; }
    await new Promise((r) => setTimeout(r, 2000));
  }
  toast('一覧のパスワードを設定しました');
  return true;
}

async function openListPage() {
  if (state.qrView) return;
  /* パスワード入力をすぐ出す。サーバー確認は入力と並行して進め、
   * ホーム画面で待たされる形にしない */
  const infoPromise = fetchListPass();
  const pw = await pwAsk('一覧のパスワード', '一覧ページ専用のパスワードを入力してください。', false, { free: true });
  if (pw === null) return;
  const info = await infoPromise;
  if (info === undefined) { toast('ネット接続を確認してください。一覧ページはパスワード確認が要ります'); return; }
  if (!info) {
    const ok = await ask('一覧ページには専用パスワードが要ります。\nまず、パスワードを設定してください。', { ok: '設定する', cancel: 'やめる' });
    if (!ok) return;
    if (!(await setListPasswordFlow(null))) return;
  } else {
    const okPw = await verifyListPass(pw, info);
    if (okPw === null) { toast('ネット接続を確認してください。パスワードを確認できませんでした'); return; }
    if (!okPw) { toastWrongPassword(); return; }
  }
  $('#listModal').hidden = false;
  await loadListEntries();
}

function listEntryPhotos(m) {
  const out = [];
  (m.steps || []).forEach((st) => stepPhotos(st).forEach((ph) => out.push(ph)));
  (m.quality || []).forEach((q) => (q.photos || []).forEach((ph) => out.push(ph)));
  return out;
}
function listEntryText(m) {
  const lines = [];
  (m.steps || []).forEach((st) => {
    const t = stepMemoText(st).trim();
    if (t) lines.push(t);
  });
  if (String(m.failures || '').trim()) lines.push('過去の失敗例：' + String(m.failures).trim());
  return lines.join('\n');
}

/* 一覧の並び順に使う日時。登録・更新・追加・QR発行のうち一番新しいもの */
function listEntrySortAt(manual, local, reg) {
  return [
    manual && manual.updated, manual && manual.created, manual && manual._latestAdditionAt,
    local && local.updated, local && local.created, reg && reg.at,
  ].map((v) => String(v || '')).sort().pop() || '';
}

async function loadListEntries() {
  const body = $('#listBody');
  if (body) body.innerHTML = '<p class="hint">読み込んでいます…</p>';
  /* 基本の型替えは一旦なし：一覧にも出さない（データは端末内に残す） */
  const locals = visibleManuals().filter((m) => !isProtectedBasicManual(m));
  const registry = serverQrRegistry();
  /* 同じメモリーのQRが複数あれば最後に発行したものを使う */
  const regByManual = new Map();
  const regSingles = [];
  registry.forEach((e) => {
    if (!e || !e.id || !e.key) return;
    if (e.manualId) regByManual.set(e.manualId, e); else regSingles.push(e);
  });
  const entries = [];
  const usedReg = new Set();
  const fetchEntry = async (reg, local) => {
    const key = 's:' + reg.id;
    try {
      const res = await fetch(photoServerBase() + '/p/' + reg.id, { cache: 'no-store' });
      if (!res.ok) throw Object.assign(new Error('get ' + res.status), { status: res.status });
      const blob = new Uint8Array(await res.arrayBuffer());
      const bundle = await decryptPhotoBundle(blob, reg.key);
      const clone = normalizeManual(local ? { created: local.created, updated: local.updated } : {});
      clone.id = (local && local.id) || reg.manualId || ('list-' + reg.id);
      clone.photoServer = { url: photoServerBase() + '/p/' + reg.id, key: reg.key };
      applyServerBundle(clone, bundle);
      await fetchAndMergeAdditions(clone);
      const empty = isEmptyManual(clone) && !listEntryPhotos(clone).length;
      return {
        key, manual: clone, localId: local ? local.id : null, serverId: reg.id,
        status: empty ? '空のQR（まだ中身なし）' : '登録済み',
        empty, serverOk: true, sortAt: listEntrySortAt(clone, local, reg),
      };
    } catch (e) {
      if (local) {
        return {
          key, manual: local, localId: local.id, serverId: reg.id,
          status: e && e.status === 410 ? 'QRは無効（端末内の内容）' : '読み込めませんでした（端末内の内容）',
          empty: !!local.emptyQr && isEmptyManual(local), sortAt: listEntrySortAt(local, local, reg),
        };
      }
      const clone = normalizeManual({ title: reg.title || '' });
      return {
        key, manual: clone, localId: null, serverId: reg.id,
        status: e && e.status === 410 ? 'QRは無効' : '読み込めませんでした',
        empty: true, sortAt: listEntrySortAt(clone, null, reg),
      };
    }
  };
  /* サーバー分は並行して読む（1件ずつ待つと件数分だけ遅くなる。
   * 保存後に一覧へ戻る時もここを通るため、保存が長く感じられていた） */
  const jobs = [];
  for (const m of locals) {
    const reg = regByManual.get(m.id);
    if (reg) { usedReg.add(reg.id); jobs.push(fetchEntry(reg, m)); }
    else {
      jobs.push(Promise.resolve({
        key: 'm:' + m.id, manual: m, localId: m.id, serverId: null,
        status: m.builtin ? '基本の型替え' : (m.emptyQr && isEmptyManual(m) ? '空のQR（まだ中身なし）' : '端末内'),
        empty: !!m.emptyQr && isEmptyManual(m), sortAt: listEntrySortAt(m, m, null),
      }));
    }
  }
  for (const reg of regByManual.values()) {
    if (!usedReg.has(reg.id)) jobs.push(fetchEntry(reg, null));
  }
  for (const reg of regSingles) jobs.push(fetchEntry(reg, null));
  entries.push(...await Promise.all(jobs));
  for (let i = entries.length - 1; i >= 0; i--) {
    if (isProtectedBasicManual(entries[i].manual) || entries[i].manual.basicDefault) entries.splice(i, 1);
  }
  /* 「助かった」回数：中身があるサーバーメモリーだけ。読めない時は
   * 0回と嘘を出さず、表示自体を出さない */
  await Promise.all(entries.map(async (e) => {
    e.thanksCount = null;
    if (!e.serverId || e.empty) return;
    e.thanksCount = await fetchThanksCountById(e.serverId);
  }));
  /* 新しい順（空のQRも、発行した日時でそのまま並べる） */
  entries.sort((a, b) => String(b.sortAt || '').localeCompare(String(a.sortAt || '')));
  listState = {
    entries,
    query: '',
    filterTag: '',
    selected: new Set(entries.filter((e) => listEntryPhotos(e.manual).length).map((e) => e.key)),
  };
  const search = $('#listSearch');
  if (search) search.value = '';
  renderListPage();
}

function listAllTags() {
  const set = new Set();
  (listState ? listState.entries : []).forEach((e) => listEntryTags(e).forEach((t) => set.add(t)));
  return Array.from(set).sort();
}

function renderListPage() {
  if (!listState) return;
  const chips = $('#listTagChips');
  if (chips) {
    const tags = listAllTags();
    chips.innerHTML = [''].concat(tags).map((t) =>
      '<button type="button" class="list-chip' + (listState.filterTag === t ? ' on' : '') +
      '" data-act="filter" data-tag="' + esc(t) + '">' + esc(t || '全部') + '</button>').join('');
  }
  const q = listState.query.trim().toLowerCase();
  const shown = listState.entries.filter((e) => {
    const tags = listEntryTags(e);
    if (listState.filterTag && !tags.includes(listState.filterTag)) return false;
    if (!q) return true;
    const hay = [displayTitle(e.manual), e.status, tags.join(' '), listEntryText(e.manual)].join('\n').toLowerCase();
    return hay.includes(q);
  });
  const countEl = $('#listCount');
  if (countEl) {
    countEl.textContent = '登録 ' + listState.entries.length + '件' +
      (shown.length !== listState.entries.length ? '（表示 ' + shown.length + '件）' : '');
  }
  const body = $('#listBody');
  if (!body) return;
  listObjectUrls.forEach((u) => URL.revokeObjectURL(u));
  listObjectUrls = [];
  if (!shown.length) {
    body.innerHTML = '<p class="hint">表示するものがありません。</p>';
    return;
  }
  body.innerHTML = shown.map((e) => {
    const i = listState.entries.indexOf(e);
    const m = e.manual;
    const title = displayTitle(m) || (e.empty ? '空のQR（まだ中身なし）' : '（無題）');
    const photos = listEntryPhotos(m);
    const text = listEntryText(m);
    const tags = listEntryTags(e);
    const updated = String(e.sortAt || m.updated || '').slice(0, 10);
    return '<section class="list-entry" data-list-i="' + i + '">' +
      '<div class="list-entry-head">' +
        '<label class="list-check"><input type="checkbox" data-act="select" data-i="' + i + '"' +
          (listState.selected.has(e.key) ? ' checked' : '') + (photos.length ? '' : ' disabled') + '></label>' +
        '<div class="list-entry-title"><b>' + esc(title) + '</b>' +
          '<span class="list-status">' + esc(e.status) + (updated ? '・' + esc(updated) : '') +
          '・写真' + photos.length + '枚'
          + (!e.empty && e.thanksCount !== null && e.thanksCount !== undefined
            ? '・助かった ' + e.thanksCount + '回' : '') + '</span></div>' +
        '<button type="button" class="btn primary sm list-edit-btn" data-act="edit" data-i="' + i + '">' +
          (e.empty ? '登録する' : '編集する') + '</button>' +
        (e.empty ? '' :
          '<button type="button" class="btn danger sm list-delete-btn" data-act="delete" data-i="' + i + '">削除</button>') +
      '</div>' +
      (photos.length
        ? '<div class="list-photos">' + photos.map((ph, pi) =>
            '<img class="list-photo" alt="写真" data-list-entry="' + i + '" data-list-photo="' + pi + '">').join('') + '</div>'
        : '') +
      (text ? '<p class="list-text">' + esc(text) + '</p>' : '') +
      '<div class="list-tags">' +
        tags.map((t) => '<span class="list-tag">' + esc(t) +
          '<button type="button" data-act="tag-del" data-i="' + i + '" data-tag="' + esc(t) + '" aria-label="タグを消す">×</button></span>').join('') +
        '<input class="inp list-tag-input" id="listTagInput-' + i + '" type="text" placeholder="タグを追加" maxlength="40">' +
        '<button type="button" class="btn ghost sm" data-act="tag-add" data-i="' + i + '">追加</button>' +
      '</div>' +
    '</section>';
  }).join('');
  /* 写真の実データを入れる（端末内はIndexedDB、サーバー分はdata URL） */
  body.querySelectorAll('img[data-list-photo]').forEach(async (img) => {
    const e = listState.entries[Number(img.dataset.listEntry)];
    if (!e) return;
    const ph = listEntryPhotos(e.manual)[Number(img.dataset.listPhoto)];
    if (!ph) return;
    if (ph.src) { img.src = ph.src; return; }
    const rec = await photoGet(ph.id).catch(() => null);
    if (rec && rec.full) {
      const u = URL.createObjectURL(rec.full);
      listObjectUrls.push(u);
      img.src = u;
      return;
    }
    const src = await samplePhotoSrc(ph.id).catch(() => '');
    if (src) img.src = src;
  });
}

async function listPhotoBytes(ph) {
  if (ph.src && ph.src.startsWith('data:')) {
    const hit = /^data:([^;]+);base64,(.*)$/.exec(ph.src);
    if (!hit) return null;
    const bin = atob(hit[2]);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return { bytes, mime: hit[1] };
  }
  const rec = await photoGet(ph.id).catch(() => null);
  if (rec && rec.full) {
    return { bytes: new Uint8Array(await rec.full.arrayBuffer()), mime: rec.full.type || 'image/jpeg' };
  }
  const src = await samplePhotoSrc(ph.id).catch(() => '');
  const hit = /^data:([^;]+);base64,(.*)$/.exec(src || '');
  if (!hit) return null;
  const bin = atob(hit[2]);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return { bytes, mime: hit[1] };
}

/* ZIP（無圧縮）を作る。外部ライブラリなしで画像を1ファイルにまとめる */
const CRC_TABLE = (() => {
  const table = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
    table[n] = c;
  }
  return table;
})();
function crc32(bytes) {
  let c = 0xFFFFFFFF;
  for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xFF] ^ (c >>> 8);
  return (c ^ 0xFFFFFFFF) >>> 0;
}
function makeZipBlob(files) {
  const enc = new TextEncoder();
  const chunks = [];
  const central = [];
  let offset = 0;
  const now = new Date();
  const dosTime = ((now.getHours() << 11) | (now.getMinutes() << 5) | Math.floor(now.getSeconds() / 2)) & 0xFFFF;
  const dosDate = (((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate()) & 0xFFFF;
  files.forEach((f) => {
    const name = enc.encode(f.name);
    const crc = crc32(f.bytes);
    const head = new DataView(new ArrayBuffer(30));
    head.setUint32(0, 0x04034b50, true);
    head.setUint16(4, 20, true);
    head.setUint16(6, 0x0800, true); /* ファイル名はUTF-8 */
    head.setUint16(8, 0, true); /* 無圧縮 */
    head.setUint16(10, dosTime, true);
    head.setUint16(12, dosDate, true);
    head.setUint32(14, crc, true);
    head.setUint32(18, f.bytes.length, true);
    head.setUint32(22, f.bytes.length, true);
    head.setUint16(26, name.length, true);
    head.setUint16(28, 0, true);
    chunks.push(new Uint8Array(head.buffer), name, f.bytes);
    const cen = new DataView(new ArrayBuffer(46));
    cen.setUint32(0, 0x02014b50, true);
    cen.setUint16(4, 20, true);
    cen.setUint16(6, 20, true);
    cen.setUint16(8, 0x0800, true);
    cen.setUint16(10, 0, true);
    cen.setUint16(12, dosTime, true);
    cen.setUint16(14, dosDate, true);
    cen.setUint32(16, crc, true);
    cen.setUint32(20, f.bytes.length, true);
    cen.setUint32(24, f.bytes.length, true);
    cen.setUint16(28, name.length, true);
    cen.setUint32(42, offset, true);
    central.push(new Uint8Array(cen.buffer), name);
    offset += 30 + name.length + f.bytes.length;
  });
  const centralSize = central.reduce((n, c) => n + c.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, files.length, true);
  end.setUint16(10, files.length, true);
  end.setUint32(12, centralSize, true);
  end.setUint32(16, offset, true);
  return new Blob(chunks.concat(central, [new Uint8Array(end.buffer)]), { type: 'application/zip' });
}

async function bundleListImages() {
  if (!listState) return;
  const chosen = listState.entries.filter((e) => listState.selected.has(e.key));
  if (!chosen.length) { toast('まとめるものを選んでください'); return; }
  busy(true, 'ファイルにまとめています…');
  try {
    const files = [];
    const memo = [];
    const usedNames = new Set();
    for (const e of chosen) {
      const title = displayTitle(e.manual) || '無題';
      let folder = title.replace(/[\\/:*?"<>|\r\n]/g, '').trim() || '無題';
      let base = folder; let n = 2;
      while (usedNames.has(folder)) folder = base + '-' + (n++);
      usedNames.add(folder);
      const tags = listEntryTags(e);
      memo.push('■ ' + title + '（' + e.status + '）' + (tags.length ? '\nタグ：' + tags.join('、') : '') +
        (listEntryText(e.manual) ? '\n' + listEntryText(e.manual) : ''));
      const photos = listEntryPhotos(e.manual);
      for (let i = 0; i < photos.length; i++) {
        const got = await listPhotoBytes(photos[i]);
        if (!got) continue;
        const ext = got.mime === 'image/png' ? 'png' : got.mime === 'image/webp' ? 'webp' : got.mime === 'image/gif' ? 'gif' : 'jpg';
        files.push({
          name: folder + '/' + String(i + 1).padStart(2, '0') + '.' + ext,
          bytes: got.bytes,
        });
      }
    }
    if (!files.length) { toast('まとめられる画像がありません'); return; }
    files.push({ name: '一覧.txt', bytes: new TextEncoder().encode(memo.join('\n\n') + '\n') });
    const blob = makeZipBlob(files);
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = '金型メモリー-画像-' + new Date().toISOString().slice(0, 10) + '.zip';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    toast('画像' + (files.length - 1) + '枚をファイルにまとめました');
  } catch (err) {
    console.error(err);
    toast('ファイルにまとめられませんでした');
  } finally {
    busy(false);
  }
}

function closeListPage() {
  $('#listModal').hidden = true;
  listObjectUrls.forEach((u) => URL.revokeObjectURL(u));
  listObjectUrls = [];
  listState = null;
}

/* 一覧から編集した後は、一覧に戻る（ホームには出さない）。
 * サーバーだけにあるメモリーは、一時的なメモリーとして編集画面を開き、
 * 終わったら端末側から消す */
let listEditReturn = false;
/* 一覧のカードから開いたガイドは、閉じたら一覧に戻る。
 * サーバー側の最新内容は、一時的なメモリーとしてガイドを開き、
 * 閉じたら端末側から消す（端末内・ホームには残さない） */
let listGuideReturn = false;
let listGuideTempId = null;
async function returnToListFromGuide() {
  const canReturnList = !!listState;
  listGuideReturn = false;
  if (listGuideTempId) {
    state.manuals = state.manuals.filter((x) => x.id !== listGuideTempId);
    listGuideTempId = null;
    cleanupQrImportedPhotos();
  }
  state.qrEdit = null;
  state.editingId = null;
  state.guideId = null;
  clearTimeout(viewLockTimer);
  viewLockTimer = null;
  clearResume();
  saveNow();
  showScreen('home');
  renderHome();
  syncEditLock();
  /* リロード後は一覧のパスワード確認が済んでいないため、一覧には戻さない */
  if (!canReturnList) return;
  $('#listModal').hidden = false;
  await loadListEntries();
}
/* 一覧のカードをタップしたら、普通のガイド画面で見る。
 * 空のQRは今まで通り登録画面へ進む */
async function openListEntryGuide(entry) {
  if (!entry) return;
  if (entry.empty) { openListEntryEditor(entry); return; }
  const local = entry.localId ? manualById(entry.localId) : null;
  if (entry.serverId && !entry.serverOk && !local) {
    toast('読み込めていないため表示できません。「読み直す」を押してください');
    return;
  }
  let target = local;
  listGuideTempId = null;
  if (entry.serverId && entry.serverOk) {
    /* 一覧に出ているサーバー側の最新内容をそのまま見る */
    target = normalizeManual(entry.manual);
    target.id = 'list-guide-' + entry.serverId;
    target.photoServer = entry.manual.photoServer || null;
    target.serverVersion = entry.manual.serverVersion || 1;
    target.qrPwSalt = entry.manual.qrPwSalt || '';
    target.qrOrigin = true;
    target.listGuideTemp = true;
    state.manuals = state.manuals.filter((x) => x.id !== target.id);
    state.manuals.push(target);
    listGuideTempId = target.id;
  }
  if (!target) { toast('表示できませんでした。「読み直す」を押してください'); return; }
  listGuideReturn = true;
  $('#listModal').hidden = true;
  await openGuide(target.id);
  if (state.screen !== 'guide') {
    /* 開けなかった時は一覧に戻す */
    await returnToListFromGuide();
  }
}
async function returnToListFromEdit(tempId) {
  listEditReturn = false;
  if (tempId) {
    state.manuals = state.manuals.filter((x) => x.id !== tempId);
    cleanupQrImportedPhotos();
  }
  state.qrEdit = null;
  state.editingId = null;
  state.guideId = null;
  saveNow();
  showScreen('home');
  renderHome();
  syncEditLock();
  $('#listModal').hidden = false;
  await loadListEntries();
}

/* 一覧のカードから編集する。QRがあるメモリーは、QRから編集する時と同じ
 * 規則（空QRの最初はパスワードなし、削除・書き換えは共通パスワード）で
 * サーバー側を直接書き換える。端末内だけのメモリーはそのまま編集する */
async function openListEntryEditor(entry) {
  if (!entry) return;
  if (editLockOn()) return editLockedToast();
  const local = entry.localId ? manualById(entry.localId) : null;
  if (!entry.serverId || !entry.serverOk) {
    if (!local) { toast('読み込めていないため編集できません。「読み直す」を押してください'); return; }
    listEditReturn = true;
    $('#listModal').hidden = true;
    await openEditor(local.id);
    if (state.screen !== 'editor') {
      /* パスワードで止まった時は一覧に戻す */
      listEditReturn = false;
      $('#listModal').hidden = false;
    }
    return;
  }
  const reg = serverQrRegistry().find((x) => x.id === entry.serverId);
  if (!reg || !reg.key) { toast('このQRの記録がこの端末にないため編集できません'); return; }
  const base = photoServerBase();
  busy(true, '読み込んでいます…');
  let meta = null;
  try {
    const res = await fetch(base + '/p/' + reg.id + '/meta', { cache: 'no-store' });
    if (res.status === 410 || res.status === 404) {
      toast('このQRコードの内容はサーバーに見つかりませんでした');
      return;
    }
    if (res.status >= 500) { toast('サーバー側でエラーが起きています。少し待ってからもう一度押してください'); return; }
    if (res.ok) meta = await res.json().catch(() => null);
  } catch (e) { meta = null; } finally { busy(false); }
  const claim = !!(meta && meta.hasEdit === false && meta.claimable);
  if (meta && meta.hasEdit === false && !claim) {
    toast('このQRは編集パスワード付きで作られていないため、編集できません');
    return;
  }
  let token = '';
  if (!claim) {
    const salt = (meta && meta.editSalt) || (entry.manual && entry.manual.qrPwSalt) || '';
    if (!salt) { toast('このQRは編集パスワード付きで作られていないため、編集できません'); return; }
    const pw = await pwAsk('共通パスワード', '削除・書き換えには共通パスワードが要ります。', false);
    if (pw === null) return;
    busy(true, '確認しています…');
    try {
      token = await pwEditToken(pw, salt);
      const chk = await fetch(base + '/p/' + reg.id + '/check', { method: 'POST', headers: { 'X-Edit-Token': token } });
      if (chk.status === 429) { toast('パスワードの試しすぎのため、しばらく待ってください'); return; }
      if (chk.status === 403) { toastWrongPassword(); return; }
      if (!chk.ok) { toast('確認できませんでした。ネット接続を確認してください'); return; }
      const out = await chk.json().catch(() => ({}));
      if (out.version) meta = { ...(meta || {}), version: out.version };
      rememberSessionPw(pw);
      pwUnlocked.add('common');
    } catch (e) {
      toast('確認できませんでした。ネット接続を確認してください');
      return;
    } finally { busy(false); }
  }
  /* 最新内容を読み直してから編集する（古い内容を上書きしないため） */
  busy(true, '読み込んでいます…');
  let target = null;
  let tempId = null;
  try {
    const bundle = await fetchServerBundle(
      { id: reg.id, url: base + '/p/' + reg.id, key: reg.key },
      '', token ? { 'X-Edit-Token': token } : null);
    if (local) {
      target = local;
    } else {
      target = normalizeManual(entry.manual);
      target.id = 'list-edit-' + reg.id;
      tempId = target.id;
      state.manuals.push(target);
    }
    target.photoServer = { url: base + '/p/' + reg.id, key: reg.key };
    applyServerBundle(target, bundle);
    await fetchAndMergeAdditions(target);
    target.serverVersion = bundle._version || (meta && meta.version) || 1;
    target.emptyQr = !!claim;
    /* QRの部屋のメモリーはホームに出さない。一覧編集で端末内に写っても同じ。
     * ホームで作ってQRを付けたメモリーは、発行記録に題名があるので印を付けない */
    if (!local || isQrOriginManual(local) || claim) target.qrOrigin = true;
    /* 写真を端末側に写して、編集画面・線引きでそのまま使えるようにする。
     * 端末内のメモリーの場合は、そのまま端末内の写真として残す */
    const imported = [];
    const importPhoto = async (ph) => {
      if (!ph.src) return ph;
      const blob = await (await fetch(ph.src)).blob();
      const chuck = ph.illustrationKind === 'chuck-square' && Array.isArray(ph.annStrokes);
      const rec = { id: uid('ph_'), full: blob, thumb: blob, orig: chuck ? blob : null, origThumb: chuck ? blob : null, annStrokes: chuck ? ph.annStrokes : null, illustrationKind: chuck ? 'chuck-square' : undefined, w: ph.w || 0, h: ph.h || 0, ts: Date.now() };
      await photoPut(rec);
      imported.push(rec.id);
      return { id: rec.id, w: rec.w, h: rec.h };
    };
    for (const st of target.steps || []) {
      const list = [];
      for (const ph of stepPhotos(st)) list.push(await importPhoto(ph));
      setStepPhotos(st, list);
    }
    for (const q of target.quality || []) {
      const list = [];
      for (const ph of q.photos || []) list.push(await importPhoto(ph));
      q.photos = list;
    }
    state.qrImportedPhotoIds = tempId ? imported : [];
    state.qrEdit = {
      id: reg.id, key: reg.key, base, token,
      version: target.serverVersion || 1,
      ...(claim ? { claim: true } : {}),
      fromList: true, listTempId: tempId,
    };
    target.qrEdit = true;
    target.qrView = false;
    listEditReturn = true;
    syncEditLock();
    $('#listModal').hidden = true;
    await openEditor(target.id);
    if (state.screen !== 'editor') {
      /* 開けなかった時は元に戻して一覧へ */
      target.qrEdit = false;
      state.qrEdit = null;
      await returnToListFromEdit(tempId);
    }
  } catch (e) {
    if (tempId) state.manuals = state.manuals.filter((x) => x.id !== tempId);
    if (target && local) { target.qrEdit = false; }
    state.qrEdit = null;
    listEditReturn = false;
    toast('読み込めませんでした。ネット接続を確認してください');
  } finally { busy(false); }
}

/* 一覧のカードからメモリーを削除する。削除は今まで通り共通パスワードで守り、
 * 確認も出す。QRの部屋は残り、空のQRに戻る仕様はそのまま */
async function deleteListEntry(entry) {
  if (!entry || entry.empty) return;
  if (editLockOn()) return editLockedToast();
  const local = entry.localId ? manualById(entry.localId) : null;
  if (local) {
    await deleteManual(local.id);
    const after = manualById(local.id);
    if ((!after || after.emptyQr) && listState && !$('#listModal').hidden) {
      await loadListEntries();
    }
    return;
  }
  if (!entry.serverId || !entry.serverOk) {
    toast('読み込めていないため削除できません。「読み直す」を押してください');
    return;
  }
  const reg = serverQrRegistry().find((x) => x.id === entry.serverId);
  if (!reg || !reg.key) { toast('このQRの記録がこの端末にないため削除できません'); return; }
  const base = photoServerBase();
  busy(true, '読み込んでいます…');
  let meta = null;
  try {
    const res = await fetch(base + '/p/' + reg.id + '/meta', { cache: 'no-store' });
    if (res.status === 410 || res.status === 404) {
      toast('このQRコードの内容はサーバーに見つかりませんでした');
      return;
    }
    if (res.ok) meta = await res.json().catch(() => null);
  } catch (e) { meta = null; } finally { busy(false); }
  const salt = (meta && meta.editSalt) || (entry.manual && entry.manual.qrPwSalt) || '';
  if (!salt) { toast('このQRは編集パスワード付きで作られていないため、削除できません'); return; }
  const pw = await pwAsk('共通パスワード', '削除・書き換えには共通パスワードが要ります。', false);
  if (pw === null) return;
  let token = '';
  busy(true, '確認しています…');
  try {
    token = await pwEditToken(pw, salt);
    const chk = await fetch(base + '/p/' + reg.id + '/check', { method: 'POST', headers: { 'X-Edit-Token': token } });
    if (chk.status === 429) { toast('パスワードの試しすぎのため、しばらく待ってください'); return; }
    if (chk.status === 403) { toastWrongPassword(); return; }
    if (!chk.ok) { toast('確認できませんでした。ネット接続を確認してください'); return; }
    const out = await chk.json().catch(() => ({}));
    if (out.version) meta = { ...(meta || {}), version: out.version };
    rememberSessionPw(pw);
    pwUnlocked.add('common');
  } catch (e) {
    toast('確認できませんでした。ネット接続を確認してください');
    return;
  } finally { busy(false); }
  const title = displayTitle(entry.manual) || '無題のメモリー';
  const ok = await ask('「' + title + '」を削除しますか？\n内容と写真は消えます。\nQRコードの部屋は残ります。削除後は空のQRに戻り、同じQRを読み取って新しいメモリーを登録できます。',
    { ok: '削除', danger: true, key: 'delete-list:' + entry.serverId });
  if (!ok) return;
  busy(true, '削除中…');
  try {
    const empty = normalizeManual({ title: '', emptyQr: true, qrOrigin: true, toolsOnly: !!(entry.manual && entry.manual.toolsOnly), steps: [normalizeStep({})] });
    const { blob } = await encryptPhotoBundle([], serverManualOf(empty), reg.key);
    const headers = { 'X-Edit-Verifier': 'none', 'X-Empty-Claim': '1', 'X-Edit-Token': token };
    const delToken = serverDeleteTokens()[reg.id];
    if (delToken) headers['X-Delete-Token'] = delToken;
    const baseVer = (meta && meta.version) || (entry.manual && entry.manual.serverVersion) || 0;
    if (baseVer) headers['X-Base-Version'] = String(baseVer);
    let res = await fetch(base + '/p/' + reg.id, { method: 'PUT', body: blob, headers });
    if (res.status === 409) {
      const metaRes = await fetch(base + '/p/' + reg.id + '/meta', { cache: 'no-store' }).catch(() => null);
      const meta2 = metaRes && metaRes.ok ? await metaRes.json().catch(() => null) : null;
      if (meta2 && meta2.version) {
        headers['X-Base-Version'] = String(meta2.version);
        res = await fetch(base + '/p/' + reg.id, { method: 'PUT', body: blob, headers });
      }
    }
    if (!res.ok) { toast('削除できませんでした。ネット接続を確認してください'); return; }
    const out = await res.json().catch(() => ({}));
    qrSummaryCacheRemove(reg.id);
    rememberServerQr({ ...reg, title: '', pwSalt: null, at: nowISO(), version: out.version || reg.version || 1 });
    toast('削除しました。QRは空のQRに戻りました');
    if (listState && !$('#listModal').hidden) await loadListEntries();
  } finally {
    busy(false);
  }
}

function openMenu() {
  const box = $('#sheetItems');
  box.innerHTML = '';
  if (state.qrEnded) {
    box.appendChild(sheetItem('使い方', () => { $('#helpModal').hidden = false; }));
    box.appendChild(sheetItem(currentTheme() === 'dark' ? '☀ ライトモードにする' : '☾ ダークモードにする', toggleTheme));
    box.appendChild(sheetItem('不具合を報告', openBugReport));
    box.appendChild(sheetVersionNote());
    showSheetModal();
    return;
  }
  const help = () => { $('#helpModal').hidden = false; };
  const themeItem = () => sheetItem(
    currentTheme() === 'dark' ? '☀ ライトモードにする' : '☾ ダークモードにする',
    toggleTheme
  );
  /* 編集ロックは間違えて押さないよう「その他」の中だけ。押すと「はい／いいえ」の確認が出る */
  const editLockItem = () => sheetItem(
    state.qrView ? '編集できない：ON（QR表示中）' : `編集できない：${editLockOn() ? 'ON' : 'OFF'}`,
    toggleEditLock
  );

  if (state.screen === 'guide' && pcSplitActive()) {
    /* パソコン分割表示：最初の画面から、ホームの機能（見本・書き出し・
     * 読み込み・編集できない等）と、今のメモリーの機能の両方に届くようにする。
     * 普段使わないものは「その他」の中に入れて、並べすぎない */
    const locked = editLockOn();
    const gm = manualById(state.guideId) || {};
    if (locked) box.appendChild(sheetLockNote());
    if (!gm.example) {
      box.appendChild(sheetItem(gm.builtin ? 'コピーして編集' : 'このメモリーを編集する', () => {
        if (gm.builtin) duplicateManual(state.guideId, true);
        else openEditor(state.guideId);
      }, false, locked));
      box.appendChild(sheetItem(qrMenuLabel(state.guideId), () => openQr(state.guideId)));
    }
    box.appendChild(sheetItem('使い方', help));
    box.appendChild(sheetItem('名前を登録', openNameSettings));
    box.appendChild(sheetItem('タグを登録', openTagSettings));
    box.appendChild(sheetItem(commonPwLocal() ? '共通パスワードを変更' : '共通パスワードを設定', () => setCommonPassword()));
    box.appendChild(themeItem());
    box.appendChild(sheetItem(`次のページボタン：${pageButtonsOn() ? 'ON' : 'OFF'}`, () => {
      try { localStorage.setItem(PAGE_BTN_KEY, pageButtonsOn() ? 'off' : 'on'); } catch (e) { /* noop */ }
      toast(pageButtonsOn() ? '次のページボタンを表示します' : 'スワイプで閲覧します');
      if (state.screen === 'guide') renderGuide();
    }));
    box.appendChild(sheetItem('その他', () => openOtherMenu((b) => {
      if (locked) b.appendChild(sheetLockNote());
      b.appendChild(sheetItem('一覧', openListPage));
      b.appendChild(sheetItem('まとめて発行（空のQRを9個）', issueBulkQr));
      b.appendChild(sheetItem('QRを9個並べて保存（A4印刷用）', openQrPick));
      if (!gm.example) {
        b.appendChild(sheetItem('このメモリーを書き出す（JSON）', () => exportOne(state.guideId)));
        b.appendChild(sheetItem('このメモリーのAI清書プロンプトをコピー', () => copyManualPrompt(state.guideId)));
      }
      b.appendChild(sheetItem('全メモリーを書き出す（JSON）', exportAll));
      b.appendChild(sheetItem('ファイルから読み込む', () => $('#inpImport').click(), false, locked));
      b.appendChild(sheetItem('共有のメモリー', openShareGuide));
      b.appendChild(editLockItem());
      b.appendChild(sheetItem('編集依頼を見る', openEditRequests));
      b.appendChild(sheetItem('⚠ データ保存と版管理', openDataNote));
      b.appendChild(sheetItem('すべてのメモリーを削除', deleteAll, true, locked));
    })));
  } else if (state.screen === 'home') {
    const locked = editLockOn();
    if (locked) box.appendChild(sheetLockNote());
    if (state.qrView) box.appendChild(sheetItem('表示を終わる', exitQrView));
    box.appendChild(sheetItem('使い方', help));
    box.appendChild(sheetItem('名前を登録', openNameSettings));
    box.appendChild(sheetItem('タグを登録', openTagSettings));
    box.appendChild(sheetItem(commonPwLocal() ? '共通パスワードを変更' : '共通パスワードを設定', () => setCommonPassword()));
    box.appendChild(themeItem());
    box.appendChild(sheetItem(`次のページボタン：${pageButtonsOn() ? 'ON' : 'OFF'}`, () => {
      try { localStorage.setItem(PAGE_BTN_KEY, pageButtonsOn() ? 'off' : 'on'); } catch (e) { /* noop */ }
      toast(pageButtonsOn() ? '次のページボタンを表示します' : 'スワイプで閲覧します');
      if (state.screen === 'guide') renderGuide();
    }));
    box.appendChild(sheetItem('その他', () => openOtherMenu((b) => {
      if (locked) b.appendChild(sheetLockNote());
      b.appendChild(sheetItem('一覧', openListPage));
      b.appendChild(sheetItem('まとめて発行（空のQRを9個）', issueBulkQr));
      b.appendChild(sheetItem('QRを9個並べて保存（A4印刷用）', openQrPick));
      b.appendChild(sheetItem('全メモリーを書き出す（JSON）', exportAll));
      b.appendChild(sheetItem('ファイルから読み込む', () => $('#inpImport').click(), false, locked));
      b.appendChild(sheetItem('共有のメモリー', openShareGuide));
      b.appendChild(editLockItem());
      b.appendChild(sheetItem('編集依頼を見る', openEditRequests));
      b.appendChild(sheetItem('⚠ データ保存と版管理', openDataNote));
      b.appendChild(sheetItem('すべてのメモリーを削除', deleteAll, true, locked));
    })));
  } else if (state.screen === 'editor') {
    box.appendChild(sheetItem('登録する', () => commitEdit()));
    box.appendChild(sheetItem('開いた時点に戻して戻る', cancelEdit));
    box.appendChild(sheetItem('ガイドで見る', () => openGuide(state.editingId)));
    box.appendChild(sheetItem('使い方', help));
    box.appendChild(sheetItem('名前を登録', openNameSettings));
    box.appendChild(sheetItem('タグを登録', openTagSettings));
    box.appendChild(sheetItem(commonPwLocal() ? '共通パスワードを変更' : '共通パスワードを設定', () => setCommonPassword()));
    box.appendChild(themeItem());
    box.appendChild(sheetItem(`次のページボタン：${pageButtonsOn() ? 'ON' : 'OFF'}`, () => {
      try { localStorage.setItem(PAGE_BTN_KEY, pageButtonsOn() ? 'off' : 'on'); } catch (e) { /* noop */ }
      toast(pageButtonsOn() ? '次のページボタンを表示します' : 'スワイプで閲覧します');
      if (state.screen === 'guide') renderGuide();
    }));
    box.appendChild(sheetItem('その他', () => openOtherMenu((b) => {
      if (!state.qrEdit) b.appendChild(sheetItem('一覧', openListPage));
      if (!state.qrEdit) {
        b.appendChild(sheetItem('このメモリーの' + qrMenuLabel(state.editingId), () => openQr(state.editingId)));
        b.appendChild(sheetItem(commonPwLocal() ? '共通パスワードを変更' : '共通パスワードを設定', () => setCommonPassword()));
        b.appendChild(sheetItem('このメモリーを書き出す（JSON）', () => exportOne(state.editingId)));
        b.appendChild(sheetItem('このメモリーのAI清書プロンプトをコピー', () => copyManualPrompt(state.editingId)));
      }
      b.appendChild(sheetItem('共有のメモリー', openShareGuide));
      b.appendChild(sheetItem('⚠ データ保存と版管理', openDataNote));
      if (!state.qrEdit && !isProtectedBasicManual(editManual())) b.appendChild(sheetItem('このメモリーを削除', () => deleteManual(state.editingId), true));
    })));
  } else {
    const locked = editLockOn();
    if (locked) box.appendChild(sheetLockNote());
    if (!state.qrView && !(manualById(state.guideId) || {}).example) {
      box.appendChild(sheetItem((manualById(state.guideId) || {}).builtin ? 'コピーして編集' : 'このメモリーを編集する', () => { const gm = manualById(state.guideId); if (gm && gm.builtin) duplicateManual(state.guideId, true); else openEditor(state.guideId); }, false, locked));
      box.appendChild(sheetItem(qrMenuLabel(state.guideId), () => openQr(state.guideId)));
    }
    const guideManual = manualById(state.guideId) || {};
    if (state.qrView && guideManual.photoServer && !guideManual.qrOldUnavailable && !guideManual.qrNotFound) {
      box.appendChild(sheetItem('パスワードで編集', unlockQrEdit));
    }
    if (state.qrView) box.appendChild(sheetItem('表示を終わる', exitQrView));
    box.appendChild(sheetItem('使い方', help));
    box.appendChild(sheetItem('名前を登録', openNameSettings));
    box.appendChild(sheetItem('タグを登録', openTagSettings));
    box.appendChild(sheetItem(commonPwLocal() ? '共通パスワードを変更' : '共通パスワードを設定', () => setCommonPassword()));
    box.appendChild(themeItem());
    box.appendChild(sheetItem(`次のページボタン：${pageButtonsOn() ? 'ON' : 'OFF'}`, () => {
      try { localStorage.setItem(PAGE_BTN_KEY, pageButtonsOn() ? 'off' : 'on'); } catch (e) { /* noop */ }
      toast(pageButtonsOn() ? '次のページボタンを表示します' : 'スワイプで閲覧します');
      if (state.screen === 'guide') renderGuide();
    }));
    box.appendChild(sheetItem('その他', () => openOtherMenu((b) => {
      if (locked) b.appendChild(sheetLockNote());
      if (!state.qrView) b.appendChild(sheetItem('一覧', openListPage));
      if (!state.qrView && !guideManual.example) {
        b.appendChild(sheetItem('このメモリーを書き出す（JSON）', () => exportOne(state.guideId)));
        b.appendChild(sheetItem('このメモリーのAI清書プロンプトをコピー', () => copyManualPrompt(state.guideId)));
      }
      b.appendChild(sheetItem('共有のメモリー', openShareGuide));
      b.appendChild(editLockItem());
      b.appendChild(sheetItem('⚠ データ保存と版管理', openDataNote));
    })));
  }
  /* 不具合報告は、どの画面のメニューでも最後の項目にする */
  box.appendChild(sheetItem('不具合を報告', openBugReport));
  box.appendChild(sheetVersionNote());
  showSheetModal();
}

/* =========================================================================
   サンプル（会社情報ゼロ・ワンタップで削除OK）
   ========================================================================= */
const HZ_UNDER = '吊荷の下への立入禁止（吊っている間は絶対に入らない）';
const HZ_PLATEN = 'プラテン（型板）間への体・手の進入厳禁。やむを得ず入る時は、所定の場所・タイミングで、型締力と金型重量に耐える定格の安全ブロックを設置し、動力遮断（ゼロエネルギー）を確認する。作業後は安全ブロックを必ず撤去する。';
const HZ_HOT = '高温の樹脂・金型に素手で触らない。手袋を着用する。';
const HZ_ELEC = '配線を脱着する時は、必ず電源遮断（ロックアウト）と検電を行う。';
const OFF_ALL = { power: 'off', heater: 'off', hydraulic: 'off', air: 'off' };
const ON_ALL = { power: 'on', heater: 'on', hydraulic: 'on', air: 'on' };

/* メモリーの基本ポイント（標準・詳細版）。電源・ヒーター・駆動・エアの状態もここで持つ。
 * 電動式など今の成形機向けの一般メモリー。会社固有の数値・条件は入れず、
 * 「自社の決まり」「基準内」等の一般表現にする。
 * ill: ガイド用の図を付ける工程（主要工程） */
const BASE_STEPS = [
  {
    title: '事前安全確認をする',
    desc: '周囲と立入禁止範囲を確認し、非常停止の位置を確かめる。\n安全ドアとインターロックが働くか確認する。\n使うクレーンと吊り具を点検する。',
    warn: '非常停止・安全ドアの作動確認は、作業前と試し成形前に必ず行う。',
    checks: ['周囲・立入禁止範囲を確認', '非常停止の位置を確認', '安全ドア・インターロック作動OK', 'クレーン・吊り具を点検'],
    kind: 'prep', power: { power: 'on' }, ill: true, tag: '事前安全確認'
  },
  {
    title: '次の金型・材料・工具を準備し、照合する',
    desc: '銘板の型番・製品名が指示と合っているか照合する。\n成形条件・取り出し条件・金型温度の設定を確認する。\n原料のグレード・色番・ロットと、工具・クランプ・ボルト・吊り具を揃える。',
    warn: '似た型・似た原料の取り違えに注意し、声出しで照合する。合わないものは使わない。',
    checks: ['銘板の型番・製品名を照合', '成形条件・取り出し条件を確認', '原料のグレード・色番・ロットを照合', '工具・クランプ・ボルト・吊り具を揃えた', '古い金型の置き場を確保'],
    kind: 'prep', power: { power: 'on' }, ill: true, tag: '準備・照合'
  },
  {
    title: '原料を乾燥する',
    desc: '乾燥機を清掃し、異材が残っていないか確認して原料を入れる。\n自社の決まりの乾燥温度・時間を設定する。',
    warn: '乾燥は温度・時間の片方だけで完了にしない。違う原料を混ぜない。',
    checks: ['乾燥機の清掃・異材なしを確認', '乾燥温度・時間をセット', 'タイマー完了・露点／水分が基準内'],
    kind: 'prep', power: { power: 'on', heater: 'on' }, ill: true, tag: '原料乾燥'
  },
  {
    title: '生産を止め、最終ショットを確認する',
    desc: '生産を止め、最終ショットを取り出して生産数を記録する。\n可動部が止まったことを確認し、原料バルブを閉めてホッパーを空にする。\n製品・ランナーを片付ける。',
    warn: '可動部が止まる前に金型の周りに手を入れない。',
    checks: ['最終ショットを確認し生産数を記録', '可動部が止まった', '原料バルブを閉め、ホッパーを空にした', '製品・ランナーを片付けた'],
    kind: 'stop', power: { power: 'on' }, ill: true, tag: '生産停止'
  },
  {
    title: 'パージしてシリンダー内を空にする',
    desc: '次の材料に合わせてパージし、筒内の樹脂を入れ替える。\nノズル先端の樹脂を取り除き、パージ材を片付ける。',
    warn: '出てくる樹脂は高温。手袋を着けて片付ける。顔や手をノズルの前に出さない。',
    checks: ['シリンダー内を空にした／入れ替え完了', 'ノズル先端を清掃', 'パージ材を片付けた'],
    kind: 'stop', power: { power: 'on', heater: 'on' }, hazards: [HZ_HOT], ill: true, tag: 'パージ'
  },
  {
    title: '次の金型の条件を呼び出す',
    desc: '型名・製品名・金型の版数が現品と一致することを確認して呼び出す。\n成形条件・取り出し条件・金型温度の設定が呼び出せたか確認する。',
    warn: '一致しない条件は呼び出さない。不明ならリーダーに確認する。',
    checks: ['条件番号・型名・版数が現品と一致', '成形条件・取り出し条件・金型温度設定を確認'],
    kind: 'mold', power: { power: 'on' }, ill: true, tag: '条件呼び出し'
  },
  {
    title: '取り出し機・周辺機器を退避し、干渉をなくす',
    desc: '取り出し機を原点／退避位置に戻し、チャックの向きを確認する。\nコンベア等の周辺機器が型替えの範囲に干渉しない位置へ動かす。',
    warn: '取り出し機が動く範囲に手を入れない。干渉したら止めて報告する。',
    checks: ['取り出し機を原点／退避位置に戻した', 'チャックの向きを確認', '周辺機器が型替え範囲に干渉しない'],
    kind: 'check', power: { power: 'on', air: 'on' }, ill: true, tag: '取り出し機の退避'
  },
  {
    title: 'ロックアウト：元電源OFF・動力を遮断する',
    desc: '元電源をOFFし、サーボ／モーター・ヒーター・エア等の動力を遮断して施錠する。\n表示札を付け、鍵は作業者本人が持つ。\n蓄圧・残圧（エア・ばね・重力・高温）が残る所を確認する。',
    warn: '可動部が完全に止まってから行う。遮断が終わる前に可動部に触らない。',
    checks: ['元電源OFF・サーボ／モーター・ヒーター・エアを遮断', 'ロックアウト施錠・表示札、鍵は本人が持つ', '蓄圧・残圧が残る所を確認'],
    kind: 'lockout', power: OFF_ALL, hazards: ['通電したまま配線・ヒーターに触れない（感電・火傷）'], ill: true, tag: 'ロックアウト（動力遮断）'
  },
  {
    title: 'ゼロエネルギー確認をする',
    desc: '起動操作をしても動かないことを確認する。\n検電し、エア等の残圧・蓄圧を自社の決まりで抜く。\n表示・圧が自社の基準どおり下がったか確認する。',
    warn: '表示が下がっても残圧が残ることがある。指定の残圧抜きを行う。',
    checks: ['起動操作で動かない', '検電済み', '残圧・蓄圧抜き完了', '可動部停止・落下防止を確認'],
    kind: 'check', power: OFF_ALL, hazards: ['ゼロエネルギー確認前に配管・配線・クランプを外さない'], ill: true, tag: 'ゼロエネルギー確認'
  },
  {
    title: '冷却水を止め、ホース内の水を抜く',
    desc: '元バルブを閉め、受け皿を用意してホース内の水を抜く。\nホースの番号・IN／OUTを控える。',
    warn: '熱い水が出ることがある。圧が残ったまま一気に外さない。床の水で滑らない。',
    checks: ['元バルブを閉めた', 'ホース内の水を抜いた', 'ホースの番号・IN／OUTを控えた', '床の水を拭き取った'],
    kind: 'water', power: OFF_ALL, ill: true, tag: '冷却水を止める'
  },
  {
    title: '配線・エア配管を外し、口を養生する',
    desc: '検電済みを確認し、コネクタ・配管の番号を控えて外す。\nエアの残圧を抜き、外した口にキャップ等の養生をする。\nケーブル・ホースが吊り出しの邪魔にならない位置へ寄せる。',
    warn: '通電・残圧が残ったまま外さない。コネクタを無理に引っ張らない。',
    checks: ['ゼロエネルギー・検電済み', 'コネクタ・配管を番号を控えて外した', 'エア残圧抜き・口を養生', 'ケーブル・ホースを寄せた'],
    kind: 'water', power: OFF_ALL, hazards: [HZ_ELEC, '吊った状態で配管・配線外しをしない（必ず外してから吊る）'], ill: true, tag: '配線・エア外し'
  },
  {
    title: 'クレーンで玉掛けし、軽く張って支持する',
    desc: '金型の重量・重心を確認し、定格内の吊り具で指定吊り点に玉掛けする。\n軽く張って、金型が支持できているか確認する。',
    warn: '有資格者が行い、合図は指名1人だけ。吊荷の下に入らない。',
    checks: ['重量・重心・定格を確認', '資格者・指名合図者・立入禁止を確認', '外れ止め点検・軽く張った'],
    kind: 'crane', power: OFF_ALL, hazards: [HZ_UNDER], ill: true, tag: 'クレーン玉掛け'
  },
  {
    title: '手締めクランプ（ボルト）を外す',
    desc: '玉掛けで支持したことを確認し、手締めクランプの指定本数のボルトを対角線順に緩めて外す。\n外したボルト・クランプを決められた場所へ置く。',
    warn: '安全ブロックを所定位置に設置してから手を入れる。',
    checks: ['玉掛けで支持・安全ブロック設置', '指定本数のボルトを対角線順に外した', 'ボルト・クランプを置き場へ置いた'],
    kind: 'mold', power: OFF_ALL, hazards: [HZ_UNDER, HZ_PLATEN], ill: true, tag: '手締めクランプ外し'
  },
  {
    title: '古い金型を吊り出し、置き場へ下ろす',
    desc: '進路と吊荷の下に人がいないことを確認し、まっすぐ引き出す。\n決められた置き場へ静かに下ろし、養生する。\nプラテン面と金型の取り付け面の傷・異物を確認する。',
    warn: '吊荷の下に人は入れない。足元と周囲を確認する。',
    checks: ['進路・吊荷の下に人がいない', '決められた置き場に下ろし養生した', 'プラテン面・取り付け面に傷・異物なし'],
    kind: 'crane', power: OFF_ALL, hazards: [HZ_UNDER], ill: true, tag: '金型の吊り出し'
  },
  {
    title: '次の金型を吊り込み、位置決めして仮止めする',
    desc: '重量・重心・定格を確認して吊り込む。\nロケートリング等の位置決めを合わせ、ノズル中心とのずれがないか確認する。\nボルトで仮止めする。配管・配線はまだしない。',
    warn: '金型の下・プラテン間に手や体を入れない。',
    checks: ['重量・重心・定格を確認', '位置決め・ノズル中心を確認', '仮止め・安全ブロック設置'],
    kind: 'mold', power: OFF_ALL, hazards: [HZ_UNDER, HZ_PLATEN], ill: true, tag: '金型の吊り込み'
  },
  {
    title: '手締めクランプ（ボルト）で金型を固定する',
    desc: '手締めクランプの指定本数を対角線順に、規定トルクで均等に本締めする。\n緩み・締め忘れを声出し確認し、安全ブロックを撤去する。\n金型が落下しないことを確認して玉掛けとクレーンのフックを外す。',
    warn: '締め忘れを声出し確認する。固定を確認する前にフックを外さない。',
    checks: ['指定本数を対角線順に規定トルクで本締め', '緩み・締め忘れを声出し確認', '安全ブロックを撤去', '落下しないことを確認して玉掛け・フックを外した'],
    kind: 'mold', power: OFF_ALL, hazards: [HZ_PLATEN, HZ_UNDER], ill: true, tag: '手締めクランプ固定'
  },
  {
    title: '冷却水・配線・エアを接続し、漏れを確認する',
    desc: '控えた番号どおりにIN／OUTを間違えずに接続する。\nコネクタ・エア配管を接続し、昇温の前に通水して漏れを確認する。\nホース・ケーブルが可動部に干渉・挟み込まれないか確認する。',
    warn: '接続前に口の異物を確認する。動力は遮断したまま行う。昇温後の漏れは見つけにくいので、必ず昇温前に確認する。',
    checks: ['IN／OUT・番号どおりに接続', 'コネクタ・エア配管を接続', '通水し、水漏れ・エア漏れなし（漏れは止めて増し締め）', '可動部に干渉・挟み込みなし'],
    kind: 'water', power: OFF_ALL, hazards: ['水漏れを電気部品の上に落とさない'], ill: true, tag: '配管・配線の接続'
  },
  {
    title: '工具・不要物を取り除き、周囲を片付ける',
    desc: 'プラテン間・型内・機械の上に工具や不要物が残っていないか確認する。\n工具の数を確認し、ボルト・ウエス等を片付ける。\n安全カバーを閉める。',
    warn: '型内に物を残したまま型を閉じると金型が破損する。',
    checks: ['プラテン間・型内に異物なし', '工具の数を確認し片付けた', '安全カバーを閉めた'],
    kind: 'check', power: OFF_ALL, ill: true, tag: '片付け・異物確認'
  },
  {
    title: 'ロックアウトを解除し、動力を復帰する',
    desc: '周囲に人がいないことと安全カバーを確認してから、表示札とロックを外す。\n電源・駆動・エアを自社の決まりの順で復帰し、異常表示がないか確認する。',
    warn: '復帰は施錠した本人が行い、必ず「動かすよ」と声出しする。',
    checks: ['周囲に人がいない・安全カバーを閉じた', '声出しして表示札・ロックを外した', '電源・駆動・エアを復帰し異常表示なし'],
    kind: 'check', power: { power: 'on', heater: 'off', hydraulic: 'on', air: 'on' }, hazards: ['動力復帰前に可動部へ手を入れない'], ill: true, tag: '動力復帰'
  },
  {
    title: '金型を取り付けたら最初に確認する',
    desc: 'クレーンのフックを外す。そのあとはエジェクターが出るか確認する。中子がある場合は、まず中子の動きを見る。\n異音・引っかかりがないか低速で確認する。',
    warn: '型を閉じる前に確認する。可動部に手を入れない。',
    checks: ['クレーンのフックを外した', '中子がある場合は中子の動きを先に確認', 'エジェクターが出るか確認', '異音・引っかかりなし'],
    kind: 'check', power: { power: 'on', hydraulic: 'on', air: 'on' }, hazards: ['可動部（プラテン間）に手を入れない'], ill: true, tag: '取り付け後の最初確認'
  },
  {
    title: '型厚を調整し、型締力を確認する',
    desc: 'エジェクタ後退・中子位置・型内異物なしを確認してから型を閉じる。\nタッチ位置まで型厚を調整し、型締力が基準内か確認する。',
    warn: '型を閉じる前に手を引く。過負荷・型保護アラームが出たら止めて報告する。',
    checks: ['エジェクタ後退・中子位置・型内異物なし', '型厚調整・タッチ位置OK', '型締力が基準内・過負荷なし'],
    kind: 'mold', power: { power: 'on', hydraulic: 'on' }, ill: true, tag: '型厚・型締力'
  },
  {
    title: '型開閉・エジェクタ・インターロックを確認する',
    desc: '低速で型開閉・エジェクタを作動し、ストローク・速度・停止位置を確認する。\n安全ドアを開けると止まること、非常停止で止まることを確認する。',
    warn: '可動部に手を出さない。インターロックを外したまま運転しない。',
    checks: ['低速で型開閉・エジェクタ作動、異音なし', 'ストローク・速度・停止位置OK', '安全ドア・非常停止で停止'],
    kind: 'check', power: { power: 'on', hydraulic: 'on', air: 'on' }, hazards: ['可動部（プラテン間）に手を入れない'], ill: true, tag: '型開閉・エジェクタ確認'
  },
  {
    title: '金型温度を上げ、安定させる',
    desc: '設定温度まで昇温し、温度が安定するのを待つ。\n温調機・チラーの流量と、ホースの漏れ・干渉をもう一度確認する。',
    warn: '高温の金型に素手で触らない。',
    checks: ['設定温度に到達し、温度が安定', '流量OK・漏れなし', 'ホースの干渉なし'],
    kind: 'water', power: { power: 'on', heater: 'on', hydraulic: 'on' }, hazards: [HZ_HOT], ill: true, tag: '金型温度'
  },
  {
    title: 'シリンダー温度を確認し、照合済みの原料を投入する',
    desc: 'シリンダー温度が設定どおり安定しているか確認する。\n準備で照合した原料の色番を声出し確認し、乾燥状態を確かめてホッパーへ投入する。',
    warn: '違う原料は不良・異材混入になる。投入前に色番を声出し確認する。',
    checks: ['シリンダー温度が安定', '色番を声出し確認', '乾燥状態を確認して投入'],
    kind: 'prep', power: { power: 'on', heater: 'on' }, ill: true, tag: '原料投入'
  },
  {
    title: '取り出し機の位置・チャックを確認する',
    desc: '取り出し条件・プログラムが次の金型のものか確認する。\n原点位置に戻し、チャックの向き・吸着／把持を確認する。\n低速で1回動かし、金型・製品に当たらないことを確認する。',
    warn: '取り出し機が動く範囲に手を入れない。干渉したら止めて報告する。',
    checks: ['取り出し条件・プログラムを確認', '原点復帰OK', 'チャック向き・吸着／把持OK', '低速で干渉なし'],
    kind: 'check', power: { power: 'on', hydraulic: 'on', air: 'on' }, ill: true, tag: '取り出し機確認'
  },
  {
    title: '試し成形をする',
    desc: '安全カバーを閉め、非常停止・インターロックを確認してから数ショット成形する。\n離型・エジェクタ・取り出しの状態と、ショート・バリ等の不良を見る。',
    warn: '異常音・型保護アラームが出たら止めて報告する。',
    checks: ['安全カバー・非常停止・インターロック確認', '離型・エジェクタ・取り出しOK', 'ショート・バリ等の大きな不良なし'],
    kind: 'check', power: ON_ALL, ill: true, tag: '試運転・試打ち'
  },
  {
    title: '初品を確認し、承認をもらって生産開始する',
    desc: '外観・寸法・ゲート・重量を確認し、検査記録に記入する。\n責任者・承認者の確認を受け、初品を自社の決まりで保管する。',
    warn: '異常は止めて報告する。承認前に生産を始めない。',
    checks: ['外観OK', '寸法・重量・ゲート処理OK', '検査記録を記入', '責任者・承認者が確認（NGは止めて報告）', '初品OKと承認を確認して生産開始'],
    kind: 'check', power: ON_ALL, ill: true, tag: '初品確認・承認', first: true,
    standard: '【判定基準の例】\n・外観：キズ・バリ・ヒケ・色ムラ・異物なし\n・寸法：図面・検査基準の公差内\n・ゲート処理：糸引き・突起なし\n・重量：許容範囲内'
  }
];
function r1(v) { return Math.round(v * 10) / 10; }

function svgArrow(x1, y1, x2, y2, color = '#ef4444', width = 12) {
  const ang = Math.atan2(y2 - y1, x2 - x1);
  const head = 50;
  const p1 = [x2 - Math.cos(ang - 0.44) * head, y2 - Math.sin(ang - 0.44) * head];
  const p2 = [x2 - Math.cos(ang + 0.44) * head, y2 - Math.sin(ang + 0.44) * head];
  return `<line x1="${r1(x1)}" y1="${r1(y1)}" x2="${r1(x2 - Math.cos(ang) * 10)}" y2="${r1(y2 - Math.sin(ang) * 10)}" stroke="${color}" stroke-width="${width}" stroke-linecap="round"/>` +
    `<polygon points="${r1(x2)},${r1(y2)} ${r1(p1[0])},${r1(p1[1])} ${r1(p2[0])},${r1(p2[1])}" fill="${color}"/>`;
}
function svgCircle(cx, cy, rx, ry) {
  return `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="none" stroke="#ef4444" stroke-width="11" stroke-linecap="round" transform="rotate(-6 ${cx} ${cy})"/>`;
}
function svgTag(x, y, text) {
  const w = Math.min(560, text.length * 25 + 46);
  return `<g><rect x="${x}" y="${y}" width="${w}" height="54" rx="27" fill="#dc2626"/>` +
    `<text x="${r1(x + w / 2)}" y="${y + 36}" text-anchor="middle" font-size="26" font-weight="700" fill="#ffffff">${esc(text)}</text></g>`;
}

function svgBase() {
  return `
  <rect width="1280" height="800" fill="#eef4fb"/>
  <rect x="0" y="400" width="1280" height="400" fill="#f7fafd"/>
  <line x1="0" y1="690" x2="1280" y2="690" stroke="#cfd8e4" stroke-width="4"/>
  <rect x="0" y="690" width="1280" height="110" fill="#e6ecf4"/>
  <ellipse cx="620" cy="655" rx="470" ry="16" fill="#dde5ef"/>
  <!-- ベース -->
  <rect x="120" y="558" width="1060" height="92" rx="12" fill="#c8d2df"/>
  <rect x="120" y="558" width="1060" height="18" rx="9" fill="#dde5ee"/>
  <!-- タイバー -->
  <rect x="250" y="300" width="520" height="18" rx="9" fill="#b7c2d1"/>
  <rect x="250" y="520" width="520" height="18" rx="9" fill="#b7c2d1"/>
  <!-- 固定盤・可動盤 -->
  <rect x="250" y="235" width="100" height="330" rx="10" fill="#8494a8"/>
  <rect x="670" y="235" width="100" height="330" rx="10" fill="#8494a8"/>
  <!-- 金型 -->
  <rect x="350" y="300" width="170" height="200" rx="8" fill="#c3ccd9" stroke="#7d8b9e" stroke-width="3"/>
  <rect x="528" y="300" width="142" height="200" rx="8" fill="#c3ccd9" stroke="#7d8b9e" stroke-width="3"/>
  <line x1="521" y1="300" x2="521" y2="500" stroke="#64748b" stroke-width="4"/>
  <!-- 射出ユニット -->
  <rect x="60" y="430" width="185" height="72" rx="14" fill="#64748b"/>
  <rect x="92" y="440" width="12" height="52" rx="4" fill="#64748b"/>
  <rect x="128" y="440" width="12" height="52" rx="4" fill="#64748b"/>
  <rect x="164" y="440" width="12" height="52" rx="4" fill="#64748b"/>
  <rect x="200" y="440" width="12" height="52" rx="4" fill="#64748b"/>
  <rect x="240" y="444" width="34" height="42" rx="6" fill="#334155"/>
  <!-- ホッパー -->
  <polygon points="108,298 200,298 184,424 126,424" fill="#94a3b8" stroke="#64748b" stroke-width="3"/>
  <polygon points="124,318 186,318 176,372 134,372" fill="#c7d2fe" opacity=".85"/>
  <!-- 操作盤 -->
  <rect x="930" y="240" width="210" height="318" rx="16" fill="#eef2f7" stroke="#cbd5e1" stroke-width="4"/>
  <rect x="950" y="262" width="170" height="92" rx="8" fill="#0b1220"/>
  <circle cx="972" cy="392" r="13" fill="#2563eb"/>
  <circle cx="1012" cy="392" r="13" fill="#ef4444"/>
  <rect x="1036" y="382" width="84" height="20" rx="10" fill="#cbd5e1"/>
  <rect x="950" y="424" width="170" height="12" rx="6" fill="#d8e0ea"/>`;
}

function sampleIllustration(n, info) {
  const step = info || { title: '', kind: 'prep' };
  let over = '';
  const kind = step.kind;
  const tag = String(step.tag || '').trim() || ({
    prep: '材料・準備', stop: '生産停止・パージ', water: '冷却水・配管',
    crane: 'クレーンで吊る・下ろす', mold: '金型・クランプ'
  }[kind] || '動作確認・試し成形');

  if (kind === 'prep') {
    over = `
    ${svgCircle(154, 360, 74, 96)}
    ${svgArrow(150, 214, 150, 290)}
    ${svgTag(884, 74, tag)}`;
  } else if (kind === 'stop') {
    over = `
    ${svgCircle(258, 464, 82, 62)}
    ${svgArrow(330, 552, 150, 552)}
    <ellipse cx="250" cy="505" rx="42" ry="12" fill="#c7d2fe" stroke="#475569" stroke-width="3"/>
    <path d="M232 512 q-4 26 8 34" stroke="#64748b" stroke-width="9" fill="none" stroke-linecap="round"/>
    ${svgTag(884, 74, tag)}`;
  } else if (kind === 'water') {
    over = `
    <path d="M380 505 C 340 560, 300 600, 302 686" stroke="#0ea5e9" stroke-width="16" fill="none" stroke-linecap="round"/>
    <path d="M600 505 C 646 560, 690 604, 700 686" stroke="#0284c7" stroke-width="16" fill="none" stroke-linecap="round"/>
    <ellipse cx="302" cy="706" rx="30" ry="9" fill="#7dd3fc"/>
    <ellipse cx="700" cy="706" rx="30" ry="9" fill="#7dd3fc"/>
    <path d="M296 660 q-8 14 0 20 q10 -6 0 -20" fill="#38bdf8"/>
    <path d="M712 650 q-8 14 0 20 q10 -6 0 -20" fill="#38bdf8"/>
    <line x1="836" y1="432" x2="706" y2="432" stroke="#0ea5e9" stroke-width="10" stroke-dasharray="18 12" stroke-linecap="round"/>
    <polygon points="690,432 728,414 728,450" fill="#0ea5e9"/>
    ${svgCircle(372, 516, 48, 30)}
    ${svgTag(884, 74, tag)}`;
  } else if (kind === 'lockout') {
    over = `
    <rect x="512" y="238" width="316" height="356" rx="26" fill="#ffffff" opacity=".78"/>
    <rect x="600" y="330" width="140" height="118" rx="18" fill="#2563eb"/>
    <path d="M630 330 v-40 a40 40 0 0 1 80 0 v40" fill="none" stroke="#2563eb" stroke-width="20" stroke-linecap="round"/>
    <circle cx="670" cy="378" r="14" fill="#ffffff"/>
    <rect x="662" y="388" width="16" height="30" rx="6" fill="#ffffff"/>
    <text x="670" y="512" text-anchor="middle" font-size="42" font-weight="700" fill="#dc2626">OFF</text>
    ${svgTag(884, 74, tag)}`;
  } else if (kind === 'crane') {
    over = `
    <rect x="440" y="0" width="62" height="30" rx="8" fill="#64748b"/>
    <rect x="494" y="18" width="14" height="214" fill="#94a3b8"/>
    <path d="M501 232 v26 q0 26 22 26 q22 0 22 -24" stroke="#475569" stroke-width="13" fill="none" stroke-linecap="round"/>
    <line x1="501" y1="256" x2="392" y2="302" stroke="#64748b" stroke-width="9"/>
    <line x1="501" y1="256" x2="608" y2="302" stroke="#64748b" stroke-width="9"/>
    ${svgCircle(462, 400, 180, 140)}
    ${svgArrow(430, 600, 252, 668)}
    ${svgTag(884, 74, tag)}`;
  } else if (kind === 'mold') {
    over = `
    <rect x="350" y="300" width="170" height="200" rx="8" fill="#bfdbfe" stroke="#2563eb" stroke-width="5"/>
    <rect x="528" y="300" width="142" height="200" rx="8" fill="#bfdbfe" stroke="#2563eb" stroke-width="5"/>
    <rect x="336" y="286" width="34" height="28" rx="4" fill="#2563eb"/>
    <rect x="500" y="286" width="34" height="28" rx="4" fill="#2563eb"/>
    <rect x="336" y="486" width="34" height="28" rx="4" fill="#2563eb"/>
    <rect x="500" y="486" width="34" height="28" rx="4" fill="#2563eb"/>
    ${svgArrow(180, 400, 330, 400)}
    ${svgCircle(430, 400, 116, 132)}
    ${svgTag(884, 74, tag)}`;
  } else {
    over = `
    <text x="1035" y="330" text-anchor="middle" font-size="52" font-weight="700" fill="#60a5fa">0</text>
    <path d="M1064 352 l14 16 l26 -34" stroke="#2563eb" stroke-width="9" fill="none" stroke-linecap="round" stroke-linejoin="round"/>
    <rect x="486" y="580" width="74" height="48" rx="9" fill="#93c5fd" stroke="#2563eb" stroke-width="4"/>
    <line x1="512" y1="512" x2="512" y2="566" stroke="#93c5fd" stroke-width="8" stroke-dasharray="12 10"/>
    <rect x="446" y="646" width="204" height="24" rx="8" fill="#94a3b8"/>
    ${svgCircle(524, 604, 72, 44)}
    ${svgTag(884, 74, tag)}`;
  }

  const title = step.title || '';
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="800" viewBox="0 0 1280 800" font-family="'Noto Sans JP','Hiragino Kaku Gothic ProN','Yu Gothic',sans-serif">
  ${svgBase()}
  ${over}
  <rect x="0" y="716" width="1280" height="84" fill="#0f172a"/>
  <text x="34" y="768" font-size="30" font-weight="700" fill="#ffffff">${esc(title)}</text>
  </svg>`;
}

/* 不良サンプル・品質基準の見本図（模式図・会社情報なし） */
function sampleQualityIllustration(kind) {
  const frame = `
  <rect width="1280" height="800" fill="#f2f5fa"/>
  <rect x="0" y="628" width="1280" height="172" fill="#e8edf5"/>
  <ellipse cx="640" cy="634" rx="460" ry="18" fill="#dbe3ee"/>`;
  let body = '';
  let mark = '';

  if (kind === 'short') {
    body = `
    <rect x="300" y="230" width="680" height="380" rx="26" fill="none" stroke="#c3cedd" stroke-width="8" stroke-dasharray="24 18"/>
    <path d="M330 230 H946 L916 318 L948 386 L914 460 L944 534 L916 610 H356 Q330 610 330 584 Z" fill="#dce5f1" stroke="#9aa9bd" stroke-width="6" stroke-linejoin="round"/>`;
    mark = `${svgCircle(930, 420, 112, 172)}${svgArrow(1020, 214, 950, 330)}${svgTag(660, 60, '未充填・欠け')}`;
  } else if (kind === 'core') {
    body = `
    <rect x="290" y="250" width="660" height="340" rx="24" fill="#dce5f1" stroke="#9aa9bd" stroke-width="6"/>
    <rect x="560" y="300" width="150" height="240" rx="14" fill="#c8d5e6" stroke="#8496ad" stroke-width="5"/>
    <rect x="710" y="300" width="28" height="240" fill="#b3c2d8"/>
    <rect x="700" y="300" width="12" height="240" fill="#7f90a8"/>`;
    mark = `${svgCircle(716, 430, 104, 150)}${svgArrow(900, 250, 790, 352)}${svgTag(600, 60, 'バリ・かじり')}`;
  } else if (kind === 'gate') {
    body = `
    <rect x="300" y="190" width="640" height="330" rx="24" fill="#dce5f1" stroke="#9aa9bd" stroke-width="6"/>
    <path d="M600 520 h64 v58 q0 18 -20 18 h-24 q-20 0 -20 -18 z" fill="#cdd9e8" stroke="#8496ad" stroke-width="5"/>
    <circle cx="632" cy="560" r="30" fill="#b7c6da"/>`;
    mark = `${svgCircle(632, 556, 92, 82)}${svgArrow(830, 400, 700, 516)}${svgTag(600, 60, 'ゲート残り・バリ')}`;
  } else {
    body = `
    <rect x="300" y="230" width="680" height="380" rx="26" fill="#dce5f1" stroke="#9aa9bd" stroke-width="6"/>`;
    mark = `${svgCircle(640, 420, 160, 120)}${svgArrow(900, 240, 770, 350)}${svgTag(600, 60, '不良の例')}`;
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="800" viewBox="0 0 1280 800" font-family="'Noto Sans JP','Hiragino Kaku Gothic ProN','Yu Gothic',sans-serif">
  ${frame}
  ${body}
  ${mark}
  <rect x="0" y="716" width="1280" height="84" fill="#0f172a"/>
  <text x="34" y="768" font-size="30" font-weight="700" fill="#ffffff">不良サンプルの例（模式図）・赤丸と矢印のところを見る</text>
  </svg>`;
}

async function svgToImage(svg, w = 1280, h = 800) {
  const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  try {
    const img = await new Promise((res, rej) => {
      const im = new Image();
      im.onload = () => res(im);
      im.onerror = () => rej(new Error('SVGを読み込めません'));
      im.src = url;
    });
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(img, 0, 0, w, h);
    return { full: await canvasBlob(c, 0.9), thumb: await canvasBlob(drawScaled(c, MAX_THUMB), 0.82), w, h };
  } finally {
    URL.revokeObjectURL(url);
  }
}

const BASE_SAFETY =
  '・周囲の安全・立入禁止を確認\n' +
  '・非常停止・安全ドア・インターロックを作動確認\n' +
  '・ロックアウト（動力遮断）は金型着脱前に行う\n' +
  '・吊荷の下に入らない';

const SAMPLE_TARGET = '見本です。コピーして自分の現場用に編集してください。';

const SPEC_LABEL = { core: '中子有り', valve: 'バルブゲート', hot: 'ホットランナー' };
const SPEC_SAFETY = {
  core: '・中子の配管・信号線を接続し、原点とインターロックを確認する',
  valve: '・バルブゲートの残圧を抜き、マニホールドの昇温・温度安定を確認する',
  hot: '・ホットランナーは指定温度でパージしてから外す（冷やすと固化する）'
};

/* クランプ方式：hand = 手締め（ボルト・標準）／auto = オートクランプ（自動）
 *  メモリー（specs）に clamp を持たせ、カード・ガイド・ポイントの表示と中身を切り替える。
 *  未選択は null で、表示しない。clamp 自体が無い旧データだけは、既存表示を
 *  壊さないため normalizeManual で手締めとして残す。 */
const CLAMP_MODES = {
  hand: {
    key: 'hand', label: '手締め（ボルト・標準）', short: '手締め',
    note: '指定本数のボルトを対角線順に規定トルクで本締め／緩みなし確認'
  },
  auto: {
    key: 'auto', label: 'オートクランプ（自動）', short: 'オートクランプ',
    note: '自動でクランプ・解除／ロックランプ・近接スイッチ・クランプ状態確認'
  },
  both: {
    key: 'both', label: '手締め・オートクランプ', short: '手締め・オートクランプ',
    note: '手締めとオートクランプの両方を使う'
  }
};
function clampKey(specs) {
  return specs && (specs.clamp === 'hand' || specs.clamp === 'auto' || specs.clamp === 'both')
    ? specs.clamp : null;
}
function clampMode(m) {
  const key = clampKey(m && m.specs);
  return key ? CLAMP_MODES[key] : null;
}
/* 金型の仕様（中子・ホットランナー・バルブゲート） */
function specChipsText(m) {
  if (!m || !m.specs) return '';
  return [['core', '中子'], ['hot', 'ホットランナー'], ['valve', 'バルブゲート']]
    .filter(([k]) => m.specs[k]).map(([, label]) => label).join('・');
}
function specChipsHTML(m) {
  if (!m || !m.specs) return '';
  const chips = [['core', '中子'], ['hot', 'ホットランナー'], ['valve', 'バルブゲート']]
    .filter(([k]) => m.specs[k])
    .map(([, label]) => `<span class="clamp-chip spec">${esc(label)}</span>`);
  const temp = moldTempText(m);
  if (temp) chips.push(`<span class="clamp-chip spec">${esc(temp)}</span>`);
  return chips.join('');
}
function clampChipHTML(m) {
  if (!m || !m.specs) return '';
  const cm = clampMode(m);
  if (!cm) return '';
  return `<span class="clamp-chip ${cm.key}">${esc(cm.short)}${(cm.key === 'auto' || cm.key === 'both') && m.specs.clampWidth ? ' ' + m.specs.clampWidth + 'mm' : ''}</span>`;
}
const CLAMP_SAFETY = {
  auto: '・オートクランプの作動中はプラテン間に手を入れない',
  both: '・オートクランプの作動中はプラテン間に手を入れない'
};

function safetyFor(specs) {
  const s = specs || {};
  const specLines = ['core', 'valve', 'hot'].filter((k) => s[k]).map((k) => '\n' + SPEC_SAFETY[k]).join('');
  const clampLine = CLAMP_SAFETY[clampKey(s)] ? '\n' + CLAMP_SAFETY[clampKey(s)] : '';
  return BASE_SAFETY + specLines + clampLine;
}
function specParts(specs) {
  const s = specs || {};
  return ['core', 'valve', 'hot'].filter((k) => s[k]).map((k) => SPEC_LABEL[k]);
}

/* 指定アンカーの直後に仕様ポイントを差し込む（同じアンカーに複数入れるときは既存の仕様ポイントの後ろへ）
 * アンカーは BASE_STEPS の実際のタイトルに含まれる文字列にすること（見つからないと末尾に入ってしまう）。 */
function insertSpecStep(out, anchor, step) {
  const idx = out.findIndex((s) => s.title.includes(anchor));
  step._spec = true;
  if (idx < 0) { console.warn('insertSpecStep: アンカーが見つからない', anchor); out.push(step); return; }
  let at = idx;
  while (at + 1 < out.length && out[at + 1]._spec) at++;
  out.splice(at + 1, 0, step);
}

function coreDisconnectStep() {
  return {
    title: '中子（スライドコア）の配管・信号線を外す',
    desc: '中子の駆動用配管（エア等）と信号線を、番号を控えて外して養生する。',
    warn: '中子が動かないよう、ゼロエネルギー確認をしてから外す。',
    checks: ['ゼロエネルギー確認済み', '配管・信号線を番号を控えて外し養生'],
    kind: 'water', power: OFF_ALL, hazards: ['ゼロエネルギー確認前に配管・配線を外さない'], ill: true, tag: '中子の配管外し'
  };
}
function coreConnectStep() {
  return {
    title: '中子の配管・信号線を接続する',
    desc: '控えた番号どおりに、配管・信号線・リミットスイッチを接続する。',
    warn: '接続違いは誤動作の原因。番号を声出し確認する。',
    checks: ['配管・信号線・リミットスイッチを番号どおり接続'],
    kind: 'water', power: OFF_ALL, ill: true, tag: '中子の配線接続'
  };
}
function coreInterlockStep() {
  return {
    title: '中子の原点とインターロックを確認する',
    desc: '低速で中子を原点復帰し、型開閉・安全ドアとの連動を確認する。',
    warn: 'インターロックを外したまま運転しない。',
    checks: ['中子の原点復帰OK', '型開閉・安全ドアとのインターロックOK'],
    kind: 'check', power: { power: 'on', hydraulic: 'on', air: 'on' },
    hazards: ['中子・可動部に手を入れない'], ill: true, tag: '中子の動作確認'
  };
}
function valveDisconnectStep() {
  return {
    title: 'バルブゲートのホース・配線を外す',
    desc: 'エア等のホースと配線を、番号を控えて外して養生する。',
    warn: '残圧が抜けるまでホースを外さない。電源遮断・検電を行う。',
    checks: ['ゼロエネルギー・残圧抜き済み', 'ホース・配線を番号を控えて外し養生'],
    kind: 'water', power: OFF_ALL, hazards: [HZ_ELEC], ill: true, tag: 'バルブゲート配管'
  };
}
function valveConnectStep() {
  return {
    title: 'バルブゲートのホース・配線を接続する',
    desc: 'ホースと配線を、控えた番号どおりに接続する。',
    warn: '接続違いはピン動作の不具合につながる。',
    checks: ['エア等のホースを接続', '配線を番号どおり接続'],
    kind: 'water', power: OFF_ALL, ill: true, tag: 'バルブゲート配線'
  };
}
function valveHeatStep() {
  return {
    title: 'マニホールドを昇温し、温度安定を確認する',
    desc: '設定温度まで昇温し、各ゾーンの温度が安定するのを待つ。',
    warn: '冷間で無理にピンを作動させない。昇温後に確認する。',
    checks: ['各ゾーンが設定温度で安定'],
    kind: 'check', power: { power: 'on', heater: 'on', hydraulic: 'on' }, hazards: [HZ_HOT], ill: true, tag: 'マニホールド昇温'
  };
}
function valvePinStep() {
  return {
    title: 'バルブゲートのピン開閉動作を確認する',
    desc: '昇温・温度安定後に、ピンの開閉タイミングと動きを低速で確認する。',
    warn: 'ピン開閉中はゲート部に手を入れない。',
    checks: ['ピン開閉・タイミングOK', 'ゲート部に漏れなし'],
    kind: 'check', power: ON_ALL
  };
}
function valveGateStep() {
  return {
    title: 'ゲート部の樹脂漏れ・糸引きを確認する',
    desc: 'ゲート部の漏れ、糸引き、色ムラを初品で確認する。',
    warn: '漏れや糸引きが続くときは、条件を見直して報告する。',
    checks: ['漏れ・糸引き・色ムラなし'],
    kind: 'check', power: ON_ALL
  };
}
function hotPurgeBeforeStep() {
  return {
    title: 'ホットランナーを指定温度でパージする',
    desc: 'ロックアウトの前に、指定温度でパージして固化を防ぐ。終わったらロックアウトへ進む。',
    warn: '冷ましてから外すと固化する。パージは動力遮断の前に行う。',
    checks: ['指定温度手順でパージした', '手袋を着けた'],
    kind: 'stop', power: { power: 'on', heater: 'on' }, hazards: [HZ_HOT], ill: true, tag: 'ホットランナーパージ'
  };
}
function hotDisconnectStep() {
  return {
    title: 'ホットランナーのヒーター・TC配線を外す',
    desc: 'パージ済みを確認し、電源遮断・検電してからTC番号を控えて外す。',
    warn: '電源遮断・検電・火傷対策をしてから外す。',
    checks: ['パージ済み・電源OFF・検電', 'TC番号を控えて外した'],
    kind: 'mold', power: OFF_ALL, hazards: [HZ_HOT, HZ_ELEC], ill: true, tag: 'ヒーター・TC配線'
  };
}
function hotConnectStep() {
  return {
    title: 'ホットランナーのヒーター・TC配線を接続する',
    desc: '配線を控えた番号どおりに接続し、温調の表示を確認する。',
    warn: 'TCの番号違いは温度制御の異常になる。電源遮断のまま接続。',
    checks: ['ヒーター・TCを番号どおり接続', '温調表示を確認'],
    kind: 'mold', power: OFF_ALL, ill: true, tag: 'ヒーター・TC配線'
  };
}
function hotHeatStep() {
  return {
    title: 'ホットランナーを昇温し、温度安定を確認する',
    desc: '設定温度まで上げ、各ゾーンの温度が安定するのを待つ。',
    warn: '昇温中はマニホールド・ノズルに触らない。',
    checks: ['各ゾーンが設定温度で安定'],
    kind: 'check', power: { power: 'on', heater: 'on', hydraulic: 'on' }, hazards: [HZ_HOT], ill: true, tag: 'ホットランナー昇温'
  };
}
function hotPurgeStep() {
  return {
    title: 'ノズル・マニホールドの漏れを確認し、パージする',
    desc: 'ノズル・マニホールドの漏れを確認し、必要ならパージする。',
    warn: '高温の樹脂が飛ぶことがある。手袋を着ける。',
    checks: ['漏れなし・パージ済み', '樹脂の色・状態OK'],
    kind: 'stop', power: ON_ALL, hazards: [HZ_HOT], ill: true, tag: '漏れ確認・パージ'
  };
}
function hotGateStep() {
  return {
    title: 'ゲート部の樹脂状態を確認する',
    desc: 'ゲート部の糸引き・漏れ・色ムラを初品で確認する。',
    warn: '',
    checks: ['ゲート部OK', '糸引きなし'],    kind: 'check', power: ON_ALL
  };
}

/* ---------- オートクランプ（自動）版のクランプ工程 ----------
 * 手締め（ボルト）版と同じ位置のポイントを、中身ごと入れ替える。 */
function autoUnclampStep() {
  return {
    title: 'オートクランプを解除する',
    desc: 'ロックランプとクランプ状態を確認し、自社の決まりの手順でオートクランプを解除する。近接スイッチで「開」を確認する。',
    warn: '残圧・蓄圧が残ったまま解除しない。ロックアウト中は指定の手動解除手順で行い、解除後も玉掛けで支持しておく。',
    checks: ['玉掛けで支持・安全ブロック設置', '手動解除手順で残圧・蓄圧を抜いた', 'ロックランプ解除・近接スイッチ「開」'],
    kind: 'mold', power: OFF_ALL, hazards: [HZ_UNDER, HZ_PLATEN], ill: true, tag: 'オートクランプ解除'
  };
}
function autoClampStep() {
  return {
    title: 'オートクランプで金型を固定する',
    desc: '位置決め・仮止めのあと、クランプ作動のため駆動源を復帰し、オートクランプで固定する。ロックランプ・近接スイッチで全数を確認したら、もう一度ロックアウトする。',
    warn: '作動前に安全ドアとプラテン間に人がいないことを確認する。固定を確認したら必ず動力をもう一度遮断する。',
    checks: ['位置決め・仮止めOK', '周囲・プラテン間に人がいない', 'クランプ状態正常・ロックランプ全数点灯・近接「閉」', '再度ロックアウトした'],
    kind: 'mold', power: { power: 'on', hydraulic: 'on' }, hazards: [HZ_PLATEN], ill: true, tag: 'オートクランプ固定'
  };
}
function autoClampCheckStep() {
  return {
    title: '金型固定を確認して玉掛けを外す',
    desc: 'オートクランプの固定（ロックランプ・クランプ状態）と安全ブロックの撤去を確認して外す。',
    warn: '金型が落下しないことを確認してから外す。',
    checks: ['ロックランプ全数・クランプ状態正常・安全ブロック撤去を確認して玉掛けを外した'],
    kind: 'crane', power: OFF_ALL, hazards: [HZ_UNDER]
  };
}
/* クランプ工程をクランプ方式に合わせて入れ替える（手締めはそのまま） */
function applyClampMode(out, clamp) {
  if (clampKey({ clamp }) !== 'auto') return out;
  return out.map((st) => {
    if (st.tag === '手締めクランプ外し') return autoUnclampStep();
    if (st.tag === '手締めクランプ固定') return autoClampStep();
    if (st.title === '金型固定を確認して玉掛けを外す') return autoClampCheckStep();
    return st;
  });
}

function buildSteps(specs) {
  const sp = specs || {};
  const out = BASE_STEPS.map((st) => Object.assign({}, st, {
    checks: (st.checks || []).slice(),
    hazards: (st.hazards || []).slice(),
    power: Object.assign({}, st.power || {})
  }));
  if (sp.core) {
    insertSpecStep(out, '配線・エア配管を外し', coreDisconnectStep());
    insertSpecStep(out, '冷却水・配線・エアを接続', coreConnectStep());
    insertSpecStep(out, '型厚を調整', coreInterlockStep());
  }
  if (sp.valve) {
    insertSpecStep(out, '配線・エア配管を外し', valveDisconnectStep());
    insertSpecStep(out, '冷却水・配線・エアを接続', valveConnectStep());
    insertSpecStep(out, '型厚を調整', valveHeatStep());
    insertSpecStep(out, '型開閉・エジェクタ', valvePinStep());
    insertSpecStep(out, '試し成形をする', valveGateStep());
  }
  if (sp.hot) {
    insertSpecStep(out, '次の金型の条件を呼び出す', hotPurgeBeforeStep());
    insertSpecStep(out, '配線・エア配管を外し', hotDisconnectStep());
    insertSpecStep(out, '冷却水・配線・エアを接続', hotConnectStep());
    insertSpecStep(out, '型厚を調整', hotHeatStep());
    insertSpecStep(out, '原料を投入', hotPurgeStep());
    insertSpecStep(out, '試し成形をする', hotGateStep());
  }
  return applyClampMode(out, sp.clamp);
}

function stepsFromDefs(defs) {
  return defs.map((st) => normalizeStep({
    title: st.title, desc: st.desc, warn: st.warn, kind: st.kind,
    power: st.power, hazards: st.hazards, first: st.first, standard: st.standard, ill: st.ill, tag: st.tag,
    checks: (st.checks || []).map((c) => (typeof c === 'string' ? { label: c } : c))
  }));
}

/* 基本の型替えは最低限のシンプルな内容にする（12ポイント）。
 * 仕様から作るメモリー（buildSteps／BASE_STEPSの詳細版）は変えない。
 * 機械選択の差し込み先になる見出し（ゼロエネルギー確認・冷却水を止め・
 * 試し成形）は、basicMachineSteps のアンカーとして残す。
 * 数値は会社固有のものを入れず「自社の決まり／基準内」と書く。 */
const BASIC_SAFETY =
  '・周囲・立入禁止・非常停止を確認\n' +
  '・ロックアウト（動力遮断）は金型着脱前に行う\n' +
  '・吊荷の下に入らない';
const BASIC_STEPS = [
  {
    title: '次の金型・材料・工具を準備し、照合する',
    desc: '銘板の型番・製品名が指示と合うか確認する。\n材料・工具・条件を揃える。原料は自社の決まりで乾燥する。',
    warn: '似た型・似た材料の取り違えに注意する。',
    checks: ['銘板を照合', '材料・工具・条件を確認'],
    kind: 'prep', power: { power: 'on' }, tag: '準備・照合'
  },
  {
    title: '生産を止め、パージする',
    desc: '最終ショットを確認して止め、次の材料に合わせてパージする。\n取り出し機・周辺機器を退避する。',
    warn: '高温の樹脂に注意。ノズルの前に顔・手を出さない。',
    checks: ['最終ショット・生産数を確認', 'パージ・ノズル清掃', '取り出し機を退避'],
    kind: 'stop', power: { power: 'on', heater: 'on' }, tag: '生産停止・パージ'
  },
  {
    title: 'ロックアウトし、ゼロエネルギー確認をする',
    desc: '元電源をOFFし、動力を遮断して施錠する。表示札を付け、鍵は本人が持つ。\n起動しても動かないこと、検電、残圧抜きを確認する。',
    warn: '確認が終わる前に可動部・配管・配線に触らない。',
    checks: ['動力遮断・施錠・表示札', '動かない・検電・残圧抜き'],
    kind: 'lockout', power: OFF_ALL, hazards: ['ゼロエネルギー確認前に配管・配線・クランプを外さない'], tag: 'ゼロエネルギー確認'
  },
  {
    title: '冷却水を止め、ホース内の水を抜く',
    desc: '元バルブを閉め、受け皿を用意して水を抜く。番号・IN／OUTを控える。',
    warn: '熱い水に注意し、圧が残ったまま一気に外さない。',
    checks: ['元バルブを閉め、水を抜いた', '番号・IN／OUTを控えた'],
    kind: 'water', power: OFF_ALL, tag: '冷却水を止める'
  },
  {
    title: '配線・エア配管を外す',
    desc: '番号を控えて外し、口を養生する。ケーブル・ホースを寄せる。',
    warn: '通電・残圧が残ったまま外さない。',
    checks: ['番号を控えて外し、口を養生', 'ケーブル・ホースを寄せた'],
    kind: 'water', power: OFF_ALL, tag: '配線・エア外し'
  },
  {
    title: 'クレーンで玉掛けし、クランプを外して古い金型を出す',
    desc: '重量・重心・定格を確認し、玉掛けして軽く張る。\n安全ブロックを置き、クランプを対角線順に外す。\n吊荷の下に人がいないことを確認し、置き場へ下ろして養生する。',
    warn: '吊荷の下に入らない。合図は指名1人だけ。',
    checks: ['玉掛けで支持・安全ブロック設置', 'クランプを外した', '置き場へ下ろし養生'],
    kind: 'crane', power: OFF_ALL, tag: '玉掛け・吊り出し'
  },
  {
    title: '次の金型を吊り込み、位置決めして固定する',
    desc: '吊り込み、位置決め・ノズル中心を合わせて仮止めする。\n指定本数を対角線順に規定トルクで本締めし、締め忘れを声出し確認する。\n安全ブロックを撤去し、落下しないことを確認する。',
    warn: '固定を確認する前にフックを外さない。プラテン間に手・体を入れない。',
    checks: ['位置決め・仮止め', '本締め・締め忘れなし', '安全ブロック撤去・落下なし'],
    kind: 'mold', power: OFF_ALL, tag: '吊り込み・固定'
  },
  {
    title: '冷却水・配線・エアを接続し、漏れを確認する',
    desc: '控えた番号どおりに接続する。\n昇温前に通水し、漏れ・干渉がないことを確認する。',
    warn: '動力は遮断したまま行う。電気部品に水を落とさない。',
    checks: ['番号どおりに接続', '通水し漏れ・干渉なし'],
    kind: 'water', power: OFF_ALL, tag: '配管・配線の接続'
  },
  {
    title: '工具・不要物を取り除き、動力を復帰する',
    desc: '型内・プラテン間に異物がなく、工具の数が合うことを確認し、安全カバーを閉める。\n周囲を確認し、声出ししてロックを解除する。動力を自社の決まりの順で復帰する。',
    warn: '復帰は施錠した本人が行う。異常表示があれば止めて報告する。',
    checks: ['異物なし・工具の数を確認', '声出しして復帰・異常表示なし'],
    kind: 'check', power: { power: 'on', heater: 'off', hydraulic: 'on', air: 'on' }, tag: '片付け・動力復帰'
  },
  {
    title: '金型を取り付けたら最初に確認する',
    desc: 'クレーンのフックを外す。そのあとはエジェクターが出るか確認する。中子がある場合は、まず中子の動きを見る。\n異音・引っかかりを低速で確認し、型厚を調整して型締力が基準内か確認する。',
    warn: '型を閉じる前に手を引く。可動部に手を入れない。',
    checks: ['クレーンのフックを外した', '中子がある場合は中子の動きを先に確認', 'エジェクターが出る', '型厚・型締力が基準内'],
    kind: 'check', power: { power: 'on', hydraulic: 'on', air: 'on' }, hazards: ['可動部（プラテン間）に手を入れない'], tag: '取り付け後の最初確認'
  },
  {
    title: '型開閉・温度・取り出し機を確認する',
    desc: '低速で型開閉・エジェクタを作動し、安全ドア・非常停止で止まることを確認する。\n金型・シリンダー温度が安定し漏れがないことを確認して、照合した原料を投入する。\n取り出し機の原点・チャック・干渉を低速で確認する。',
    warn: '高温の金型に素手で触らない。干渉したら止めて報告する。',
    checks: ['型開閉・安全ドア・非常停止OK', '温度安定・漏れなし・原料投入', '取り出し機の干渉なし'],
    kind: 'check', power: { power: 'on', heater: 'on', hydraulic: 'on', air: 'on' }, tag: '動作・温度確認'
  },
  {
    title: '試し成形をし、初品を確認する',
    desc: '安全カバーを閉めて数ショット成形し、離型・取り出しと大きな不良を見る。\n初品を確認して記録し、承認をもらってから生産を開始する。',
    warn: '異常は止めて報告する。承認前に生産を始めない。',
    checks: ['試し成形OK', '初品OK・記録', '承認後に生産開始'],
    kind: 'check', power: ON_ALL, tag: '試し成形・初品確認', first: true,
    standard: '【判定基準の例】外観：キズ・バリ・ヒケ・色ムラ・異物なし／寸法・重量：基準内／ゲート：糸引き・突起なし'
  }
];

function templateList() {
  /* 見本テンプレートは「基本の型替え」だけ（中子・バルブゲート・ホットランナーの見本は出さない） */
  return [
    { key: 'basic', specs: { clamp: 'hand' }, title: '基本の型替え', safety: BASIC_SAFETY, steps: BASIC_STEPS, quality: qualitySamplesFor('basic') }
  ];
}

/* 見本の品質基準・不良サンプル（汎用・会社情報ゼロ） */
function qualitySamplesFor(key) {
  if (key === 'basic') {
    return [{
      type: 'standard',
      title: '初品の基準（例）',
      criteria: '【OK】キズ・バリ・ヒケ・色ムラ・異物なし。寸法・重量は基準内。\n【NG】1つでもあれば止めて報告する。',
      ill: ''
    }];
  }
  const appearance = {
    type: 'standard',
    title: '外観・ゲート処理の基準（例）',
    criteria: '【OK】面が均一で、キズ・バリ・ヒケ・色ムラ・異物なし。ゲート処理に突起・糸引きなし。\n【NG】欠け・ショート・バリ・ヒケ・色ムラ・異物あり。',
    ill: ''
  };
  const ng = {
    basic: {
      type: 'ng',
      title: 'ショートショット（充填不足）',
      criteria: '先端・末端の欠け、光沢なし、面のざらつき。\n→ 1つでもあれば不良。条件を見直してリーダーに報告。',
      ill: 'short'
    },
    core: {
      type: 'ng',
      title: '中子部のバリ・かじり',
      criteria: 'スライダー合わせ面のバリ、中子の角の欠け・かじり。\n→ 金型破損につながる。止めて報告し、清掃・再確認。',
      ill: 'core'
    },
    valve: {
      type: 'ng',
      title: 'ゲート残り・糸引き',
      criteria: 'ゲート部の樹脂の突起、糸引き・垂れ、焼け。\n→ 1つでもあれば不良。ピン開閉と温度を確認。',
      ill: 'gate'
    },
    hot: {
      type: 'ng',
      title: 'ゲート部の糸引き・色ムラ',
      criteria: 'ゲート部の糸引き・垂れ、色ムラ・焼け、樹脂漏れ。\n→ 温度とパージ状態を確認し、続くなら止めて報告。',
      ill: 'gate'
    }
  }[key] || null;
  return (ng ? [ng] : []).concat([appearance]);
}


/* デフォルトは「基本の型替え」だけ。通常型替えと他の見本はデフォルトで出さない。
 * 基本の型替えは見本テンプレートと同じ中身で、消したり編集したりできる。
 * 消した後は「その他 → 見本テンプレートを追加」で戻せる（毎回勝手には戻さない）。 */
const DEFAULT_MANUAL_ID = 'default-basic-katagae';
const DEFAULT_BASIC_FLAG = 'katagae.defaultBasic.v1';
/* 基本の型替え本体の判定は名前ではしない（自分で作ったメモリーの製品名を
 * 「基本の型替え」にしても本体扱いにしない）。ID・印・見本の印で判定する */
function isBasicManual(m) {
  if (!m) return false;
  if (m.id === DEFAULT_MANUAL_ID || m.basicDefault) return true;
  const t = String(m.title || '');
  return !!(m.sample && (t === '基本の型替え' || t === '基本の型替え手順' || t.includes('基本の型替え')));
}
/* 基本の型替え本体は通常操作で消せない。本体判定はbasicBody印か既定IDだけ
 * （題名や編集済みかどうかでは判定しない）。コピー（自分用）・読み込み分・
 * 見本テンプレート追加分は本体ではないので消せる。
 * isBasicManual（機械選択などを出す判定）は狭めない。 */
function isProtectedBasicManual(m) {
  return !!(m && (m.basicBody || m.id === DEFAULT_MANUAL_ID));
}
/* 既存データ移行：本体のIDは変えず、basicBody印だけを1件に付ける。
 * 候補の優先順位は 既定ID → 既存のbasicBody → 基本らしい候補の最古。
 * QRから開いたメモリーは候補にしない。 */
function migrateBasicBody() {
  const list = (state.manuals || []).filter((m) => m && !m.qrView && !m.qrEdit);
  if (!list.length) return null;
  const oldest = (arr) => arr.slice().sort((a, b) =>
    String(a.created || '').localeCompare(String(b.created || '')))[0] || null;
  const body = list.find((m) => m.id === DEFAULT_MANUAL_ID)
    || oldest(list.filter((m) => m.basicBody))
    || oldest(list.filter((m) => isBasicManual(m)));
  list.forEach((m) => { m.basicBody = (m === body); });
  return body;
}
function basicContentKey(m) {
  const steps = (m.steps || []).map((s) => ({
    title: s.title, titleFmt: normalizeFmt(s.titleFmt),
    descItems: descItemsOf(s).map((x) => [x.text, !!x.red, !!x.bold, !!x.warn]),
    other: s.other || '', warn: s.warn || '', hazards: s.hazards || [],
    checks: (s.checks || []).map((c) => c.label),
    standard: s.standard || '', first: !!s.first, power: s.power || {}, tag: s.tag || '', kind: s.kind || ''
  }));
  return JSON.stringify({
    moldingCondition: m.moldingCondition || '', takeoutCondition: m.takeoutCondition || '',
    safety: stripDuplicateSafetyLine(m.safety || ''), specs: m.specs || null, steps,
    quality: (m.quality || []).map((q) => [q.type, q.title, q.criteria])
  });
}
/* QRを「基本の型替えを開くだけ」にしてよいのは、未編集の本体だけ。
 * 編集した基本の型替えは、編集内容そのものをQRに入れる（入らない時は作らない） */
function isPristineBasicForQr(m) {
  if (!isBasicManual(m)) return false;
  if (m.basicEdited === true) return false;
  if (m.basicEdited === false) return true;
  /* 旧データ（編集の印が無い）は、内容が未編集の基本の型替えと同じかで判定する */
  try { return basicContentKey(m) === basicContentKey(seedTemplates()[0]); } catch (e) { return false; }
}
function defaultManual() {
  const m = seedTemplates()[0];
  m.id = DEFAULT_MANUAL_ID;
  m.sortOrder = -999;
  m.basicDefault = true;
  m.basicBody = true; /* 本体印はここだけが付ける */
  m.basicEdited = false;
  return m;
}
/* 基本の型替え本体が無ければ1件だけ入れる（QR・全削除の後など）。
 * 本体だけを探し、コピーや見本追加分を本体として扱わない */
function ensureDefaultManual() {
  state.manuals = state.manuals.filter((m) => !m.builtin);
  let basic = state.manuals.find((m) => isProtectedBasicManual(m));
  if (!basic) {
    basic = defaultManual();
    state.manuals.unshift(basic);
  }
  return basic;
}
/* 起動時のデフォルト整え（1回だけ）：
 * - 通常型替え（消せない10ポイント）は出さない
 * - 基本以外の見本（中子・バルブゲート・ホットランナー）は出さない
 * - 基本の型替えが無ければ入れる。自分で作ったメモリーは触らない */
function applyDefaultBasic(had) {
  state.manuals = state.manuals.filter((m) => !m.builtin);
  let flag = false;
  try { flag = !!localStorage.getItem(DEFAULT_BASIC_FLAG); } catch (e) {}
  if (flag && had) return;
  const removed = state.manuals.filter((m) => m.sample && !isBasicManual(m));
  for (const m of removed) {
    for (const st of m.steps) stepPhotos(st).forEach((ph) => { photoDel(ph.id).catch(() => {}); bustUrl(ph.id); });
    for (const q of m.quality || []) for (const ph of q.photos || []) { photoDel(ph.id).catch(() => {}); bustUrl(ph.id); }
  }
  state.manuals = state.manuals.filter((m) => !(m.sample && !isBasicManual(m)));
  const basic = state.manuals.find(isBasicManual);
  if (basic) {
    if (basic.sample) basic.title = '基本の型替え';
    if (!Number.isFinite(basic.sortOrder)) basic.sortOrder = -999;
  } else {
    state.manuals.unshift(defaultManual());
  }
  try { localStorage.setItem(DEFAULT_BASIC_FLAG, '1'); } catch (e) {}
}

/* ===== サンプルメモリー（リリース時に消す） =====
 * サンプル写真は「基本の型替え」にも組み込む。「サンプル型替え」はリリースしたら消す予定。
 * 旧「通常の型替え」(id 'sample-normal-v1') は起動時に消す。
 * 消し方：このブロック全体と init 内の seedSampleManuals() 呼び出し、
 * katagae/sample-photos.js を削除する。端末に入ったサンプルは
 * id 'sample-katagae-v1' で判別できるので、必要なら起動時にそのidを消す。
 * 既存ユーザーのメモリーは触らない（idが無ければ追加するだけ、1回だけ）。 */
const SAMPLE_MANUALS_FLAG = 'katagaeSampleManualsV3';
function sampleStep(title, desc, other, photoFile) {
  return {
    title,
    desc,
    other: other || '',
    checks: [],
    photos: photoFile ? [{ id: 'sample-photo-' + photoFile.replace('.jpg', ''), w: 1280, h: 853 }] : []
  };
}
function sampleManualDefs() {
  return [
    {
      id: 'sample-katagae-v1',
      title: 'サンプル型替え（見本）',
      target: 'サンプルです。クセ・注意点の書き方の見本として作ってあります。リリース時に消す予定です。',
      safety: BASE_SAFETY,
      sample: true,
      sortOrder: -997,
      specs: { clamp: 'auto', clampWidth: 45, moldTempBoth: 60 },
      moldingCondition: '例：バイザー',
      takeoutCondition: '例：No.12',
      steps: [
        sampleStep('ロックアウト：元電源OFF・動力を遮断',
          '元電源をOFFし、モーター・ヒーター・油圧・エアを遮断して施錠する\n圧力計0と、起動操作で動かないことを確認する',
          '見本です。実際の安全手順は自社の決まりに従ってください。鍵は作業者本人が持つ。', ''),
        sampleStep('銘板で型を確認する',
          '銘板の型番と製品名が合っているか確認する',
          '似た型が2つある。銘板の小さい文字まで読むこと。写真の銘板がこの型のもの。', 'plate.jpg'),
        sampleStep('冷却水の接続（クセあり）',
          '冷却水は IN が青、OUT が赤\n固定側は2系統、可動側は1系統',
          'この型はIN/OUTを逆につなぐと温度が上がらない。ホースの色で判断しないで番号で確認する。', 'hose.jpg'),
        sampleStep('温度調節機の設定',
          '金型温度は60℃\nバルブは全開から半回転戻す',
          '全開だと温度が下がりすぎて寸法が小さくなる。写真のバルブ位置が正解。', 'temp.jpg'),
        sampleStep('エジェクターの注意',
          'エジェクターストロークは短めに設定する\n取り出し機のチャック位置を確認する',
          'ストロークを長くすると製品が落ちて金型に挟まる。初回は必ず低速で確認する。', 'ejector.jpg'),
        sampleStep('初品確認のポイント',
          '初品はゲート残りとバリを確認する\n寸法は基準サンプルと比べる',
          'この製品はゲート残りが出やすい。写真がOK品の見本。', 'product.jpg')
      ]
    }
  ];
}
/* サンプル写真を「基本の型替え」の適切なポイントに組み込む対応表 */
const BASIC_PHOTO_MAP = [
  ['次の金型・材料・工具を準備し、照合する', 'plate.jpg'],
  ['冷却水を止め、ホース内の水を抜く', 'hose.jpg'],
  ['金型を取り付けたら最初に確認する', 'ejector.jpg'],
  ['試し成形をし、初品を確認する', 'product.jpg']
];
function attachBasicSamplePhotos(m) {
  if (!m) return false;
  let changed = false;
  for (const [title, file] of BASIC_PHOTO_MAP) {
    const st = (m.steps || []).find((x) => x.title === title);
    if (!st) continue;
    const id = 'sample-photo-' + file.replace('.jpg', '');
    const photos = stepPhotos(st);
    if (photos.some((ph) => ph.id === id)) continue;
    setStepPhotos(st, photos.concat([{ id, w: 1280, h: 853 }]));
    changed = true;
  }
  return changed;
}
let importSamplePhotosPromise = null;
function importSamplePhotos() {
  if (!importSamplePhotosPromise) {
    importSamplePhotosPromise = (async () => {
      const files = ['hose.jpg', 'clamp.jpg', 'temp.jpg', 'ejector.jpg', 'plate.jpg', 'product.jpg'];
      const missing = [];
      for (const f of files) {
        const id = 'sample-photo-' + f.replace('.jpg', '');
        try { if (!(await photoGet(id))) missing.push(f); } catch (e) { missing.push(f); }
      }
      if (!missing.length) return true;
      const data = await loadSamplePhotoData().catch(() => null);
      let ok = true;
      for (const f of missing) {
        const id = 'sample-photo-' + f.replace('.jpg', '');
        try {
          const src = data && data[f];
          if (!src) { ok = false; continue; }
          const res = await fetch(src);
          if (!res.ok) { ok = false; continue; }
          const rec = await makePhoto(await res.blob());
          rec.id = id;
          await photoPut(rec);
        } catch (e) { ok = false; /* 写真が取れなくても文字は使える。次回起動で再試行 */ }
      }
      /* 取り込み前に表示を試みて失敗した画像を、もう一度表示する */
      hydrateImages();
      return ok;
    })().finally(() => { importSamplePhotosPromise = null; });
  }
  return importSamplePhotosPromise;
}
async function seedSampleManuals(force) {
  /* サンプル型替え（見本）は廃止。既存端末のホームからも消す。
   * 編集して自分のメモリーにした分（sample が外れたもの）は消さない。
   * 見本写真は基本の型替えでも使うので消さない。
   * サンプルQR自体はサーバー側の内容で開ける（ここでは触らない） */
  let changed = false;
  const before = state.manuals.length;
  state.manuals = state.manuals.filter((m) => !(
    (m.id === 'sample-katagae-v1' && m.sample) || m.id === 'sample-normal-v1'));
  if (state.manuals.length !== before) changed = true;
  /* 基本の型替えにサンプル写真を組み込む（編集した基本には勝手に足さない） */
  const basicForPhotos = state.manuals.find((m) => isBasicManual(m) && m.basicEdited !== true);
  if (basicForPhotos && attachBasicSamplePhotos(basicForPhotos)) changed = true;
  /* サンプル写真を端末内に取り込む（元の画質のままサーバー方式でも使える） */
  const photosOk = await importSamplePhotos().catch(() => false);
  try {
    if (photosOk) localStorage.setItem(SAMPLE_MANUALS_FLAG, '1');
    else localStorage.removeItem(SAMPLE_MANUALS_FLAG);
  } catch (e) {}
  if (changed) { saveNow(); if (state.screen === 'home') renderHome(); }
}
/* ===== サンプルメモリーここまで ===== */

/* ===== 作例5個（金型2・置き場2・チャック1） =====
 * 初めて開いた人が「どう書けばいいか」分かる見本。
 * 実データと混ざらないよう、端末にもサーバーにも保存しない表示専用データ。
 * 起動のたびにメモリー上へ作り直し、saveNow・書き出し・QR・編集・削除の
 * 対象から外す。製品名・顧客名・会社名は入れない。数値は書き方の例。 */
const EXAMPLE_TARGET = '作例です。書き方の見本で、実際の金型・置き場の内容ではありません。';
function exampleStep(title, desc, illKind) {
  return {
    title,
    desc,
    photos: illKind ? [{ id: 'example-ill-' + illKind, w: illKind === 'chuck-square' ? 640 : 800, h: illKind === 'chuck-square' ? 1024 : 560 }] : [],
    photoFirst: !!illKind
  };
}
function exampleManualDefs() {
  return [
    {
      id: 'example-mold-hot-v1', sortOrder: 901,
      title: '作例・金型：ホットランナー温度の書き方',
      specs: { clamp: 'auto', clampWidth: 45, moldTempBoth: 60, hot: true, hotShow: 4, hotTemps: [230, 235, 235, 240] },
      steps: [
        exampleStep('温度は番号ごとに書く',
          'ホットランナーは1番230℃、2番235℃、3番235℃、4番240℃\n金型温度は60℃。上がりきるまで待ってから試し成形する\n⚠ 温度が安定する前に射出しない。冷えたまま無理に流すと詰まる',
          'hot'),
        exampleStep('1か所だけ上がらないとき',
          'まず配線の番号違いを確認する（2番と3番が逆になりやすい）\nヒーター断線なら、その番だけ表示が下がり続ける\n⚠ 番号を声に出して確認する。思い込みで差し替えない'),
        exampleStep('初品で見る場所',
          'ゲート部の糸引きと色ムラを最初に見る\n糸引きが続くときは、温度を一度に大きく変えず5℃ずつ\n変えたら、このメモリーの温度も書き直す')
      ]
    },
    {
      id: 'example-mold-core-valve-v1', sortOrder: 902,
      title: '作例・金型：中子とバルブゲートの注意',
      specs: { clamp: 'hand', moldTempMode: 'split', moldTempFixed: 50, moldTempMoving: 45, core: true, coreCount: 2, valve: true, valveShow: 4,
        valveItems: [{ open: 0.5, close: 2.0 }, { open: 0.5, close: 2.0 }, { open: 0.8, close: 2.4 }, { open: 0.8, close: 2.4 }] },
      steps: [
        exampleStep('中子の配管は番号で合わせる',
          '中子は2セット。配管と信号線は、控えた番号どおりに接続する\n接続したら低速で原点復帰し、型開閉との連動を見る\n⚠ インターロックを外したまま運転しない',
          'core'),
        exampleStep('バルブゲートの秒数',
          '1番・2番は開0.5秒／閉2.0秒、3番・4番は開0.8秒／閉2.4秒\n秒数を変えたら、変えた番と理由をここに残す\n⚠ 冷えた状態でピンを無理に動かさない。昇温してから確認する',
          'valve'),
        exampleStep('型を閉じる前の確認',
          '中子が引いているか、目で見てから型を閉じる\n異音や引っかかりがあれば、止めて報告する\n⚠ 可動部に手を入れない')
      ]
    },
    {
      id: 'example-place-box-v1', sortOrder: 903, toolsOnly: true,
      title: '作例・置き場：空箱の置き場',
      steps: [
        exampleStep('大きい空箱は下段、小さい空箱は上段',
          '大きい空箱は棚の下段に重ねる\n小さい空箱は上段。似た大きさの箱は、色のシールで分ける\n⚠ 通路にはみ出して置かない',
          'shelf-box'),
        exampleStep('箱の種類で迷ったら',
          '箱の側面の表示と、入れるものの形を合わせる\n分からない箱は、勝手に使わず置き場の端に寄せて聞く\n似た箱は、ふたの形が違うのでそこで見分ける'),
        exampleStep('なくなったら',
          '最後の1束を使ったら、その場で補充を頼む\n空になった場所に、別の箱を入れない\n⚠ 違う箱に入れると、後で全部入れ直しになる')
      ]
    },
    {
      id: 'example-place-tools-v1', sortOrder: 904, toolsOnly: true,
      title: '作例・置き場：道具と予備部品の置き場',
      steps: [
        exampleStep('よく使う道具は壁側の棚',
          '六角レンチは壁側の棚、上段の左\nトルクレンチは同じ棚の中段。使ったら必ず戻す\n⚠ 工具の数が合わないまま作業を終えない',
          'tools'),
        exampleStep('予備部品は箱ごと決まった場所へ',
          '予備のヒーターは青い箱、予備の継手は小さい引き出し\n箱の中身が減ったら、箱の外側に残りの数を書く\n似た部品は、袋の表示で見分ける。混ぜない'),
        exampleStep('持ち出したら',
          '持ち出した道具は、置き場の札を裏返す\n戻したら札を表に戻す\n壊れた道具は、使える道具と混ぜず、端の箱に入れて報告する')
      ]
    },
    {
      id: 'example-chuck-v1', sortOrder: 905,
      title: '作例・チャック：チャック位置の書き方',
      steps: [
        exampleStep('赤丸が使う吸着、黒丸は使わない',
          '図の赤い丸が、吸着を使う位置\n黒い丸だけの位置は使わない（吸着パッドを付けない）\n⚠ 丸の位置を変えたら、図も作り直す。古い図を残さない',
          'chuck-square'),
        exampleStep('吸着1と吸着2、LH／RHも書く',
          '吸着1は左側、吸着2は右側につなぐ\nこの作例はLH。RHのときは図の下のRHを選ぶ\n⚠ 吸着1と2を逆につなぐと、取り出しの順番が合わない'),
        exampleStep('取り出しで落ちるとき',
          'まず赤丸の位置にパッドがあるか見る\nパッドの汚れと、ホースの折れも確認する\n落ちた製品は金型に残っていないか、型を閉じる前に確認する')
      ]
    }
  ];
}
/* 作例をメモリー上にだけ入れる（保存しない）。
 * 既にある作例は作り直し、実データには触らない */
function seedExamples() {
  state.manuals = state.manuals.filter((m) => !m.example);
  const made = exampleManualDefs().map((d) => normalizeManual({
    ...d,
    target: EXAMPLE_TARGET,
    sample: true,
    example: true,
    seedVersion: SEED_VERSION,
    imagesSeeded: true,
    qualitySeeded: true,
    rev: 1,
    steps: d.steps.map((st) => normalizeStep(st))
  }));
  state.manuals.push(...made);
  ensureExampleImages().catch(() => {});
  return made;
}
let exampleImagesPromise = null;
/* 作例のイラストは、その場で画像にして表示だけに使う。
 * 端末の写真保存（IndexedDB）にもサーバーにも入れない */
function ensureExampleImages() {
  if (exampleImagesPromise) return exampleImagesPromise;
  exampleImagesPromise = (async () => {
    const targets = [];
    state.manuals.filter((m) => m.example).forEach((m) => {
      (m.steps || []).forEach((st) => stepPhotos(st).forEach((ph) => {
        if (String(ph.id || '').startsWith('example-ill-') && !ph.src) targets.push(ph);
      }));
    });
    for (const ph of targets) {
      const kind = String(ph.id).slice('example-ill-'.length);
      try {
        const item = kind === 'chuck-square' ? CHUCK_ITEM
          : (typeof FACTORY_ILLUSTRATIONS !== 'undefined'
            ? FACTORY_ILLUSTRATIONS.find((x) => x[3] === kind || x[0] === kind)
            : null) || [kind, kind, '', kind, ''];
        const img = await loadImage(new Blob([factoryIllustrationSvg(item)], { type: 'image/svg+xml' }));
        const w = kind === 'chuck-square' ? 640 : 800;
        const h = kind === 'chuck-square' ? 1024 : 560;
        const c = document.createElement('canvas');
        c.width = w; c.height = h;
        const ctx = c.getContext('2d');
        ctx.drawImage(img, 0, 0, w, h);
        if (kind === 'chuck-square') {
          /* 赤丸=使う吸着、黒丸=使わない。吸着1=左・吸着2=右、LH */
          const circles = [
            [200, 220, true], [440, 220, true], [320, 360, true],
            [200, 500, false], [440, 500, false], [320, 640, true],
            [200, 740, true], [440, 740, true]
          ];
          circles.forEach(([x, y, used]) => drawStroke(ctx, { type: 'chuck-circle', x, y, used }, w, h));
          drawStroke(ctx, { type: 'chuck-hose', side: 'left', num: 1 }, w, h);
          drawStroke(ctx, { type: 'chuck-hose', side: 'right', num: 2 }, w, h);
          drawStroke(ctx, { type: 'chuck-side', side: 'LH' }, w, h);
        }
        ph.src = c.toDataURL('image/png');
        ph.w = w; ph.h = h;
      } catch (e) { /* 画像が作れなくても文字は読める */ }
    }
    if (targets.length && state.screen === 'guide') {
      const gm = manualById(state.guideId);
      if (gm && gm.example) renderGuide();
    }
    if (targets.length && state.screen === 'home') renderHome();
  })().finally(() => { exampleImagesPromise = null; });
  return exampleImagesPromise;
}


function seedTemplates() {
  return templateList().map((t) => {
    const m = normalizeManual({
    title: t.title,
    target: SAMPLE_TARGET,
    safety: t.safety,
    sample: true,
    basicDefault: true,
    basicBody: false, /* 見本テンプレートは本体ではない（defaultManualだけが本体化する） */
    basicEdited: false,
    specs: t.specs,
    rev: 1,
    seedVersion: SEED_VERSION,
    sortOrder: -999,
    steps: stepsFromDefs(t.steps),
    quality: (t.quality || []).map((q) => normalizeQuality(q)),
      qualitySeeded: false
    });
    attachBasicSamplePhotos(m);
    return m;
  });
}

function buildManualFromSpecs(specs) {
  const sp = { core: !!specs.core, valve: !!specs.valve, hot: !!specs.hot, clamp: clampKey(specs) };
  const parts = specParts(sp);
  const cm = CLAMP_MODES[sp.clamp];
  let title;
  if (sp.clamp === 'both') {
    title = parts.length ? `${parts.join('＋')} 型替えメモリー（手締め・オートクランプ）` : '型替えメモリー（手締め・オートクランプ）';
  } else if (sp.clamp === 'auto') {
    title = parts.length ? `${parts.join('＋')} 型替えメモリー（オートクランプ）` : '型替えメモリー（オートクランプ）';
  } else {
    title = parts.length ? `${parts.join('＋')} 型替えメモリー` : '型替えメモリー（標準）';
  }
  return normalizeManual({
    title,
    target: `仕様：${parts.length ? parts.join('・') : '標準'}${cm ? '／クランプ：' + cm.label : ''}。自社の型・機械に合わせて編集してください。`,
    safety: safetyFor(sp),
    specs: sp,
    rev: 1,
    steps: stepsFromDefs(buildSteps(sp))
  });
}

const ILL_VERSION = 3;
const SEED_VERSION = 13;

/* 旧版の見本（サンプル）だけを、新しい安全順序の見本に入れ替える。
 * 自分で作ったメモリー・コピー（sample=false）は一切触らない。 */
/* 旧版（v247・21ポイント／v250・27ポイント詳細版）の未編集の基本の型替えの
 * 内容ハッシュ。編集の印が無い旧データでも、このハッシュと完全一致する
 * 時だけ未編集とみなして新しい基本へ置き換える。
 * 1文字でも違えば編集済みとして触らない */
const OLD_BASIC_CONTENT_HASHES = ['96caf7d9', 'c1c1e88f'];
function basicContentHash(m) {
  const key = basicContentKey(m);
  let h = 0x811c9dc5;
  for (let i = 0; i < key.length; i++) { h ^= key.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(16).padStart(8, '0');
}
async function migrateSampleTemplates() {
  /* 編集した基本の型替えは絶対に既定の基本へ置き換えない。
   * 編集の印が無い旧データも、内容が今の見本か旧版未編集と完全一致しない限り触らない */
  const freshKey = (() => { try { return basicContentKey(seedTemplates()[0]); } catch (e) { return ''; } })();
  const oldSamples = state.manuals.filter((m) => {
    if (!m.sample || m.seedVersion === SEED_VERSION) return false;
    if (m.basicEdited === true) return false;
    if (m.basicEdited === undefined && isBasicManual(m)) {
      try {
        if (basicContentKey(m) !== freshKey && !OLD_BASIC_CONTENT_HASHES.includes(basicContentHash(m))) return false;
      } catch (e) { return false; }
    }
    return true;
  });
  if (!oldSamples.length) return 0;
  const fresh = templateList();
  let changed = 0;
  for (const m of oldSamples) {
    const title = m.title || '';
    const t = fresh.find((x) =>
      (x.key === 'basic' && title.includes('基本')) ||
      (x.key === 'core' && title.includes('中子')) ||
      (x.key === 'valve' && title.includes('バルブ')) ||
      (x.key === 'hot' && title.includes('ホット'))
    );
    if (!t) continue;
    for (const s of m.steps) {
      /* 見本写真（sample-photo-*）はサンプル型替えと共有なので消さない */
      stepPhotos(s).filter((ph) => !String(ph.id).startsWith('sample-photo-'))
        .forEach((ph) => { photoDel(ph.id).catch(() => {}); bustUrl(ph.id); });
    }
    m.title = t.title;
    m.safety = t.safety;
    m.specs = t.specs;
    m.steps = stepsFromDefs(t.steps);
    attachBasicSamplePhotos(m);
    m.quality = (t.quality || []).map((q) => normalizeQuality(q));
    m.qualitySeeded = false;
    m.imagesSeeded = false;
    m.basicDefault = true;
    m.basicEdited = false;
    m.illVersion = 0;
    m.seedVersion = SEED_VERSION;
    m.updated = nowISO();
    m.rev = (m.rev || 1) + 1;
    m.changeLog = (m.changeLog || []).concat([{
      at: m.updated, rev: m.rev, by: '', note: '基本の型替えを最低限の内容に更新'
    }]).slice(-30);
    changed++;
  }
  if (changed) { saveNow(); importSamplePhotos().catch(() => {}); }
  return changed;
}

async function attachSampleImages() {
  // 図は「視覚図が役立つ工程」だけに付ける（すべてのポイントには付けない）
  // illVersion が古い見本は、番号が焼き込まれた旧イラストを番号なしに作り直す
  const targets = state.manuals.filter((m) => m.sample && m.basicEdited !== true
    && (!m.imagesSeeded || (m.illVersion || 0) < ILL_VERSION));
  if (!targets.length) return;
  for (const m of targets) {
    const regen = (m.illVersion || 0) < ILL_VERSION;
    for (let i = 0; i < m.steps.length; i++) {
      const s = m.steps[i];
      if (!s.ill) continue;
      const existing = stepPhotos(s);
      /* 見本写真（sample-photo-*）はそのまま。旧イラストだけ作り直す */
      if (existing.length && (!regen || existing.some((ph) => String(ph.id || '').startsWith('sample-photo-')))) continue;
      try {
        const made = await svgToImage(sampleIllustration(i + 1, { title: s.title, kind: s.kind || 'mold', tag: s.tag }), 1024, 640);
        if (!made.full) continue;
        const rec = { id: uid('ph_'), full: made.full, thumb: made.thumb || made.full, orig: null, origThumb: null, w: made.w, h: made.h, ts: Date.now() };
        await photoPut(rec);
        const oldIll = existing.filter((ph) => !String(ph.id || '').startsWith('sample-photo-'));
        setStepPhotos(s, [{ id: rec.id, w: made.w, h: made.h }]);
        oldIll.forEach((ph) => { photoDel(ph.id).catch(() => {}); bustUrl(ph.id); });
        if (state.screen === 'home') renderHome();
      } catch (e) {
        m._illRegenFailed = true;
        console.warn('見本イラストを作れませんでした', e);
      }
    }
    /* 全部付けられた時だけ完了にする。失敗したら次回起動で再試行。
     * 作り直しに失敗したポイントが残る間は illVersion を上げない */
    m.imagesSeeded = m.steps.every((st) => !st.ill || stepPhotos(st).length);
    if (m.imagesSeeded && !m._illRegenFailed) m.illVersion = ILL_VERSION;
    delete m._illRegenFailed;
  }
  saveNow();
  if (state.screen === 'home') renderHome();
  if (state.screen === 'editor' && targets.some((t) => t.id === state.editingId)) renderSteps();
}

/* 見本の不良サンプルに、模式図（写真）を1枚ずつ付ける（初回と見本更新時だけ） */
async function attachSampleQualityImages() {
  const targets = state.manuals.filter((m) => m.sample && !m.qualitySeeded && m.basicEdited !== true);
  if (!targets.length) return;
  for (const m of targets) {
    for (const q of m.quality || []) {
      if (!q.ill || (q.photos || []).length) continue;
      try {
        const made = await svgToImage(sampleQualityIllustration(q.ill), 1024, 640);
        if (!made.full) continue;
        const rec = { id: uid('ph_'), full: made.full, thumb: made.thumb || made.full, orig: null, origThumb: null, w: made.w, h: made.h, ts: Date.now() };
        await photoPut(rec);
        q.photos = q.photos || [];
        q.photos.push({ id: rec.id, w: made.w, h: made.h });
      } catch (e) {
        console.warn('不良サンプルの図を作れませんでした', e);
      }
    }
    m.qualitySeeded = true;
  }
  saveNow();
  if (state.screen === 'home') renderHome();
  if (state.screen === 'editor' && targets.some((t) => t.id === state.editingId)) renderQuality();
}

/* =========================================================================
   イベント
   ========================================================================= */

/* ---------- 長押しで順番を変える ----------
 * ホームのメモリーカード／編集のポイント・品質基準・確認チェックで使う。
 * 長押し（約0.45秒）で掴み、上下に動かして離すとその位置に入る。
 * 入力欄・ボタン（ホームのカード本体を除く）からは始まらないので、
 * 文字入力や通常のタップ・スクロールは邪魔しない。
 * ---------------------------------------------------------------------- */
let suppressClickUntil = 0;
document.addEventListener('click', (e) => {
  if (Date.now() < suppressClickUntil) { e.preventDefault(); e.stopPropagation(); }
}, true);
document.addEventListener('contextmenu', (e) => {
  if (Date.now() < suppressClickUntil) e.preventDefault();
}, true);

function longPressReorder(container, resolve) {
  if (!container) return;
  let timer = null, drag = null, startX = 0, startY = 0, pointerId = null;
  const cancelTimer = () => { if (timer) { clearTimeout(timer); timer = null; } };
  function cleanup() {
    cancelTimer();
    if (drag) {
      drag.item.classList.remove('drag-src');
      drag.ghost.remove();
      drag.line.remove();
      document.body.classList.remove('reordering');
      drag = null;
    }
    pointerId = null;
  }
  function targetIndex(clientY) {
    const items = drag.items;
    for (let i = 0; i < items.length; i++) {
      if (items[i] === drag.item) continue;
      const r = items[i].getBoundingClientRect();
      if (clientY < r.top + Math.min(120, r.height / 2)) return i;
    }
    return items.length;
  }
  function showLine(clientY) {
    const idx = targetIndex(clientY);
    drag.to = idx;
    const items = drag.items;
    let y;
    if (idx < items.length) y = items[idx].getBoundingClientRect().top - 8;
    else y = items[items.length - 1].getBoundingClientRect().bottom + 8;
    const cr = container.getBoundingClientRect();
    drag.line.style.left = Math.max(8, cr.left) + 'px';
    drag.line.style.width = Math.min(cr.width, window.innerWidth - 16) + 'px';
    drag.line.style.top = y + 'px';
  }
  container.addEventListener('pointerdown', (e) => {
    if (drag || pointerId !== null) return;
    if (e.isPrimary === false || (e.button !== undefined && e.button !== 0)) return;
    const spec = resolve(e);
    if (!spec) return;
    pointerId = e.pointerId;
    startX = e.clientX; startY = e.clientY;
    cancelTimer();
    timer = setTimeout(() => {
      timer = null;
      const items = spec.items();
      if (items.length < 2) { pointerId = null; return; }
      const ghost = document.createElement('div');
      ghost.className = 'drag-ghost';
      ghost.textContent = '≡ ' + spec.label;
      document.body.appendChild(ghost);
      const line = document.createElement('div');
      line.className = 'drag-line';
      document.body.appendChild(line);
      drag = { ...spec, items, ghost, line, to: items.indexOf(spec.item) };
      spec.item.classList.add('drag-src');
      // メモリーの文字を長押しした時は、キーボードと文字選択を閉じて掴む
      if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
      if (window.getSelection) { try { window.getSelection().removeAllRanges(); } catch (err) { /* noop */ } }
      document.body.classList.add('reordering');
      suppressClickUntil = Date.now() + 800;
      if (navigator.vibrate) { try { navigator.vibrate(30); } catch (err) { /* noop */ } }
      ghost.style.left = Math.min(startX + 14, window.innerWidth - 220) + 'px';
      ghost.style.top = (startY - 24) + 'px';
      showLine(startY);
      try { container.setPointerCapture(pointerId); } catch (err) { /* noop */ }
    }, 450);
  });
  container.addEventListener('pointermove', (e) => {
    if (e.pointerId !== pointerId) return;
    if (!drag) {
      if (Math.abs(e.clientX - startX) > 10 || Math.abs(e.clientY - startY) > 10) { cancelTimer(); pointerId = null; }
      return;
    }
    e.preventDefault();
    suppressClickUntil = Date.now() + 800;
    drag.ghost.style.left = Math.min(e.clientX + 14, window.innerWidth - 220) + 'px';
    drag.ghost.style.top = (e.clientY - 24) + 'px';
    if (e.clientY < 90) window.scrollBy(0, -14);
    else if (e.clientY > window.innerHeight - 90) window.scrollBy(0, 14);
    showLine(e.clientY);
  });
  const finish = (e, commit) => {
    if (e.pointerId !== pointerId) return;
    const wasDrag = !!drag;
    const spec = drag;
    const to = drag ? drag.to : -1;
    cleanup();
    if (wasDrag) {
      suppressClickUntil = Date.now() + 400;
      if (commit && spec) spec.onDrop(to);
    }
  };
  container.addEventListener('pointerup', (e) => finish(e, true));
  container.addEventListener('pointercancel', (e) => finish(e, false));
}

function moveInArray(arr, from, to) {
  if (from < 0 || to < 0) return false;
  let dest = to > from ? to - 1 : to;
  dest = Math.max(0, Math.min(arr.length - 1, dest));
  if (dest === from) return false;
  const [x] = arr.splice(from, 1);
  arr.splice(dest, 0, x);
  return true;
}

function bindReorder() {
  longPressReorder($('#manualList'), (e) => {
    if (state.search.trim() || editLockOn()) return null;
    if (e.target.closest('.card-menu, .card-actions')) return null;
    const card = e.target.closest('.card');
    if (!card) return null;
    const m = manualById(card.dataset.id);
    if (!m) return null;
    return {
      item: card,
      label: m.title || '（無題のメモリー）',
      items: () => $$('#manualList .card'),
      onDrop: (to) => {
        const ids = $$('#manualList .card').map((c) => c.dataset.id);
        const from = ids.indexOf(m.id);
        if (!moveInArray(ids, from, to)) return;
        ids.forEach((id, i) => { const x = manualById(id); if (x) x.sortOrder = i * 10; });
        saveNow();
        renderHome();
        toast('順番を変えました');
      }
    };
  });

  longPressReorder($('#stepList'), (e) => {
    // メモリー・注意点の行を長押しで移動（赤字／太字の文字タッチ待ちの間は除く）
    const drow = e.target.closest('.desc-row');
    if (drow) {
      if (e.target.closest('[data-act="del-desc"]')) return null;
      if (state.fmtArm || editLockOn()) return null;
      const card = drow.closest('.step-card');
      const s = card ? findStep(card.dataset.step) : null;
      if (!s) return null;
      const list = drow.closest('.desc-items');
      const ta = drow.querySelector('textarea[data-desc-item]');
      const di = ta ? +ta.dataset.descItem : -1;
      const cur = descItemsOf(s)[di];
      // 空の番号は動かさない。入力済みのメモリー・注意点だけが対象
      if (!cur || !String(cur.text || '').trim()) return null;
      const filledRows = () => Array.from(list.querySelectorAll('.desc-row')).filter((r) => {
        const t = r.querySelector('textarea[data-desc-item]');
        const it = t ? descItemsOf(s)[+t.dataset.descItem] : null;
        return !!(it && String(it.text || '').trim());
      });
      const from = filledRows().indexOf(drow);
      if (from < 0) return null;
      return {
        item: drow,
        label: (cur.warn ? '⚠ ' : '') + String(cur.text).trim(),
        items: filledRows,
        onDrop: (to) => {
          // 空の番号を詰めてから並べ替える（番号は自動で振り直される）
          const items = descItemsOf(s).filter((x) => x && String(x.text || '').trim());
          if (!moveInArray(items, from, to)) return;
          s.descItems = items;
          s.desc = descPlainText(items);
          state.descRowCounts[s.id] = Math.max(descRowTotal(s), items.length);
          touch(editManual());
          scheduleSave();
          renderSteps();
          const card2 = $(`.step-card[data-step="${CSS.escape(String(s.id))}"]`);
          const moved = card2 ? card2.querySelectorAll('.desc-row')[items.indexOf(cur)] : null;
          if (moved) moved.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
          toast(cur.warn ? '注意点の順番を変えました' : '手順の順番を変えました');
        }
      };
    }
    const row = e.target.closest('.check-row');
    if (row && e.target.closest('.drag-grip')) {
      const card = row.closest('.step-card');
      const s = card ? findStep(card.dataset.step) : null;
      if (!s) return null;
      const list = row.closest('.checks-list');
      const from = Array.from(list.querySelectorAll('.check-row')).indexOf(row);
      return {
        item: row,
        label: (s.checks[from] && s.checks[from].label) || '確認チェック',
        items: () => Array.from(list.querySelectorAll('.check-row')),
        onDrop: (to) => {
          if (!moveInArray(s.checks, from, to)) return;
          touch(editManual());
          scheduleSave();
          renderSteps();
          toast('チェックの順番を変えました');
        }
      };
    }
    const head = e.target.closest('.step-head');
    if (!head || e.target.closest('button')) return null;
    const card = head.closest('.step-card');
    const m = editManual();
    const s = card ? findStep(card.dataset.step) : null;
    if (!m || !s) return null;
    const from = m.steps.indexOf(s);
    return {
      item: card,
      label: `${m.toolsOnly ? '道具・部品' : 'ポイント'}${from + 1} ${s.title || ''}`.trim(),
      items: () => $$('#stepList .step-card'),
      onDrop: (to) => {
        if (!moveInArray(m.steps, from, to)) return;
        touch(m);
        scheduleSave();
        renderSteps();
        const el = $(`.step-card[data-step="${CSS.escape(String(s.id))}"]`);
        if (el) el.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
        toast(m.toolsOnly ? '道具・部品の順番を変えました' : 'ポイントの順番を変えました');
      }
    };
  });

  longPressReorder($('#qualityList'), (e) => {
    const head = e.target.closest('.q-head');
    if (!head || e.target.closest('button')) return null;
    const card = head.closest('.q-card');
    const m = editManual();
    const q = card ? findQuality(card.dataset.quality) : null;
    if (!m || !q) return null;
    const from = (m.quality || []).indexOf(q);
    return {
      item: card,
      label: q.title || qualityType(q.type).label,
      items: () => $$('#qualityList .q-card'),
      onDrop: (to) => {
        if (!moveInArray(m.quality, from, to)) return;
        touch(m);
        scheduleSave();
        renderQuality();
        toast('順番を変えました');
      }
    };
  });
}

function bindEvents() {
  // トップバー：長い名前は最大2行＋省略。全文は title 属性で見られるようにする
  ['#topTitle', '#topSub'].forEach((sel) => {
    const el = $(sel);
    if (!el) return;
    const syncTitleAttr = () => { el.title = el.textContent || ''; };
    syncTitleAttr();
    new MutationObserver(syncTitleAttr).observe(el,
      { childList: true, characterData: true, subtree: true });
  });
  $('#btnBack').addEventListener('click', () => {
    if (state.screen === 'editor') leaveEdit();
    else if (pcSplitActive()) goHome(false, null, true);
    else goHome();
  });
  const closeModalBySel = (sel) => {
    if (sel === '#pwModal' && pwCancelFn) { pwCancelFn(); return; }
    if (sel === '#qrModal') { closeQrModal(); return; }
    $(sel).hidden = true;
  };
  /* 横スワイプで戻る：画面の端から横へ大きくスワイプした時だけ。
   * 縦スワイプ（読み取り）や写真の操作は邪魔しない */
  let swipeBackStart = null;
  document.addEventListener('touchstart', (e) => {
    const t = e.touches && e.touches[0];
    if (!t) { swipeBackStart = null; return; }
    const edge = 28;
    const fromLeft = t.clientX <= edge;
    const fromRight = t.clientX >= window.innerWidth - edge;
    swipeBackStart = (fromLeft || fromRight)
      ? { x: t.clientX, y: t.clientY, dir: fromLeft ? 1 : -1, at: Date.now() }
      : null;
  }, { passive: true });
  document.addEventListener('touchend', (e) => {
    if (!swipeBackStart) return;
    const t = e.changedTouches && e.changedTouches[0];
    const st = swipeBackStart;
    swipeBackStart = null;
    if (!t || Date.now() - st.at > 800) return;
    const dx = (t.clientX - st.x) * st.dir;
    const dy = Math.abs(t.clientY - st.y);
    if (dx < 70 || dy > 60 || dx < dy * 1.5) return;
    const modals = ['#annModal','#zoomModal','#sheetModal','#bulkModal','#helpModal','#shareModal','#dataModal','#qrModal','#builderModal','#pwModal','#reqModal','#pickerModal'];
    const open = modals.find((sel) => !$(sel).hidden);
    if (!$('#confirmModal').hidden) { dismissConfirm(); return; }
    if (open) { closeModalBySel(open); return; }
    if (state.screen === 'editor') leaveEdit();
    else if (state.screen === 'guide') {
      if (pcSplitActive()) goHome(false, null, true);
      else goHome();
    }
  }, { passive: true });
  window.addEventListener('popstate', () => {
    const modals = ['#annModal','#zoomModal','#sheetModal','#bulkModal','#helpModal','#shareModal','#dataModal','#qrModal','#builderModal','#pwModal','#reqModal','#pickerModal'];
    const open = modals.find((sel) => !$(sel).hidden);
    if (!$('#confirmModal').hidden) { dismissConfirm(); pushBackGuard(); return; }
    if (open) { closeModalBySel(open); pushBackGuard(); return; }
    if (state.screen === 'editor') { leaveEdit(); pushBackGuard(); return; }
    if (state.screen === 'guide') {
      /* パソコン分割表示では、戻るで一覧だけの画面にする（右を自動で開き直さない） */
      if (pcSplitActive()) goHome(false, null, true);
      else { goHome(); if (qrSessionActive()) pushBackGuard(); }
      return;
    }
  });
  /* 表示（モーダル・シート）の閉じ方を統一する：
   * 上にスワイプ（パッて投げる感じ）で閉じる／
   * ✕・閉じるボタン／端から横スワイプで戻る。
   * 描く画面（annModal）と一覧（listModal）は操作を邪魔するので除く。
   *
   * 表示のパネルは CSS で touch-action:none にし、中身のスクロールも
   * ここで動かす。指を上へ動かすと、まず中身が一番下まで進み、
   * 余った分だけ表示全体が上がって、離すと閉じる。
   * 中身がスクロールできる間は閉じないので、読み進める動きと競合しない。 */
  let modalSwipe = null;
  let modalMomentum = 0;
  document.addEventListener('touchstart', (e) => {
    if (modalMomentum) { cancelAnimationFrame(modalMomentum); modalMomentum = 0; }
    const modal = e.target.closest('.modal');
    /* 描く画面（annModal）と一覧（listModal）は上スワイプで閉じない。
       一覧はフル画面で、「閉じる」ボタンだけで閉じる（間違えて閉じないため）。
       */
    if (!modal || modal.hidden || modal.id === 'annModal' || modal.id === 'listModal') { modalSwipe = null; return; }
    if (e.target.closest('input, textarea, select')) { modalSwipe = null; return; }
    const panel = modal.querySelector('.dialog, .sheet-panel, .zoom-wrap, #zoomImg, .picker-panel') || modal.firstElementChild;
    if (!panel) { modalSwipe = null; return; }
    const t = e.touches && e.touches[0];
    if (!t) { modalSwipe = null; return; }
    /* 指の下にある一番内側のスクロールできる中身を探す */
    let scroller = null;
    let node = e.target;
    while (node && node !== modal) {
      if (node.scrollHeight > node.clientHeight + 4) {
        const oy = getComputedStyle(node).overflowY;
        if (oy === 'auto' || oy === 'scroll') { scroller = node; break; }
      }
      node = node.parentElement;
    }
    if (!scroller && panel.scrollHeight > panel.clientHeight + 4) scroller = panel;
    modalSwipe = {
      modal, panel, scroller,
      /* どの表示も上にスワイプ（投げる動き）で閉じる */
      up: true,
      /* 入力欄のスクロールや写真のピンチを壊さない表示は、ブラウザ任せのスクロールにする */
      manual: modal.id !== 'bulkModal' && modal.id !== 'zoomModal',
      x: t.clientX, y: t.clientY, anchorY: t.clientY,
      dy: 0, engaged: false, dead: false, moved: 0,
      lastY: t.clientY, lastT: Date.now(), vel: 0,
    };
  }, { passive: true });
  document.addEventListener('touchmove', (e) => {
    if (!modalSwipe || modalSwipe.dead) return;
    const t = e.touches && e.touches[0];
    if (!t) return;
    const ms = modalSwipe;
    if (e.touches.length > 1) { /* ピンチ中は閉じる動きにしない */
      ms.dead = true;
      if (ms.engaged) { ms.panel.style.transform = ''; ms.panel.style.transition = ''; }
      return;
    }
    const now = Date.now();
    let delta = t.clientY - ms.lastY;
    if (now > ms.lastT) ms.vel = delta / (now - ms.lastT);
    ms.lastY = t.clientY;
    ms.lastT = now;
    ms.moved = Math.max(ms.moved, Math.abs(t.clientY - ms.y), Math.abs(t.clientX - ms.x));
    const dx = Math.abs(t.clientX - ms.x);
    const dyTotal = Math.abs(t.clientY - ms.y);
    if (!ms.engaged && dx > 24 && dx > dyTotal * 1.5) { ms.dead = true; return; } /* 横スワイプは戻る操作に任せる */
    if (!ms.manual) {
      /* ブラウザ任せの表示：中身が一番下まで来てから上へ引いた時だけ、
       * すぐ止めて閉じる動きにする（スクロールできる間は閉じない）。
       * 写真の拡大はスクロールする中身がないので、そのまま上へ投げられる */
      const atBottom = !ms.scroller
        || ms.scroller.scrollTop + ms.scroller.clientHeight >= ms.scroller.scrollHeight - 2;
      if (!ms.engaged) {
        if (!atBottom) { ms.anchorY = t.clientY; return; }
        const pull = ms.anchorY - t.clientY;
        if (pull <= 3 || pull <= dx) {
          if (pull < 0) ms.anchorY = t.clientY;
          return;
        }
        ms.engaged = true;
      }
      if (e.cancelable) e.preventDefault();
      /* 指を戻したら閉じない。上向き（マイナス）に動かす */
      ms.dy = -Math.max(0, ms.anchorY - t.clientY);
    } else {
      if (e.cancelable) e.preventDefault();
      if (delta < 0) { /* 指を上へ：まず中身を一番下まで進め、余りで表示を上げる */
        if (ms.scroller) {
          const maxTop = Math.max(0, ms.scroller.scrollHeight - ms.scroller.clientHeight);
          const room = Math.max(0, maxTop - ms.scroller.scrollTop);
          const use = Math.min(-delta, room);
          ms.scroller.scrollTop += use;
          delta += use;
        }
        if (delta < 0) ms.dy += delta;
      } else if (delta > 0) { /* 指を下へ：まず表示を戻し、余りで中身を先頭へ戻す */
        if (ms.dy < 0) {
          const use = Math.min(delta, -ms.dy);
          ms.dy += use;
          delta -= use;
        }
        if (delta > 0 && ms.scroller) ms.scroller.scrollTop -= delta;
      }
      if (ms.dy < -3) ms.engaged = true;
    }
    if (ms.engaged) {
      ms.panel.style.transform = 'translateY(' + Math.max(-280, Math.min(ms.dy, 280)) + 'px)';
      ms.panel.style.transition = 'none';
    }
  }, { passive: false });
  const endModalSwipe = (cancelled) => {
    if (!modalSwipe) return;
    const ms = modalSwipe;
    modalSwipe = null;
    if (ms.moved > 12) suppressClickUntil = Date.now() + 400; /* スクロール後の誤タップ防止 */
    if (!ms.engaged) {
      /* 中身スクロールの慣性 */
      if (!cancelled && ms.manual && ms.scroller && Math.abs(ms.vel) > 0.3 && ms.moved > 12) {
        let v = -ms.vel * 16; /* 1フレーム分のスクロール量 */
        const step = () => {
          ms.scroller.scrollTop += v;
          v *= 0.94;
          modalMomentum = Math.abs(v) > 0.5 ? requestAnimationFrame(step) : 0;
        };
        modalMomentum = requestAnimationFrame(step);
      }
      return;
    }
    const { modal, panel, dy, vel } = ms;
    panel.style.transition = 'transform .18s ease';
    const closeIt = (modal.id === 'confirmModal' && confirmNoDismiss) ? false
      : (dy < -70 || (dy < -35 && vel < -0.45));
    if (!cancelled && closeIt) {
      panel.style.transform = 'translateY(-110%)';
      setTimeout(() => {
        if (modal.id === 'confirmModal') dismissConfirm();
        else if (modal.id === 'pwModal' && pwCancelFn) pwCancelFn();
        else if (modal.id === 'qrModal') closeQrModal();
        else modal.hidden = true;
        panel.style.transform = '';
        panel.style.transition = '';
      }, 180);
    } else {
      panel.style.transform = '';
      setTimeout(() => { panel.style.transition = ''; }, 200);
    }
  };
  document.addEventListener('touchend', () => endModalSwipe(false), { passive: true });
  document.addEventListener('touchcancel', () => endModalSwipe(true), { passive: true });
  /* 表示が開いている時は裏のページを固定する。閉じたら元の位置に戻る */
  let modalLockY = null;
  let modalLockScreen = null;
  const syncModalLock = () => {
    const anyOpen = Array.from(document.querySelectorAll('.modal')).some((m) => !m.hidden);
    if (anyOpen && modalLockY === null) {
      modalLockY = window.scrollY || 0;
      modalLockScreen = state.screen + ':' + (state.guideId || state.editingId || '');
      document.body.style.position = 'fixed';
      document.body.style.top = '-' + modalLockY + 'px';
      document.body.style.left = '0';
      document.body.style.right = '0';
      document.body.style.width = '100%';
    } else if (!anyOpen && modalLockY !== null) {
      if (zoomPhotoId && $('#zoomModal').hidden) { zoomPhotoId = null; setTimeout(saveResume, 0); }
      const y = modalLockY;
      const sameScreen = modalLockScreen === state.screen + ':' + (state.guideId || state.editingId || '');
      modalLockY = null;
      modalLockScreen = null;
      document.body.style.position = '';
      document.body.style.top = '';
      document.body.style.left = '';
      document.body.style.right = '';
      document.body.style.width = '';
      if (sameScreen) {
        window.scrollTo({ top: y, behavior: 'instant' });
        requestAnimationFrame(() => window.scrollTo({ top: y, behavior: 'instant' }));
      } else {
        setTimeout(saveResume, 0); /* 遷移先の位置を覚え直す */
      }
    }
  };
  new MutationObserver(syncModalLock).observe(document.body,
    { attributes: true, attributeFilter: ['hidden'], subtree: true });
  $('#btnTheme').addEventListener('click', toggleTheme);
  const btnFs = $('#btnFullscreen');
  if (btnFs) btnFs.addEventListener('click', toggleFullscreen);
  const onFsChange = () => { if (!fullscreenElement()) document.body.classList.remove('guide-full'); syncFullscreenBtn(); };
  document.addEventListener('fullscreenchange', onFsChange);
  document.addEventListener('webkitfullscreenchange', onFsChange);
  syncFullscreenBtn();
  $('#btnMenu').addEventListener('click', openMenu);
  $('#sheetClose').addEventListener('click', () => { $('#sheetModal').hidden = true; });
  $('#sheetModal').addEventListener('click', (e) => { if (e.target.id === 'sheetModal') $('#sheetModal').hidden = true; });

  // 確認ダイアログ
  $('#cfOk').addEventListener('click', () => closeConfirm(true));
  $('#cfCancel').addEventListener('click', () => closeConfirm(false));
  const cfThird = $('#cfThird');
  if (cfThird) cfThird.addEventListener('click', () => closeConfirm('third'));
  $('#confirmModal').addEventListener('click', (e) => { if (e.target.id === 'confirmModal') dismissConfirm(); });

  // ホーム
  $('#btnNew').addEventListener('click', () => {
    if (editLockOn()) return editLockedToast();
    /* 金型と置き場は統一。選ばせず、登録画面かイラスト選択へ進む */
    const box = $('#sheetItems');
    box.innerHTML = '';
    const title = document.createElement('p');
    title.className = 'sheet-title';
    title.textContent = '新規メモリー追加';
    box.appendChild(title);
    box.appendChild(sheetItem('金型・置き場を追加', () => createNewMemory()));
    box.appendChild(sheetItem('チャック位置を追加', () => createNewMemoryWithIllustration('チャック位置')));
    box.appendChild(sheetItem('イラストから選ぶ', () => createNewMemoryWithIllustration()));
    showSheetModal();
  });
  /* 新規登録：製品名の入力欄は出さず、いきなり登録画面を開く。
   * 名前なしでも、写真・イラスト・文字・仕様があれば登録できる。
   * キーボードは勝手に出さない。注意・ポイントも置き場も同じ画面で残せる */
  function createNewMemory() {
    const m = normalizeManual({ title: '', toolsOnly: false, steps: [normalizeStep({})] });
    state.manuals.push(m);
    saveNow();
    state.search = '';
    $('#searchInput').value = '';
    openEditor(m.id, true, { skipTitleFocus: true });
    return m;
  }
  function createNewMemoryWithIllustration(category) {
    const m = createNewMemory();
    const step = (m.steps || [])[0];
    if (!step) return;
    if (category === 'チャック位置') addFactoryIllustration(CHUCK_ITEM, step.id);
    else openFactoryIllustrationPicker(step.id, category ? { category } : undefined);
  }
  /* キーボードで打っている間は下部固定バー（文字数・やめる／登録する）を隠す。
   * バーが入力欄に重なって打っている文字が見えなくなるため。
   * 入力が終わる（フォーカスが外れる／キーボードが閉じる）と戻る */
  let maxVvHeight = window.visualViewport ? window.visualViewport.height : 0;
  const syncEditKbBar = () => {
    const vv = window.visualViewport || null;
    if (vv) maxVvHeight = Math.max(maxVvHeight, vv.height);
    const ae = document.activeElement;
    const editor = $('#screenEditor');
    const typing = !!(editor && !editor.hidden && ae && editor.contains(ae)
      && (ae.tagName === 'TEXTAREA' || (ae.tagName === 'INPUT' && !/^(checkbox|radio|file|button)$/.test(ae.type || 'text'))));
    const kbOpen = typing && (!vv || vv.height < maxVvHeight - 120);
    document.body.classList.toggle('kb-editing', !!kbOpen);
  };
  document.addEventListener('focusin', syncEditKbBar);
  document.addEventListener('focusout', () => setTimeout(syncEditKbBar, 60));
  if (window.visualViewport) {
    window.visualViewport.addEventListener('resize', syncEditKbBar);
    window.visualViewport.addEventListener('scroll', syncEditKbBar);
  }
  /* クランプ方法は手締め・オートクランプの両方選択もできる */
  $('#btnBuild').addEventListener('click', () => {
    if (editLockOn()) return editLockedToast();
    const clampChecked = $$('input[name="clampMode"]:checked').map((x) => x.value);
    if (!clampChecked.length) return toast('クランプ方法を選んでください');
    const clampEl = { value: clampChecked.length > 1 ? 'both' : clampChecked[0] };
    const specs = {
      core: $('#spCore').checked,
      valve: $('#spValve').checked,
      hot: $('#spHot').checked,
      clamp: clampEl ? clampEl.value : null
    };
    const m = buildManualFromSpecs(specs);
    $('#builderModal').hidden = true;
    state.manuals.push(m);
    saveNow();
    state.search = ''; $('#searchInput').value = '';
    openEditor(m.id, true);
    toast(`${m.steps.length}ポイントのメモリーを作りました`, 'ガイドで見る', () => openGuide(m.id));
  });
  $('#btnDataNote').addEventListener('click', openDataNote);
  $('#builderClose').addEventListener('click', () => { $('#builderModal').hidden = true; });
  $('#builderModal').addEventListener('click', (e) => { if (e.target.id === 'builderModal') $('#builderModal').hidden = true; });
  $('#dataClose').addEventListener('click', () => { $('#dataModal').hidden = true; });
  $('#dataModal').addEventListener('click', (e) => { if (e.target.id === 'dataModal') $('#dataModal').hidden = true; });
  const onCardClick = (e) => {
    const btn = e.target.closest('[data-act]');
    if (!btn) {
      const card0 = e.target.closest('.card');
      if (card0) openGuide(card0.dataset.id);
      return;
    }
    const card = btn.closest('.card');
    if (!card) return;
    const id = card.dataset.id;
    const act = btn.dataset.act;
    const sample = !!((manualById(id) || {}).sample || (manualById(id) || {}).builtin);
    if (act === 'guide') openGuide(id);
    else if (act === 'qr') openQr(id);
    else if (act === 'menu') openCardMenu(id);
    else if (act === 'edit') openEditor(id);
    else if (act === 'copy') duplicateManual(id, !!sample);
    else if (act === 'del') deleteManual(id);
  };
  $('#builtinList').addEventListener('click', onCardClick);
  $('#manualList').addEventListener('click', onCardClick);

  const onSearch = () => {
    const el = $('#searchInput');
    if (el.value.length > 100) el.value = el.value.slice(0, 100);
    state.search = el.value.slice(0, 100);
    renderHome();
  };
  $('#searchInput').addEventListener('input', onSearch);
  $('#btnSearchClear').addEventListener('click', () => {
    $('#searchInput').value = '';
    state.search = '';
    renderHome();
    $('#searchInput').focus();
  });

  // 編集
  ['mTarget', 'mFailures'].forEach((id) => {
    $('#' + CSS.escape(String(id))).addEventListener('input', () => {
      const m = editManual();
      if (!m) return;
      if (id === 'mTarget') m.target = $('#mTarget').value;
      if (id === 'mFailures') m.failures = $('#mFailures').value;
      autoGrow($('#' + CSS.escape(String(id))));
      touch(m);
      scheduleSave();
    });
  });
  ['mUpdatedBy', 'mApprover'].forEach((id) => {
    const el = $('#' + CSS.escape(String(id)));
    if (!el) return;
    el.addEventListener('input', () => {
      const m = editManual();
      if (!m) return;
      if (id === 'mUpdatedBy') { m.updatedBy = $('#mUpdatedBy').value; rememberChangerName(m.updatedBy); }
      if (id === 'mApprover') m.approver = $('#mApprover').value;
      renderMeta();
      touch(m);
      scheduleSave();
    });
  });
  { const n = $('#mNote'); if (n) n.addEventListener('input', () => { state.editNote = n.value; autoGrow(n); }); }
  { const logBox = $('#mLogList'); if (logBox) logBox.addEventListener('click', (e) => {
    const b = e.target.closest('[data-history-restore]');
    if (!b) return;
    const m = editManual();
    if (!m) return;
    const [rev, at] = String(b.dataset.historyRestore || '').split('|');
    const entry = (m.changeLog || []).find((x) => String(x.rev) === rev && String(x.at) === at);
    if (entry) restoreFromHistory(entry);
  }); }
  $$('input[name="editClampMode"]').forEach((r) => {
    r.addEventListener('click', () => {
      const m = editManual();
      if (!m) return;
      /* 手締め・オートクランプは両方選択もできる。もう一度押したらその分だけ外す */
      const cur = clampKey(m.specs);
      const set = new Set(cur === 'both' ? ['hand', 'auto'] : cur ? [cur] : []);
      if (set.has(r.value)) set.delete(r.value); else set.add(r.value);
      const next = set.size > 1 ? 'both' : set.size ? [...set][0] : null;
      m.specs = { ...(m.specs || {}), core: !!(m.specs && m.specs.core), valve: !!(m.specs && m.specs.valve), hot: !!(m.specs && m.specs.hot), clamp: next, clampWidth: next === 'auto' || next === 'both' ? ((m.specs && m.specs.clampWidth) || null) : null };
      renderEditClamp();
      touch(m);
      scheduleSave();
    });
  });
  const clampWidthEl = $('#editClampWidth');
  if (clampWidthEl) clampWidthEl.addEventListener('change', () => {
    const m = editManual();
    if (!m) return;
    const v = Number(clampWidthEl.value);
    m.specs = { ...(m.specs || {}), core: !!(m.specs && m.specs.core), valve: !!(m.specs && m.specs.valve), hot: !!(m.specs && m.specs.hot), clamp: clampKey(m.specs), clampWidth: v > 0 ? v : null };
    touch(m);
    scheduleSave();
  });
  [['#editSpecCore', 'core'], ['#editSpecHot', 'hot'], ['#editSpecValve', 'valve']].forEach(([sel, key]) => {
    const el = $(sel);
    if (!el) return;
    el.addEventListener('change', () => {
      const m = editManual();
      if (!m) return;
      m.specs = {
        ...(m.specs || {}),
        core: !!(m.specs && m.specs.core), valve: !!(m.specs && m.specs.valve), hot: !!(m.specs && m.specs.hot),
        clamp: clampKey(m.specs), clampWidth: (m.specs && m.specs.clampWidth) || null
      };
      m.specs[key] = el.checked;
      touch(m);
      scheduleSave();
      renderEditClamp();
    });
  });
  const specNum = (id, apply, kindOverride) => {
    const el = $(id); const cu = $(id + 'Custom');
    if (!el) return;
    customWrap(el, cu);
    if (cu && (id.includes('HotTemp') || id.includes('DryingTemp'))) cu.placeholder = '℃';
    const kind = kindOverride || (id.includes('HotTemp') ? 'hot'
      : (id.includes('Sec') || id.includes('Valve')) ? 'valve' : 'core');
    bindCustomLimit(cu, kind);
    const save = (v) => {
      const m = editManual();
      if (!m) return;
      m.specs = { ...(m.specs || {}) };
      apply(m.specs, specLimitVal(kind, v));
      touch(m);
      scheduleSave();
    };
    el.addEventListener('change', () => {
      if (el.value === 'custom') { showCustomInput(el, cu, true); if (cu) cu.focus(); return; }
      showCustomInput(el, cu, false);
      save(el.value);
    });
    if (cu) cu.addEventListener('input', () => save(cu.value));
  };
  const addHot = $('#btnAddHotTemp');
  if (addHot) addHot.addEventListener('click', () => {
    const m = editManual();
    if (!m) return;
    m.specs = { ...(m.specs || {}) };
    m.specs.hotShow = Math.min(10, hotShowCount(m.specs) + 1);
    touch(m);
    scheduleSave();
    renderEditClamp();
  });
  const delHot = $('#btnDelHotTemp');
  if (delHot) delHot.addEventListener('click', async () => {
    const m = editManual();
    if (!m) return;
    const show = hotShowCount(m.specs);
    if (show <= 1) return;
    const temp = posNum(((m.specs || {}).hotTemps || [])[show - 1]);
    if (temp && !(await ask(show + '番（' + temp + '℃）を消しますか？', { ok: '消す', danger: true }))) return;
    m.specs = { ...(m.specs || {}) };
    m.specs.hotTemps = Array.from({ length: 10 }, (_, j) => posNum((m.specs.hotTemps || [])[j]));
    m.specs.hotTemps[show - 1] = null;
    m.specs.hotShow = show - 1;
    touch(m);
    scheduleSave();
    renderEditClamp();
  });
  specNum('#editCoreCount', (sp, v) => { sp.coreCount = v; });
  for (let i = 1; i <= 10; i++) {
    specNum('#editHotTemp' + i, (sp, v) => {
      sp.hotTemps = Array.from({ length: 10 }, (_, j) => posNum((sp.hotTemps || [])[j]));
      sp.hotTemps[i - 1] = v;
    });
  }
  const addValve = $('#btnAddValve');
  if (addValve) addValve.addEventListener('click', () => {
    const m = editManual();
    if (!m) return;
    m.specs = syncValveLegacy({ ...(m.specs || {}) });
    m.specs.valveShow = Math.min(10, m.specs.valveShow + 1);
    m.specs.valveCount = m.specs.valveShow;
    touch(m);
    scheduleSave();
    renderEditClamp();
  });
  const delValve = $('#btnDelValve');
  if (delValve) delValve.addEventListener('click', async () => {
    const m = editManual();
    if (!m) return;
    const show = valveShowCount(m.specs);
    if (show <= 1) return;
    const it = valveItemsOf(m.specs)[show - 1];
    if ((it.open || it.close)
      && !(await ask(show + '番（開' + (it.open || '—') + '秒・閉' + (it.close || '—') + '秒）を消しますか？', { ok: '消す', danger: true }))) return;
    m.specs = syncValveLegacy({ ...(m.specs || {}) });
    m.specs.valveItems[show - 1] = { open: null, close: null };
    m.specs.valveShow = show - 1;
    m.specs.valveCount = m.specs.valveShow;
    touch(m);
    scheduleSave();
    renderEditClamp();
  });
  for (let i = 1; i <= 10; i++) {
    specNum('#editValveOpen' + i, (sp, v) => {
      sp.valveItems = valveItemsOf(sp);
      sp.valveItems[i - 1].open = v;
      syncValveLegacy(sp);
    });
    specNum('#editValveClose' + i, (sp, v) => {
      sp.valveItems = valveItemsOf(sp);
      sp.valveItems[i - 1].close = v;
      syncValveLegacy(sp);
    });
  }
  const moldTempEl = $('#editMoldTemp');
  if (moldTempEl) moldTempEl.addEventListener('change', () => {
    const m = editManual();
    if (!m) return;
    const sp = m.specs || {};
    if (moldTempEl.value === 'custom') {
      m.specs = { ...sp, clamp: clampKey(sp), moldTempMode: 'split',
        moldTempFixed: moldTempVal(sp.moldTempFixed) || moldTempVal(sp.moldTempBoth),
        moldTempMoving: moldTempVal(sp.moldTempMoving) || moldTempVal(sp.moldTempBoth) };
      renderEditMoldTemp(m.specs);
      const fixed = $('#editMoldTempFixedCustom');
      if (fixed) fixed.focus();
    } else if (moldTempEl.value === '') {
      m.specs = { ...sp, clamp: clampKey(sp), moldTempMode: 'both', moldTempBoth: null, moldTempFixed: null, moldTempMoving: null };
      renderEditMoldTemp(m.specs);
    } else {
      m.specs = { ...sp, clamp: clampKey(sp), moldTempMode: 'both', moldTempBoth: moldTempVal(moldTempEl.value) };
      renderEditMoldTemp(m.specs);
    }
    touch(m);
    scheduleSave();
  });
  [['#editMoldTempFixedCustom', 'moldTempFixed'],
   ['#editMoldTempMovingCustom', 'moldTempMoving']].forEach(([customId, key]) => {
    const custom = $(customId);
    bindCustomLimit(custom, 'mold');
    if (custom) custom.addEventListener('input', () => {
      const m = editManual();
      if (!m) return;
      m.specs = { ...(m.specs || {}), clamp: clampKey(m.specs), moldTempMode: 'split' };
      m.specs[key] = moldTempVal(custom.value);
      touch(m);
      scheduleSave();
    });
  });
  $$('input[name="editMoldTempKind"]').forEach((r) => {
    r.addEventListener('click', () => {
      const m = editManual();
      if (!m) return;
      const cur = (m.specs || {}).moldTempKind;
      const set = new Set(cur === 'both' ? ['chiller', 'controller'] : cur ? [cur] : []);
      if (set.has(r.value)) set.delete(r.value); else set.add(r.value);
      const next = set.size > 1 ? 'both' : set.size ? [...set][0] : null;
      m.specs = { ...(m.specs || {}), clamp: clampKey(m.specs), moldTempKind: next };
      renderEditClamp();
      touch(m);
      scheduleSave();
    });
  });
  $$('input[name="editDrying"]').forEach((r) => {
    r.addEventListener('click', () => {
      const m = editManual();
      if (!m) return;
      const cur = (m.specs || {}).drying;
      /* もう一度押したら未設定に戻す。なしの時は乾燥温度を残さない */
      const next = cur === r.value ? null : r.value;
      m.specs = { ...(m.specs || {}), clamp: clampKey(m.specs), drying: next,
        dryingTemp: next === 'yes' ? dryingTempVal((m.specs || {}).dryingTemp) : null };
      renderEditClamp();
      touch(m);
      scheduleSave();
    });
  });
  specNum('#editDryingTemp', (sp, v) => {
    sp.drying = 'yes';
    sp.dryingTemp = v;
  }, 'drying');
  $('#btnSaveBack').addEventListener('click', () => commitEdit());
  $('#btnCancelEdit').addEventListener('click', cancelEdit);
  { const addTagBtn = $('#btnAddEditorTag');
    if (addTagBtn) addTagBtn.addEventListener('click', () => flushEditorTagInput());
    const tagInp = $('#mTagInput');
    if (tagInp) {
      tagInp.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') { e.preventDefault(); flushEditorTagInput(); }
      });
      tagInp.addEventListener('blur', () => flushEditorTagInput());
    }
    document.addEventListener('click', (e) => {
      const pick = e.target.closest('[data-editor-tag-pick]');
      if (pick) {
        const m = editManual();
        if (!m) return;
        m.tags = normalizeTags(normalizeTags(m.tags).concat([pick.dataset.editorTagPick]));
        touch(m); scheduleSave(); renderEditorTags(m);
        return;
      }
      const del = e.target.closest('[data-editor-tag-del]');
      if (!del) return;
      const m = editManual();
      if (!m) return;
      const tags = normalizeTags(m.tags);
      tags.splice(Number(del.dataset.editorTagDel), 1);
      m.tags = tags;
      touch(m); scheduleSave(); renderEditorTags(m);
    });
  }
  $('#stepList').addEventListener('input', stepInputHandler);
  $('#stepList').addEventListener('pointerdown', fmtDescPointerHandler);
  $('#stepList').addEventListener('pointerup', fmtDescPointerHandler);
  $('#stepList').addEventListener('click', stepClickHandler);
  $('#btnAddStep').addEventListener('click', () => {
    const m = editManual();
    if (!m) return;
    const s = normalizeStep({});
    m.steps.push(s);
    touch(m);
    saveNow();
    renderSteps();
    const card = $(`.step-card[data-step="${CSS.escape(String(s.id))}"]`);
    if (card) {
      card.scrollIntoView({ block: 'center', behavior: 'smooth' });
      const inp = card.querySelector('[data-f="memo"]');
      if (inp) setTimeout(() => inp.focus(), 200);
    }
  });
  $('#btnBulk').addEventListener('click', () => {
    const t = $('#bulkText');
    t.value = '';
    $('#bulkModal').hidden = false;
    setTimeout(() => t.focus(), 60);
  });
  $('#bulkCancel').addEventListener('click', () => { $('#bulkModal').hidden = true; });
  $('#bulkModal').addEventListener('click', (e) => { if (e.target.id === 'bulkModal') $('#bulkModal').hidden = true; });
  $('#bulkOk').addEventListener('click', () => {
    const bulkEl = $('#bulkText');
    if (bulkEl.value.length > 20000) bulkEl.value = bulkEl.value.slice(0, 20000);
    const txt = bulkEl.value.trim();
    if (!txt) return toast('メモを書いてから押してください');
    const n = bulkCreateSteps(txt);
    $('#bulkModal').hidden = true;
    const trunc = bulkLastTruncated || { dropped: 0, clipped: 0 };
    const truncNote = (trunc.dropped || trunc.clipped)
      ? `（上限を超えた${trunc.dropped}件は切り捨て、${trunc.clipped}件は1000字に切り詰めました）` : '';
    if (n) toast(`${n}ポイント作りました（⚠安全メモも自動でわけました）${truncNote}`);
    else toast('ポイントを作れませんでした' + truncNote);
  });

  // 品質基準・不良サンプル
  const qList = $('#qualityList');
  if (qList) {
    qList.addEventListener('input', qualityInputHandler);
    qList.addEventListener('click', qualityClickHandler);
  }
  const qAdd = $('#btnAddQuality');
  if (qAdd) qAdd.addEventListener('click', addQuality);
  const qClose = $('#qualityClose');
  if (qClose) qClose.addEventListener('click', () => { $('#qualityModal').hidden = true; });
  const qCloseBottom = $('#qualityCloseBottom');
  if (qCloseBottom) qCloseBottom.addEventListener('click', () => { $('#qualityModal').hidden = true; });
  const qModal = $('#qualityModal');
  if (qModal) {
    qModal.addEventListener('click', (e) => {
      if (e.target.id === 'qualityModal') { $('#qualityModal').hidden = true; return; }
      const z = e.target.closest('[data-zoom]');
      if (z) openZoom(z.dataset.zoom);
    });
  }

  // 写真
  $('#inpCamera').addEventListener('change', (e) => onPhotoPicked(e.target));
  $('#inpAlbum').addEventListener('change', (e) => onPhotoPicked(e.target));

  // 印をつける
  $('#annClose').addEventListener('click', () => { $('#annModal').hidden = true; });
  $('#annSave').addEventListener('click', saveAnnotated);
  $$('#annModal .tool').forEach((b) => b.addEventListener('click', () => setAnnTool(b.dataset.tool)));
  $$('#annModal .swatch').forEach((b) => b.addEventListener('click', () => setAnnColor(b.dataset.color)));
  $$('#annModal .chuck-side').forEach((b) => b.addEventListener('click', () => {
    const side = b.dataset.side;
    const cur = annChuckSide();
    ann.strokes = ann.strokes.filter((x) => x.type !== 'chuck-side');
    if (cur !== side) ann.strokes.push({ type: 'chuck-side', side });
    syncAnnChuckSide();
    redrawAnn();
  }));
  $('#annUndo').addEventListener('click', () => {
    if (ann.strokes.length) { ann.strokes.pop(); syncAnnChuckSide(); redrawAnn(); return; }
    if (ann.legacy) toast('前に保存した印は1つずつ消せません。全消去で元の写真に戻ります');
  });
  $('#annClear').addEventListener('click', async () => {
    if (!ann.strokes.length && !ann.legacy) return toast('消すものがありません');
    const okClear = await ask('線と、隠した所を全部消しますか？', { ok: '全部消す', danger: true });
    if (!okClear) return;
    ann.strokes = [];
    ann.cur = null;
    syncAnnChuckSide();
    if (ann.legacy && ann.origBlob) {
      /* 焼き込まれた古い印は、元の写真に差し替えて全部消す */
      try {
        const img = await loadImage(ann.origBlob);
        const [w, h] = dims(img);
        ann.img = img; ann.w = w; ann.h = h;
        const base = $('#annBase');
        const draw = $('#annDraw');
        base.width = w; base.height = h;
        draw.width = w; draw.height = h;
        const ctx = base.getContext('2d');
        ctx.fillStyle = '#fff';
        ctx.fillRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);
        ann.legacy = false;
        annHint();
        toast('元の写真に戻しました。保存すると確定します');
      } catch (e) { console.error(e); toast('元の写真に戻せませんでした'); }
    }
    redrawAnn();
  });

  const stage = $('.ann-stage');
  stage.addEventListener('pointerdown', annDown);
  stage.addEventListener('pointermove', annMove);
  stage.addEventListener('pointerup', annUp);
  stage.addEventListener('pointercancel', annUp);
  stage.addEventListener('pointerleave', (e) => { if (ann.drag) annUp(e); });
  stage.addEventListener('contextmenu', (e) => e.preventDefault());

  // ガイド
  window.addEventListener('scroll', updateGuideNavOnScroll, { passive: true });
  $('#screenGuide').addEventListener('scroll', updateGuideNavOnScroll, { passive: true });

  // パソコン横長表示の右見出しボタン（スマホでは見出し自体を隠す）
  $('#pcBtnEdit').addEventListener('click', () => {
    const m = manualById(state.guideId);
    if (!m || m.qrView || state.qrView) return;
    if (m.builtin) duplicateManual(m.id, true);
    else openEditor(m.id);
  });
  $('#pcBtnCardMenu').addEventListener('click', () => {
    const m = manualById(state.guideId);
    if (!m || m.qrView || state.qrView) return;
    openCardMenu(m.id);
  });
  /* 幅が900pxをまたいだら、分割表示の印と上部バーを合わせ直す。
   * パソコン幅になってホームだけの時は、右に最初のメモリーを出す */
  if (PC_MQ) {
    const onPcMqChange = () => {
      document.body.classList.toggle('pc-split', pcSplitActive());
      if (state.screen === 'guide') {
        const m = manualById(state.guideId);
        if (m) { syncGuideTopTitle(m); syncPcGuideHead(m); }
        if (pcSplitActive()) renderHome();
      } else if (state.screen === 'home' && pcWide()) {
        pcAutoSelect();
      }
    };
    if (PC_MQ.addEventListener) PC_MQ.addEventListener('change', onPcMqChange);
    else if (PC_MQ.addListener) PC_MQ.addListener(onPcMqChange);
  }
  /* v223: ボタン移動中に手で触ったら、通常のスワイプ判定に戻す */
  const cancelGuideNavJump = () => { guideNavJumpTargetY = null; };
  window.addEventListener('touchstart', cancelGuideNavJump, { passive: true });
  window.addEventListener('wheel', cancelGuideNavJump, { passive: true });
  $('#guideNav').addEventListener('click', (e) => {
    const id = e.target.id;
    const m = manualById(state.guideId);
    if (!id || !m) return;
    if (id === 'gClose') { if (pcSplitActive()) goHome(false, null, true); else goHome(); }
    if (id === 'gAdd') {
      /* 追加はパスワードなしの「写真・ポイントを追加」へつなげる。
       * QRでないメモリーは編集画面へ（追加もそこでできる） */
      if (state.qrEdit) openEditor(state.guideId, false, { startAtLast: true });
      else if (m.photoServer) unlockQrAdd();
      else openEditor(state.guideId, false, { startAtLast: true });
    }
    if (id === 'gNext') guideNext();
    if (id === 'gEditFromDone') { const gm = manualById(state.guideId); if (gm && gm.builtin) duplicateManual(state.guideId, true); else openEditor(state.guideId); }
    if (id === 'gRestart') { state.guideIndex = 0; renderGuide(); }
  });
  $('#guideBody').addEventListener('click', (e) => {
    const machineBtn = e.target.closest('[data-basic-machine]');
    if (machineBtn) {
      const [key, value] = String(machineBtn.dataset.basicMachine || '').split(':');
      if (!key || !value) return;
      /* QR表示の下の基本の型替えカードの中で選んだ時は、カードを開いたまま戻す */
      const wrap = machineBtn.closest('.g-basic-card-wrap');
      const wasOpen = !!(wrap && wrap.querySelector('.g-basic-body') && !wrap.querySelector('.g-basic-body').hidden);
      const y = guideScrollY();
      setBasicMachineSel(key, value);
      renderGuide();
      if (wasOpen) {
        const bodyEl = document.querySelector('.g-basic-card-wrap .g-basic-body');
        if (bodyEl) {
          bodyEl.hidden = false;
          document.querySelectorAll('.g-basic-card-wrap [data-basic-toggle]').forEach((b) => {
            b.setAttribute('aria-expanded', 'true');
            if (b.classList.contains('mini-btn')) b.textContent = '閉じる';
          });
          hydrateImages(bodyEl);
        }
      }
      setGuideScrollY(y);
      return;
    }
    const bt = e.target.closest('[data-basic-toggle]');
    if (bt) {
      const wrap = bt.closest('.g-basic-card-wrap');
      const bodyEl = wrap && wrap.querySelector('.g-basic-body');
      if (wrap && bodyEl) {
        const open = bodyEl.hidden;
        bodyEl.hidden = !open;
        wrap.querySelectorAll('[data-basic-toggle]').forEach((b) => {
          b.setAttribute('aria-expanded', open ? 'true' : 'false');
          if (b.classList.contains('mini-btn')) b.textContent = open ? '閉じる' : '見る';
        });
        if (open) hydrateImages(bodyEl);
        else wrap.scrollIntoView({ block: 'start' });
      }
      return;
    }
    const q = e.target.closest('[data-quality-open]');
    if (q) return openQualityView();
    const z = e.target.closest('[data-zoom]');
    if (z) return openZoom(z.dataset.zoom);
    if (e.target.id === 'gRestart') { state.guideIndex = 0; renderGuide(); }
  });
  $('#guideBody').addEventListener('change', (e) => {
    const cb = e.target.closest('input[data-check]');
    if (!cb) return;
    const m = manualById(state.guideId);
    if (!m) return;
    const stepId = cb.dataset.step || (m.steps[state.guideIndex] && m.steps[state.guideIndex].id);
    if (!stepId) return;
    m.progress = m.progress || {};
    const rec = m.progress[stepId] || {};
    rec.checks = rec.checks || {};
    rec.checks[cb.dataset.check] = cb.checked;
    m.progress[stepId] = rec;
    scheduleSave();
    updateNextLock();
  });
  $('#guideBody').addEventListener('input', (e) => {
    const t = e.target;
    const sid = t.dataset.firstRecord || t.dataset.firstApprover;
    if (!sid) return;
    const m = manualById(state.guideId);
    if (!m) return;
    m.progress = m.progress || {};
    const rec = m.progress[sid] || {};
    if (t.dataset.firstRecord) rec.record = t.value;
    else rec.approver = t.value;
    m.progress[sid] = rec;
    scheduleSave();
  });

  $('#guideBody').addEventListener('keydown', (e) => {
    if (e.target.id === 'checkedName' && e.key === 'Enter') { e.preventDefault(); markChecked(); }
  });

  // 拡大表示
  $('#zoomClose').addEventListener('click', closeZoom);
  $('#zoomCloseBottom').addEventListener('click', (e) => { e.stopPropagation(); closeZoom(); });
  $('#zoomPrev').addEventListener('click', (e) => { e.stopPropagation(); zoomStep(-1); });
  $('#zoomNext').addEventListener('click', (e) => { e.stopPropagation(); zoomStep(1); });
  $('#zoomModal').addEventListener('click', (e) => { if (e.target.id === 'zoomModal') closeZoom(); });

  // 使い方
  $('#helpClose').addEventListener('click', () => { $('#helpModal').hidden = true; });
  $('#helpModal').addEventListener('click', (e) => { if (e.target.id === 'helpModal') $('#helpModal').hidden = true; });

  // チェック必須
  const lt = $('#lockToggle'); if (lt) lt.addEventListener('click', toggleStrictLock);

  // QRコード
  $('#qrClose').addEventListener('click', () => { closeQrModal(); });
  $('#qrModal').addEventListener('click', (e) => { if (e.target.id === 'qrModal') closeQrModal(); });
  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-goto-step]');
    if (!b) return;
    const el = document.getElementById('gstep-' + b.dataset.gotoStep);
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  });
  let guideProgressRaf = 0;
  const updateGuideProgressNow = () => {
    const screen = $('#screenGuide');
    if (!screen || (screen.hidden && !pcSplitActive())) return;
    const m = manualById(state.guideId);
    if (!m || !m.steps.length) return;
    /* 基本の型替えは差し込みポイントを含めた表示数で数える
     * （21ポイントの本体＋差し込み4つ＝25と食い違わないように） */
    const totalSteps = m.toolsOnly
      ? basicMachineSteps(m).filter((st) => !isBlankDisplayStep(st)).length
      : basicMachineSteps(m).length;
    /* 上の題名まわりを溶けるように縮める進行度（0〜1）。
     * なめらかな曲線にして、急に消えないようにする */
    const headRaw = Math.min(1, Math.max(0, guideScrollY() / 260));
    const headP = headRaw * headRaw * (3 - 2 * headRaw);
    if (Math.abs(headP - (updateGuideProgressNow._gh || 0)) > 0.002) {
      updateGuideProgressNow._gh = headP;
      document.body.style.setProperty('--gh', headP.toFixed(3));
      document.body.classList.toggle('guide-head-gone', headP > 0.82);
    }
    const pane = guideScrollEl();
    /* ページ数は、画面の真ん中に来たポイントで数える。
     * 次の写真が見えているのに前の番号のまま、というずれをなくす */
    const line = pane
      ? pane.getBoundingClientRect().top + pane.clientHeight / 2
      : window.innerHeight / 2;
    let cur = 1;
    for (let i = 0; i < totalSteps; i++) {
      const el = document.getElementById('gstep-' + i);
      if (el && el.getBoundingClientRect().top <= line) cur = i + 1;
    }
    const pt = $('#progText');
    const label = m.toolsOnly ? `${cur} / ${totalSteps}件` : `${cur} / ${totalSteps}`;
    if (pt && pt.textContent !== label) pt.textContent = label;
    saveResumeThrottled();
  };
  /* スクロールを止めた時、次のポイントの頭が近い場合だけ半強制的に吸い付く。
   * 途中で止めたい人の邪魔にならないよう、遠い時は動かさない */
  let guideSnapTimer = null;
  let guideSnapLastY = null;
  let guideSnapDir = 0;
  let guideSnapUntil = 0;
  let guideSnapTouching = false;
  const scheduleGuideSnap = () => {
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const y = guideScrollY();
    if (guideSnapLastY !== null && Math.abs(y - guideSnapLastY) > 2) {
      guideSnapDir = y > guideSnapLastY ? 1 : -1;
    }
    guideSnapLastY = y;
    clearTimeout(guideSnapTimer);
    if (guideSnapTouching || Date.now() < guideSnapUntil) return;
    guideSnapTimer = setTimeout(() => {
      guideSnapTimer = null;
      const screen = $('#screenGuide');
      if (!screen || state.screen !== 'guide' || (screen.hidden && !pcSplitActive())) return;
      if (zoomPhotoId || document.querySelector('.modal:not([hidden])')) return;
      const steps = Array.from(document.querySelectorAll('#screenGuide .g-step'));
      if (steps.length < 2) return;
      const pane = guideScrollEl();
      const yNow = guideScrollY();
      const baseTop = pane ? pane.getBoundingClientRect().top : 0;
      const headH = pane ? 84 : 82;
      const tops = steps.map((el) => el.getBoundingClientRect().top - baseTop + yNow - headH);
      const vh = pane ? pane.clientHeight : window.innerHeight;
      const reach = Math.min(340, vh * 0.42);
      let target = null;
      if (guideSnapDir >= 0) {
        target = tops.find((t) => t > yNow + 28 && t <= yNow + reach);
      }
      if (target === undefined || target === null) {
        if (guideSnapDir <= 0) {
          const before = tops.filter((t) => t < yNow - 28 && t >= yNow - reach);
          target = before.length ? before[before.length - 1] : null;
        }
      }
      if (target === undefined || target === null) return;
      const maxY = pane
        ? Math.max(0, pane.scrollHeight - pane.clientHeight)
        : Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
      const destY = Math.min(maxY, Math.max(0, target));
      if (Math.abs(destY - yNow) <= 4) return;
      guideSnapUntil = Date.now() + 750;
      setGuideScrollY(destY, true);
    }, 150);
  };
  document.addEventListener('touchstart', () => {
    guideSnapTouching = true;
    guideSnapUntil = 0;
    clearTimeout(guideSnapTimer);
  }, { passive: true });
  document.addEventListener('touchend', () => {
    guideSnapTouching = false;
    scheduleGuideSnap();
  }, { passive: true });
  /* スクロールのたびに測り直さず、描画のタイミングに1回だけまとめる */
  const updateGuideProgress = () => {
    scheduleGuideSnap();
    if (guideProgressRaf) return;
    guideProgressRaf = requestAnimationFrame(() => {
      guideProgressRaf = 0;
      updateGuideProgressNow();
    });
  };
  window.addEventListener('scroll', updateGuideProgress, { passive: true });
  $('#screenGuide').addEventListener('scroll', updateGuideProgress, { passive: true });
  document.addEventListener('input', (e) => {
    if (e.target && e.target.id === 'checkedName') state.checkedNameDraft = e.target.value;
  });
  document.addEventListener('change', (e) => {
    if (!e.target || e.target.id !== 'checkedNameSel') return;
    const input = $('#checkedName');
    if (!input) return;
    const isNew = e.target.value === '__new__';
    input.hidden = !isNew;
    if (isNew) { state.checkedNameDraft = input.value; input.focus(); }
    else state.checkedNameDraft = e.target.value;
  });
  document.addEventListener('click', (e) => {
    if (e.target.closest('#btnViewUnlock')) {
      const gm = manualById(state.guideId);
      if (gm) {
        ensureViewUnlock(gm).then((ok) => {
          if (ok) { startViewTimer(gm); renderGuide(); downloadServerPhotos(gm); fetchConfirmLog(gm); }
        });
      }
    }
    if (e.target.closest('#btnQrRedisplay')) {
      const gm = manualById(state.guideId);
      if (gm) { state.qrEnded = false; markQrSession(false); openGuide(gm.id); }
    }
    if (e.target.closest('#btnQrCheckReturn')) returnToQrPage();
    if (e.target.closest('#btnQrOwnerExit')) qrOwnerExit();
    if (e.target.closest('#btnChecked')) markChecked();
    if (e.target.closest('#btnThanks')) pressThanks();
    if (e.target.closest('#btnEditRequest')) openEditRequest();
    if (e.target.closest('#btnQrAdd')) { unlockQrAdd(); }
    if (e.target.closest('#btnQrEdit')) { if (state.qrEdit) openEditor(state.guideId); else unlockQrEdit(); }
    if (e.target.closest('#btnQrPhoto')) { if (state.qrEdit) openEditor(state.guideId, false, { skipTitleFocus: true }).then(() => startPhotoFirst()); else unlockQrEdit(true); }
    if (e.target.closest('#btnQrChuck')) { if (state.qrEdit) openEditor(state.guideId, false, { skipTitleFocus: true }).then(() => startPhotoFirst('チャック位置')); else unlockQrEdit(true, 'チャック位置'); }
    if (e.target.closest('#btnQrNew')) { if (state.qrEdit) openEditor(state.guideId, false, { skipTitleFocus: true }); else unlockQrEdit(); }
    if (e.target.closest('#gPageNext')) guidePageJump(1);
    if (e.target.closest('#gPagePrev')) guidePageJump(-1);
  });
  $('#reqClose').addEventListener('click', () => { $('#reqModal').hidden = true; });
  $('#listClose').addEventListener('click', closeListPage);
  $('#listBundle').addEventListener('click', bundleListImages);
  $('#listReload').addEventListener('click', () => loadListEntries());
  $('#listChangePw').addEventListener('click', async () => {
    const info = await fetchListPass();
    if (info === undefined) { toast('ネット接続を確認してください'); return; }
    await setListPasswordFlow(info || null);
  });
  $('#listSearch').addEventListener('input', (e) => {
    if (!listState) return;
    listState.query = e.target.value || '';
    renderListPage();
  });
  $('#listTagChips').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-act="filter"]');
    if (!btn || !listState) return;
    listState.filterTag = btn.dataset.tag || '';
    renderListPage();
  });
  $('#listBody').addEventListener('click', (e) => {
    if (!listState) return;
    const btn = e.target.closest('[data-act]');
    if (!btn) {
      /* カードのタップで普通のガイド画面を開く。
       * ボタン・チェック・タグ入力を押した時は開かない */
      if (e.target.closest('button, input, label, a, textarea, select')) return;
      const card = e.target.closest('.list-entry');
      if (!card) return;
      const cardEntry = listState.entries[Number(card.dataset.listI)];
      if (cardEntry) openListEntryGuide(cardEntry);
      return;
    }
    const entry = listState.entries[Number(btn.dataset.i)];
    if (!entry) return;
    if (btn.dataset.act === 'edit') {
      openListEntryEditor(entry);
    } else if (btn.dataset.act === 'delete') {
      deleteListEntry(entry);
    } else if (btn.dataset.act === 'tag-add') {
      const inp = $('#listTagInput-' + btn.dataset.i);
      const added = normalizeTags(String((inp && inp.value) || ''));
      if (!added.length) return;
      const manualTags = normalizeTags(entry.manual && entry.manual.tags);
      const local = listTagsOf(entry.key);
      const hidden = listHiddenTagsOf(entry.key).filter((t) => !added.includes(t));
      added.forEach((tag) => {
        if (!manualTags.includes(tag) && !local.includes(tag)) local.push(tag);
      });
      listTagsSave(entry.key, local);
      listHiddenTagsSave(entry.key, hidden);
      renderListPage();
    } else if (btn.dataset.act === 'tag-del') {
      listTagsSave(entry.key, listTagsOf(entry.key).filter((t) => t !== btn.dataset.tag));
      if (normalizeTags(entry.manual && entry.manual.tags).includes(btn.dataset.tag)) {
        const hidden = listHiddenTagsOf(entry.key);
        if (!hidden.includes(btn.dataset.tag)) { hidden.push(btn.dataset.tag); listHiddenTagsSave(entry.key, hidden); }
      }
      if (listState.filterTag === btn.dataset.tag && !listAllTags().includes(btn.dataset.tag)) listState.filterTag = '';
      renderListPage();
    }
  });
  $('#listBody').addEventListener('change', (e) => {
    const box = e.target.closest('[data-act="select"]');
    if (!box || !listState) return;
    const entry = listState.entries[Number(box.dataset.i)];
    if (!entry) return;
    if (box.checked) listState.selected.add(entry.key); else listState.selected.delete(entry.key);
  });
  $('#listBody').addEventListener('keydown', (e) => {
    if (e.key !== 'Enter') return;
    const inp = e.target.closest('.list-tag-input');
    if (!inp) return;
    e.preventDefault();
    const btn = inp.parentElement.querySelector('[data-act="tag-add"]');
    if (btn) btn.click();
  });
  $('#reqModal').addEventListener('click', (e) => { if (e.target.id === 'reqModal') $('#reqModal').hidden = true; });
  $('#pwModal').addEventListener('click', (e) => { if (e.target.id === 'pwModal' && pwCancelFn) pwCancelFn(); });
  document.querySelectorAll('[data-qr-size]').forEach((btn) => {
    btn.addEventListener('click', () => setQrSheetSizeCm(btn.dataset.qrSize));
  });
  syncQrSizeUi();
  $('#qrSave').addEventListener('click', saveQrImage);
  if ($('#qrSave9')) $('#qrSave9').addEventListener('click', saveQrSheet9);
  if ($('#qrPickSave')) $('#qrPickSave').addEventListener('click', saveQrPickSheet);
  if ($('#qrPickClose')) $('#qrPickClose').addEventListener('click', () => { $('#qrPickModal').hidden = true; });
  if ($('#qrPickModal')) $('#qrPickModal').addEventListener('click', (e) => { if (e.target.id === 'qrPickModal') $('#qrPickModal').hidden = true; });
  if ($('#qrOpenCheck')) $('#qrOpenCheck').addEventListener('click', () => {
    if (qrCurrentUrl) forceOpenQrPage(qrCurrentUrl);
  });
  $('#qrCopy').addEventListener('click', copyQrUrl);

  // 共有のメモリー
  $('#shareClose').addEventListener('click', () => { $('#shareModal').hidden = true; });
  $('#shareDone').addEventListener('click', () => { $('#shareModal').hidden = true; });
  $('#shareModal').addEventListener('click', (e) => { if (e.target.id === 'shareModal') $('#shareModal').hidden = true; });
  $('#shareCopy').addEventListener('click', copyShareGuide);

  // 読み込み
  $('#inpImport').addEventListener('change', (e) => {
    const f = e.target.files && e.target.files[0];
    e.target.value = '';
    if (f) importFromFile(f);
  });

  // 自動保存の保険
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { saveResume(); saveNow(); }
  });
  window.addEventListener('pagehide', () => { saveResume(); saveNow(); });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && state.screen === 'guide') { requestWakeLock(); checkViewExpiry(); }
  });

  // Escでモーダルを閉じる
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    if (!$('#pwModal').hidden && pwCancelFn) { pwCancelFn(); return; }
    ['#annModal', '#zoomModal', '#helpModal', '#shareModal', '#bulkModal', '#dataModal',  '#qrModal', '#builderModal', '#reqModal', '#sheetModal', '#pickerModal'].forEach((sel) => { $(sel).hidden = true; });
    $('#sheetModal').hidden = true;
    if (!$('#confirmModal').hidden) dismissConfirm();
  });
}

/* =========================================================================
   起動
   ========================================================================= */

/* v284: 文字数表示は下バー1つだけ。キーボード上バーは出さない。
 * （旧 v146/v169: 入力中はキーボードの上に文字数とゲージだけを出す。
 * 「前へ／次へ」ボタンは不要とのことで外した（文字数だけ残す）。
 * キーボードが出ていない時（パソコン等）は出さない。
 * Androidはキーボードで画面自体が縮む／iPhoneは画面に重なる、の両方に対応する */
function bindKbNav() {
  const bar = $('#kbNav');
  const actions = document.querySelector('.edit-actions');
  if (!bar) return;
  const vv = window.visualViewport || null;
  let baseH = Math.max(window.innerHeight, vv ? vv.height : 0);
  const fields = () => Array.from(document.querySelectorAll('#screenEditor input, #screenEditor textarea'))
    .filter((el) => {
      if (el.disabled || el.readOnly) return false;
      const t = (el.type || 'text').toLowerCase();
      if (['radio', 'checkbox', 'file', 'hidden', 'button', 'submit'].includes(t)) return false;
      if (!el.getClientRects().length) return false;
      return !el.closest('[hidden]');
    });
  const current = () => {
    const a = document.activeElement;
    return a && fields().includes(a) ? a : null;
  };
  function syncKbGauge() {
    const count = $('#qrCount'), fill = $('#qrGaugeFill'), gauge = $('#qrGauge');
    const kbCount = $('#kbCount'), kbFill = $('#kbGaugeFill');
    if (count && kbCount) kbCount.textContent = count.textContent;
    const qrOk = $('#qrOk'), kbQrOk = $('#kbQrOk');
    if (qrOk && kbQrOk) {
      kbQrOk.textContent = qrOk.textContent;
      kbQrOk.classList.toggle('ng', qrOk.classList.contains('ng'));
    }
    if (fill && kbFill) kbFill.style.width = fill.style.width || '0%';
    bar.classList.toggle('over', !!(gauge && gauge.classList.contains('over')));
  }
  /* v170: キーボードを閉じても入力欄にフォーカスが残ることがある。
   * その時「タッチ端末だからキーボード表示中」と決め付けると、
   * 下の固定バー（登録する等）が消えたまま戻らない。
   * 入力が少なく画面が短い時はスクロールも起きないため、特に戻らない。
   * そこで、キーボード表示中かどうかは画面の高さの変化で測る。
   * フォーカス直後だけ、キーボードが開くまでの猶予として隠し、
   * 高さが変わらなければ下の固定バーを必ず戻す */
  let focusAt = 0;
  let forceShow = false;
  /* v172: 編集画面の下固定バーもガイドと同じ出し入れにする。
   * 上にスワイプ（下へスクロール）で消え、下にスワイプ（上へスクロール）で出る。
   * 入力が少なく画面が短くてスクロールが起きない時は、指の動き自体で判定する */
  let scrollHidden = false;
  let lastScrollY = Math.max(0, window.scrollY || 0);
  let wasKbOpen = false;
  const scrollMaxY = () => Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
  /* スクロール量がこれ以下なら「短い画面」。一番下に着いても上スワイプで消え、
   * 下スワイプで出る（指の向きを優先する）。長い画面では一番上・一番下で必ず出す */
  const SHORT_MAX_Y = 300;
  function kbMeasured() {
    const vh = vv ? vv.height : window.innerHeight;
    const kbOverlay = Math.max(0, window.innerHeight - vh - (vv ? vv.offsetTop : 0));
    const shrunk = baseH - vh;
    return { vh, kbOverlay, open: kbOverlay > 80 || shrunk > 120 };
  }
  function update() {
    const cur = state.screen === 'editor' ? current() : null;
    const { vh, kbOverlay, open } = kbMeasured();
    if (!cur || (!open && vh > baseH)) baseH = Math.max(baseH, window.innerHeight, vh);
    const coarse = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
    const opening = !!cur && coarse && Date.now() - focusAt < 700;
    if (open) forceShow = false;
    const kbOpen = !!cur && !forceShow && (open || opening);
    /* キーボードを閉じたら、スワイプで隠れていた分も含めて必ず戻す */
    if (wasKbOpen && !kbOpen) scrollHidden = false;
    wasKbOpen = kbOpen;
    if (state.screen !== 'editor') scrollHidden = false;
    /* キーボード表示中だけ「登録する／開いた時点に戻す」を隠す。
     * それ以外はスワイプ方向で出し入れする（nav-hidden） */
    if (actions) {
      /* スクロール中は下の固定バーを出さない。止まったら出す。
       * キーボード中は body.kb-editing 側で隠れる */
      actions.classList.remove('kb-hidden');
      actions.classList.toggle('nav-hidden', scrollHidden);
      /* v284: 文字数表示は下バー（.edit-actions 内のゲージ）1つだけにする。
       * 以前はキーボード上バーにも同じ文字数を出していたため、v277で
       * 下バーを常時表示にしたら2つ重なって見えた。キーボード上バーは
       * 出さず、下バーごとキーボードの上へ上げる（iPhoneの重なる型は
       * kbOverlay 分、Androidの縮む型はそのままでキーボードの上に付く） */
      actions.style.bottom = kbOpen && kbOverlay > 0 ? (kbOverlay + 14) + 'px' : '';
    }
    bar.hidden = true;
  }
  function markFocus() {
    focusAt = Date.now();
    forceShow = false;
    setTimeout(update, 80);
    /* キーボードが開かなかった／閉じたままなら、猶予後に必ず戻す */
    setTimeout(update, 750);
  }
  document.addEventListener('input', () => { if (!bar.hidden) setTimeout(syncKbGauge, 30); });
  document.addEventListener('focusin', markFocus);
  document.addEventListener('focusout', () => setTimeout(update, 80));
  /* フォーカス済みの欄をもう一度タップしてキーボードを開き直す場合 */
  document.addEventListener('pointerdown', (e) => {
    if (state.screen === 'editor' && e.target && fields().includes(e.target)) markFocus();
  }, { passive: true });
  /* スワイプ方向で下の固定バーを出し入れする。
   * 下にスワイプしたら必ず出す。画面が短くスクロールが起きない時は
   * 上にスワイプでも指の動きで判定して消す。
   * キーボードが実際に開いている時は、誤タップ防止のため隠したままにする */
  let touchStartY = null;
  let scrollShowTimer = null;
  const hideWhileScrolling = () => {
    if (!scrollHidden) { scrollHidden = true; update(); }
    clearTimeout(scrollShowTimer);
    scrollShowTimer = setTimeout(() => { scrollHidden = false; update(); }, 700);
  };
  document.addEventListener('touchstart', (e) => {
    touchStartY = e.touches && e.touches[0] ? e.touches[0].clientY : null;
    lastScrollY = Math.max(0, window.scrollY || 0);
  }, { passive: true });
  document.addEventListener('touchmove', (e) => {
    if (state.screen !== 'editor' || touchStartY == null) return;
    const y = e.touches && e.touches[0] ? e.touches[0].clientY : null;
    if (y == null || kbMeasured().open) return;
    /* スクロール中（指が動いている間）は出さない */
    if (Math.abs(y - touchStartY) > 12) hideWhileScrolling();
  }, { passive: true });
  document.addEventListener('touchend', () => { touchStartY = null; if (scrollHidden) hideWhileScrolling(); }, { passive: true });
  document.addEventListener('touchcancel', () => { touchStartY = null; if (scrollHidden) hideWhileScrolling(); }, { passive: true });
  /* スクロール中は出さない。止まって700ms後に出す */
  window.addEventListener('scroll', () => {
    if (state.screen !== 'editor') { lastScrollY = Math.max(0, window.scrollY || 0); return; }
    lastScrollY = Math.max(0, window.scrollY || 0);
    if (kbMeasured().open) return;
    hideWhileScrolling();
  }, { passive: true });
  if (vv) { vv.addEventListener('resize', update); vv.addEventListener('scroll', update); }
  window.addEventListener('resize', update);
  window.addEventListener('orientationchange', () => { baseH = 0; setTimeout(update, 300); });
}

function registerSW() {
  if (!('serviceWorker' in navigator)) return;
  /* 別ページ（pages.dev）では、画面を端末に保存する専用の
   * Service Worker を登録する。一度オンラインで開いた端末では、
   * 次からネットが無くてもQRの中の文字が表示される。
   * manifest は外したままなので、ホーム画面アプリには取り込まれない */
  if (window.__katagaeSeparatePage) {
    if (location.hostname === 'katagae-photos.pages.dev') {
      navigator.serviceWorker.register('/katagae-sw.js').catch(() => {});
    }
    return;
  }
  navigator.serviceWorker.register('./sw.js').catch((e) => console.warn('SW登録なし', e));
}

function init() {
  /* 古いQRをホーム画面アプリで開いた時は、別ページへ送り直す。
   * 届くか確認する間も起動は進めておき、届かなかった時は
   * そのままこのアプリで内容を表示できるようにする。
   * 途中で何か失敗しても、QRの内容表示だけは必ず試す */
  let bouncing = false;
  try { bouncing = bounceQrToSeparatePage(); } catch (e) { bouncing = false; }
  const step = (fn) => { try { return fn(); } catch (e) { return undefined; } };
  step(() => applyTheme(currentTheme(), false));
  const had = step(() => loadState());
  /* デフォルトは基本の型替えだけ（通常型替えと他の見本は出さない） */
  if (!had) state.manuals = [];
  step(() => applyDefaultBasic(had));
  step(() => saveNow());
  step(() => seedSampleManuals());
  step(() => seedExamples());
  step(() => bindEvents());
  step(() => bindPicker());
  step(() => bindKbNav());
  step(() => bindReorder());
  const qrSess = step(() => qrSessionData());
  if (qrSess && qrSess.ended && !isQrHash()) {
    state.qrSession = true;
    state.qrSessionStartedAt = qrSess.at || Date.now();
    step(() => showQrEnded());
  } else {
    step(() => { showScreen('home'); renderHome(); });
  }
  step(() => detectQrPhotoMode());
  /* QRコードから開いた時は、そのメモリーのガイドを編集ロックONで開く */
  if (isQrHash()) { if (!bouncing) openFromQrHash(); }
  else {
    const resumed = step(() => restoreResume());
    /* パソコンでは、再開するメモリーが無ければ右に最初のメモリーを出す。
     * QR表示の再開中は pcAutoSelect 側で止めるので一覧は出ない */
    if (resumed && resumed.then) resumed.then(() => pcAutoSelect(), () => pcAutoSelect());
    else pcAutoSelect();
  }
  /* アプリが開いたまま別のQRが読み取られた場合も、そのメモリーを表示する。
   * QR表示直後にアドレスの#以降は消してあるので、リロードでは復活しない。
   * 別のQRを開くと#以降が新しく付くため、ここで開き直す */
  window.addEventListener('hashchange', () => {
    let b = false;
    try { b = bounceQrToSeparatePage(); } catch (e) { b = false; }
    if (!b && isQrHash()) openFromQrHash();
  });
  registerSW();
  if (navigator.storage && navigator.storage.persist) {
    navigator.storage.persist().catch(() => {});
  }
  // 見本のイラストを用意（視覚図が役立つ工程だけ・初回と旧版の更新時）
  migrateSampleTemplates().then(() => {
    setTimeout(() => { attachSampleImages().then(attachSampleQualityImages); }, 120);
  });
  window.__katagae = {
    state, formatMemo, splitMemoItems, hasSafetyWord, bulkCreateSteps, sampleIllustration, sampleQualityIllustration,
    buildSteps, buildManualFromSpecs, templateList, commitEdit, cancelEdit, editDirty,
    updateNextLock, normalizeStep, normalizeManual, normalizeQuality, QUALITY_TYPES, qualitySamplesFor, serverQrRefFromLocation, openFromQrHash, clearQrHash, plainQrText,
    editLockOn, toggleEditLock, setEditPassword, removeEditPassword, requireEditPassword, syncEditLock, openQr, qrTitleLayout, loadQrLogo, drawQrLogo, drawQrPattern21, forceOpenQrPage, qrCheckBannerHTML, returnToQrPage, isQrCheckMode: () => qrCheckMode, openGuide, renderGuide, makeQrUrl, makeServerQrUrl, isQrHash, bounceQrToSeparatePage, forgetServerQr, downloadServerPhotos, qrSummaryCacheSaveManual, qrSummaryCacheGet, encryptPhotoBundle, decryptPhotoBundle, qrHeadManual, serverManualOf, applyServerBundle, serverQrRegistry, photoServerBase, unlockQrEdit, syncServerManual, collectServerPhotos, commitEdit, openEditor, deleteManual, getQrCurrentUrl: () => qrCurrentUrl, manualFromQrPayload, plainQrUrlOf, manualFromPlainQrText, qrByteLength, ensureDefaultManual, defaultManual, toolsOnlyManual, applyDefaultBasic, isBasicManual, basicMachineSel, setBasicMachineSel, basicMachineSteps, basicMachineSelectorHTML, qrBasicCardHTML, historySnapshotText, historySnapshotData, restoreFromHistory, dtimeStr, confirmBlockHTML, thanksBlockHTML, pressThanks, fetchThanksCountById, mergeConfirmLogs, normalizeConfirmLog, lastConfirmOf, markChecked, fetchConfirmLog, confirmTarget, ensureViewUnlock, viewUnlockGet, viewUnlockSet, viewViewerId, VIEW_UNLOCK_MS, viewMinutesOf, viewMinutesLabel, viewMinutesValue, viewMinutesIsOff, viewSessionExpired, qrResumeData, syncQrViewMinutes, setViewMinutes, openViewMinutesPicker, startViewTimer, expireView, checkViewExpiry, isPristineBasicForQr, jpegStripHeader, jpegRestoreHeader, qrCharCount, qrCharLimitExceeded, qrTextBytes, qrIssueCheck, qrTargetBits, qrSpecLines, qrPrintGuideText, isProtectedBasicManual, migrateBasicBody, manualPhotoIds, remapHistoryPhotoIds, addTemplates, stripDescNumber, descProcRows, MAX_DESC_ITEMS,
    haystack, searchNorm, seedExamples, exampleManualDefs, isEmptyHistoryData, isEditedBasicManual, isEditedSampleManual, openBugReport, bugReportTarget, openMenu, openCardMenu, APP_VERSION, pcWide, pcSplitActive, safetyBlock, tidyMemoText, guideHeadSubText, guideHeadTitleText,
    duplicateManual, exportManuals, exportAll, importFromFile, deleteAll, pwAsk, issueBulkQr, drawQrImageCanvas, drawEmptyQrLabelCanvas, makeQrSheet9From, setQrSheetSizeCm, getQrSheetSizeCm: () => qrSheetSizeCm, loadListEntries,
    specDetailLines, valveItemsOf, qrLimitExempt, renderHome, renderQrGauge, openGuide,
    downloadServerPhotos, markChecked, ask, closeConfirm, saveNow, leaveEdit, IMPORT_LIMITS, safeId
  };
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
else init();
