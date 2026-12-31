// Sync of a real Google account's conversations and memories with Aluma's server (D1).
// Demo accounts never leave the browser. Failures are silent: the browser copy still works.
import { GEMINI_PROXY_URL as URL_ } from './config.js';
import * as AI from './gemini.js';
// aluma-mashov (real Mashov data on the user's computer): nothing is sent from here to Aluma's server (the learned words are only downloaded – routerVocab)
const GEMINI_PROXY_URL = globalThis.ALUMA_MASHOV ? '' : URL_;
import * as G from './google.js';
import { db, save } from './store.js';

const on = () => !globalThis.ALUMA_MASHOV && !!(GEMINI_PROXY_URL && G.accessToken());   // Mashov mode: nothing leaves this computer
async function req(method, path, body) {
  const r = await fetch(`${GEMINI_PROXY_URL}/db/${path}`, { method, headers: { Authorization: `Bearer ${G.accessToken()}`, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  if (!r.ok) throw new Error(String(r.status));
  return r.json();
}
export const status = { last: null, error: null };

export async function pull(userId) {
  if (!on()) return;
  try {
    const [c, m, g] = await Promise.all([req('GET', 'convs'), req('GET', 'memories'), req('GET', 'game').catch(() => ({}))]);
    const key = `${userId}|${userId}`;
    if (c.data && Array.isArray(c.data)) { (db().convs = db().convs || {})[key] = c.data; }
    if (m.data && Array.isArray(m.data)) db().memories[userId] = m.data;
    if (g.data && typeof g.data === 'object') restoreGame(userId, g.data);
    save(); status.last = new Date().toISOString(); status.error = null;
  } catch (e) { status.error = e.message; }
}
let timer = null;
export function push(userId) {
  if (!on()) return;
  clearTimeout(timer);
  timer = setTimeout(async () => {
    try {
      const key = `${userId}|${userId}`;
      const convs = ((db().convs || {})[key] || []).slice(0, 30);
      await Promise.all([req('PUT', 'convs', convs), req('PUT', 'memories', db().memories[userId] || []), req('PUT', 'game', gameDoc(userId))]);
      status.last = new Date().toISOString(); status.error = null;
    } catch (e) { status.error = e.message; }
  }, 1500);
}
export async function wipe() { if (on()) { try { await fetch(`${GEMINI_PROXY_URL}/db/me`, { method: 'DELETE', headers: { Authorization: `Bearer ${G.accessToken()}` } }); } catch { /* ignore */ } } }

// rewards, practice progress, own paths, projects and the interests questionnaire of a real account
function gameDoc(userId) {
  const mine = Object.values(db().paths || {}).filter(p => p.ownerId === userId).slice(-20);
  return { game: (db().game || {})[userId] || null, learn: (db().learn || {})[userId] || null, paths: mine,
    projects: (db().projects || []).filter(p => p.studentId === userId), interests: (db().interests || {})[userId] || null };
}
function restoreGame(userId, d) {
  if (d.game) (db().game = db().game || {})[userId] = d.game;
  if (d.learn) (db().learn = db().learn || {})[userId] = d.learn;
  if (Array.isArray(d.paths)) { db().paths = db().paths || {}; d.paths.forEach(p => { if (p && p.id && p.ownerId === userId) db().paths[p.id] = p; }); }
  if (Array.isArray(d.projects)) db().projects = (db().projects || []).filter(p => p.studentId !== userId).concat(d.projects.filter(p => p && p.studentId === userId));
  if (d.interests) (db().interests = db().interests || {})[userId] = d.interests;
}
// class view for real accounts: the server checks with Google Classroom that the user is in the course
export async function shareGame(courseId, profile) {
  if (!on()) return;
  try { await fetch(`${GEMINI_PROXY_URL}/game/share`, { method: 'POST', headers: { Authorization: `Bearer ${G.accessToken()}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ courseId, profile }) }); } catch { /* ignore */ }
}
export async function classGame(courseId) {
  if (!on()) return null;
  try { const r = await fetch(`${GEMINI_PROXY_URL}/game/class/${encodeURIComponent(courseId)}`, { headers: { Authorization: `Bearer ${G.accessToken()}` } }); if (!r.ok) return null; return (await r.json()).members || []; }
  catch { return null; }
}

// card trading between members of one Classroom course (the server checks membership with Google)
const tradeCall = async (path, body) => {
  if (!on()) throw new Error('צריך להתחבר עם Google כדי להחליף קלפים.');
  let r;
  try { r = await fetch(`${GEMINI_PROXY_URL}${path}`, { method: body ? 'POST' : 'GET', headers: { Authorization: `Bearer ${G.accessToken()}`, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined }); }
  catch { throw new Error('אין חיבור לשרת כרגע. נסו שוב עוד מעט.'); }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error((j.error && j.error.message) || 'ההחלפה לא הצליחה.');
  return j;
};
export const tradeOffer = (courseId, to, give, want) => tradeCall('/game/trade', { courseId, to, give, want });
export const tradeAct = (courseId, id, action) => tradeCall(`/game/trade/${encodeURIComponent(id)}`, { courseId, action });
export async function tradeList(courseId) { try { return (await tradeCall(`/game/trades/${encodeURIComponent(courseId)}`)).trades || []; } catch { return null; } }

// ---------- shared learning of the fast-answer router ----------
// Works for demo visitors too (counted per network); signed-in users are counted per account.
// What is sent: a topic and a few word stems, e.g. { intent: 'assignments', keys: ['חיבור', '~חבר'] }.
const authHeader = () => (G.accessToken() ? { Authorization: `Bearer ${G.accessToken()}` } : {});
// In the Mashov apps (31.12, the user's choice): the approved words are only DOWNLOADED – no account, no question, nothing is sent
// (routerVote below stays off there). The last list is kept on the device for when there is no internet.
const VOCAB = 'aluma-vocab';
export const keptVocab = () => { try { return JSON.parse(localStorage.getItem(VOCAB)); } catch { return null; } };
export async function routerVocab() {
  if (globalThis.ALUMA_MASHOV) {
    try { const d = await AI.serverGet('/router/vocab'), v = d && d.vocab; if (!v || typeof v !== 'object') return null; try { localStorage.setItem(VOCAB, JSON.stringify(v)); } catch { /* full */ } return v; }
    catch { return null; }
  }
  if (!GEMINI_PROXY_URL) return null;
  try { const r = await fetch(`${GEMINI_PROXY_URL}/router/vocab`, { headers: authHeader() }); if (!r.ok) return null; return (await r.json()).vocab || null; }
  catch { return null; }
}
export function routerVote(payload) {
  if (!GEMINI_PROXY_URL) return;
  fetch(`${GEMINI_PROXY_URL}/router/learn`, { method: 'POST', headers: { ...authHeader(), 'Content-Type': 'application/json' }, body: JSON.stringify(payload), keepalive: true }).catch(() => {});
}

// ---------- pilot metrics: one anonymous counter per event (no text, no names) ----------
const METRIC_OK = new Set(['visit', 'question_fast', 'question_ai', 'lesson_done', 'path_created', 'tool_used', 'reminders_opened']);
export function metric(e) {
  if (globalThis.ALUMA_MASHOV || !GEMINI_PROXY_URL || !METRIC_OK.has(e) || (typeof navigator !== 'undefined' && navigator.webdriver)) return;
  try { fetch(`${GEMINI_PROXY_URL}/metrics/event`, { method: 'POST', headers: { ...authHeader(), 'Content-Type': 'application/json' }, body: JSON.stringify({ e }), keepalive: true }).catch(() => {}); } catch { /* ignore */ }
}
export async function metrics(days = 30) {
  if (!GEMINI_PROXY_URL) return null;
  try { const r = await fetch(`${GEMINI_PROXY_URL}/metrics?days=${days}`); return r.ok ? await r.json() : null; } catch { return null; }
}
