/**
 * 成形知識クイズ PWA — 期限が来た購読者へ Web Push を送る
 * GitHub Actions から15分おきに実行する。
 *
 * 環境変数（GitHub Secrets）:
 *   PUSH_API_URL    GAS の Web アプリ URL
 *   PUSH_API_TOKEN  GAS 側の合言葉
 *   VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY
 * 任意:
 *   VAPID_SUBJECT   mailto: か URL（既定は公開ページの URL）
 *   APP_URL         通知タップで開く URL
 */
import fs from "node:fs";
import webpush from "web-push";

const CFG = JSON.parse(fs.readFileSync(new URL("../push-config.json", import.meta.url), "utf8"));
const API = process.env.PUSH_API_URL || CFG.apiUrl;
const TOKEN = process.env.PUSH_API_TOKEN;
const VAPID_PUBLIC = process.env.VAPID_PUBLIC_KEY || CFG.vapidPublicKey;
const VAPID_PRIVATE = process.env.VAPID_PRIVATE_KEY;
const SUBJECT = process.env.VAPID_SUBJECT || CFG.appUrl;
const APP_URL = process.env.APP_URL || CFG.appUrl;
const MAX_PER_DAY = 5;

if (!API || !TOKEN || !VAPID_PUBLIC || !VAPID_PRIVATE) {
  console.error("missing config: push-config.json か PUSH_API_TOKEN / VAPID_PRIVATE_KEY");
  process.exit(1);
}
webpush.setVapidDetails(SUBJECT, VAPID_PUBLIC, VAPID_PRIVATE);

async function api(body) {
  const res = await fetch(API, {
    method: "POST",
    headers: { "Content-Type": "text/plain;charset=utf-8" },
    body: JSON.stringify(body),
    redirect: "follow"
  });
  const text = await res.text();
  try {
    return JSON.parse(text);
  } catch (e) {
    throw new Error("API non-JSON (" + res.status + "): " + text.slice(0, 200));
  }
}

/* ---- 日本時間 ---- */
function jstParts(now) {
  const p = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Tokyo", year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", hourCycle: "h23"
  }).formatToParts(new Date(now));
  const g = (t) => p.find((x) => x.type === t).value;
  return { y: +g("year"), m: +g("month"), d: +g("day"), h: +g("hour") };
}
function dayKey(p) { return p.y + "-" + String(p.m).padStart(2, "0") + "-" + String(p.d).padStart(2, "0"); }

function inWindow(hour, sh, eh) {
  sh = Number(sh); eh = Number(eh);
  if (sh === eh) return true;
  if (sh < eh) return hour >= sh && hour < eh;
  return hour >= sh || hour < eh;
}
function spanHours(sh, eh) {
  const d = (Number(eh) - Number(sh) + 24) % 24;
  return d === 0 ? 24 : d;
}

/* ---- その日の5問（アプリと同じ計算） ---- */
function todayIds(qs, p) {
  const n = qs.length;
  let s = (p.y * 10000 + p.m * 100 + p.d) % 2147483647;
  if (!s) s = 7;
  const used = {}, out = [];
  while (out.length < Math.min(5, n)) {
    s = (s * 1103515245 + 12345) % 2147483648;
    const i = s % n;
    if (!used[i]) { used[i] = 1; out.push(qs[i].id); }
  }
  return out;
}

function plain(s) {
  return String(s || "")
    .replace(/<rt>[^<]*<\/rt>/g, "")
    .replace(/<[^>]+>/g, "")
    .replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"').replace(/\s+/g, " ").trim();
}

// 通知は通常コース（成形＋工場クレーン）だけ。試験向けコースは混ぜない
const quiz = JSON.parse(fs.readFileSync(new URL("../quiz.json", import.meta.url), "utf8"))
  .filter((q) => q.course !== "exam");
const byId = {};
quiz.forEach((q) => { byId[q.id] = q; });

const now = Date.now();
const p = jstParts(now);
const day = dayKey(p);
const hour = p.h;
const ids = todayIds(quiz, p);

const list = await api({ action: "list", token: TOKEN });
if (!list || !list.ok) {
  console.error("list failed:", JSON.stringify(list).slice(0, 300));
  process.exit(1);
}
const subs = list.subs || [];
console.log("subs:", subs.length, "day:", day, "hour(JST):", hour, "today:", ids.join(","));
if (!subs.length) process.exit(0);

const updates = [];
const deletes = [];
let sent = 0, skipped = 0, failed = 0;

for (const s of subs) {
  let n = Number(s.n) || 0;
  let last = Number(s.last) || 0;
  let sday = s.day || "";
  if (sday !== day) { sday = day; n = 0; last = 0; updates.push({ id: s.id, day: sday, n: n, last: last }); }
  if (n >= MAX_PER_DAY) { skipped++; continue; }
  if (!inWindow(hour, s.sh, s.eh)) { skipped++; continue; }
  let iv = Number(s.i) || 0;
  if (!iv) iv = Math.max(20, Math.round(spanHours(s.sh, s.eh) * 60 / MAX_PER_DAY));
  if (last && now - last < iv * 60000) { skipped++; continue; }

  const qid = ids[n % ids.length];
  const q = byId[qid];
  if (!q) { skipped++; continue; }
  const text = plain(q.q);
  const body = (text.length > 90 ? text.slice(0, 90) + "…" : text) + "\n▶ タップして答え合わせ";
  const payload = JSON.stringify({
    title: "🧠 今日の成形クイズ（" + (n + 1) + "/5）",
    body: body,
    url: APP_URL + "?p=" + encodeURIComponent(qid),
    tag: "molding-quiz-" + qid
  });

  try {
    await webpush.sendNotification(
      { endpoint: s.e, keys: { p256dh: s.k.p256dh, auth: s.k.auth } },
      payload,
      { TTL: 1800, urgency: "normal" }
    );
    sent++;
    n += 1;
    last = now;
    updates.push({ id: s.id, day: day, n: n, last: last });
  } catch (err) {
    const code = err && err.statusCode;
    if (code === 404 || code === 410) {
      deletes.push(s.id);
      console.log("gone:", s.id, code);
    } else {
      failed++;
      console.log("send failed:", s.id, code || "", (err && err.body ? String(err.body).slice(0, 120) : err.message));
    }
  }
}

if (updates.length) {
  const r = await api({ action: "update", token: TOKEN, items: updates });
  console.log("updated:", r && r.updated);
}
if (deletes.length) {
  const r = await api({ action: "delete", token: TOKEN, ids: deletes });
  console.log("deleted:", r && r.deleted);
}
console.log("sent:", sent, "skipped:", skipped, "failed:", failed);
