// Aluma server on Cloudflare Workers (spec 01/16, prototype stage).
//  - /v1beta/...  Gemini proxy: the GEMINI_API_KEY secret stays here, never in the site.
//  - /db/...      small per-user store in D1 (conversations, memories) for real Google accounts.
// Who may call:
//  - signed-in Google users: the Google access token is checked with Google and must belong to
//    Aluma's OAuth client (azp) – then they get their own daily limit and their own storage;
//  - demo visitors (no Google sign-in): Gemini only, with a small per-IP daily limit, no storage.
// Only requests from the Aluma site are accepted (CORS + Origin check).

import { EVAL_KEYS } from './eval-keys.js';                 // the eval questions' word keys (tools/eval-keys.mjs) – autoReview
import { publicFiles, adminFiles } from './app-files.js';     // the app versions (settings → עדכונים)

const ALLOWED_ORIGINS = ['https://coolschooliltamar-bit.github.io', 'http://localhost:8765'];
const GOOGLE_CLIENT_ID = '1054746371715-vpsff7knc52n61rmhgrgotf0ag3t90u2.apps.googleusercontent.com';
const LIMITS = { user: 400, demoIp: 600, total: 8000 };     // Gemini calls per day (a whole school shares one IP behind NAT, so the demo limit per IP is high)
const DOC_COLLECTIONS = ['convs', 'memories', 'settings', 'game'];
const VIDEO_COST = 10;                                        // a video summary uses this many of the daily Gemini calls
const MAX_DOC = 300_000;                                      // bytes per stored document

const tokenCache = new Map();                                 // access token -> { sub, exp }
// shared router learning
const ROUTER_K = 3;                                           // different voters before a word is shared
const ROUTER_DAILY = 80;                                      // votes per voter per day
const ROUTER_TOPICS = new Set(['grades', 'average', 'assignments', 'attendance', 'announcements', 'schedule', 'progress', 'teachers']);
const ROUTER_BLOCK = new Set(('לא אל למה איך כדי אם צריך עצוב לחוץ מפחד הוגן לשפר טיפים זה אומר דורש לעשות לדחות עזרה כועס קשה ' +
  'חולה מחלה בריאות דיכאון חרדה תרופה טיפול פסיכולוג אבא אמא הורים גירושים כסף משכורת חוב כתובת טלפון רחוב דת מוות אלימות מכות סמים אלכוהול סקס הריון משטרה עונש').split(' '));
const routerBlocked = k => { const w = k.replace(/^~/, ''); return ROUTER_BLOCK.has(w) || [...ROUTER_BLOCK].some(b => b.length >= 3 && w === b.replace(/[םןץףך]/g, c => ({ 'ם': 'מ', 'ן': 'נ', 'ץ': 'צ', 'ף': 'פ', 'ך': 'כ' }[c])).replace(/(?!^)[וי]/g, '')); };
let vocabCache = null;
const MAX_CARD = 1000;
const METRIC_EVENTS = new Set(['visit', 'question_fast', 'question_ai', 'lesson_done', 'path_created', 'tool_used', 'reminders_opened']);                                        // cards 1–1000
const handleOf = async (env, course, sub) => (await hmac(env, `member|${course}|${sub}`)).slice(0, 16);
async function hmac(env, text) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(env.GEMINI_API_KEY || 'aluma'), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode('router|' + text)));
  return [...sig.slice(0, 16)].map(b => b.toString(16).padStart(2, '0')).join('');
}

export default {
  async fetch(req, env) {
    const origin = req.headers.get('Origin') || '';
    const allow = ALLOWED_ORIGINS.includes(origin) ? origin : ALLOWED_ORIGINS[0];
    const cors = { 'Access-Control-Allow-Origin': allow, 'Access-Control-Allow-Methods': 'GET, POST, PUT, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Aluma-Admin', 'Access-Control-Max-Age': '86400', Vary: 'Origin' };
    const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
    if (req.method === 'OPTIONS') return new Response(null, { headers: cors });
    const url = new URL(req.url);
    if (url.pathname === '/health') return json({ ok: true, gemini: !!env.GEMINI_API_KEY, db: !!env.DB, stay: !!env.GOOGLE_CLIENT_SECRET, admin: !!env.ADMIN_PASSWORD });
    const file = await publicFiles(url, req, env); if (file) return file;   // the app versions and their downloads: for everyone
    if (!ALLOWED_ORIGINS.includes(origin)) return json({ error: { message: 'Forbidden origin' } }, 403);
    if (url.pathname.startsWith('/admin/app/')) {
      if (!env.ADMIN_PASSWORD) return json({ error: { message: 'הניהול עוד לא הוגדר בשרת (חסר ADMIN_PASSWORD).' } }, 503);
      try { await rolesReady(env); return await adminFiles(url, req, env, json, await adminOf(req, env, true), audit); }
      catch { return json({ error: { message: 'שגיאת שרת.' } }, 500); }
    }
    if (url.pathname.startsWith('/auth/')) {
      try { return await authRoute(url, req, env, json); }
      catch (e) { return json({ error: { message: e.status ? e.message : 'שגיאת שרת.' } }, e.status || 500); }
    }

    try {
      const who = await identify(req, env);                    // { sub } for Google users, null for demo

      // ---------- Gemini proxy ----------
      if (url.pathname.startsWith('/v1beta/')) {
        if (!env.GEMINI_API_KEY) return json({ error: { message: 'השרת עוד לא הוגדר: חסר GEMINI_API_KEY.' } }, 503);
        const isList = req.method === 'GET' && url.pathname === '/v1beta/models';
        const isGen = req.method === 'POST' && /^\/v1beta\/models\/gemini-[\w.-]+:generateContent$/.test(url.pathname);
        if (!isList && !isGen) return json({ error: { message: 'Not found' } }, 404);
        if (isGen) {
          const ip = req.headers.get('CF-Connecting-IP') || 'unknown';
          if (!(await take(env, `total`, LIMITS.total))) return json({ error: { message: 'הגענו למכסה היומית של אלומה. נסו מחר.' } }, 429);
          const ok = who ? await take(env, `u:${who.sub}`, LIMITS.user) : await take(env, `ip:${ip}`, LIMITS.demoIp);
          if (!ok) return json({ error: { message: who ? 'הגעת למכסת השאלות היומית.' : 'מכסת ההדגמה היומית נגמרה. התחברו עם Google כדי להמשיך.' } }, 429);
        }
        const body = isGen ? await req.text() : undefined;
        // a file sent inline (a short video for a lesson summary, a photo, a scanned PDF) may be up to ~20MB; a request
        // with text only (incl. the text of a long document) up to 2MB. A video counts as VIDEO_COST calls of the daily
        // limits, a photo / PDF as 2.
        const at = body && body.length > 400_000 ? body.indexOf('"inlineData"') : -1;
        const media = at >= 0 ? (body.slice(at, at + 200).match(/"mimeType"\s*:\s*"(video|image|application\/pdf)/) || [])[1] : null;
        const video = media === 'video';
        if (body && body.length > (media ? 20_000_000 : 2_000_000)) return json({ error: { message: 'Request too large' } }, 413);
        if (media) {
          const ip = req.headers.get('CF-Connecting-IP') || 'unknown';
          for (let i = 1; i < (video ? VIDEO_COST : 2); i++) {
            const ok = who ? await take(env, `u:${who.sub}`, LIMITS.user) : await take(env, `ip:${ip}`, LIMITS.demoIp);
            if (!ok) return json({ error: { message: 'הגעת למכסה היומית – אי אפשר לסכם עוד סרטונים היום.' } }, 429);
          }
        }
        const up = await fetch(`https://generativelanguage.googleapis.com${url.pathname}${isList ? '?pageSize=200' : ''}`, {
          method: req.method, body, headers: { 'Content-Type': 'application/json', 'x-goog-api-key': env.GEMINI_API_KEY } });
        return new Response(up.body, { status: up.status, headers: { ...cors, 'Content-Type': 'application/json' } });
      }

      // ---------- pilot metrics: daily counters only (no names, e-mails, IPs or question text) ----------
      // An active user is counted with a hash that changes every day, so days cannot be linked to one person.
      // the metrics stay off until their tables are created (a separate approval)
      if (url.pathname.startsWith('/metrics') && !(await metricsReady(env))) return json({ counted: false, off: true });
      if (url.pathname === '/metrics/event' && req.method === 'POST') {
        const b = JSON.parse((await req.text()).slice(0, 500) || '{}');
        if (!METRIC_EVENTS.has(b.e)) return json({ error: { message: 'bad request' } }, 400);
        const ip = req.headers.get('CF-Connecting-IP') || 'unknown';
        if (!(await take(env, `m:${ip}`, 600))) return json({ ok: true, counted: false });
        const day = new Date().toISOString().slice(0, 10), mode = who ? 'live' : 'demo';
        await env.DB.prepare(`INSERT INTO metrics (day, event, mode, count) VALUES (?, ?, ?, 1)
          ON CONFLICT(day, event, mode) DO UPDATE SET count = count + 1`).bind(day, b.e, mode).run();
        const uh = (await hmac(env, `metric|${day}|${who ? who.sub : ip}`)).slice(0, 20);
        await env.DB.prepare('INSERT OR IGNORE INTO metrics_users (day, mode, uh) VALUES (?, ?, ?)').bind(day, mode, uh).run();
        if (Math.random() < 0.01) {   // keep 120 days
          const old = new Date(Date.now() - 120 * 864e5).toISOString().slice(0, 10);
          await env.DB.batch([env.DB.prepare('DELETE FROM metrics WHERE day < ?').bind(old), env.DB.prepare('DELETE FROM metrics_users WHERE day < ?').bind(old)]);
        }
        return json({ ok: true, counted: true });
      }
      if (url.pathname === '/metrics' && req.method === 'GET') {
        const days = Math.max(1, Math.min(120, +url.searchParams.get('days') || 30));
        const from = new Date(Date.now() - (days - 1) * 864e5).toISOString().slice(0, 10);
        const ev = (await env.DB.prepare('SELECT day, event, mode, count FROM metrics WHERE day >= ? ORDER BY day').bind(from).all()).results || [];
        const us = (await env.DB.prepare('SELECT day, mode, COUNT(*) AS n FROM metrics_users WHERE day >= ? GROUP BY day, mode ORDER BY day').bind(from).all()).results || [];
        return new Response(JSON.stringify({ from, days, events: ev, users: us }), { headers: { ...cors, 'Content-Type': 'application/json', 'Cache-Control': 'max-age=60' } });
      }

      // ---------- shared learning of the fast-answer router ----------
      // Votes are single word stems for a topic – never sentences. A voter is stored only as an HMAC
      // (Google account or network), so no e-mail or IP address is kept. A word is published only when
      // ROUTER_K different voters taught it and few voted against it.
      if (url.pathname === '/router/learn' && req.method === 'POST') {
        const b = JSON.parse((await req.text()).slice(0, 4000) || '{}');
        if (!ROUTER_TOPICS.has(b.intent) || ![1, -1].includes(b.vote) || !Array.isArray(b.keys)) return json({ error: { message: 'bad request' } }, 400);
        const keys = [...new Set(b.keys.map(String))].filter(k => /^~?[\u05D0-\u05EAa-z0-9]{2,20}$/.test(k) && !routerBlocked(k)).slice(0, 12);
        if (!keys.length) return json({ ok: true, stored: 0 });
        const voter = await hmac(env, who ? `u:${who.sub}` : `ip:${req.headers.get('CF-Connecting-IP') || 'unknown'}`);
        if (!(await take(env, `rl:${voter}`, ROUTER_DAILY))) return json({ error: { message: 'limit' } }, 429);
        const now = new Date().toISOString();
        await env.DB.batch(keys.map(k => env.DB.prepare(`INSERT INTO router_votes (word, intent, voter, vote, at) VALUES (?, ?, ?, ?, ?)
          ON CONFLICT(word, intent, voter) DO UPDATE SET vote = excluded.vote, at = excluded.at`).bind(k, b.intent, voter, b.vote, now)));
        return json({ ok: true, stored: keys.length });
      }
      if (url.pathname === '/router/vocab' && req.method === 'GET') {
        if (!vocabCache || vocabCache.exp < Date.now()) {
          const rows = await env.DB.prepare(`SELECT word, intent, SUM(CASE WHEN vote > 0 THEN 1 ELSE 0 END) AS pos, SUM(CASE WHEN vote < 0 THEN 1 ELSE 0 END) AS neg
            FROM router_votes GROUP BY word, intent HAVING pos >= ? AND pos >= 2 * neg LIMIT 5000`).bind(ROUTER_K).all();
          const vocab = {}; for (const r of rows.results || []) (vocab[r.intent] = vocab[r.intent] || {})[r.word] = 1;
          for (const r of await trainerWords(env)) if (r.intent === 'common' ? commonOk(r.word) : !routerBlocked(r.word)) (vocab[r.intent] = vocab[r.intent] || {})[r.word] = 1;   // the trainer's approved words (+ "common")
          vocabCache = { vocab, exp: Date.now() + 300000 };
        }
        return new Response(JSON.stringify({ vocab: vocabCache.vocab, k: ROUTER_K }), { headers: { ...cors, 'Content-Type': 'application/json', 'Cache-Control': 'max-age=300' } });
      }

      // ---------- Aluma's trainer (integrations/trainer): words the owner approved after a night of training ----------
      // Only with the trainer's key (X-Aluma-Trainer), which the server made once for it (/admin/trainer/pair) and keeps
      // only as a hash. Same rules as the votes: single word stems, known topics, the blocked words are refused.
      if (url.pathname === '/router/trainer' && req.method === 'POST') {
        if (!(await trainerOk(req, env))) return json({ error: { message: 'trainer key' } }, 401);
        const b = JSON.parse((await req.text()).slice(0, 40000) || '{}');
        const clean = list => (Array.isArray(list) ? list : []).filter(x => x && TRAINER_INTENTS.has(x.intent) && Array.isArray(x.keys))
          .flatMap(x => [...new Set(x.keys.map(String))].filter(k => (x.intent === 'common' ? commonOk(k) : /^~?[\u05D0-\u05EA]{2,20}$/.test(k) && !routerBlocked(k))).map(k => [k, x.intent])).slice(0, 500);
        const add = clean(b.add), remove = clean(b.remove), now = new Date().toISOString();
        await env.DB.batch([
          ...add.map(([k, it]) => env.DB.prepare('INSERT OR REPLACE INTO router_trainer (word, intent, at) VALUES (?, ?, ?)').bind(k, it, now)),
          ...remove.map(([k, it]) => env.DB.prepare('DELETE FROM router_trainer WHERE word = ? AND intent = ?').bind(k, it))]);
        vocabCache = null;
        return json({ ok: true, added: add.length, removed: remove.length });
      }
      // the night's results, waiting for the owner's approval on the phone (Aluma → דף ניהול → "לימודים מהמאמן"). Only made-up
      // questions (the trainer's demo accounts) and single words. Nothing here reaches users until an admin approves it.
      // body: { night, lessons: [{id, q, intent, keys}], specials: [{id, q, kind, want, got, label}], close: [{id, status}] }
      // → { decisions: [{id, status}] } – what was decided on the phone, so the trainer on the PC knows it too
      if (url.pathname === '/router/trainer/pending' && req.method === 'POST') {
        if (!(await trainerOk(req, env))) return json({ error: { message: 'trainer key' } }, 401);
        const b = JSON.parse((await req.text()).slice(0, 400000) || '{}');
        const id = x => (/^[\w-]{4,40}$/.test(String(x && x.id || '')) ? String(x.id) : null);
        const txt = (t, n) => String(t ?? '').replace(/[\u0000-\u001f<>]/g, ' ').trim().slice(0, n);
        const night = txt(b.night, 40), now = new Date().toISOString(), rows = [];
        for (const l of (Array.isArray(b.lessons) ? b.lessons : []).slice(0, 500)) {
          const keys = [...new Set((Array.isArray(l.keys) ? l.keys : []).map(String))].filter(k => /^~?[\u05D0-\u05EA]{2,20}$/.test(k) && !routerBlocked(k)).slice(0, 12);
          const common = [...new Set((Array.isArray(l.common) ? l.common : []).map(String))].filter(commonOk).slice(0, 6);   // general words (see COMMON_BLOCK)
          if (id(l) && ROUTER_TOPICS.has(l.intent) && (keys.length || common.length)) rows.push([id(l), 'lesson', txt(l.q, 200), l.intent, JSON.stringify(keys), JSON.stringify(common.length ? { common } : {})]);
        }
        for (const x of (Array.isArray(b.specials) ? b.specials : []).slice(0, 500))
          if (id(x) && TRAINER_SPECIALS.has(x.kind)) {
            // 'breaks': the words that were tried and the check questions they broke (made-up questions), so the admin can see what went wrong
            const br = x.kind === 'breaks', keys = br ? [...new Set((Array.isArray(x.keys) ? x.keys : []).map(String))].filter(k => /^~?[\u05D0-\u05EA]{2,20}$/.test(k)).slice(0, 12) : [];
            const info = { got: txt(x.got, 20), label: txt(x.label, 20) };
            if (br) { info.common = [...new Set((Array.isArray(x.common) ? x.common : []).map(String))].filter(w => /^[\u05D0-\u05EA]{2,20}$/.test(w)).slice(0, 6);
              info.bad = (Array.isArray(x.bad) ? x.bad : []).slice(0, 3).map(v => ({ q: txt(v && v.q, 120), want: txt(v && v.want, 20) })); }
            rows.push([id(x), x.kind, txt(x.q, 200), txt(x.want, 20), JSON.stringify(keys), JSON.stringify(info)]);
          }
        await trainerReady(env);
        const open = await env.DB.prepare("SELECT COUNT(*) AS n FROM trainer_pending WHERE status = 'open'").first();
        const room = Math.max(0, 2000 - ((open && open.n) || 0));
        const close = (Array.isArray(b.close) ? b.close : []).filter(c => id(c) && ['approved', 'rejected', 'ignored'].includes(c.status)).slice(0, 1000);
        await env.DB.batch([
          env.DB.prepare("DELETE FROM trainer_pending WHERE at < ?").bind(new Date(Date.now() - 30 * 86400e3).toISOString()),   // 30 days, then gone
          ...rows.slice(0, room).map(r => env.DB.prepare("INSERT OR IGNORE INTO trainer_pending (id, kind, q, intent, keys, info, night, status, at) VALUES (?, ?, ?, ?, ?, ?, ?, 'open', ?)").bind(...r, night, now)),
          ...close.map(c => env.DB.prepare("UPDATE trainer_pending SET status = ?, decided_at = ?, decided_by = 'pc' WHERE id = ? AND status = 'open'").bind(c.status, now, c.id))]);
        const ids = (Array.isArray(b.ask) ? b.ask : []).map(String).filter(x => /^[\w-]{4,40}$/.test(x)).slice(0, 2000);
        // one JSON parameter (json_each), not one "?" per id: Cloudflare D1 allows at most 100 parameters in a query
        // (19.12 bug: a PC with 433 open items got "שגיאת שרת" on every sync)
        const dec = ids.length ? ((await env.DB.prepare("SELECT id, status FROM trainer_pending WHERE status != 'open' AND decided_by != 'pc' AND id IN (SELECT value FROM json_each(?))").bind(JSON.stringify(ids)).all()).results || []) : [];
        // the server's own review of what just came in (rejects clear junk; marks the rest with a hint) – its decisions go back
        // to the PC in the next sync like a person's (decided_by 'auto' ≠ 'pc')
        let auto = null; if (rows.length) try { auto = await autoReview(env, rows.slice(0, room).map(r => r[0])); } catch (e) { auto = { error: 1 }; }
        return json({ ok: true, added: Math.min(rows.length, room), full: rows.length > room, decisions: dec, auto });
      }
      // the PC's trainer checks in every minute: its state (numbers only) goes up, a start / stop command from the phone
      // (Aluma → דף ניהול → "המאמן במחשב") comes back. A command waits 30 minutes at most.
      if (url.pathname === '/router/trainer/poll' && req.method === 'POST') {
        if (!(await trainerOk(req, env))) return json({ error: { message: 'trainer key' } }, 401);
        const b = JSON.parse((await req.text()).slice(0, 4000) || '{}'), x = b.status || {};
        const num = (v, max) => (Number.isFinite(+v) && +v >= 0 ? Math.min(Math.round(+v), max) : null);
        const st = { running: !!x.running, waitUntil: num(x.waitUntil, 9e15), endAt: num(x.endAt, 9e15), asked: num(x.asked, 1e7), learned: num(x.learned, 1e6), specials: num(x.specials, 1e6),
          requests: num(x.requests, 1e6), budget: num(x.budget, 1e6), max: num(x.max, 1e6), auto: !!x.auto, gemini: !!x.gemini, awake: !!x.awake,
          version: String(x.version || '').replace(/[^\w.\-]/g, '').slice(0, 20), last: String(x.last || '').replace(/[^\w-]/g, '').slice(0, 20) };
        // "why not learned" counts (known reasons, numbers only) – now and for the last finished night
        const WHY = ['ai', 'other-topic', 'unsure', 'nothing', 'no-help', 'breaks', 'ambiguous', 'wrong', 'safety', 'skip', 'special'];
        const whyOf = w => { const o = {}; for (const k of WHY) { const n = num((w || {})[k], 1e7); if (n) o[k] = n; } return o; };
        st.why = whyOf(x.why);
        const n = x.night && typeof x.night === 'object' ? x.night : null;
        st.night = n && { end: String(n.end || '').replace(/[^\dTZ:.\-]/g, '').slice(0, 30), reason: String(n.reason || '').replace(/[^\w-]/g, '').slice(0, 20),
          asked: num(n.asked, 1e7), learned: num(n.learned, 1e6), specials: num(n.specials, 1e6), skipped: num(n.skipped, 1e7), requests: num(n.requests, 1e6), why: whyOf(n.why) };
        const now = new Date().toISOString(), old = new Date(Date.now() - 30 * 60e3).toISOString();
        await trainerReady(env);
        await env.DB.prepare('INSERT OR REPLACE INTO trainer_remote (k, status, at) VALUES (?, ?, ?)').bind('pc', JSON.stringify(st), now).run();
        const c = await env.DB.prepare('SELECT id, cmd, until FROM trainer_cmd WHERE taken_at IS NULL AND at > ? ORDER BY id LIMIT 1').bind(old).first();
        if (c) await env.DB.prepare('UPDATE trainer_cmd SET taken_at = ? WHERE id = ?').bind(now, c.id).run();
        return json({ cmd: c ? { id: c.id, cmd: c.cmd, until: c.until } : null });
      }
      // how many results wait for approval – only a number (for the morning notification on the admin's phone)
      if (url.pathname === '/router/trainer/waiting' && (req.method === 'GET' || req.method === 'POST')) {   // POST: Aluma's own call path (the phone app)
        await trainerReady(env);
        const r = await env.DB.prepare("SELECT SUM(CASE WHEN kind = 'lesson' THEN 1 ELSE 0 END) AS lessons, SUM(CASE WHEN kind != 'lesson' THEN 1 ELSE 0 END) AS specials, MAX(at) AS last FROM trainer_pending WHERE status = 'open'").first();
        return json({ lessons: (r && r.lessons) || 0, specials: (r && r.specials) || 0, last: (r && r.last) || null });
      }
      if (url.pathname === '/router/trainer/list' && req.method === 'POST') {
        if (!(await trainerOk(req, env))) return json({ error: { message: 'trainer key' } }, 401);
        const words = {}; for (const r of await trainerWords(env)) (words[r.intent] = words[r.intent] || []).push(r.word);
        return json({ words });
      }

      // ---------- class view of the rewards (opt-in) ----------
      // A student shares a tiny profile (first name, level, card ids, badges) with one Classroom course.
      // Membership is checked with Google Classroom using the student's own token, so only members
      // of a course can share to it or read it. No XP numbers, no grades.
      if (url.pathname === '/game/share' && req.method === 'POST') {
        if (!who) return json({ error: { message: 'Unauthorized' } }, 401);
        const b = JSON.parse((await req.text()).slice(0, 16000) || '{}');
        const courseId = String(b.courseId || '').slice(0, 40);
        if (!/^[\w-]+$/.test(courseId) || !(await inCourse(req, courseId))) return json({ error: { message: 'Not a member' } }, 403);
        if (!b.profile) { await env.DB.prepare('DELETE FROM class_members WHERE course_id = ? AND user_sub = ?').bind(courseId, who.sub).run(); return json({ ok: true }); }
        const p = b.profile, ints = (a, max) => (Array.isArray(a) ? a : []).map(Number).filter(n => Number.isInteger(n) && n >= 1 && n <= max).slice(0, 1000);
        const profile = { first: String(p.first || '').replace(/[<>]/g, '').slice(0, 24), level: Math.max(0, Math.min(10, p.level | 0)), cards: [...new Set(ints(p.cards, MAX_CARD))],
          badges: (Array.isArray(p.badges) ? p.badges : []).map(String).filter(x => /^[a-z0-9_]{2,20}$/.test(x)).slice(0, 12), avatar: ints([p.avatar], MAX_CARD)[0] || null, race: !!p.race, week: Math.max(0, Math.min(200, p.week | 0)) };
        await env.DB.prepare(`INSERT INTO class_members (course_id, user_sub, profile, updated_at) VALUES (?, ?, ?, ?)
          ON CONFLICT(course_id, user_sub) DO UPDATE SET profile = excluded.profile, updated_at = excluded.updated_at`).bind(courseId, who.sub, JSON.stringify(profile), new Date().toISOString()).run();
        return json({ ok: true });
      }
      const gm = url.pathname.match(/^\/game\/class\/([\w-]{1,40})$/);
      if (gm && req.method === 'GET') {
        if (!who) return json({ error: { message: 'Unauthorized' } }, 401);
        if (!(await inCourse(req, gm[1]))) return json({ error: { message: 'Not a member' } }, 403);
        const rows = await env.DB.prepare('SELECT user_sub, profile FROM class_members WHERE course_id = ? ORDER BY updated_at DESC LIMIT 60').bind(gm[1]).all();
        const members = [];
        for (const r of rows.results || []) members.push({ ...JSON.parse(r.profile), me: r.user_sub === who.sub, handle: r.user_sub === who.sub ? null : await handleOf(env, gm[1], r.user_sub) });
        return json({ members });
      }

      // ---------- card trading between members of one course (both must share their profile) ----------
      // Members are addressed by a per-course handle (HMAC), never by their Google id. The server keeps the
      // offers; each client applies an answered trade to its own collection once. Limits: 1–3 cards a side,
      // 5 open offers, offers expire after 7 days, 40 trade actions a day.
      if (url.pathname.startsWith('/game/trade')) {
        if (!who) return json({ error: { message: 'צריך להתחבר עם Google.' } }, 401);
        const now = new Date().toISOString(), weekAgo = new Date(Date.now() - 7 * 864e5).toISOString();
        await env.DB.prepare("UPDATE card_trades SET status = 'expired', updated_at = ? WHERE status = 'pending' AND created_at < ?").bind(now, weekAgo).run();
        const tl = url.pathname.match(/^\/game\/trades\/([\w-]{1,40})$/);
        if (tl && req.method === 'GET') {
          if (!(await inCourse(req, tl[1]))) return json({ error: { message: 'Not a member' } }, 403);
          const names = new Map(((await env.DB.prepare('SELECT user_sub, profile FROM class_members WHERE course_id = ?').bind(tl[1]).all()).results || []).map(r => [r.user_sub, JSON.parse(r.profile).first]));
          const rows = (await env.DB.prepare('SELECT * FROM card_trades WHERE course_id = ? AND (from_sub = ? OR to_sub = ?) AND created_at > ? ORDER BY created_at DESC LIMIT 60')
            .bind(tl[1], who.sub, who.sub, new Date(Date.now() - 30 * 864e5).toISOString()).all()).results || [];
          return json({ trades: rows.map(t => { const out = t.from_sub === who.sub; return { id: t.id, dir: out ? 'out' : 'in', other: names.get(out ? t.to_sub : t.from_sub) || 'חבר/ה', give: JSON.parse(t.give), want: JSON.parse(t.want), status: t.status, at: t.created_at }; }) });
        }
        if (req.method !== 'POST') return json({ error: { message: 'Not found' } }, 404);
        const raw = await req.text();
  if (raw.length > (url.pathname === '/tt/put' ? 60000 : 2000)) return json({ error: { message: 'הבקשה גדולה מדי.' } }, 413);   // a class timetable is bigger than the other requests
  const b = JSON.parse(raw || '{}');
        const courseId = String(b.courseId || '').slice(0, 40);
        if (!/^[\w-]+$/.test(courseId) || !(await inCourse(req, courseId))) return json({ error: { message: 'Not a member' } }, 403);
        if (!(await take(env, `trade:${who.sub}`, 40))) return json({ error: { message: 'הגעת למספר ההחלפות היומי. נסו שוב מחר.' } }, 429);
        if (url.pathname === '/game/trade') {
          const ids = a => [...new Set((Array.isArray(a) ? a : []).map(Number).filter(n => Number.isInteger(n) && n >= 1 && n <= MAX_CARD))];
          const give = ids(b.give), want = ids(b.want);
          if (!give.length || !want.length || give.length > 3 || want.length > 3) return json({ error: { message: 'אפשר 1–3 קלפים בכל צד.' } }, 400);
          const rows = (await env.DB.prepare('SELECT user_sub, profile FROM class_members WHERE course_id = ?').bind(courseId).all()).results || [];
          const me = rows.find(r => r.user_sub === who.sub);
          if (!me) return json({ error: { message: 'כדי להחליף צריך לשתף את האוסף עם הכיתה.' } }, 403);
          let to = null; for (const r of rows) if (r.user_sub !== who.sub && (await handleOf(env, courseId, r.user_sub)) === String(b.to || '')) to = r;
          if (!to) return json({ error: { message: 'החבר/ה לא נמצא/ה בכיתה או הפסיק/ה לשתף.' } }, 404);
          const mine = JSON.parse(me.profile).cards || [], theirs = JSON.parse(to.profile).cards || [];
          if (!give.every(id => mine.includes(id))) return json({ error: { message: 'אחד הקלפים שהצעת לא נמצא באוסף ששיתפת.' } }, 409);
          if (!want.every(id => theirs.includes(id))) return json({ error: { message: 'אחד הקלפים שביקשת כבר לא אצל החבר/ה.' } }, 409);
          const open = await env.DB.prepare("SELECT COUNT(*) AS n FROM card_trades WHERE from_sub = ? AND status = 'pending'").bind(who.sub).first();
          if (open.n >= 5) return json({ error: { message: 'יש לך כבר 5 הצעות פתוחות. חכו לתשובה או בטלו אחת.' } }, 429);
          const id = crypto.randomUUID();
          await env.DB.prepare('INSERT INTO card_trades (id, course_id, from_sub, to_sub, give, want, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
            .bind(id, courseId, who.sub, to.user_sub, JSON.stringify(give), JSON.stringify(want), 'pending', now, now).run();
          await audit(env, who.sub, 'trade_offer');
          return json({ ok: true, id });
        }
        const ta = url.pathname.match(/^\/game\/trade\/([\w-]{8,40})$/);
        if (ta) {
          const action = String(b.action || '');
          const rule = { accept: ['to_sub', 'accepted'], decline: ['to_sub', 'declined'], cancel: ['from_sub', 'cancelled'] }[action];
          if (!rule) return json({ error: { message: 'פעולה לא מוכרת' } }, 400);
          const r = await env.DB.prepare(`UPDATE card_trades SET status = ?, updated_at = ? WHERE id = ? AND course_id = ? AND ${rule[0]} = ? AND status = 'pending'`).bind(rule[1], now, ta[1], courseId, who.sub).run();
          if (!r.meta || r.meta.changes !== 1) return json({ error: { message: 'ההצעה כבר לא פתוחה.' } }, 409);
          await audit(env, who.sub, `trade_${action}`);
          return json({ ok: true, status: rule[1] });
        }
        return json({ error: { message: 'Not found' } }, 404);
      }

      // ---------- roles (developer / admin) ----------
      if (url.pathname.startsWith('/admin/') || url.pathname === '/roles/me' || url.pathname === '/wa/test/report' || url.pathname.startsWith('/tt/')) {   // incl. /admin/auto, /admin/password, /admin/wa/*, /admin/tt/*; /tt/* = class timetables
        if (req.method !== 'POST') return json({ error: { message: 'Not found' } }, 404);
        return await rolesRoute(url, req, env, json, who);
      }

      // ---------- per-user storage ----------
      const m = url.pathname.match(/^\/db\/([a-z]+)$/);
      if (m) {
        if (!who) return json({ error: { message: 'צריך להתחבר עם Google כדי לשמור.' } }, 401);
        if (!DOC_COLLECTIONS.includes(m[1])) return json({ error: { message: 'Unknown collection' } }, 404);
        if (req.method === 'GET') {
          const row = await env.DB.prepare('SELECT data, updated_at FROM user_docs WHERE user_sub = ? AND collection = ?').bind(who.sub, m[1]).first();
          return json(row ? { data: JSON.parse(row.data), updatedAt: row.updated_at } : { data: null });
        }
        if (req.method === 'PUT') {
          const text = await req.text();
          if (text.length > MAX_DOC) return json({ error: { message: 'Too large' } }, 413);
          JSON.parse(text);                                    // must be valid JSON
          const now = new Date().toISOString();
          await env.DB.prepare(`INSERT INTO user_docs (user_sub, collection, data, updated_at) VALUES (?, ?, ?, ?)
            ON CONFLICT(user_sub, collection) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at`).bind(who.sub, m[1], text, now).run();
          await audit(env, who.sub, `save_${m[1]}`);
          return json({ ok: true, updatedAt: now });
        }
      }
      if (url.pathname === '/db/me' && req.method === 'DELETE') {
        if (!who) return json({ error: { message: 'Unauthorized' } }, 401);
        await env.DB.prepare('DELETE FROM user_docs WHERE user_sub = ?').bind(who.sub).run();
        await audit(env, who.sub, 'delete_all');
        return json({ ok: true });
      }
      return json({ error: { message: 'Not found' } }, 404);
    } catch (e) {
      return json({ error: { message: e.status === 401 ? 'ההתחברות ל-Google לא תקפה. התחברו מחדש.' : 'שגיאת שרת.' } }, e.status || 500);
    }
  },
};

// Verify a Google access token: it must be valid AND issued to Aluma's own OAuth client.
async function identify(req, env) {
  const h = req.headers.get('Authorization') || '';
  if (!h.startsWith('Bearer ')) return null;
  const token = h.slice(7);
  const hit = tokenCache.get(token);
  if (hit && hit.exp > Date.now()) return hit;
  const r = await fetch(`https://oauth2.googleapis.com/tokeninfo?access_token=${encodeURIComponent(token)}`);
  const info = r.ok ? await r.json() : null;
  if (!info || (info.azp !== GOOGLE_CLIENT_ID && info.aud !== GOOGLE_CLIENT_ID) || !info.sub) { const e = new Error('bad token'); e.status = 401; throw e; }
  const who = { sub: info.sub, email: info.email_verified === 'true' || info.email_verified === true ? String(info.email || '').toLowerCase() : '', exp: Date.now() + Math.min(300, Number(info.expires_in) || 60) * 1000 };
  tokenCache.set(token, who);
  if (tokenCache.size > 5000) tokenCache.clear();
  await env.DB.prepare('INSERT INTO users (sub, first_seen, last_seen) VALUES (?, ?, ?) ON CONFLICT(sub) DO UPDATE SET last_seen = excluded.last_seen')
    .bind(info.sub, new Date().toISOString(), new Date().toISOString()).run();
  return who;
}

// Is the signed-in user a member (student or teacher) of this Classroom course? Asked with their own token.
const courseCache = new Map();
async function inCourse(req, courseId) {
  const token = (req.headers.get('Authorization') || '').slice(7);
  const k = token + '|' + courseId, hit = courseCache.get(k);
  if (hit && hit.exp > Date.now()) return hit.ok;
  const r = await fetch(`https://classroom.googleapis.com/v1/courses/${encodeURIComponent(courseId)}?fields=id`, { headers: { Authorization: `Bearer ${token}` } });
  courseCache.set(k, { ok: r.ok, exp: Date.now() + 300000 });
  if (courseCache.size > 5000) courseCache.clear();
  return r.ok;
}

// Daily counters in D1. Returns false when the limit is reached.
async function take(env, key, limit) {
  const day = new Date().toISOString().slice(0, 10);
  const row = await env.DB.prepare(`INSERT INTO usage (key, day, count) VALUES (?, ?, 1)
    ON CONFLICT(key, day) DO UPDATE SET count = count + 1 RETURNING count`).bind(key, day).first();
  return row.count <= limit;
}

async function audit(env, sub, action) {
  await env.DB.prepare('INSERT INTO audit_log (user_sub, action, at) VALUES (?, ?, ?)').bind(sub, action, new Date().toISOString()).run();
}

// ---------- staying signed in (Google sign-in with a refresh token kept on the server) ----------
// The site gets a one-time code from Google; here it is exchanged (with the client SECRET, which only this server
// has) for an access token and a refresh token. The refresh token is stored ENCRYPTED (AES-GCM, key derived from
// the secret) in D1, once per user; each device gets a random session id, stored only as a SHA-256 hash. The site keeps the
// session id and asks for a fresh 1-hour access token when needed. A session ends after SESSION_DAYS without use,
// on "התנתקות", or when the user removes Aluma's access in their Google account.
const SESSION_DAYS = 30;
const b64 = u8 => btoa(String.fromCharCode(...u8));
const unb64 = t => Uint8Array.from(atob(t), c => c.charCodeAt(0));
const hexOf = u8 => [...u8].map(b => b.toString(16).padStart(2, '0')).join('');
const sha256 = async t => hexOf(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t))));
async function sealKey(env) {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(env.GOOGLE_CLIENT_SECRET), 'HKDF', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt: new TextEncoder().encode('aluma-session-v1'), info: new Uint8Array() }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
export async function seal(env, text) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await sealKey(env), new TextEncoder().encode(text)));
  return b64(iv) + '.' + b64(ct);
}
export async function unseal(env, sealed) {
  const [iv, ct] = sealed.split('.').map(unb64);
  return new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, await sealKey(env), ct));
}
async function googleToken(params) {
  const r = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(params) });
  return { ok: r.ok, data: await r.json().catch(() => ({})) };
}
const authErr = (message, status) => Object.assign(new Error(message), { status });
async function authRoute(url, req, env, json) {
  if (req.method !== 'POST') throw authErr('Not found', 404);
  if (!env.GOOGLE_CLIENT_SECRET) throw authErr('not_configured', 503);
  const ip = req.headers.get('CF-Connecting-IP') || 'unknown';
  if (!(await take(env, `auth:${ip}`, 2000))) throw authErr('יותר מדי ניסיונות התחברות היום.', 429);
  const body = await req.json().catch(() => ({}));
  const now = new Date(), later = new Date(now.getTime() + SESSION_DAYS * 864e5).toISOString();
  const rowOf = async sid => (typeof sid === 'string' && sid.length >= 40 && sid.length <= 100)
    ? env.DB.prepare('SELECT * FROM sessions WHERE id = ? AND expires > ?').bind(await sha256(sid), now.toISOString()).first() : null;

  if (url.pathname === '/auth/exchange') {
    if (typeof body.code !== 'string' || body.code.length > 2000) throw authErr('bad code', 400);
    const t = await googleToken({ code: body.code, client_id: GOOGLE_CLIENT_ID, client_secret: env.GOOGLE_CLIENT_SECRET, redirect_uri: 'postmessage', grant_type: 'authorization_code' });
    if (!t.ok || !t.data.access_token) throw authErr('ההתחברות ל-Google נכשלה. נסו שוב.', 401);
    const info = await (await fetch(`https://oauth2.googleapis.com/tokeninfo?access_token=${encodeURIComponent(t.data.access_token)}`)).json().catch(() => null);
    if (!info || (info.azp !== GOOGLE_CLIENT_ID && info.aud !== GOOGLE_CLIENT_ID) || !info.sub) throw authErr('bad token', 401);
    // Google sends a refresh token on the first offline consent; later sign-ins (other devices) use the stored one
    if (t.data.refresh_token) await env.DB.prepare(`INSERT INTO google_grants (sub, rt, scope, updated) VALUES (?, ?, ?, ?)
      ON CONFLICT(sub) DO UPDATE SET rt = excluded.rt, scope = excluded.scope, updated = excluded.updated`).bind(info.sub, await seal(env, t.data.refresh_token), t.data.scope || '', now.toISOString()).run();
    const out = { access_token: t.data.access_token, expires_in: t.data.expires_in, scope: t.data.scope };
    if (!(await env.DB.prepare('SELECT 1 FROM google_grants WHERE sub = ?').bind(info.sub).first())) return json({ ...out, session: null, need_consent: true });
    const old = await rowOf(body.session);
    if (old && old.sub === info.sub) await env.DB.prepare('DELETE FROM sessions WHERE id = ?').bind(old.id).run();
    const sid = hexOf(crypto.getRandomValues(new Uint8Array(32)));
    await env.DB.prepare('INSERT INTO sessions (id, sub, created, last_used, expires) VALUES (?, ?, ?, ?, ?)')
      .bind(await sha256(sid), info.sub, now.toISOString(), now.toISOString(), later).run();
    await env.DB.prepare('DELETE FROM sessions WHERE expires < ?').bind(now.toISOString()).run();
    await audit(env, info.sub, 'session_start');
    return json({ ...out, session: sid });
  }
  const endAll = sub => env.DB.batch([env.DB.prepare('DELETE FROM sessions WHERE sub = ?').bind(sub), env.DB.prepare('DELETE FROM google_grants WHERE sub = ?').bind(sub)]);
  if (url.pathname === '/auth/refresh') {
    const row = await rowOf(body.session);
    const grant = row && await env.DB.prepare('SELECT * FROM google_grants WHERE sub = ?').bind(row.sub).first();
    if (!grant) throw authErr('session_ended', 401);
    const t = await googleToken({ refresh_token: await unseal(env, grant.rt), client_id: GOOGLE_CLIENT_ID, client_secret: env.GOOGLE_CLIENT_SECRET, grant_type: 'refresh_token' });
    if (!t.ok || !t.data.access_token) {
      if (t.data.error === 'invalid_grant') { await endAll(row.sub); throw authErr('session_ended', 401); }   // access removed at Google
      throw authErr('Google לא זמין כרגע.', 502);
    }
    await env.DB.prepare('UPDATE sessions SET last_used = ?, expires = ? WHERE id = ?').bind(now.toISOString(), later, row.id).run();
    return json({ access_token: t.data.access_token, expires_in: t.data.expires_in, scope: t.data.scope || grant.scope });
  }
  if (url.pathname === '/auth/logout') {
    const row = await rowOf(body.session);
    if (row) {
      if (body.revoke) {   // "disconnect from all Google services": Google forgets Aluma's access, and every device is signed out
        const grant = await env.DB.prepare('SELECT rt FROM google_grants WHERE sub = ?').bind(row.sub).first();
        if (grant) await fetch('https://oauth2.googleapis.com/revoke', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ token: await unseal(env, grant.rt) }) }).catch(() => {});
        await endAll(row.sub);
      } else await env.DB.prepare('DELETE FROM sessions WHERE id = ?').bind(row.id).run();
      await audit(env, row.sub, body.revoke ? 'session_revoked' : 'session_end');
    }
    return json({ ok: true });
  }
  throw authErr('Not found', 404);
}

// are the pilot-metrics tables there? (checked once per worker instance)
let metricsOk = null;
async function metricsReady(env) {
  if (metricsOk === null) metricsOk = !!(await env.DB.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'metrics'").first());
  return metricsOk;
}

// ---------- roles: developer (dev) and admin ----------
// A role is kept per account identifier, stored only as an HMAC (no e-mail or ID number in the table) plus a short masked
// hint for the admin list. Identifiers: g:<Google e-mail> (checked by the server from the Google token, cannot be faked),
// d:<demo user id>, m:<Israeli ID, 9 digits> (Mashov – the server cannot check these two, so they only unlock the
// developer view, which is not a security boundary). Changing roles needs an admin token: the ADMIN_PASSWORD secret, or
// a personal code that is created when someone is made an admin or a developer (shown once, stored only as an HMAC).
// 30.12 (the user's choice): a developer gets into the admin page too, the same way (code / Google account) – never by the
// claimed account alone. Three things stay for admins (ADMIN_ONLY + adminOf's `strict`): roles, app versions, the trainer's key.
const ROLE_SET = new Set(['dev', 'admin', 'user']);
const ADMIN_HOURS = 12;
let rolesTable = false;
// ---------- Aluma's trainer ----------
let trainerTable = false;
const TRAINER_SPECIALS = new Set(['safety', 'wrong', 'breaks', 'ambiguous', 'unsure']);
// "common" (19.12): general words the trainer may share – they only EXPLAIN a word (Aluma's fast engine answers only when it
// knows every word of a question) and never point to a topic. Plain words only (no ~skeleton); reason / question words and
// feelings are never common – a question with them stays with Gemini.
const COMMON_BLOCK = new Set(('בגלל למה מדוע איך כדי אם האם לא אל אין אבל רק בלי חוץ מלבד עצוב לחוץ לחץ מפחד פוחד פוחדת מטורף סיוט נורא ' +
  'מאוכזב מאוכזבת בהלם מבואס מבואסת שונא שונאת אוהב אוהבת מעצבן מעצבנת הזוי מוזר דפוק גרוע עזרה תעזרי תסבירי הסבר הסבירי לנסח תנסחי לכתוב תכתבי ' +
  'צריך צריכה עצובה לחוצה מפחדת הוגן הוגנת לשפר טיפים זה אומר דורש דורשת לעשות לדחות מרגיש מרגישה כועס כועסת קשה חולה מחלה מת התעצבן מתעצבן עצבן מרגש מרגשת מלך מלכה תותח תותחית אלוף אלופה נמאס מבאס מדהים מושלם שמח שמחה עצבני עצבנית בוכה דיכאון חרדה').split(' '));
// also with one prefix letter off and a feminine / plural ending off ("הזויה" → הזוי). Same as the trainer's commonOk.
const commonForms = w => [w, w.replace(/^[והבלמשכ]/, '')].flatMap(x => [x, x.replace(/(ה|ת|ים|ות)$/, '')]).flatMap(x => [x, x.replace(/[כמנפצ]$/, c => ({ 'כ': 'ך', 'מ': 'ם', 'נ': 'ן', 'פ': 'ף', 'צ': 'ץ' }[c]))]);   // + final letter (התעצבנ → התעצבן)
const commonOk = k => /^[\u05D0-\u05EA]{2,20}$/.test(k) && !routerBlocked(k) && !commonForms(k).some(x => COMMON_BLOCK.has(x));
const TRAINER_INTENTS = new Set([...ROUTER_TOPICS, 'common']);

// ---------- automatic review of the trainer's results (20.12, the user's choice "1") ----------
// The server only REJECTS clear junk by itself – it never approves: rules alone agreed with a person's review on only about half
// of what they would approve (checked on 367 past decisions), and a Gemini judge did no better. Every other lesson waits for a
// person, with a hint why (info.auto.why): 'eval' = a word of it is in an eval question (could change a tested answer),
// 'subject' = a school subject's name, 'odd' = slang glued to a word / too short, 'clash' = the word has another topic already,
// 'ok' = no warning. A 'wrong' special case (the engine answered a topic but the trainer's label differed) is ignored: on
// 82 of 82 a person ignored it. Undo: /admin/trainer/undo puts an item back (and autoReview never touches it again).
// Questions that are NOT a plain "show me my data" – rules / rights, actions, predictions, complaints / mistakes, feelings,
// things the school system does not know (WhatsApp, buses, trips, payments, health). On the past decisions: 100 of 249
// rejections, 2 of 118 approvals (both on purpose: "רופא" / "לעדכן").
const AUTO_BAD_Q = /(טעה|טעו|טעות|טעתה|ערעור|פקטור|נוהל|נהלים|הנדרש|מותר|הגבלה|פרוצדורה|למחוק|לבקש|לעדכן|תעדכני|לדווח|לשלוח|ווטסאפ|וואטסאפ|וטסאפ|בפרטי|קולית|באסה|(^| )אוף( |$)|נמאס|פדיחה|פדיחות|מאוכזב|מטורף|לחץ|לחוץ|הזוי|(^| )מלך|מלכה|משפיע|ישפיע|יראה|להרוס|לעלות|להעלות|אעבור|מספיק|בצרות|כאב|רופא|חולה|מחלה|הסעה|יחל|יחידות|נראה לי|פירוש|ממני|(^| )אמור|אמורה|לישון|פקק|למרות|טוענ|שווה|בסוף שנה|חישוב|מחושב|נספר|יכול להיות|מה יקרה|כדאי|עצה|תעזרי|(^| )למה |הבריז|מורשה|זכאי|מצטיינ|בגרות|טיול|אסיפה|תשלום|כסף|מתנה)/;
const AUTO_SUBJ = ('תנך ביולוגיה פיזיקה פיסיקה כימיה אזרחות היסטוריה ספרות לשון אנגלית ערבית צרפתית גרמנית מוזיקה מוסיקה ציור פסל ספורט חנג חנל ' +
  'טכנולוגיה גיאוגרפיה גאוגרפיה מחשבים תושבע שלח מתמטיקה מדעים אמנות תיאטרון מחול דרמה רוסית ספרדית אמהרית סינית יפנית הבעה פילוסופיה ' +
  'פסיכולוגיה סוציולוגיה כלכלה משפטים תקשורת קולנוע צילום רובוטיקה אלקטרוניקה חקלאות').split(' ');
const autoFin = w => w.replace(/[םןץףך]/g, c => ({ 'ם': 'מ', 'ן': 'נ', 'ץ': 'צ', 'ף': 'פ', 'ך': 'כ' }[c]));
const autoSubj = w => { const x = autoFin(w.replace(/^~/, '')); return AUTO_SUBJ.some(s => { const f = autoFin(s); return x === f || x === f.replace(/(?!^)[וי]/g, '') || (x.endsWith(f) && x.length - f.length <= 2) || (x.length >= 4 && f.startsWith(x)); }); };
const autoOdd = w => { const x = w.replace(/^~/, ''); return x.length < 3 || (/^ת[שהמכ]/.test(x) && x.length <= 5) || /^של[\u05D0-\u05EA]{3,}/.test(x) || /(.)\1\1/.test(x); };
// → { reject, why, hit } for one lesson {q, intent, keys, common}; clash(word, intent) = the word is live under another topic
function autoVerdict(l, clash = () => false) {
  const m = (' ' + l.q + ' ').match(AUTO_BAD_Q);
  if (m) return { reject: true, why: 'rule', hit: m[0].trim() };
  const all = [...l.keys, ...l.common];
  if (all.some(w => EVAL_KEYS.has(w))) return { reject: false, why: 'eval', hit: all.find(w => EVAL_KEYS.has(w)) };
  if (all.some(autoSubj)) return { reject: false, why: 'subject', hit: all.find(autoSubj) };
  if (all.some(autoOdd)) return { reject: false, why: 'odd', hit: all.find(autoOdd) };
  if (l.keys.some(w => clash(w, l.intent)) || l.common.some(w => clash(w, 'common'))) return { reject: false, why: 'clash', hit: all.find(w => clash(w, l.common.includes(w) ? 'common' : l.intent)) };
  return { reject: false, why: 'ok' };
}
async function autoOn(env) { await trainerReady(env); const r = await env.DB.prepare("SELECT v FROM trainer_settings WHERE k = 'auto'").first(); return !r || r.v !== 'off'; }
// ids: the items just sent by the PC (null = every open item). Items a person put back (info.auto.undone) are left alone.
async function autoReview(env, ids = null) {
  if (!(await autoOn(env))) return { rejected: 0, ignored: 0, marked: 0 };
  const rows = ((ids ? await env.DB.prepare("SELECT id, kind, q, intent, keys, info FROM trainer_pending WHERE status = 'open' AND id IN (SELECT value FROM json_each(?))").bind(JSON.stringify(ids.slice(0, 2000))).all()
    : await env.DB.prepare("SELECT id, kind, q, intent, keys, info FROM trainer_pending WHERE status = 'open' LIMIT 2000").all()).results) || [];
  const live = {}; for (const r of await trainerWords(env)) (live[r.word] = live[r.word] || new Set()).add(r.intent);
  const clash = (w, it) => !!live[w] && [...live[w]].some(x => x !== it);
  const now = new Date().toISOString(), st = [], n = { rejected: 0, ignored: 0, marked: 0 };
  for (const r of rows) {
    let info = {}; try { info = JSON.parse(r.info || '{}') || {}; } catch { /* keep {} */ }
    if (info.auto && info.auto.undone) continue;
    if (r.kind === 'wrong') { info.auto = { why: 'wrong' }; n.ignored++;
      st.push(env.DB.prepare("UPDATE trainer_pending SET status = 'ignored', decided_at = ?, decided_by = 'auto', info = ? WHERE id = ? AND status = 'open'").bind(now, JSON.stringify(info), r.id)); continue; }
    if (r.kind !== 'lesson') continue;
    let keys = []; try { keys = JSON.parse(r.keys || '[]'); } catch { /* none */ }
    const v = autoVerdict({ q: r.q, intent: r.intent, keys, common: info.common || [] }, clash);
    info.auto = { why: v.why, ...(v.hit ? { hit: String(v.hit).slice(0, 30) } : {}) };
    if (v.reject) { n.rejected++; st.push(env.DB.prepare("UPDATE trainer_pending SET status = 'rejected', decided_at = ?, decided_by = 'auto', info = ? WHERE id = ? AND status = 'open'").bind(now, JSON.stringify(info), r.id)); }
    else { n.marked++; st.push(env.DB.prepare("UPDATE trainer_pending SET info = ? WHERE id = ? AND status = 'open'").bind(JSON.stringify(info), r.id)); }
  }
  for (let i = 0; i < st.length; i += 400) await env.DB.batch(st.slice(i, i + 400));
  if (n.rejected || n.ignored) await audit(env, 'auto', `trainer_auto_rejected_${n.rejected}_ignored_${n.ignored}`);
  return n;
}
async function trainerReady(env) {
  if (trainerTable) return;
  await env.DB.prepare('CREATE TABLE IF NOT EXISTS router_trainer (word TEXT NOT NULL, intent TEXT NOT NULL, at TEXT NOT NULL, PRIMARY KEY (word, intent))').run();
  await env.DB.prepare('CREATE TABLE IF NOT EXISTS trainer_keys (hash TEXT PRIMARY KEY, created_at TEXT NOT NULL, created_by TEXT NOT NULL)').run();
  await env.DB.prepare(`CREATE TABLE IF NOT EXISTS trainer_pending (id TEXT PRIMARY KEY, kind TEXT NOT NULL, q TEXT NOT NULL, intent TEXT NOT NULL, keys TEXT NOT NULL,
    info TEXT NOT NULL, night TEXT NOT NULL, status TEXT NOT NULL, at TEXT NOT NULL, decided_at TEXT, decided_by TEXT)`).run();
  await env.DB.prepare('CREATE TABLE IF NOT EXISTS trainer_remote (k TEXT PRIMARY KEY, status TEXT NOT NULL, at TEXT NOT NULL)').run();
  await env.DB.prepare(`CREATE TABLE IF NOT EXISTS trainer_cmd (id INTEGER PRIMARY KEY AUTOINCREMENT, cmd TEXT NOT NULL, until INTEGER, at TEXT NOT NULL, by TEXT NOT NULL, taken_at TEXT)`).run();
  await env.DB.prepare('CREATE TABLE IF NOT EXISTS trainer_settings (k TEXT PRIMARY KEY, v TEXT NOT NULL)').run();
  trainerTable = true;
}
async function trainerWords(env) { await trainerReady(env); return (await env.DB.prepare('SELECT word, intent FROM router_trainer LIMIT 5000').all()).results || []; }
async function trainerOk(req, env) {
  const k = req.headers.get('X-Aluma-Trainer') || '';
  if (k.length < 32) return false;
  await trainerReady(env);
  return !!(await env.DB.prepare('SELECT hash FROM trainer_keys WHERE hash = ?').bind(await sha256('trainer|' + k)).first());
}
async function rolesReady(env) {
  if (!rolesTable) {
    await env.DB.prepare(`CREATE TABLE IF NOT EXISTS roles (idh TEXT PRIMARY KEY, kind TEXT NOT NULL, hint TEXT NOT NULL, role TEXT NOT NULL,
      code_h TEXT, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL)`).run();
    // who may connect WhatsApp (read only) and to which groups – decided by an admin
    await env.DB.prepare(`CREATE TABLE IF NOT EXISTS wa_access (idh TEXT PRIMARY KEY, kind TEXT NOT NULL, hint TEXT NOT NULL, groups TEXT NOT NULL,
      updated_at TEXT NOT NULL, updated_by TEXT NOT NULL)`).run();
    // test groups: an admin's own WhatsApp groups for checking that Aluma receives messages. Only messages from these
    // groups are sent to the server (to show them in the admin page) – cut to 300 characters, kept 48 hours.
    await env.DB.prepare(`CREATE TABLE IF NOT EXISTS wa_test (name TEXT PRIMARY KEY, added_at TEXT NOT NULL, added_by TEXT NOT NULL)`).run();
    // class timetables uploaded by teachers / developers / admins (22.12, the user's school has no Shahaf): the default
    // timetable of everyone in that class of that school. tt_teachers: who uploaded, for the admin's control (block)
    await env.DB.prepare(`CREATE TABLE IF NOT EXISTS tt_class (semel TEXT NOT NULL, cls TEXT NOT NULL, cls_name TEXT NOT NULL, name TEXT NOT NULL,
      plan TEXT NOT NULL, by_idh TEXT NOT NULL, by_hint TEXT NOT NULL, by_kind TEXT NOT NULL, at TEXT NOT NULL, PRIMARY KEY (semel, cls))`).run();
    await env.DB.prepare(`CREATE TABLE IF NOT EXISTS tt_teachers (idh TEXT PRIMARY KEY, hint TEXT NOT NULL, name TEXT NOT NULL, semel TEXT NOT NULL,
      status TEXT NOT NULL, uploads INTEGER NOT NULL, first_at TEXT NOT NULL, last_at TEXT NOT NULL)`).run();
    await env.DB.prepare(`CREATE TABLE IF NOT EXISTS wa_test_msgs (id INTEGER PRIMARY KEY AUTOINCREMENT, grp TEXT NOT NULL, sender TEXT NOT NULL,
      text TEXT NOT NULL, at TEXT NOT NULL, recv_at TEXT NOT NULL, who TEXT NOT NULL, UNIQUE (grp, at, text))`).run();
    rolesTable = true;
  }
}
const ilId = t => { const d = String(t).replace(/\D/g, ''); if (!d || d.length > 9) return null; const z = d.padStart(9, '0');
  let sum = 0; for (let i = 0; i < 9; i++) { let x = +z[i] * (i % 2 + 1); sum += x > 9 ? x - 9 : x; } return sum % 10 === 0 ? z : null; };
function normId(kind, raw) {
  const t = String(raw || '').trim().toLowerCase();
  if (kind === 'g') return /^[^\s@]{1,64}@[^\s@]{1,190}\.[a-z]{2,}$/.test(t) ? 'g:' + t : null;
  if (kind === 'd') return /^u-[a-z]{2,20}$/.test(t) ? 'd:' + t : null;
  if (kind === 'm') { const z = ilId(t); return z ? 'm:' + z : null; }
  return null;
}
function hintOf(id) {
  const [k, v] = [id.slice(0, 1), id.slice(2)];
  if (k === 'g') { const [a, dom] = v.split('@'); return a.slice(0, 2) + '…@' + dom; }
  if (k === 'm') return '••••••' + v.slice(-3);
  return v;
}
const idHash = (env, id) => hmac(env, 'role|' + id);
// a class's key: "ט׳2", "ט' 2", "ט-2", "כיתה ט2" → "ט2" (the same as the app's)
function ttClassKey(name) {
  const k = String(name || '').replace(/^\s*כיתה\s*/, '').replace(/[\s"'׳״`\-/.]/g, '').toLowerCase();
  return /^[א-תa-z]{1,3}\d{0,2}$/.test(k) && k.length <= 6 ? k : null;
}
// a weekly plan as the app sends it, checked and cut: { lessons: [{ day 0–5, lesson 0–15, start, end, subject, info }], days }
function ttPlan(p) {
  if (!p || !Array.isArray(p.lessons) || !p.lessons.length || p.lessons.length > 200) return null;
  const hhmm = v => (/^\d{2}:\d{2}$/.test(String(v || '')) ? String(v) : null), txt = (v, n) => String(v || '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, n);
  const lessons = [];
  for (const l of p.lessons) {
    const day = Number(l.day), lesson = Number(l.lesson);
    if (!Number.isInteger(day) || day < 0 || day > 5 || !Number.isInteger(lesson) || lesson < 0 || lesson > 15) return null;
    const subject = txt(l.subject, 60); if (!subject) return null;
    lessons.push({ day, lesson, start: hhmm(l.start), end: hhmm(l.end), subject, info: txt(l.info, 120) });
  }
  return { lessons, days: [...new Set(lessons.map(l => l.day))].sort() };
}
async function adminSig(env, text) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode('admin|' + env.ADMIN_PASSWORD), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return hexOf(new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(text))));
}
function sameText(a, b) {                          // constant-time compare
  const x = new TextEncoder().encode(String(a)), y = new TextEncoder().encode(String(b));
  let d = x.length ^ y.length; for (let i = 0; i < Math.max(x.length, y.length); i++) d |= (x[i] || 0) ^ (y[i] || 0); return d === 0;
}
const ADMIN_ONLY = new Set(['/admin/set', '/admin/trainer/pair', '/admin/pilot/key']);
// the pilot's daily summary (31.12): asked from the owner's Google Sheet (integrations/bugs/apps-script.gs) with that sheet's code.
// The code is kept only here (D1 trainer_settings 'pilot_key') and never sent back to a browser. Only sums come – no device codes.
const SHEET_URL = 'https://script.google.com/macros/s/AKfycbzL5IQs_8IL_uh0A07P_nnlir61WZ_hDOGHu1Evul6PpUboJa21IHkgY0v4DWiqIqd2/exec';   // the same as js/config.js BUG_REPORT_URL
let pilotCache = null;   // { key, at, data } – one minute
async function pilotSummary(key) {
  if (pilotCache && pilotCache.key === key && Date.now() - pilotCache.at < 60e3) return pilotCache.data;
  let d;
  try { const r = await fetch(SHEET_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ token: 'aluma-read-1', key }), signal: AbortSignal.timeout(12000) }); d = JSON.parse(await r.text()); }
  catch { return { error: 'הגיליון לא ענה. נסו שוב בעוד רגע.' }; }
  if (!d || !d.ok) return d && d.why === 'key' ? { error: 'הקוד לא מתאים לגיליון. מעתיקים אותו שוב מהתפריט אלומה ← קוד לדף הניהול.', bad: true } : { error: 'הסקריפט שבגיליון ישן. צריך להדביק את הגרסה החדשה שלו ולפרסם אותה.' };
  const rows = l => (Array.isArray(l) ? l : []).slice(0, 80).filter(Array.isArray).map(r => [0, 1, 2, 3].map(i => (typeof r[i] === 'number' ? r[i] : String(r[i] ?? '').slice(0, 80))));
  const data = { all: rows(d.all), days: (Array.isArray(d.days) ? d.days : []).filter(x => x && /^20\d\d-\d\d-\d\d$/.test(x.day)).slice(0, 60).map(x => ({ day: x.day, rows: rows(x.rows) })) };
  pilotCache = { key, at: Date.now(), data }; return data;
}
async function adminOf(req, env, strict = false) {  // → { by: 'master' | idh, role: 'admin' | 'dev' } or null; strict = admins only
  const t = req.headers.get('X-Aluma-Admin') || '', [exp, by, sig] = t.split('.');
  if (!exp || !by || !sig || +exp < Date.now() || !sameText(sig, await adminSig(env, `${exp}.${by}`))) return null;
  if (by === 'master') return { by, role: 'admin' };
  const row = await env.DB.prepare("SELECT role FROM roles WHERE idh = ? AND role IN ('admin', 'dev')").bind(by).first();   // the role NOW, not at the login
  return row && (!strict || row.role === 'admin') ? { by, role: row.role } : null;
}
function newCode() {
  const abc = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789', r = crypto.getRandomValues(new Uint8Array(12));
  const s = [...r].map(b => abc[b % abc.length]).join(''); return `${s.slice(0, 4)}-${s.slice(4, 8)}-${s.slice(8)}`;
}
async function rolesRoute(url, req, env, json, who) {
  if (!env.ADMIN_PASSWORD) return json({ error: { message: 'הניהול עוד לא הוגדר בשרת (חסר ADMIN_PASSWORD).' } }, 503);
  await rolesReady(env);
  const raw = await req.text();
  if (raw.length > (url.pathname === '/tt/put' ? 60000 : 2000)) return json({ error: { message: 'הבקשה גדולה מדי.' } }, 413);   // a class timetable is bigger than the other requests
  const b = JSON.parse(raw || '{}');
  const ip = req.headers.get('CF-Connecting-IP') || 'unknown';
  if (url.pathname === '/roles/me') {
    const id = who ? (who.email ? 'g:' + who.email : null) : (/^(d:u-[a-z]{2,20}|m:\d{9})$/.test(b.id || '') ? b.id : null);
    if (!id) return json({ role: 'user', whatsapp: null });
    const h = await idHash(env, id);
    const row = await env.DB.prepare('SELECT role FROM roles WHERE idh = ?').bind(h).first();
    const wa = await env.DB.prepare('SELECT groups FROM wa_access WHERE idh = ?').bind(h).first();
    const test = wa ? ((await env.DB.prepare('SELECT name FROM wa_test ORDER BY added_at LIMIT 10').all()).results || []).map(r => r.name) : [];
    return json({ role: row ? row.role : 'user', whatsapp: wa ? { readOnly: true, groups: JSON.parse(wa.groups), testGroups: test } : null });
  }
  // a device with WhatsApp access reports messages from the TEST groups only (for the admin page's check)
  if (url.pathname === '/wa/test/report') {
    const id = who ? (who.email ? 'g:' + who.email : null) : (/^(d:u-[a-z]{2,20}|m:\d{9})$/.test(b.id || '') ? b.id : null);
    if (!id) return json({ error: { message: 'לא מזוהה.' } }, 401);
    const wa = await env.DB.prepare('SELECT hint FROM wa_access WHERE idh = ?').bind(await idHash(env, id)).first();
    if (!wa) return json({ error: { message: 'אין הרשאת וואטסאפ.' } }, 403);
    const tests = new Set(((await env.DB.prepare('SELECT name FROM wa_test').all()).results || []).map(r => r.name));
    const clean = v => String(v || '').replace(/[\u0000-\u001f]/g, ' ').trim();
    const now = new Date().toISOString();
    let saved = 0;
    for (const it of (Array.isArray(b.items) ? b.items : []).slice(0, 20)) {
      const grp = clean(it.group).slice(0, 60); if (!tests.has(grp)) continue;   // never anything from other groups
      const at = new Date(it.at); if (isNaN(at)) continue;
      const r = await env.DB.prepare('INSERT OR IGNORE INTO wa_test_msgs (grp, sender, text, at, recv_at, who) VALUES (?, ?, ?, ?, ?, ?)')
        .bind(grp, clean(it.from).slice(0, 40), clean(it.text).slice(0, 300), at.toISOString(), now, wa.hint).run();
      saved += (r.meta && r.meta.changes) || 0;
    }
    await env.DB.prepare('DELETE FROM wa_test_msgs WHERE recv_at < ?').bind(new Date(Date.now() - 48 * 3600e3).toISOString()).run();
    return json({ ok: true, saved });
  }
  // ---------- class timetables (22.12, the user) ----------
  // A teacher (as Mashov names them – the app says so; the server cannot check it, the user chose to trust the app, and
  // the admin page shows every uploader and can block one and delete a timetable), a developer or an admin uploads the
  // weekly timetable of a class of their own school; it becomes the default of everyone in that class (a student can
  // choose another one in the settings).
  if (url.pathname.startsWith('/tt/')) {
    const semel = /^\d{1,9}$/.test(String(b.semel || '')) ? String(Number(b.semel)) : null;
    const clsName = String(b.cls || '').replace(/[\u0000-\u001f]/g, '').trim().slice(0, 12);
    const cls = ttClassKey(clsName);
    if (!semel || !cls) return json({ error: { message: 'חסרים סמל מוסד או כיתה.' } }, 400);
    if (url.pathname === '/tt/get') {
      const row = await env.DB.prepare('SELECT cls_name, name, plan, by_kind, at FROM tt_class WHERE semel = ? AND cls = ?').bind(semel, cls).first();
      return json(row ? { plan: JSON.parse(row.plan), name: row.name, cls: row.cls_name, by: row.by_kind, at: row.at } : { plan: null });
    }
    const id = who ? (who.email ? 'g:' + who.email : null) : (/^(d:u-[a-z]{2,20}|m:\d{9})$/.test(b.id || '') ? b.id : null);
    if (!id) return json({ error: { message: 'לא מזוהה.' } }, 401);
    const idh = await idHash(env, id);
    const role = await env.DB.prepare('SELECT role FROM roles WHERE idh = ?').bind(idh).first();
    const staff = role && (role.role === 'dev' || role.role === 'admin');
    const teacher = await env.DB.prepare('SELECT status FROM tt_teachers WHERE idh = ?').bind(idh).first();
    if (!staff && !b.teacher) return json({ error: { message: 'רק מורים, מפתחים ומנהלים יכולים להעלות מערכת לכיתה.' } }, 403);
    if (!staff && teacher && teacher.status === 'blocked') return json({ error: { message: 'מנהל חסם את ההעלאות מהחשבון הזה.' } }, 403);
    const now = new Date().toISOString();
    if (url.pathname === '/tt/delete') {
      const row = await env.DB.prepare('SELECT by_idh FROM tt_class WHERE semel = ? AND cls = ?').bind(semel, cls).first();
      if (!row) return json({ ok: true });
      if (!staff && row.by_idh !== idh) return json({ error: { message: 'אפשר למחוק רק מערכת שהעלית בעצמך.' } }, 403);
      await env.DB.prepare('DELETE FROM tt_class WHERE semel = ? AND cls = ?').bind(semel, cls).run();
      return json({ ok: true });
    }
    if (url.pathname === '/tt/put') {
      const plan = ttPlan(b.plan);
      if (!plan) return json({ error: { message: 'המערכת לא תקינה.' } }, 400);
      const name = String(b.name || 'מערכת שעות').replace(/[\u0000-\u001f]/g, '').slice(0, 80);
      const kind = role && role.role === 'admin' ? 'מנהל' : role && role.role === 'dev' ? 'מפתח' : 'מורה';
      await env.DB.prepare(`INSERT INTO tt_class (semel, cls, cls_name, name, plan, by_idh, by_hint, by_kind, at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT (semel, cls) DO UPDATE SET cls_name = excluded.cls_name, name = excluded.name, plan = excluded.plan, by_idh = excluded.by_idh,
        by_hint = excluded.by_hint, by_kind = excluded.by_kind, at = excluded.at`).bind(semel, cls, clsName, name, JSON.stringify(plan), idh, hintOf(id), kind, now).run();
      if (!staff) {
        const who2 = String(b.who || '').replace(/[\u0000-\u001f]/g, '').slice(0, 40) || hintOf(id);
        await env.DB.prepare(`INSERT INTO tt_teachers (idh, hint, name, semel, status, uploads, first_at, last_at) VALUES (?, ?, ?, ?, 'ok', 1, ?, ?)
          ON CONFLICT (idh) DO UPDATE SET name = excluded.name, semel = excluded.semel, uploads = tt_teachers.uploads + 1, last_at = excluded.last_at`)
          .bind(idh, hintOf(id), who2, semel, now, now).run();
      }
      await audit(env, 'tt:' + hintOf(id), `tt_put ${semel} ${cls}`);
      return json({ ok: true, lessons: plan.lessons.length });
    }
    return json({ error: { message: 'Not found' } }, 404);
  }
  // the admin's control of the class timetables: every teacher who uploaded (block / unblock) and every timetable (delete)
  if (url.pathname === '/admin/tt/list' || url.pathname === '/admin/tt/teacher' || url.pathname === '/admin/tt/delete') {
    const adm = await adminOf(req, env); if (!adm) return json({ error: { message: 'צריך להיכנס שוב לפאנל הניהול.' } }, 401);
    if (url.pathname === '/admin/tt/teacher') {
      const status = b.status === 'blocked' ? 'blocked' : 'ok';
      await env.DB.prepare('UPDATE tt_teachers SET status = ? WHERE idh = ?').bind(status, String(b.idh || '')).run();
      return json({ ok: true, status });
    }
    if (url.pathname === '/admin/tt/delete') {
      await env.DB.prepare('DELETE FROM tt_class WHERE semel = ? AND cls = ?').bind(String(b.semel || ''), ttClassKey(String(b.cls || '')) || '').run();
      return json({ ok: true });
    }
    const teachers = (await env.DB.prepare('SELECT idh, hint, name, semel, status, uploads, first_at, last_at FROM tt_teachers ORDER BY last_at DESC LIMIT 200').all()).results || [];
    const classes = (await env.DB.prepare('SELECT semel, cls, cls_name, name, by_idh, by_hint, by_kind, at, plan FROM tt_class ORDER BY at DESC LIMIT 300').all()).results || [];
    return json({ teachers, classes: classes.map(c => ({ semel: c.semel, cls: c.cls, clsName: c.cls_name, name: c.name, by: c.by_kind, byHint: c.by_hint, byIdh: c.by_idh, at: c.at,
      lessons: (JSON.parse(c.plan).lessons || []).length })) });
  }
  // a Google account that was made an admin / a developer gets into the admin page without a code: the server itself read its
  // e-mail from the Google token. (Demo and Mashov accounts cannot be checked by the server, so they need their code.)
  if (url.pathname === '/admin/auto') {
    if (!who || !who.email) return json({ admin: false });
    const idh = await idHash(env, 'g:' + who.email);
    const row = await env.DB.prepare("SELECT role FROM roles WHERE idh = ? AND role IN ('admin', 'dev')").bind(idh).first();
    if (!row) return json({ admin: false });
    const exp = Date.now() + ADMIN_HOURS * 3600e3;
    return json({ admin: true, master: false, role: row.role, token: `${exp}.${idh}.${await adminSig(env, `${exp}.${idh}`)}`, exp });
  }
  if (url.pathname === '/admin/login') {
    if (!(await take(env, `adm:${ip}`, 30))) return json({ error: { message: 'יותר מדי ניסיונות היום.' } }, 429);
    const secret = String(b.secret || '');
    let by = null, role = 'admin';
    if (secret && sameText(secret, env.ADMIN_PASSWORD)) by = 'master';
    else if (secret.length >= 8) {
      // an admin's / a developer's personal code (as given), or the personal password the admin set in the admin page
      const row = await env.DB.prepare("SELECT idh, role FROM roles WHERE code_h IN (?, ?) AND role IN ('admin', 'dev')").bind(await hmac(env, 'code|' + secret.toUpperCase()), await hmac(env, 'pw|' + secret)).first();
      if (row) { by = row.idh; role = row.role; }
    }
    if (!by) return json({ admin: false });
    const exp = Date.now() + ADMIN_HOURS * 3600e3;
    await audit(env, 'admin:' + by.slice(0, 16), 'admin_login');
    return json({ admin: true, master: by === 'master', role, token: `${exp}.${by}.${await adminSig(env, `${exp}.${by}`)}`, exp });
  }
  const adm = await adminOf(req, env);
  if (!adm) return json({ error: { message: 'צריך להיכנס שוב לפאנל הניהול.' } }, 401);
  if (adm.role !== 'admin' && ADMIN_ONLY.has(url.pathname)) return json({ error: { message: 'את זה יכול לעשות רק מנהל.' } }, 403);
  if (url.pathname === '/admin/pilot/summary') {
    await trainerReady(env);
    const k = await env.DB.prepare("SELECT v FROM trainer_settings WHERE k = 'pilot_key'").first();
    return json(k ? { set: true, ...await pilotSummary(k.v) } : { set: false });
  }
  if (url.pathname === '/admin/pilot/key') {   // kept only if the sheet accepts it
    const key = String(b.key || '').trim(); if (!/^[0-9a-f]{64}$/.test(key)) return json({ error: { message: 'זה לא נראה כמו הקוד מהגיליון (64 תווים).' } }, 400);
    const d = await pilotSummary(key); if (d.error) return json({ error: { message: d.error } }, 400);
    await trainerReady(env); await env.DB.prepare("INSERT OR REPLACE INTO trainer_settings (k, v) VALUES ('pilot_key', ?)").bind(key).run();
    await audit(env, 'admin:' + adm.by, 'pilot_sheet_connected'); return json({ set: true, ...d });
  }
  // the trainer's key: made here once (a new one replaces the old one), handed to the trainer, kept only as a hash
  if (url.pathname === '/admin/trainer/pair') {
    await trainerReady(env);
    const key = hexOf(crypto.getRandomValues(new Uint8Array(32)));
    await env.DB.batch([env.DB.prepare('DELETE FROM trainer_keys'),
      env.DB.prepare('INSERT INTO trainer_keys (hash, created_at, created_by) VALUES (?, ?, ?)').bind(await sha256('trainer|' + key), new Date().toISOString(), adm.by.slice(0, 16))]);
    await audit(env, 'admin:' + adm.by.slice(0, 16), 'trainer_paired');
    return json({ key });
  }
  // the trainer's results waiting for approval: the list, and approve / reject (lessons) or ignore (special cases).
  // An approved lesson's words go live at once (router_trainer → /router/vocab). Special cases are taught on the PC only.
  if (url.pathname === '/admin/trainer/pending') {
    await trainerReady(env);
    const rows = (await env.DB.prepare("SELECT id, kind, q, intent, keys, info, night, at FROM trainer_pending WHERE status = 'open' ORDER BY at DESC, id LIMIT 500").all()).results || [];
    return json({ items: rows.map(r => ({ ...r, keys: JSON.parse(r.keys), info: JSON.parse(r.info) })) });
  }
  // the PC's trainer from the phone: its last state, and start (until an hour, no question limit) / stop
  if (url.pathname === '/admin/trainer/remote') {
    await trainerReady(env);
    const r = await env.DB.prepare("SELECT status, at FROM trainer_remote WHERE k = 'pc'").first();
    const c = await env.DB.prepare('SELECT cmd, until, at FROM trainer_cmd WHERE taken_at IS NULL AND at > ? ORDER BY id DESC LIMIT 1').bind(new Date(Date.now() - 30 * 60e3).toISOString()).first();
    return json({ status: r ? JSON.parse(r.status) : null, at: r ? r.at : null, waiting: c || null, now: new Date().toISOString() });
  }
  if (url.pathname === '/admin/trainer/command') {
    await trainerReady(env);
    const cmd = ['start', 'stop'].includes(b.cmd) ? b.cmd : null, until = Number.isInteger(b.until) && b.until >= 0 && b.until <= 23 ? b.until : null;
    if (!cmd || (cmd === 'start' && until === null)) return json({ error: { message: 'cmd' } }, 400);
    const by = adm.by === 'master' ? 'master' : adm.by.slice(0, 16), now = new Date().toISOString();
    await env.DB.batch([env.DB.prepare('DELETE FROM trainer_cmd WHERE taken_at IS NULL OR at < ?').bind(new Date(Date.now() - 2 * 86400e3).toISOString()),   // the newest command replaces one not taken yet
      env.DB.prepare('INSERT INTO trainer_cmd (cmd, until, at, by) VALUES (?, ?, ?, ?)').bind(cmd, until, now, by)]);
    await audit(env, 'admin:' + by, 'trainer_' + cmd);
    return json({ ok: true });
  }
  // the server's automatic review: on / off, run it now on every open item, and what it decided in the last 7 days
  if (url.pathname === '/admin/trainer/auto') {
    await trainerReady(env);
    const by = adm.by === 'master' ? 'master' : adm.by.slice(0, 16);
    if (typeof b.on === 'boolean') { await env.DB.prepare("INSERT OR REPLACE INTO trainer_settings (k, v) VALUES ('auto', ?)").bind(b.on ? 'on' : 'off').run(); await audit(env, 'admin:' + by, 'trainer_auto_' + (b.on ? 'on' : 'off')); }
    const ran = b.run ? await autoReview(env) : null;
    const recent = (await env.DB.prepare("SELECT id, kind, q, intent, keys, info, decided_at FROM trainer_pending WHERE decided_by = 'auto' AND decided_at > ? ORDER BY decided_at DESC LIMIT 200").bind(new Date(Date.now() - 7 * 86400e3).toISOString()).all()).results || [];
    return json({ on: await autoOn(env), ran, recent: recent.map(r => ({ ...r, keys: JSON.parse(r.keys), info: JSON.parse(r.info || '{}') })) });
  }
  // undo an automatic decision: the item is open again (waits for a person) and the automatic review leaves it alone
  if (url.pathname === '/admin/trainer/undo') {
    await trainerReady(env);
    const ids = (Array.isArray(b.ids) ? b.ids : []).map(String).filter(x => /^[\w-]{4,40}$/.test(x)).slice(0, 50);
    const rows = ids.length ? ((await env.DB.prepare("SELECT id, info FROM trainer_pending WHERE decided_by = 'auto' AND status != 'open' AND id IN (SELECT value FROM json_each(?))").bind(JSON.stringify(ids)).all()).results || []) : [];
    const st = rows.map(r => { let info = {}; try { info = JSON.parse(r.info || '{}') || {}; } catch { /* {} */ } info.auto = { ...(info.auto || {}), undone: true };
      return env.DB.prepare("UPDATE trainer_pending SET status = 'open', decided_at = NULL, decided_by = NULL, info = ? WHERE id = ?").bind(JSON.stringify(info), r.id); });
    if (st.length) { await env.DB.batch(st); await audit(env, 'admin:' + (adm.by === 'master' ? 'master' : adm.by.slice(0, 16)), 'trainer_auto_undo'); }
    return json({ ok: true, done: st.length });
  }
  if (url.pathname === '/admin/trainer/decide') {
    await trainerReady(env);
    const action = { approve: 'approved', reject: 'rejected', ignore: 'ignored' }[b.action];
    if (!action) return json({ error: { message: 'action' } }, 400);
    const ids = (Array.isArray(b.ids) ? b.ids : []).map(String).filter(x => /^[\w-]{4,40}$/.test(x)).slice(0, 50);
    const lessonsOnly = action !== 'ignored';
    const rows = b.all ? ((await env.DB.prepare(`SELECT id, kind, intent, keys, info FROM trainer_pending WHERE status = 'open' AND kind ${lessonsOnly ? "= 'lesson'" : "!= 'lesson'"} LIMIT 500`).all()).results || [])
      : ids.length ? ((await env.DB.prepare(`SELECT id, kind, intent, keys, info FROM trainer_pending WHERE status = 'open' AND id IN (${ids.map(() => '?').join(',')})`).bind(...ids).all()).results || []) : [];
    const ok = rows.filter(r => (r.kind === 'lesson') === lessonsOnly), now = new Date().toISOString(), by = adm.by === 'master' ? 'master' : adm.by.slice(0, 16);
    const words = action === 'approved' ? ok.flatMap(r => [...JSON.parse(r.keys).filter(k => /^~?[\u05D0-\u05EA]{2,20}$/.test(k) && !routerBlocked(k) && ROUTER_TOPICS.has(r.intent)).map(k => [k, r.intent]),
      ...((JSON.parse(r.info || '{}').common) || []).filter(commonOk).map(k => [k, 'common'])]) : [];
    await env.DB.batch([...ok.map(r => env.DB.prepare("UPDATE trainer_pending SET status = ?, decided_at = ?, decided_by = ? WHERE id = ? AND status = 'open'").bind(action, now, by, r.id)),
      ...words.map(([k, it]) => env.DB.prepare('INSERT OR REPLACE INTO router_trainer (word, intent, at) VALUES (?, ?, ?)').bind(k, it, now))]);
    if (words.length) vocabCache = null;
    if (ok.length) await audit(env, 'admin:' + by, 'trainer_' + action);
    return json({ ok: true, done: ok.length, words: words.length });
  }
  if (url.pathname === '/admin/roles') {
    const rows = (await env.DB.prepare('SELECT idh, kind, hint, role, updated_at FROM roles ORDER BY updated_at DESC LIMIT 500').all()).results || [];
    return json({ roles: rows.map(r => ({ ...r, me: r.idh === adm.by })), master: adm.by === 'master', canSet: adm.role === 'admin' });
  }
  // an admin sets a personal password (instead of the code they were given). The main password is the ADMIN_PASSWORD secret.
  if (url.pathname === '/admin/password') {
    if (adm.by === 'master') return json({ error: { message: 'הסיסמה הראשית נקבעת ב-Cloudflare (ADMIN_PASSWORD). אפשר להגדיר כאן סיסמה אישית רק למנהל.' } }, 400);
    const pw = String(b.password || '');
    if (pw.length < 8 || pw.length > 100) return json({ error: { message: 'הסיסמה צריכה להיות באורך 8 תווים לפחות.' } }, 400);
    if (sameText(pw, env.ADMIN_PASSWORD)) return json({ error: { message: 'בחרו סיסמה אחרת.' } }, 400);
    await env.DB.prepare("UPDATE roles SET code_h = ?, updated_at = ? WHERE idh = ? AND role IN ('admin', 'dev')").bind(await hmac(env, 'pw|' + pw), new Date().toISOString(), adm.by).run();
    await audit(env, 'admin:' + adm.by.slice(0, 16), 'admin_password_set');
    return json({ ok: true });
  }
  // WhatsApp access: only reading. groups [] = the user picks the groups; a list = only those (names as in WhatsApp)
  if (url.pathname === '/admin/wa/list') {
    const rows = (await env.DB.prepare('SELECT idh, kind, hint, groups, updated_at FROM wa_access ORDER BY updated_at DESC LIMIT 500').all()).results || [];
    return json({ rows: rows.map(r => ({ ...r, groups: JSON.parse(r.groups) })) });
  }
  // test groups (admin): the list, the messages that arrived in the last 48 hours, add / remove a group
  if (url.pathname === '/admin/wa/test/list') {
    await env.DB.prepare('DELETE FROM wa_test_msgs WHERE recv_at < ?').bind(new Date(Date.now() - 48 * 3600e3).toISOString()).run();
    const groups = ((await env.DB.prepare('SELECT name, added_at FROM wa_test ORDER BY added_at').all()).results || []);
    const msgs = ((await env.DB.prepare('SELECT grp, sender, text, at, recv_at, who FROM wa_test_msgs ORDER BY recv_at DESC, id DESC LIMIT 30').all()).results || []);
    return json({ groups, msgs });
  }
  if (url.pathname === '/admin/wa/test/set') {
    const name = String(b.name || '').replace(/[\u0000-\u001f]/g, '').trim();
    if (!name || name.length > 60) return json({ error: { message: 'שם הקבוצה – עד 60 תווים.' } }, 400);
    const by = adm.by === 'master' ? 'master' : adm.by.slice(0, 16);
    if (b.remove) {
      await env.DB.prepare('DELETE FROM wa_test WHERE name = ?').bind(name).run();
      await env.DB.prepare('DELETE FROM wa_test_msgs WHERE grp = ?').bind(name).run();
      await audit(env, 'admin:' + by, 'wa_test_removed'); return json({ ok: true });
    }
    const n = await env.DB.prepare('SELECT COUNT(*) AS n FROM wa_test').first();
    if (n && n.n >= 10) return json({ error: { message: 'עד 10 קבוצות בדיקה.' } }, 400);
    await env.DB.prepare('INSERT OR IGNORE INTO wa_test (name, added_at, added_by) VALUES (?, ?, ?)').bind(name, new Date().toISOString(), by).run();
    await audit(env, 'admin:' + by, 'wa_test_added');
    return json({ ok: true });
  }
  if (url.pathname === '/admin/wa/set') {
    let idh = typeof b.idh === 'string' && /^[0-9a-f]{32}$/.test(b.idh) ? b.idh : null, id = null;
    if (!idh) { id = normId(b.kind, b.id); if (!id) return json({ error: { message: b.kind === 'm' ? 'מספר תעודת הזהות לא תקין.' : 'המזהה לא תקין.' } }, 400); idh = await idHash(env, id); }
    const by = adm.by === 'master' ? 'master' : adm.by.slice(0, 16);
    if (b.remove) { await env.DB.prepare('DELETE FROM wa_access WHERE idh = ?').bind(idh).run(); await audit(env, 'admin:' + by, 'wa_removed'); return json({ ok: true }); }
    const groups = [...new Set((Array.isArray(b.groups) ? b.groups : []).map(g => String(g).replace(/[\u0000-\u001f]/g, '').trim()).filter(Boolean))];
    // no groups = the user chooses the groups after connecting; groups = the user may choose only among these
    if (groups.length > 20 || groups.some(g => g.length > 60)) return json({ error: { message: 'עד 20 קבוצות, עד 60 תווים לשם.' } }, 400);
    const old = await env.DB.prepare('SELECT kind, hint FROM wa_access WHERE idh = ?').bind(idh).first();
    if (!old && !id) return json({ error: { message: 'לא נמצא.' } }, 404);
    await env.DB.prepare(`INSERT INTO wa_access (idh, kind, hint, groups, updated_at, updated_by) VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT(idh) DO UPDATE SET groups = excluded.groups, updated_at = excluded.updated_at, updated_by = excluded.updated_by`)
      .bind(idh, old ? old.kind : id.slice(0, 1), old ? old.hint : hintOf(id), JSON.stringify(groups), new Date().toISOString(), by).run();
    await audit(env, 'admin:' + by, 'wa_set');
    return json({ ok: true });
  }
  if (url.pathname === '/admin/set') {
    const role = String(b.role || '');
    if (!ROLE_SET.has(role)) return json({ error: { message: 'תפקיד לא מוכר.' } }, 400);
    let idh = typeof b.idh === 'string' && /^[0-9a-f]{32}$/.test(b.idh) ? b.idh : null, id = null;
    if (!idh) { id = normId(b.kind, b.id); if (!id) return json({ error: { message: b.kind === 'm' ? 'מספר תעודת הזהות לא תקין.' : 'המזהה לא תקין.' } }, 400); idh = await idHash(env, id); }
    if (idh === adm.by && role !== 'admin') return json({ error: { message: 'אי אפשר להוריד את ההרשאה של עצמך.' } }, 400);
    const now = new Date().toISOString(), by = adm.by === 'master' ? 'master' : adm.by.slice(0, 16);
    if (role === 'user') {
      await env.DB.prepare('DELETE FROM roles WHERE idh = ?').bind(idh).run();
      await audit(env, 'admin:' + by, 'role_removed'); return json({ ok: true });
    }
    const old = await env.DB.prepare('SELECT * FROM roles WHERE idh = ?').bind(idh).first();
    if (!old && !id) return json({ error: { message: 'לא נמצא.' } }, 404);
    let code = null, codeH = old ? old.code_h : null;
    if (!codeH || b.newCode) { code = newCode(); codeH = await hmac(env, 'code|' + code); }
    await env.DB.prepare(`INSERT INTO roles (idh, kind, hint, role, code_h, updated_at, updated_by) VALUES (?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(idh) DO UPDATE SET role = excluded.role, code_h = excluded.code_h, updated_at = excluded.updated_at, updated_by = excluded.updated_by`)
      .bind(idh, old ? old.kind : id.slice(0, 1), old ? old.hint : hintOf(id), role, codeH, now, by).run();
    await audit(env, 'admin:' + by, `role_${role}`);
    return json({ ok: true, code });
  }
  return json({ error: { message: 'Not found' } }, 404);
}
