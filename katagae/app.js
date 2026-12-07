'use strict';

/* =========================================================================
   型替え手順ノート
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

/* ---------- トースト ---------- */
let toastTimer = null;
function toast(msg, actionLabel, actionFn) {
  const t = $('#toast');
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

function busy(on, text) {
  $('#busy').hidden = !on;
  if (text) $('#busyText').textContent = text;
}

/* ---------- 確認ダイアログ ---------- */
let confirmResolve = null;
function ask(message, opts = {}) {
  $('#cfTitle').textContent = opts.title || '確認';
  $('#cfMsg').textContent = message;
  $('#cfOk').textContent = opts.ok || 'OK';
  $('#cfOk').className = 'btn ' + (opts.danger ? 'danger' : 'primary');
  $('#confirmModal').hidden = false;
  return new Promise((resolve) => { confirmResolve = resolve; });
}
function closeConfirm(v) {
  $('#confirmModal').hidden = true;
  const r = confirmResolve;
  confirmResolve = null;
  if (r) r(v);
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
  guideMode: 'step',
  guideIndex: 0,
  search: ''
};

function normalizeStep(s) {
  s = s || {};
  return {
    id: s.id || uid('s_'),
    title: String(s.title || ''),
    desc: String(s.desc || ''),
    warn: String(s.warn || ''),
    photo: s.photo && s.photo.id ? { id: String(s.photo.id), w: +s.photo.w || 0, h: +s.photo.h || 0 } : null,
    kind: String(s.kind || ''),
    checks: Array.isArray(s.checks)
      ? s.checks.map((c) => ({ id: (c && c.id) || uid('c_'), label: String((c && c.label) || '') }))
      : []
  };
}
function normalizeManual(m) {
  m = m || {};
  return {
    id: m.id || uid('m_'),
    title: String(m.title || ''),
    target: String(m.target || ''),
    safety: String(m.safety || ''),
    steps: Array.isArray(m.steps) ? m.steps.map(normalizeStep) : [],
    progress: m.progress && typeof m.progress === 'object' ? m.progress : {},
    created: m.created || nowISO(),
    updated: m.updated || nowISO(),
    sample: !!m.sample,
    imagesSeeded: !!m.imagesSeeded
  };
}

function loadState() {
  try {
    const raw = localStorage.getItem(LS_KEY);
    if (!raw) return false;
    const data = JSON.parse(raw);
    if (!data || !Array.isArray(data.manuals)) return false;
    state.manuals = data.manuals.map(normalizeManual);
    return true;
  } catch (e) {
    console.warn('読み込みに失敗', e);
    return false;
  }
}

let saveTimer = null;
function scheduleSave() {
  const el = $('#saveState');
  if (el) el.textContent = '保存中…';
  clearTimeout(saveTimer);
  saveTimer = setTimeout(saveNow, 350);
}
function saveNow() {
  clearTimeout(saveTimer);
  try {
    localStorage.setItem(LS_KEY, JSON.stringify({ v: 1, app: 'katagae', updated: nowISO(), manuals: state.manuals }));
    const el = $('#saveState');
    if (el) el.textContent = '保存しました ✓';
  } catch (e) {
    console.error(e);
    toast('保存できませんでした（端末の空き容量を確認してね）');
  }
}

/* =========================================================================
   写真（IndexedDB）
   ========================================================================= */
let dbp = null;
function db() {
  if (!dbp) {
    dbp = new Promise((resolve, reject) => {
      const req = indexedDB.open('katagae-photos', 1);
      req.onupgradeneeded = () => {
        const d = req.result;
        if (!d.objectStoreNames.contains('photos')) d.createObjectStore('photos', { keyPath: 'id' });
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
async function photoClear() {
  const d = await db();
  return new Promise((res, rej) => {
    const tx = d.transaction('photos', 'readwrite');
    tx.objectStore('photos').clear();
    tx.oncomplete = () => res();
    tx.onerror = () => rej(tx.error);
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

function hydrateImages(root) {
  $$('[data-img]', root || document).forEach(async (el) => {
    const id = el.dataset.img;
    if (!id || el.dataset.hydrated === '1') return;
    el.dataset.hydrated = '1';
    const url = await photoUrl(id, el.dataset.size || 'thumb');
    if (url) el.src = url;
  });
}
function refreshPhotoEls(id) {
  $$(`[data-img="${id}"]`).forEach((el) => {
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

const MAX_FULL = 1280;
const MAX_THUMB = 360;

async function makePhoto(file) {
  const src = await loadImage(file);
  const fullC = drawScaled(src, MAX_FULL);
  const thumbC = drawScaled(src, MAX_THUMB);
  const full = await canvasBlob(fullC, 0.84);
  const thumb = await canvasBlob(thumbC, 0.8);
  if (!full) throw new Error('変換に失敗');
  return { id: uid('ph_'), full, thumb, orig: null, origThumb: null, w: fullC.width, h: fullC.height, ts: Date.now() };
}

/* =========================================================================
   画面の切り替え
   ========================================================================= */
function showScreen(name) {
  state.screen = name;
  $('#screenHome').hidden = name !== 'home';
  $('#screenEditor').hidden = name !== 'editor';
  $('#screenGuide').hidden = name !== 'guide';
  $('#btnBack').hidden = name === 'home';
  if (name === 'home') {
    $('#topTitle').textContent = '型替え手順';
    $('#topSub').textContent = state.manuals.length ? `${state.manuals.length}件の手順` : '';
  }
  window.scrollTo(0, 0);
}
function goHome() {
  state.editingId = null;
  state.guideId = null;
  showScreen('home');
  renderHome();
}

function manualById(id) {
  return state.manuals.find((m) => m.id === id) || null;
}
function editManual() {
  return manualById(state.editingId);
}
function findStep(id) {
  const m = editManual();
  if (!m) return null;
  return m.steps.find((s) => s.id === id) || null;
}
function touch(m) {
  if (m) m.updated = nowISO();
}

/* =========================================================================
   ホーム（一覧）
   ========================================================================= */
function haystack(m) {
  const parts = [m.title, m.target, m.safety];
  (m.steps || []).forEach((s) => {
    parts.push(s.title, s.desc, s.warn);
    (s.checks || []).forEach((c) => parts.push(c.label));
  });
  return parts.join(' ').toLowerCase();
}

function renderHome() {
  const listEl = $('#manualList');
  const q = state.search.trim().toLowerCase();
  const all = state.manuals.slice().sort((a, b) => String(b.updated).localeCompare(String(a.updated)));
  const items = q ? all.filter((m) => haystack(m).includes(q)) : all;

  listEl.innerHTML = '';
  $('#btnSearchClear').hidden = !q;

  if (!items.length) {
    $('#emptyHome').hidden = false;
    const t = $('#emptyHome');
    if (state.manuals.length === 0) {
      t.innerHTML = `<p class="empty-title">まだ手順がありません</p>
        <p class="empty-text">「＋ 新しい手順を作る」から、<br>写真つきの型替え手順を登録できます。</p>`;
    } else {
      t.innerHTML = `<p class="empty-title">見つかりませんでした</p>
        <p class="empty-text">「${esc(state.search)}」に一致する手順はありません。</p>`;
    }
  } else {
    $('#emptyHome').hidden = true;
    items.forEach((m) => listEl.appendChild(manualCard(m, q)));
    hydrateImages(listEl);
  }
}

function firstPhotoId(m) {
  const s = (m.steps || []).find((x) => x.photo && x.photo.id);
  return s ? s.photo.id : '';
}

function manualCard(m, q) {
  const card = document.createElement('article');
  card.className = 'card';
  card.dataset.id = m.id;
  const pid = firstPhotoId(m);
  card.innerHTML = `
    <button class="card-main" type="button" data-act="guide">
      <span class="thumb">${pid ? '' : '<span class="thumb-ph"></span>'}</span>
      <span class="card-body">
        <span class="card-title">${esc(m.title) || '（無題の手順）'}</span>
        <span class="card-meta">${m.steps.length}ステップ ・ 更新 ${esc(dstr(m.updated))}${m.sample ? ' ・ 見本' : ''}</span>
        ${m.target && !(m.sample && m.target === SAMPLE_TARGET) ? `<span class="card-target">${esc(m.target)}</span>` : ''}
      </span>
    </button>
    <div class="card-actions">
      <button type="button" class="mini-btn go" data-act="guide">ガイド</button>
      <button type="button" class="mini-btn" data-act="edit">編集</button>
      <button type="button" class="mini-btn" data-act="copy">${m.sample ? 'コピー' : '複製'}</button>
      <button type="button" class="mini-btn danger" data-act="del">削除</button>
    </div>`;
  if (pid) {
    const holder = card.querySelector('.thumb');
    const img = document.createElement('img');
    img.alt = '';
    img.dataset.img = pid;
    img.dataset.size = 'thumb';
    img.className = 'thumb-img';
    holder.appendChild(img);
  }
  return card;
}

/* =========================================================================
   編集モード
   ========================================================================= */
function openEditor(id) {
  const m = manualById(id);
  if (!m) return;
  state.editingId = id;
  state.screen = 'editor';
  $('#mTitle').value = m.title;
  $('#mTarget').value = m.target;
  $('#mSafety').value = m.safety;
  $('#topTitle').textContent = '手順を編集';
  $('#topSub').textContent = m.title || '';
  showScreen('editor');
  renderSteps();
  autoGrow($('#mTarget'));
  autoGrow($('#mSafety'));
}

function autoGrow(el) {
  if (!el || el.tagName !== 'TEXTAREA') return;
  el.style.height = 'auto';
  el.style.height = Math.min(el.scrollHeight + 2, 460) + 'px';
}

function renderSteps() {
  const m = editManual();
  if (!m) return;
  $('#stepCount').textContent = `${m.steps.length} ステップ`;
  const wrap = $('#stepList');
  wrap.innerHTML = '';
  m.steps.forEach((s, i) => {
    wrap.appendChild(stepCard(s, i, m.steps.length));
    const ins = document.createElement('button');
    ins.type = 'button';
    ins.className = 'insert-step';
    ins.dataset.act = 'insert-after';
    ins.dataset.step = s.id;
    ins.textContent = '＋ ここにステップを追加';
    wrap.appendChild(ins);
  });
  hydrateImages(wrap);
  $$('textarea.inp', wrap).forEach(autoGrow);
  m.steps.forEach((s) => {
    if (s.photo) hydrateResetButton(s);
  });
}

async function hydrateResetButton(s) {
  const card = $(`.step-card[data-step="${s.id}"]`);
  if (!card) return;
  const btn = card.querySelector('[data-act="photo-reset"]');
  if (!btn) return;
  const rec = await photoGet(s.photo.id);
  btn.hidden = !(rec && rec.orig);
}

function stepCard(s, i, total) {
  const card = document.createElement('section');
  card.className = 'step-card';
  card.dataset.step = s.id;

  const photoBlock = s.photo
    ? `<div class="photo-wrap">
         <button class="photo-frame" type="button" data-act="annotate" aria-label="写真に印をつける">
           <img class="step-img" data-img="${s.photo.id}" data-size="full" alt="ステップの写真">
         </button>
         <div class="photo-tools">
           <button class="btn tiny" type="button" data-act="annotate">印をつける</button>
           <button class="btn tiny" type="button" data-act="pick-album">写真を変更</button>
           <button class="btn tiny danger" type="button" data-act="photo-del">写真を削除</button>
           <button class="btn tiny" type="button" data-act="photo-reset" hidden>印なしに戻す</button>
         </div>
       </div>`
    : `<div class="photo-add">
         <button class="btn photo-btn" type="button" data-act="pick-camera">写真を撮る</button>
         <button class="btn photo-btn" type="button" data-act="pick-album">アルバムから選ぶ</button>
       </div>`;

  card.innerHTML = `
    <div class="step-head">
      <span class="step-no">${i + 1}</span>
      <span class="step-label">ステップ</span>
      <span class="spacer"></span>
      <button class="icon-btn sm" type="button" data-act="up" aria-label="上へ" ${i === 0 ? 'disabled' : ''}>▲</button>
      <button class="icon-btn sm" type="button" data-act="down" aria-label="下へ" ${i === total - 1 ? 'disabled' : ''}>▼</button>
      <button class="icon-btn sm danger" type="button" data-act="del" aria-label="このステップを削除">✕</button>
    </div>
    <div class="step-quick">
      <button type="button" data-act="quick-photo">写真</button>
      <button type="button" data-act="quick-mark">印をつける</button>
      <button type="button" data-act="focus-desc">説明</button>
      <button type="button" data-act="focus-warn">⚠️ 注意</button>
    </div>
    ${photoBlock}
    <label class="fl">見出し
      <input class="inp" data-f="title" type="text" maxlength="60" placeholder="例：金型を吊り出す">
    </label>
    <label class="fl">説明
      <textarea class="inp" data-f="desc" rows="3" maxlength="1200" placeholder="例：まず水抜いて、エアーで飛ばして、ボルト4本ゆるめる、火傷注意"></textarea>
    </label>
    <div class="ai-row">
      <button class="btn tiny soft" type="button" data-act="tidy">自動で整える</button>
      <button class="btn tiny soft" type="button" data-act="prompt">AI用プロンプトをコピー</button>
    </div>
    <label class="fl warn-fl">⚠️ 安全・注意
      <textarea class="inp" data-f="warn" rows="2" maxlength="600" placeholder="例：金型が動かないよう安全ブロックを入れる"></textarea>
    </label>
    <div class="checks-edit">
      <div class="checks-title">確認チェック</div>
      <div class="checks-list"></div>
      <button class="btn tiny ghost" type="button" data-act="addcheck">＋ チェック項目を追加</button>
    </div>`;

  const t = card.querySelector('[data-f="title"]');
  const d = card.querySelector('[data-f="desc"]');
  const w = card.querySelector('[data-f="warn"]');
  t.value = s.title;
  d.value = s.desc;
  w.value = s.warn;
  t.placeholder = `ステップ${i + 1}の見出し`;

  const cl = card.querySelector('.checks-list');
  (s.checks || []).forEach((c, ci) => cl.appendChild(checkRow(c, ci)));
  if (!(s.checks || []).length) {
    const p = document.createElement('p');
    p.className = 'checks-empty';
    p.textContent = '「🔧 ボルト4本外した」など、指差し確認したい項目を入れておくと新人さんが迷いません。';
    cl.appendChild(p);
  }
  return card;
}

function checkRow(c, ci) {
  const row = document.createElement('div');
  row.className = 'check-row';
  row.innerHTML = `
    <span class="check-box">☑</span>
    <input class="inp sm" type="text" maxlength="80" data-check="${ci}" placeholder="確認することを書く">
    <button class="icon-btn sm danger" type="button" data-act="delcheck" data-check="${ci}" aria-label="この項目を削除">✕</button>`;
  row.querySelector('input').value = c.label;
  return row;
}

/* ---------- 編集モードのイベント ---------- */
function stepInputHandler(e) {
  const card = e.target.closest('.step-card');
  if (!card) return;
  const s = findStep(card.dataset.step);
  if (!s) return;
  const f = e.target.dataset.f;
  if (f) {
    s[f] = e.target.value;
    if (e.target.tagName === 'TEXTAREA') autoGrow(e.target);
    touch(editManual());
    scheduleSave();
  }
  if (e.target.dataset.check !== undefined && e.target.tagName === 'INPUT') {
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
  const el = $(`.step-card[data-step="${id}"]`);
  if (el) el.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
}

async function stepClickHandler(e) {
  const btn = e.target.closest('button');
  if (!btn) return;

  if (btn.dataset.act === 'insert-after') return insertStepAfter(btn.dataset.step);
  if (btn.dataset.act === 'quick-photo') return openPhotoSheet(btn.closest('.step-card').dataset.step);
  if (btn.dataset.act === 'quick-mark') {
    const st = findStep(btn.closest('.step-card').dataset.step);
    return openAnnotator(st && st.photo ? st.photo.id : '');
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
    const ok = await ask(`ステップ${idx + 1}を削除しますか？（写真も消えます）`, { ok: '削除', danger: true });
    if (!ok) return;
    if (s && s.photo) { await photoDel(s.photo.id); bustUrl(s.photo.id); }
    m.steps.splice(idx, 1);
    touch(m);
    saveNow();
    renderSteps();
    return;
  }

  if (act === 'pick-camera') return pickPhoto(id, 'camera');
  if (act === 'pick-album') return pickPhoto(id, 'album');
  if (act === 'annotate') return openAnnotator(s && s.photo ? s.photo.id : '');
  if (act === 'photo-del') {
    const ok = await ask('この写真を削除しますか？', { ok: '削除', danger: true });
    if (!ok) return;
    if (s && s.photo) { await photoDel(s.photo.id); bustUrl(s.photo.id); }
    s.photo = null;
    touch(editManual());
    saveNow();
    renderSteps();
    return;
  }
  if (act === 'photo-reset') {
    const ok = await ask('写真を、印をつける前の状態に戻しますか？', { ok: '元に戻す' });
    if (!ok) return;
    const rec = await photoGet(s.photo.id);
    if (!rec || !rec.orig) return toast('元の写真が残っていません');
    const next = { ...rec, full: rec.orig, thumb: rec.origThumb || rec.thumb, orig: null, origThumb: null };
    await photoPut(next);
    bustUrl(rec.id);
    refreshPhotoEls(rec.id);
    renderSteps();
    toast('元の写真に戻しました');
    return;
  }
  if (act === 'tidy') return tidyStep(id);
  if (act === 'prompt') return copyPrompt(id);

  if (act === 'addcheck') {
    s.checks.push({ id: uid('c_'), label: '' });
    touch(editManual());
    scheduleSave();
    renderSteps();
    const card2 = $(`.step-card[data-step="${id}"]`);
    if (card2) {
      const inputs = card2.querySelectorAll('[data-check]');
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

/* ---------- ステップの挿入・写真の選択 ---------- */
function insertStepAfter(id) {
  const m = editManual();
  if (!m) return;
  const i = m.steps.findIndex((s) => s.id === id);
  const s = normalizeStep({});
  m.steps.splice(i + 1, 0, s);
  touch(m);
  saveNow();
  renderSteps();
  const card = $(`.step-card[data-step="${s.id}"]`);
  if (card) {
    card.scrollIntoView({ block: 'center', behavior: 'smooth' });
    const inp = card.querySelector('[data-f="title"]');
    if (inp) setTimeout(() => inp.focus(), 200);
  }
}

function openPhotoSheet(stepId) {
  const box = $('#sheetItems');
  box.innerHTML = '';
  box.appendChild(sheetItem('カメラで撮る', () => pickPhoto(stepId, 'camera')));
  box.appendChild(sheetItem('アルバムから選ぶ', () => pickPhoto(stepId, 'album')));
  $('#sheetModal').hidden = false;
}

let pendingStepId = null;
function pickPhoto(stepId, mode) {
  pendingStepId = stepId;
  const input = mode === 'camera' ? $('#inpCamera') : $('#inpAlbum');
  input.dataset.step = stepId;
  input.value = '';
  input.click();
}

async function onPhotoPicked(input) {
  const file = input.files && input.files[0];
  const stepId = input.dataset.step || pendingStepId || (editManual() && editManual().steps[0] && editManual().steps[0].id);
  input.value = '';
  input.dataset.step = '';
  pendingStepId = null;
  if (!file || !stepId) return;
  const s = findStep(stepId);
  if (!s) return;
  busy(true, '写真を軽くしています…');
  try {
    const rec = await makePhoto(file);
    if (s.photo && s.photo.id) { await photoDel(s.photo.id); bustUrl(s.photo.id); }
    await photoPut(rec);
    s.photo = { id: rec.id, w: rec.w, h: rec.h };
    touch(editManual());
    saveNow();
    renderSteps();
    toast('写真を追加しました。「印をつける」で赤丸・矢印が入ります', '印をつける', () => openAnnotator(rec.id));
  } catch (e) {
    console.error(e);
    toast('この写真は読み込めませんでした（別の写真で試してね）');
  } finally {
    busy(false);
  }
}

/* =========================================================================
   写真に印をつける（赤丸・矢印・太線）
   ========================================================================= */
const ann = {
  photoId: '',
  img: null,
  w: 0,
  h: 0,
  tool: 'circle',
  color: '#ff2d2d',
  strokes: [],
  cur: null,
  drag: false
};

function annStrokeWidth() {
  return ann.tool === 'pen' ? 0.014 : 0.011;
}

async function openAnnotator(photoId) {
  if (!photoId) return toast('先に写真を追加してね');
  $('#toast').hidden = true;
  clearTimeout(toastTimer);
  busy(true, '写真を準備中…');
  try {
    const rec = await photoGet(photoId);
    if (!rec) { busy(false); return toast('写真が見つかりません'); }
    const img = await loadImage(rec.full);
    const [w, h] = dims(img);
    ann.photoId = photoId;
    ann.img = img;
    ann.w = w;
    ann.h = h;
    ann.strokes = [];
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
    setAnnTool('circle');
    setAnnColor('#ff2d2d');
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
  $$('#annModal .tool').forEach((b) => b.classList.toggle('on', b.dataset.tool === tool));
  $('#annHintText').textContent =
    tool === 'circle' ? '丸：囲みたい範囲をドラッグ' :
    tool === 'arrow' ? '矢印：始点から終点へドラッグ' :
    '太線：指でなぞって線を引く';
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
  ann.drag = true;
  try { $('#annDraw').setPointerCapture(e.pointerId); } catch (err) { /* noop */ }
  if (ann.tool === 'pen') ann.cur = { type: 'pen', color: ann.color, w: annStrokeWidth(), pts: [p] };
  else ann.cur = { type: ann.tool, color: ann.color, w: annStrokeWidth(), x1: p.x, y1: p.y, x2: p.x, y2: p.y };
  redrawAnn();
}
function annMove(e) {
  if (!ann.drag || !ann.cur) return;
  e.preventDefault();
  const p = annPos(e);
  if (ann.cur.type === 'pen') {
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
  if (s.type === 'circle') keep = Math.abs(s.x2 - s.x1) > 8 && Math.abs(s.y2 - s.y1) > 8;
  if (s.type === 'arrow') keep = Math.hypot(s.x2 - s.x1, s.y2 - s.y1) > 12;
  if (s.type === 'pen') keep = s.pts.length > 1;
  if (keep) ann.strokes.push(s);
  redrawAnn();
}

function drawStroke(ctx, s, W, H) {
  const lw = Math.max(2, s.w * W);
  ctx.save();
  ctx.strokeStyle = s.color;
  ctx.fillStyle = s.color;
  ctx.lineWidth = lw;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  if (s.type === 'pen') {
    ctx.beginPath();
    s.pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
    ctx.stroke();
  } else if (s.type === 'circle') {
    const cx = (s.x1 + s.x2) / 2;
    const cy = (s.y1 + s.y2) / 2;
    const rx = Math.abs(s.x2 - s.x1) / 2;
    const ry = Math.abs(s.y2 - s.y1) / 2;
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
    ctx.stroke();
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
    const c = document.createElement('canvas');
    c.width = ann.w;
    c.height = ann.h;
    const ctx = c.getContext('2d');
    ctx.drawImage($('#annBase'), 0, 0);
    ctx.drawImage($('#annDraw'), 0, 0);
    const full = await canvasBlob(c, 0.9);
    const thumb = await canvasBlob(drawScaled(c, MAX_THUMB), 0.82);

    const rec = await photoGet(ann.photoId);
    if (!rec) throw new Error('no record');
    const next = {
      ...rec,
      full,
      thumb,
      orig: rec.orig || rec.full,
      origThumb: rec.origThumb || rec.thumb,
      w: c.width,
      h: c.height,
      edited: nowISO()
    };
    await photoPut(next);
    bustUrl(rec.id);
    $('#annModal').hidden = true;
    refreshPhotoEls(rec.id);
    // 編集画面のプレビューも作り直す
    if (state.screen === 'editor') renderSteps();
    toast('印をつけて保存しました（ガイドにもこの写真が出ます）');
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

function tidyStep(stepId) {
  const s = findStep(stepId);
  if (!s) return;
  const src = (s.desc || '').trim();
  if (!src) return toast('説明欄にメモを書いてから押してね');
  const before = { desc: s.desc, warn: s.warn };
  const res = formatMemo(src);
  if (!res.items.length) return toast('整えられる文章が見つかりませんでした');
  s.desc = res.desc;
  s.warn = mergeSafety(s.warn, res.safety);
  touch(editManual());
  saveNow();
  renderSteps();
  toast(
    res.safety.length ? `整えました（注意 ${res.safety.length}件）` : '① ② に整えました',
    '元に戻す',
    () => {
      s.desc = before.desc;
      s.warn = before.warn;
      saveNow();
      if (state.screen === 'editor') renderSteps();
    }
  );
}

/* ---------- まとめてステップ作成 ---------- */
function bulkCreateSteps(text) {
  const m = editManual();
  if (!m) return 0;
  const items = splitMemoItems(text);
  if (!items.length) return 0;
  let last = null;
  let count = 0;
  items.forEach((it) => {
    const safeShort = hasSafetyWord(it) && it.length <= 12;
    if (safeShort && last) {
      last.warn = mergeSafety(last.warn, [it]);
      return;
    }
    if (safeShort && !last) {
      m.safety = mergeSafety(m.safety, [it]);
      return;
    }
    const st = {
      id: uid('s_'),
      title: it.length > 16 ? it.slice(0, 16) : it,
      desc: it,
      warn: '',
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
  '・1ステップ1動作で「① ② ③」の箇条書きにする\n' +
  '・危険なところは「⚠️」で分けて書く\n' +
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
  const memo = [s.title ? `見出し：${s.title}` : '', s.desc, s.warn ? `注意：${s.warn}` : '']
    .filter(Boolean).join('\n').trim();
  const text = AI_PROMPT_HEAD + (memo || '（ここにメモ）');
  const ok = await copyText(text);
  toast(ok ? 'プロンプトをコピーしました（AIに貼り付けてね）' : 'コピーできませんでした');
}

async function copyManualPrompt(id) {
  const m = manualById(id);
  if (!m) return;
  const parts = [`手順名：${m.title || '（無題）'}`];
  if (m.target) parts.push(`対象：${m.target}`);
  if (m.safety) parts.push(`事前安全確認：${m.safety}`);
  m.steps.forEach((s, i) => {
    parts.push(`\nステップ${i + 1}${s.title ? '：' + s.title : ''}`);
    if (s.desc) parts.push(s.desc);
    if (s.warn) parts.push(`注意：${s.warn}`);
    (s.checks || []).forEach((c) => c.label && parts.push(`チェック：${c.label}`));
  });
  const ok = await copyText(AI_PROMPT_HEAD + parts.join('\n'));
  toast(ok ? 'プロンプトをコピーしました（AIに貼り付けてね）' : 'コピーできませんでした');
}

/* =========================================================================
   ガイド（閲覧・実施）
   ========================================================================= */
function openGuide(id) {
  const m = manualById(id);
  if (!m) return;
  state.guideId = id;
  state.guideMode = 'step';
  state.guideIndex = 0;
  $('#topTitle').textContent = m.title || '型替え手順';
  $('#topSub').textContent = `${m.steps.length}ステップ`;
  showScreen('guide');
  renderGuide();
}

function safetyBlock(m) {
  if (!m.safety) return '';
  return `<div class="g-safety"><b>⚠️ 事前安全確認</b><p>${nl2br(m.safety)}</p></div>`;
}

function renderGuide() {
  const m = manualById(state.guideId);
  if (!m) return goHome();
  $$('.seg button').forEach((b) => b.classList.toggle('on', b.dataset.mode === state.guideMode));

  const total = m.steps.length;
  const at = Math.min(state.guideIndex, total);
  const pct = total ? Math.round((at / total) * 100) : 0;
  $('#progBar').style.width = pct + '%';
  $('#progText').textContent = !total ? '0ステップ'
    : state.guideMode === 'list' ? `${total}ステップ`
    : `${Math.min(at + 1, total)} / ${total}`;

  const body = $('#guideBody');
  const nav = $('#guideNav');
  body.innerHTML = '';
  nav.innerHTML = '';

  if (!total) {
    body.innerHTML = safetyBlock(m) + `<div class="empty"><p class="empty-title">ステップがありません</p>
      <p class="empty-text">右上の ⋯ から「編集する」で追加できます。</p></div>`;
    return;
  }

  if (state.guideMode === 'list') {
    body.innerHTML = safetyBlock(m) + m.steps.map((s, i) => listStepHTML(m, s, i)).join('');
    hydrateImages(body);
    return;
  }

  if (state.guideIndex >= total) {
    body.innerHTML = `<div class="done-card">
      <h2>おつかれさまでした</h2>
      <p>${esc(m.title || '')} の手順はここまでです。</p>
      <div class="done-btns">
        <button class="btn ghost" type="button" id="gRestart">最初から見る</button>
        <button class="btn ghost" type="button" id="gResetChecks">チェックをリセット</button>
      </div>
    </div>`;
    nav.innerHTML = `<button class="btn ghost" type="button" id="gToList">一覧へ</button>
      <button class="btn primary grow" type="button" id="gEditFromDone">この手順を編集</button>`;
    return;
  }

  const s = m.steps[state.guideIndex];
  const safetyHtml = state.guideIndex === 0 ? safetyBlock(m) : '';
  body.innerHTML = safetyHtml + stepHTML(m, s, state.guideIndex);
  hydrateImages(body);

  const isLast = state.guideIndex >= total - 1;
  nav.innerHTML = `<button class="btn ghost" type="button" id="gPrev" ${state.guideIndex === 0 ? 'disabled' : ''}>‹ 前へ</button>
    <button class="btn primary grow" type="button" id="gNext">${isLast ? '完了' : '確認した →'}</button>`;
}

function stepHTML(m, s, i) {
  const rec = (m.progress && m.progress[s.id]) || {};
  const checks = (s.checks || []).filter((c) => c.label.trim());
  return `<article class="g-step">
    <div class="g-step-head"><span class="g-no">${i + 1}</span><span class="g-of">ステップ ${i + 1} / ${m.steps.length}</span></div>
    ${s.photo ? `<button class="g-photo" type="button" data-zoom="${s.photo.id}" aria-label="写真を拡大">
        <img data-img="${s.photo.id}" data-size="full" alt="ステップの写真"></button>` : ''}
    ${s.title ? `<h2 class="g-title">${esc(s.title)}</h2>` : ''}
    ${s.desc ? `<p class="g-desc">${nl2br(s.desc)}</p>` : ''}
    ${s.warn ? `<div class="g-warn"><b>⚠️ 安全・注意</b><p>${nl2br(s.warn)}</p></div>` : ''}
    ${checks.length ? `<ul class="g-checks">${checks.map((c) => `
      <li><label><input type="checkbox" data-step="${s.id}" data-check="${c.id}" ${rec.checks && rec.checks[c.id] ? 'checked' : ''}><span>${esc(c.label)}</span></label></li>`).join('')}</ul>` : ''}
    ${rec.done ? `<div class="g-done-mark">✓ ${esc(dstr(rec.done))} に確認済み</div>` : ''}
  </article>`;
}

function listStepHTML(m, s, i) {
  const rec = (m.progress && m.progress[s.id]) || {};
  return `<button class="g-row ${rec.done ? 'done' : ''}" type="button" data-jump="${i}">
    <span class="g-row-no">${rec.done ? '✓' : i + 1}</span>
    <span class="g-row-body">
      <span class="g-row-title">${esc(s.title) || `ステップ${i + 1}`}</span>
      ${s.desc ? `<span class="g-row-desc">${esc(s.desc.split('\n')[0])}</span>` : ''}
      ${s.warn ? `<span class="g-row-warn">⚠️ ${esc(s.warn.split('\n')[0])}</span>` : ''}
    </span>
    ${s.photo ? `<span class="g-row-thumb"><img data-img="${s.photo.id}" data-size="thumb" alt=""></span>` : ''}
  </button>`;
}

function guideNext() {
  const m = manualById(state.guideId);
  if (!m) return;
  const s = m.steps[state.guideIndex];
  if (s) {
    m.progress = m.progress || {};
    const rec = m.progress[s.id] || {};
    rec.done = nowISO();
    m.progress[s.id] = rec;
    scheduleSave();
  }
  state.guideIndex = Math.min(state.guideIndex + 1, m.steps.length);
  renderGuide();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function openZoom(photoId) {
  photoUrl(photoId, 'full').then((u) => {
    if (!u) return;
    $('#zoomImg').src = u;
    $('#zoomModal').hidden = false;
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
  busy(true, '書き出し中…');
  try {
    const out = { format: 'katagae-manual-note', version: 1, exportedAt: nowISO(), manuals: [] };
    for (const m of list) {
      const dm = {
        title: m.title,
        target: m.target,
        safety: m.safety,
        steps: []
      };
      for (const s of m.steps) {
        let photo = null;
        if (s.photo && s.photo.id) {
          const rec = await photoGet(s.photo.id);
          if (rec && rec.full) {
            photo = {
              mime: 'image/jpeg',
              w: rec.w || 0,
              h: rec.h || 0,
              marked: !!rec.orig,
              dataUrl: await blobToDataUrl(rec.full)
            };
          }
        }
        dm.steps.push({
          title: s.title,
          desc: s.desc,
          warn: s.warn,
          checks: (s.checks || []).map((c) => c.label).filter((x) => x.trim()),
          photo
        });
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
    toast(`${list.length}件の手順を書き出しました`);
  } catch (e) {
    console.error(e);
    toast('書き出しに失敗しました');
  } finally {
    busy(false);
  }
}
function exportAll() {
  const stamp = new Date().toISOString().slice(0, 10);
  return exportManuals(state.manuals, `katagae-all-${stamp}.json`);
}
function exportOne(id) {
  const m = manualById(id);
  if (!m) return;
  const stamp = new Date().toISOString().slice(0, 10);
  return exportManuals([m], `katagae-${stamp}.json`);
}

async function importFromFile(file) {
  busy(true, '読み込み中…');
  try {
    const text = await file.text();
    let data;
    try { data = JSON.parse(text); } catch (e) { busy(false); return toast('JSONとして読めませんでした'); }
    const list = Array.isArray(data) ? data : (data && Array.isArray(data.manuals) ? data.manuals : null);
    if (!list || !list.length) { busy(false); return toast('このファイルには手順が入っていません'); }

    busy(false);
    const ok = await ask(`${list.length}件の手順を読み込みます。今ある手順は残したまま追加します。`, { ok: '読み込む' });
    if (!ok) return;
    busy(true, '読み込み中…');

    let done = 0;
    for (const raw of list) {
      const m = normalizeManual({
        title: raw.title || '（読み込んだ手順）',
        target: raw.target || '',
        safety: raw.safety || '',
        steps: []
      });
      for (const rs of Array.isArray(raw.steps) ? raw.steps : []) {
        const st = normalizeStep({
          title: rs.title || '',
          desc: rs.desc || '',
          warn: rs.warn || '',
          checks: Array.isArray(rs.checks) ? rs.checks.map((label) => ({ label: String(label || '') })) : []
        });
        if (rs.photo && rs.photo.dataUrl) {
          try {
            const blob = dataUrlToBlob(rs.photo.dataUrl);
            const img = await loadImage(blob);
            const fullC = drawScaled(img, MAX_FULL);
            const full = await canvasBlob(fullC, 0.88);
            const thumb = await canvasBlob(drawScaled(fullC, MAX_THUMB), 0.82);
            const rec = { id: uid('ph_'), full: full || blob, thumb: thumb || blob, orig: null, origThumb: null, w: fullC.width, h: fullC.height, ts: Date.now() };
            await photoPut(rec);
            st.photo = { id: rec.id, w: rec.w, h: rec.h };
          } catch (e) {
            console.warn('写真の読み込みをスキップ', e);
          }
        }
        m.steps.push(st);
      }
      m.sample = false;
      state.manuals.push(m);
      done++;
    }
    saveNow();
    renderHome();
    toast(`${done}件の手順を読み込みました`);
  } catch (e) {
    console.error(e);
    toast('読み込みに失敗しました');
  } finally {
    busy(false);
  }
}

/* =========================================================================
   手順の複製・削除
   ========================================================================= */
async function duplicateManual(id, openAfter) {
  const m = manualById(id);
  if (!m) return;
  busy(true, '複製中…');
  let newId = '';
  try {
    const copy = normalizeManual({
      title: m.sample
        ? (m.title || '').replace(/^[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]\s*/u, '').replace(/^【サンプル】/, '').trim() + '（自分用）'
        : (m.title || '無題') + ' のコピー',
      target: m.target,
      safety: m.safety,
      steps: []
    });
    for (const s of m.steps) {
      const st = normalizeStep({
        title: s.title, desc: s.desc, warn: s.warn,
        checks: s.checks.map((c) => ({ label: c.label }))
      });
      if (s.photo && s.photo.id) {
        const rec = await photoGet(s.photo.id);
        if (rec) {
          const nrec = { ...rec, id: uid('ph_'), ts: Date.now() };
          await photoPut(nrec);
          st.photo = { id: nrec.id, w: nrec.w, h: nrec.h };
        }
      }
      copy.steps.push(st);
    }
    copy.sample = false;
    copy.imagesSeeded = true;
    state.manuals.push(copy);
    newId = copy.id;
    saveNow();
    renderHome();
    if (openAfter) openEditor(newId);
    else toast('複製しました。新しい金型用にどうぞ');
  } finally {
    busy(false);
  }
  return newId;
}

async function deleteManual(id) {
  const m = manualById(id);
  if (!m) return;
  const ok = await ask(`「${m.title || '無題の手順'}」を削除しますか？\n写真もこの端末から消えます。`, { ok: '削除', danger: true });
  if (!ok) return;
  busy(true, '削除中…');
  try {
    for (const s of m.steps) {
      if (s.photo && s.photo.id) { await photoDel(s.photo.id); bustUrl(s.photo.id); }
    }
    state.manuals = state.manuals.filter((x) => x.id !== id);
    saveNow();
    if (state.screen === 'editor' && state.editingId === id) { goHome(); return; }
    if (state.screen === 'guide' && state.guideId === id) { goHome(); return; }
    renderHome();
    toast('削除しました');
  } finally {
    busy(false);
  }
}

async function addTemplates() {
  const ok = await ask('見本テンプレート4件を写真つきで追加します。今ある手順は残ります。', { ok: '追加する' });
  if (!ok) return;
  const fresh = seedTemplates();
  state.manuals.push(...fresh);
  saveNow();
  goHome();
  toast('見本テンプレートを追加しました');
  attachSampleImages();
}

async function deleteAll() {
  if (!state.manuals.length) return toast('手順がありません');
  const ok = await ask('すべての手順と写真をこの端末から削除します。元に戻せません。', { ok: 'すべて削除', danger: true });
  if (!ok) return;
  busy(true, '削除中…');
  try {
    for (const m of state.manuals) {
      for (const s of m.steps) if (s.photo) bustUrl(s.photo.id);
    }
    await photoClear();
    urlCache.clear();
    state.manuals = [];
    state.search = '';
    $('#searchInput').value = '';
    saveNow();
    goHome();
    toast('すべて削除しました');
  } finally {
    busy(false);
  }
}

/* =========================================================================
   メニュー
   ========================================================================= */
function sheetItem(label, fn, danger) {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'sheet-item' + (danger ? ' danger' : '');
  b.textContent = label;
  b.addEventListener('click', () => {
    $('#sheetModal').hidden = true;
    fn();
  });
  return b;
}

function openMenu() {
  const box = $('#sheetItems');
  box.innerHTML = '';
  const help = () => { $('#helpModal').hidden = false; };

  if (state.screen === 'home') {
    box.appendChild(sheetItem('見本テンプレートを追加', addTemplates));
    box.appendChild(sheetItem('全手順を書き出す（JSON）', exportAll));
    box.appendChild(sheetItem('ファイルから読み込む', () => $('#inpImport').click()));
    box.appendChild(sheetItem('使い方', help));
    box.appendChild(sheetItem('すべての手順を削除', deleteAll, true));
  } else if (state.screen === 'editor') {
    box.appendChild(sheetItem('この手順を書き出す（JSON）', () => exportOne(state.editingId)));
    box.appendChild(sheetItem('この手順のAI清書プロンプトをコピー', () => copyManualPrompt(state.editingId)));
    box.appendChild(sheetItem('ガイドで見る', () => openGuide(state.editingId)));
    box.appendChild(sheetItem('使い方', help));
    box.appendChild(sheetItem('この手順を削除', () => deleteManual(state.editingId), true));
  } else {
    box.appendChild(sheetItem('この手順を編集する', () => openEditor(state.guideId)));
    box.appendChild(sheetItem('この手順を書き出す（JSON）', () => exportOne(state.guideId)));
    box.appendChild(sheetItem('この手順のAI清書プロンプトをコピー', () => copyManualPrompt(state.guideId)));
    box.appendChild(sheetItem('使い方', help));
  }
  $('#sheetModal').hidden = false;
}

/* =========================================================================
   サンプル（会社情報ゼロ・ワンタップで削除OK）
   ========================================================================= */
const BASE_STEPS = [
  { title: '次の金型、材料、クランプ、ホース、工具を準備する', desc: '段取りの前に、必要なものを揃えて置き場を確認する。', warn: '', checks: ['金型・材料が揃っている', '工具の置き場を確認'], kind: 'prep' },
  { title: '次の原料を乾燥しておく', desc: '材料ごとの指定温度・時間で乾燥機をセットする。', warn: '', checks: ['乾燥温度・時間をセット'], kind: 'prep' },
  { title: '生産を止める', desc: '最終ショットを確認してから停止し、生産数を記録する。', warn: '', checks: ['生産数を記録した'], kind: 'stop' },
  { title: '前の原料を止め、ホッパー内の原料を抜く', desc: '原料バルブを閉めて、ホッパーとフィーダーを空にする。', warn: '', checks: ['原料バルブを閉めた'], kind: 'stop' },
  { title: 'パージしてシリンダー内を空にする', desc: '次の材料に合わせてパージし、筒内を空にする。', warn: '出てくる樹脂は高温。手や顔を近づけない。', checks: ['パージ材を片付けた'], kind: 'stop' },
  { title: 'クレーンで金型を吊る', desc: 'ヘルメット・保護手袋・安全靴を着けてから、吊り具を掛け、少し吊り上げてバランスを見る。', warn: 'クレーン操作の前に、ヘルメット・保護手袋・安全靴を着用する。\n吊り具・ワイヤー・フックの外れ止めを点検してから操作する。\n金型の下に手足を入れない。合図は1人だけがする。', checks: ['保護具を着けた', '吊り具・ワイヤー・フックの外れ止めを点検', '周りに人がいない'], kind: 'crane' },
  { title: '冷却水を止め、ホース内の水を抜く', desc: '元バルブを閉めてから、ホースを外して水を抜く。', warn: '水が飛ぶので周りを確認する。', checks: ['元バルブを閉じた'], kind: 'water' },
  { title: '冷却水、電気、油圧、空気の接続を外す', desc: 'ホース・コード・カプラーを外して、垂れないように養生する。', warn: '残圧が抜けてから外す。', checks: ['残圧を抜いた', '外した口を養生した'], kind: 'water' },
  { title: 'クランプを外す', desc: 'クランプ（ボルト）を対角に少しずつ緩めて外す。', warn: '安全ブロックを入れてから手を入れる。', checks: ['安全ブロックを入れた', 'クランプ4か所を外した'], kind: 'mold' },
  { title: '古い金型を下ろす', desc: 'まっすぐ引き出して、決められた置き場へ下ろす。', warn: '下ろす時は足元と周りを確認する。', checks: ['置き場を確認した'], kind: 'crane' },
  { title: '金型条件を呼び出す', desc: '次の金型の条件を呼び出して、番号と内容を確認する。', warn: '', checks: ['条件番号を確認'], kind: 'mold' },
  { title: '型厚調整をする', desc: '型厚を合わせ、型締めの位置を確認する。', warn: '型を閉じる前に、必ず手を出す。', checks: ['型厚を合わせた'], kind: 'mold' },
  { title: '次の金型を取り付ける', desc: '吊り込んで位置を決め、ボルトで仮止めする。', warn: '吊り込み中は金型の下に入らない。', checks: ['位置決めをした'], kind: 'mold' },
  { title: 'クランプで固定する', desc: 'クランプ4か所を対角に、均等な力で締め付ける。', warn: '指定トルクで締める。締め忘れがないか声出し確認。', checks: ['4か所とも締めた'], kind: 'mold' },
  { title: 'クレーンを外す', desc: '吊り具を外し、玉掛けを片付ける。', warn: '外す前に、金型が固定されているか確認する。', checks: ['クランプを確認してから外した'], kind: 'crane' },
  { title: '型締調整をする（先にやる場合もある）', desc: '低速で型開閉して、ガタつき・異音がないか見る。', warn: '動かす前に安全カバーを閉める。', checks: ['低速で型開閉した'], kind: 'mold' },
  { title: '冷却水、電気、油圧、空気を接続する', desc: 'IN / OUT を間違えずに接続する。', warn: '水漏れは電気の上に落ちる前に止める。', checks: ['IN / OUTを確認', '漏れなし'], kind: 'water' },
  { title: '金型温度を上げる', desc: '設定温度まで上げて、安定するのを待つ。', warn: '高温の金型に素手で触らない。', checks: ['設定温度になった'], kind: 'water' },
  { title: '型開閉、エジェクタ、水漏れ、冷却の流れを確認する', desc: '型開閉・エジェクタ・水漏れ・冷却の流れを1つずつ確認する。', warn: '可動部に手を出さない。', checks: ['型開閉OK', 'エジェクタOK', '水漏れなし'], kind: 'check' },
  { title: '次の原料を入れ、乾燥状態を確認する', desc: 'ホッパーに材料を入れ、乾燥状態と残量を見る。', warn: '', checks: ['材料を入れた', '乾燥状態OK'], kind: 'prep' },
  { title: '試し成形をする', desc: '条件を出して数ショット成形する。', warn: '安全カバーを閉めてから動かす。', checks: ['試し成形をした'], kind: 'check' },
  { title: '初品を確認する', desc: '外観・寸法・バリ・ヒケを確認する。', warn: '異常があれば止めて報告する。', checks: ['外観OK', '寸法OK'], kind: 'check' },
  { title: '生産開始', desc: '初品OKを確認してから、本生産に入る。', warn: '', checks: ['初品OKを確認した'], kind: 'check' }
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
  <rect x="92" y="440" width="12" height="52" rx="4" fill="#f59e0b"/>
  <rect x="128" y="440" width="12" height="52" rx="4" fill="#f59e0b"/>
  <rect x="164" y="440" width="12" height="52" rx="4" fill="#f59e0b"/>
  <rect x="200" y="440" width="12" height="52" rx="4" fill="#f59e0b"/>
  <rect x="240" y="444" width="34" height="42" rx="6" fill="#334155"/>
  <!-- ホッパー -->
  <polygon points="108,298 200,298 184,424 126,424" fill="#94a3b8" stroke="#64748b" stroke-width="3"/>
  <polygon points="124,318 186,318 176,372 134,372" fill="#fbbf24" opacity=".85"/>
  <!-- 操作盤 -->
  <rect x="930" y="240" width="210" height="318" rx="16" fill="#eef2f7" stroke="#cbd5e1" stroke-width="4"/>
  <rect x="950" y="262" width="170" height="92" rx="8" fill="#0b1220"/>
  <circle cx="972" cy="392" r="13" fill="#22c55e"/>
  <circle cx="1012" cy="392" r="13" fill="#ef4444"/>
  <rect x="1036" y="382" width="84" height="20" rx="10" fill="#cbd5e1"/>
  <rect x="950" y="424" width="170" height="12" rx="6" fill="#d8e0ea"/>`;
}

function sampleIllustration(n, info) {
  const step = info || { title: '', kind: 'prep' };
  let over = '';
  const kind = step.kind;

  if (kind === 'prep') {
    over = `
    ${svgCircle(154, 360, 74, 96)}
    ${svgArrow(150, 214, 150, 290)}
    ${svgTag(884, 74, '材料・準備')}`;
  } else if (kind === 'stop') {
    over = `
    ${svgCircle(258, 464, 82, 62)}
    ${svgArrow(330, 552, 150, 552)}
    <ellipse cx="250" cy="505" rx="42" ry="12" fill="#fbbf24" stroke="#b45309" stroke-width="3"/>
    <path d="M232 512 q-4 26 8 34" stroke="#f59e0b" stroke-width="9" fill="none" stroke-linecap="round"/>
    ${svgTag(884, 74, '生産停止・パージ')}`;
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
    ${svgTag(884, 74, '冷却水・配管')}`;
  } else if (kind === 'crane') {
    over = `
    <rect x="440" y="0" width="62" height="30" rx="8" fill="#64748b"/>
    <rect x="494" y="18" width="14" height="214" fill="#94a3b8"/>
    <path d="M501 232 v26 q0 26 22 26 q22 0 22 -24" stroke="#475569" stroke-width="13" fill="none" stroke-linecap="round"/>
    <line x1="501" y1="256" x2="392" y2="302" stroke="#f59e0b" stroke-width="9"/>
    <line x1="501" y1="256" x2="608" y2="302" stroke="#f59e0b" stroke-width="9"/>
    ${svgCircle(462, 400, 180, 140)}
    ${svgArrow(430, 600, 252, 668)}
    ${svgTag(884, 74, 'クレーンで吊る・下ろす')}`;
  } else if (kind === 'mold') {
    over = `
    <rect x="350" y="300" width="170" height="200" rx="8" fill="#bfdbfe" stroke="#2563eb" stroke-width="5"/>
    <rect x="528" y="300" width="142" height="200" rx="8" fill="#bfdbfe" stroke="#2563eb" stroke-width="5"/>
    <rect x="336" y="286" width="34" height="28" rx="4" fill="#f97316"/>
    <rect x="500" y="286" width="34" height="28" rx="4" fill="#f97316"/>
    <rect x="336" y="486" width="34" height="28" rx="4" fill="#f97316"/>
    <rect x="500" y="486" width="34" height="28" rx="4" fill="#f97316"/>
    ${svgArrow(180, 400, 330, 400)}
    ${svgCircle(430, 400, 116, 132)}
    ${svgTag(884, 74, '金型・クランプ')}`;
  } else {
    over = `
    <text x="1035" y="330" text-anchor="middle" font-size="52" font-weight="700" fill="#4ade80">0</text>
    <path d="M1064 352 l14 16 l26 -34" stroke="#22c55e" stroke-width="9" fill="none" stroke-linecap="round" stroke-linejoin="round"/>
    <rect x="486" y="580" width="74" height="48" rx="9" fill="#93c5fd" stroke="#2563eb" stroke-width="4"/>
    <line x1="512" y1="512" x2="512" y2="566" stroke="#93c5fd" stroke-width="8" stroke-dasharray="12 10"/>
    <rect x="446" y="646" width="204" height="24" rx="8" fill="#94a3b8"/>
    ${svgCircle(524, 604, 72, 44)}
    ${svgTag(884, 74, '動作確認・試し成形')}`;
  }

  const title = step.title || '';
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="800" viewBox="0 0 1280 800" font-family="'Noto Sans JP','Hiragino Kaku Gothic ProN','Yu Gothic',sans-serif">
  ${svgBase()}
  ${over}
  <circle cx="96" cy="96" r="58" fill="#0f172a"/>
  <text x="96" y="118" text-anchor="middle" font-size="62" font-weight="700" fill="#ffffff">${n}</text>
  <rect x="0" y="716" width="1280" height="84" fill="#0f172a"/>
  <text x="34" y="768" font-size="30" font-weight="700" fill="#ffffff">${n}. ${esc(title)}</text>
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
  '① 元電源を切り、ロックアウトする（「切った？」を声出し）\n' +
  '② 油圧・エアの残圧を抜く\n' +
  '③ ヘルメット・保護メガネ・保護手袋・安全靴を着ける\n' +
  '④ クレーン操作の前に、吊り具・ワイヤー・フックの外れ止めを点検する';

const SAMPLE_TARGET = '一般向けの見本です（会社・機械・製品の固有情報は入っていません）。「コピーして編集」で自分の現場用に変えられます。';

function mkStep(title, desc, warn, checks, kind) {
  return { title, desc, warn: warn || '', checks: checks || [], kind: kind || 'check' };
}

function variantSteps(kind) {
  const out = [];
  BASE_STEPS.forEach((st, i) => {
    const copy = Object.assign({}, st, { checks: (st.checks || []).slice() });
    out.push(copy);
    const n = i + 1;

    if (kind === 'core') {
      if (n === 8) out.push(mkStep(
        '中子（スライドコア）の油圧・エア配管、リミットスイッチ・信号線を外す',
        '残圧を抜いてから配管を外す。信号線は番号を控えて養生する。',
        '中子が動かないよう、電源OFFと残圧抜きを確認する。',
        ['残圧を抜いた', '信号線を養生した'], 'water'));
      if (n === 17) out.push(mkStep(
        '中子の油圧・エア配管と信号線を接続する',
        '配管と信号線を、控えた番号どおりに接続する。',
        '接続違いは中子の誤動作につながる。番号を声出し確認。',
        ['配管を接続', '信号線を接続'], 'water'));
      if (n === 18) out.push(mkStep(
        '中子の原点とインターロックの動作を確認する',
        '中子の原点位置と、型開閉・安全ドアとのインターロックを確認する。',
        'インターロックを外したまま運転しない。',
        ['中子の原点OK', 'インターロックOK'], 'check'));
    }

    if (kind === 'valve') {
      if (n === 8) out.push(mkStep(
        'バルブゲートのエア・油圧ホースと配線を外す',
        '残圧を抜いてから、ホースと配線を番号を控えて外す。',
        '残圧が抜けるまでホースを外さない。',
        ['残圧を抜いた', '配線を養生した'], 'water'));
      if (n === 17) out.push(mkStep(
        'バルブゲートのエア・油圧ホースと配線を接続する',
        'ホースと配線を、控えた番号どおりに接続する。',
        '接続違いはピン動作の不具合につながる。',
        ['配管・配線を接続'], 'water'));
      if (n === 18) out.push(mkStep(
        'バルブゲートのピン開閉動作を確認する',
        'ピンの開閉タイミングと動きを、低速で確認する。',
        'ピン開閉中はゲート部に手を入れない。',
        ['ピン開閉OK'], 'check'));
      if (n === 22) out.push(mkStep(
        'ゲート部の樹脂漏れ・糸引きを確認する',
        'ゲート部の漏れ、糸引き、色ムラを初品で確認する。',
        '漏れや糸引きが続くときは、条件を見直して報告する。',
        ['漏れなし', '糸引きなし'], 'check'));
    }

    if (kind === 'hot') {
      if (n === 8) out.push(mkStep(
        'ホットランナーのヒーター・熱電対（TC）配線を外す',
        '温調コントローラーの電源を切り、TC番号を控えて配線を外す。',
        '熱いので冷えてから触る。TCは番号を間違えない。',
        ['温調の電源OFF', 'TC番号を控えた'], 'mold'));
      if (n === 17) out.push(mkStep(
        'ホットランナーの温調コントローラー・ヒーター・TC配線を接続する',
        '配線を控えた番号どおりに接続し、表示を確認する。',
        'TCの番号違いは温度制御の異常につながる。',
        ['配線を接続', 'TC番号OK'], 'mold'));
      if (n === 18) out.push(mkStep(
        'ホットランナーを昇温し、温度が安定するのを待つ',
        '設定温度まで上げ、各ゾーンの温度が安定するのを待つ。',
        '昇温中はマニホールドやノズルに触らない。',
        ['設定温度に到達', '温度が安定'], 'check'));
      if (n === 20) out.push(mkStep(
        'ノズル・マニホールドの樹脂漏れを確認し、パージする',
        '漏れがないか確認し、必要ならパージして樹脂を入れ替える。',
        '高温の樹脂が飛ぶことがある。保護具を着ける。',
        ['漏れなし', 'パージした'], 'stop'));
      if (n === 22) out.push(mkStep(
        'ゲート部の樹脂状態を確認する',
        'ゲート部の糸引き・漏れ・色ムラを初品で確認する。',
        '', ['ゲート部OK'], 'check'));
    }
  });
  return out;
}

const TEMPLATES = [
  { key: 'basic', title: '📖 基本の型替え手順（標準・23ステップ）', safety: BASE_SAFETY, steps: BASE_STEPS },
  { key: 'core', title: '🔩 中子（スライドコア）有りバージョン', safety: BASE_SAFETY + '\n⑤ 中子（スライドコア）のインターロックを確認する', steps: variantSteps('core') },
  { key: 'valve', title: '🎯 バルブゲート仕様バージョン', safety: BASE_SAFETY + '\n⑤ バルブゲートのエア・油圧の残圧を抜く', steps: variantSteps('valve') },
  { key: 'hot', title: '🔥 ホットランナー仕様バージョン', safety: BASE_SAFETY + '\n⑤ ホットランナーの電源を切り、温度が下がるのを待つ', steps: variantSteps('hot') }
];

function seedTemplates() {
  return TEMPLATES.map((t) => normalizeManual({
    title: t.title,
    target: SAMPLE_TARGET,
    safety: t.safety,
    sample: true,
    steps: t.steps.map((st) => ({
      title: st.title,
      desc: st.desc,
      warn: st.warn,
      kind: st.kind,
      checks: (st.checks || []).map((label) => ({ label }))
    }))
  }));
}

async function attachSampleImages() {
  const targets = state.manuals.filter((m) => m.sample && !m.imagesSeeded);
  if (!targets.length) return;
  for (const m of targets) {
    for (let i = 0; i < m.steps.length; i++) {
      const s = m.steps[i];
      if (s.photo) continue;
      try {
        const made = await svgToImage(sampleIllustration(i + 1, { title: s.title, kind: s.kind || 'mold' }), 1024, 640);
        if (!made.full) continue;
        const rec = { id: uid('ph_'), full: made.full, thumb: made.thumb || made.full, orig: null, origThumb: null, w: made.w, h: made.h, ts: Date.now() };
        await photoPut(rec);
        s.photo = { id: rec.id, w: made.w, h: made.h };
        if (state.screen === 'home') renderHome();
      } catch (e) {
        console.warn('見本イラストを作れませんでした', e);
      }
    }
    m.imagesSeeded = true;
  }
  saveNow();
  if (state.screen === 'home') renderHome();
  if (state.screen === 'editor' && targets.some((t) => t.id === state.editingId)) renderSteps();
}

/* =========================================================================
   イベント
   ========================================================================= */
function bindEvents() {
  // トップバー
  $('#btnBack').addEventListener('click', () => {
    if (state.screen === 'editor') { saveNow(); goHome(); }
    else goHome();
  });
  $('#btnMenu').addEventListener('click', openMenu);
  $('#sheetClose').addEventListener('click', () => { $('#sheetModal').hidden = true; });
  $('#sheetModal').addEventListener('click', (e) => { if (e.target.id === 'sheetModal') $('#sheetModal').hidden = true; });

  // 確認ダイアログ
  $('#cfOk').addEventListener('click', () => closeConfirm(true));
  $('#cfCancel').addEventListener('click', () => closeConfirm(false));
  $('#confirmModal').addEventListener('click', (e) => { if (e.target.id === 'confirmModal') closeConfirm(false); });

  // ホーム
  $('#btnNew').addEventListener('click', () => {
    const m = normalizeManual({ title: '', steps: [normalizeStep({})] });
    state.manuals.push(m);
    saveNow();
    openEditor(m.id);
    state.search = '';
    $('#searchInput').value = '';
    setTimeout(() => { $('#mTitle') && $('#mTitle').focus(); }, 60);
  });
  $('#manualList').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-act]');
    if (!btn) return;
    const card = btn.closest('.card');
    if (!card) return;
    const id = card.dataset.id;
    const act = btn.dataset.act;
    const sample = (manualById(id) || {}).sample;
    if (act === 'guide') openGuide(id);
    else if (act === 'edit') openEditor(id);
    else if (act === 'copy') duplicateManual(id, !!sample);
    else if (act === 'del') deleteManual(id);
  });

  const onSearch = () => {
    state.search = $('#searchInput').value;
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
  ['mTitle', 'mTarget', 'mSafety'].forEach((id) => {
    $('#' + id).addEventListener('input', () => {
      const m = editManual();
      if (!m) return;
      if (id === 'mTitle') { m.title = $('#mTitle').value; $('#topSub').textContent = m.title; }
      if (id === 'mTarget') m.target = $('#mTarget').value;
      if (id === 'mSafety') m.safety = $('#mSafety').value;
      autoGrow($('#' + id));
      touch(m);
      scheduleSave();
    });
  });
  $('#stepList').addEventListener('input', stepInputHandler);
  $('#stepList').addEventListener('click', stepClickHandler);
  $('#btnAddStep').addEventListener('click', () => {
    const m = editManual();
    if (!m) return;
    const s = normalizeStep({});
    m.steps.push(s);
    touch(m);
    saveNow();
    renderSteps();
    const card = $(`.step-card[data-step="${s.id}"]`);
    if (card) {
      card.scrollIntoView({ block: 'center', behavior: 'smooth' });
      const inp = card.querySelector('[data-f="title"]');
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
    const txt = $('#bulkText').value.trim();
    if (!txt) return toast('メモを書いてから押してね');
    const n = bulkCreateSteps(txt);
    $('#bulkModal').hidden = true;
    if (n) toast(`${n}ステップ作りました（⚠️安全メモも自動でわけました）`);
    else toast('ステップを作れませんでした');
  });

  // 写真
  $('#inpCamera').addEventListener('change', (e) => onPhotoPicked(e.target));
  $('#inpAlbum').addEventListener('change', (e) => onPhotoPicked(e.target));

  // 印をつける
  $('#annClose').addEventListener('click', () => { $('#annModal').hidden = true; });
  $('#annSave').addEventListener('click', saveAnnotated);
  $$('#annModal .tool').forEach((b) => b.addEventListener('click', () => setAnnTool(b.dataset.tool)));
  $$('#annModal .swatch').forEach((b) => b.addEventListener('click', () => setAnnColor(b.dataset.color)));
  $('#annUndo').addEventListener('click', () => { ann.strokes.pop(); redrawAnn(); });
  $('#annClear').addEventListener('click', () => { ann.strokes = []; ann.cur = null; redrawAnn(); });

  const stage = $('.ann-stage');
  stage.addEventListener('pointerdown', annDown);
  stage.addEventListener('pointermove', annMove);
  stage.addEventListener('pointerup', annUp);
  stage.addEventListener('pointercancel', annUp);
  stage.addEventListener('pointerleave', (e) => { if (ann.drag) annUp(e); });
  stage.addEventListener('contextmenu', (e) => e.preventDefault());

  // ガイド
  $('.seg').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-mode]');
    if (!b) return;
    state.guideMode = b.dataset.mode;
    if (state.guideMode === 'step' && state.guideIndex >= (manualById(state.guideId) || { steps: [] }).steps.length) {
      state.guideIndex = 0;
    }
    renderGuide();
    window.scrollTo(0, 0);
  });
  $('#guideNav').addEventListener('click', (e) => {
    const id = e.target.id;
    const m = manualById(state.guideId);
    if (!id || !m) return;
    if (id === 'gPrev') { state.guideIndex = Math.max(0, state.guideIndex - 1); renderGuide(); window.scrollTo({ top: 0, behavior: 'smooth' }); }
    if (id === 'gNext') guideNext();
    if (id === 'gToList') { state.guideMode = 'list'; renderGuide(); }
    if (id === 'gEditFromDone') openEditor(state.guideId);
    if (id === 'gRestart') { state.guideIndex = 0; renderGuide(); }
    if (id === 'gResetChecks') {
      m.progress = {};
      saveNow();
      state.guideIndex = 0;
      renderGuide();
      toast('チェックをリセットしました');
    }
  });
  $('#guideBody').addEventListener('click', (e) => {
    const z = e.target.closest('[data-zoom]');
    if (z) return openZoom(z.dataset.zoom);
    const jump = e.target.closest('[data-jump]');
    if (jump) {
      state.guideMode = 'step';
      state.guideIndex = +jump.dataset.jump;
      renderGuide();
      window.scrollTo(0, 0);
      return;
    }
    if (e.target.id === 'gRestart') { state.guideIndex = 0; renderGuide(); }
    if (e.target.id === 'gResetChecks') {
      const m = manualById(state.guideId);
      if (m) { m.progress = {}; saveNow(); state.guideIndex = 0; renderGuide(); toast('チェックをリセットしました'); }
    }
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
  });

  // 拡大表示
  $('#zoomClose').addEventListener('click', () => { $('#zoomModal').hidden = true; });
  $('#zoomModal').addEventListener('click', (e) => { if (e.target.id === 'zoomModal') $('#zoomModal').hidden = true; });

  // 使い方
  $('#helpClose').addEventListener('click', () => { $('#helpModal').hidden = true; });
  $('#helpModal').addEventListener('click', (e) => { if (e.target.id === 'helpModal') $('#helpModal').hidden = true; });

  // 読み込み
  $('#inpImport').addEventListener('change', (e) => {
    const f = e.target.files && e.target.files[0];
    e.target.value = '';
    if (f) importFromFile(f);
  });

  // 自動保存の保険
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && state.screen === 'editor') saveNow();
  });
  window.addEventListener('pagehide', () => { if (state.screen === 'editor') saveNow(); });

  // Escでモーダルを閉じる
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    ['#annModal', '#zoomModal', '#helpModal', '#bulkModal'].forEach((sel) => { $(sel).hidden = true; });
    $('#sheetModal').hidden = true;
    if (!$('#confirmModal').hidden) closeConfirm(false);
  });
}

/* =========================================================================
   起動
   ========================================================================= */
function registerSW() {
  if (!('serviceWorker' in navigator)) return;
  navigator.serviceWorker.register('./sw.js').catch((e) => console.warn('SW登録なし', e));
}

function init() {
  const had = loadState();
  if (!had) {
    state.manuals = seedTemplates();
    saveNow();
  }
  bindEvents();
  showScreen('home');
  renderHome();
  registerSW();
  if (navigator.storage && navigator.storage.persist) {
    navigator.storage.persist().catch(() => {});
  }
  // 見本のイラストを用意（初回だけ）
  setTimeout(() => { attachSampleImages(); }, 120);
  window.__katagae = { state, formatMemo, splitMemoItems, hasSafetyWord, bulkCreateSteps, sampleIllustration };
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
else init();
