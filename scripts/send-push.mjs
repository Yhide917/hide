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
  const p1 = qs.filter((q) => q.pattern !== 2);
  const p2 = qs.filter((q) => q.pattern === 2);
  if (p1.length >= 4 && p2.length >= 1) {
    const pick = (arr, k, seed) => {
      const used = {}, out = [];
      let x = seed;
      while (out.length < Math.min(k, arr.length)) {
        x = (x * 1103515245 + 12345) % 2147483648;
        const i = x % arr.length;
        if (!used[i]) { used[i] = 1; out.push(arr[i].id); }
      }
      return out;
    };
    const ids = pick(p1, 4, s).concat(pick(p2, 1, (s + 987654321) % 2147483647));
    const r = s % ids.length;
    return ids.slice(r).concat(ids.slice(0, r));
  }
  const used = {}, out = [];
  while (out.length < Math.min(5, n)) {
    s = (s * 1103515245 + 12345) % 2147483648;
    const i = s % n;
    if (!used[i]) { used[i] = 1; out.push(qs[i].id); }
  }
  return out;
}

/* ---- クレーン試験の「今日の5問」: 4科目から1問ずつ＋日替わりでもう1問 ---- */
function mulberry32(a) {
  return function () {
    a |= 0; a = a + 0x6D2B79F5 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}
function seededShuffle(arr, seed) {
  const r = mulberry32(seed), a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    const t = a[i]; a[i] = a[j]; a[j] = t;
  }
  return a;
}
function examTodayIds(qs, p) {
  const subjects = ["クレーンの知識", "原動機及び電気", "クレーンに関する力学", "関係法令"];
  let seed = (p.y * 10000 + p.m * 100 + p.d) % 2147483647;
  if (!seed) seed = 7;
  const pools = subjects.map((s, si) => seededShuffle(qs.filter((q) => q.subject === s), seed + (si + 1) * 1009));
  const out = [];
  pools.forEach((pool) => { if (pool[0]) out.push(pool[0].id); });
  const extra = pools[seed % subjects.length];
  if (extra && extra[1]) out.push(extra[1].id);
  return out;
}

function plain(s) {
  return String(s || "")
    .replace(/<rt>[^<]*<\/rt>/g, "")
    .replace(/<[^>]+>/g, "")
    .replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"').replace(/\s+/g, " ").trim();
}

// 成形コース（通常120問）とクレーン試験コース（136問）を分けて読み込む
const allQuiz = JSON.parse(fs.readFileSync(new URL("../quiz.json", import.meta.url), "utf8"));
const molding = allQuiz.filter((q) => q.course !== "exam");
const exam = allQuiz.filter((q) => q.course === "exam");
const moldingById = {};
const examById = {};
molding.forEach((q) => { moldingById[q.id] = q; });
exam.forEach((q) => { examById[q.id] = q; });

const now = Date.now();
const p = jstParts(now);
const day = dayKey(p);
const hour = p.h;
const moldingIds = todayIds(molding, p);
const examIds = examTodayIds(exam, p);

/* 「両方」コース: その日の5問を成形＋クレーンの混合にする（日替わりシードでランダム） */
function bothList(p) {
  let seed = (p.y * 10000 + p.m * 100 + p.d) % 2147483647;
  if (!seed) seed = 7;
  const r = mulberry32(seed ^ 0x5f356495);
  const k = 1 + Math.floor(r() * 4); /* 成形1〜4問・クレーンは残り（どちらも必ず入る） */
  const list = moldingIds.slice(0, k).map((id) => ({ kind: "molding", id }))
    .concat(examIds.slice(0, 5 - k).map((id) => ({ kind: "exam", id })));
  return seededShuffle(list, seed + 77).slice(0, 5);
}
const bothIdsList = bothList(p);
console.log("today both:", bothIdsList.map((x) => x.kind + "-" + x.id).join(","));

/* 購読者のコース: 新しい記録は c、古いGASは label(lb) の先頭 M|/E|/B| で判定。未設定は成形。 */
function courseOf(s) {
  const c = String(s.c || s.course || "").toLowerCase();
  if (c === "exam" || c === "molding" || c === "both") return c;
  const lb = String(s.lb || "");
  if (lb.startsWith("E|")) return "exam";
  if (lb.startsWith("B|")) return "both";
  return "molding";
}

function pickFor(course, n) {
  if (course === "exam") {
    const qid = examIds[n % examIds.length];
    return { q: examById[qid], kind: "exam" };
  }
  if (course === "both") {
    /* 成形・クレーンが日替わりでランダムに混ざる（合計5問） */
    const item = bothIdsList[n % bothIdsList.length];
    const map = item.kind === "exam" ? examById : moldingById;
    return { q: map[item.id], kind: item.kind };
  }
  const qid = moldingIds[n % moldingIds.length];
  return { q: moldingById[qid], kind: "molding" };
}

const list = await api({ action: "list", token: TOKEN });
if (!list || !list.ok) {
  console.error("list failed:", JSON.stringify(list).slice(0, 300));
  process.exit(1);
}
const subs = list.subs || [];
console.log("subs:", subs.length, "day:", day, "hour(JST):", hour);
console.log("today molding:", moldingIds.join(","));
console.log("today exam:", examIds.join(","));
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

  const course = courseOf(s);
  const picked = pickFor(course, n);
  const q = picked.q;
  if (!q) { skipped++; continue; }
  const text = plain(q.q);
  const body = (text.length > 90 ? text.slice(0, 90) + "…" : text) + "\n▶ タップして答え合わせ";
  const title = picked.kind === "exam"
    ? "📜 クレーン試験・今日の5問（" + (n + 1) + "/5）"
    : "🧠 今日の成形クイズ（" + (n + 1) + "/5）";
  const payload = JSON.stringify({
    title: title,
    body: body,
    url: APP_URL + "?p=" + encodeURIComponent(q.id),
    qid: q.id,
    kind: picked.kind,
    tag: (picked.kind === "exam" ? "crane-quiz-" : "molding-quiz-") + q.id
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
