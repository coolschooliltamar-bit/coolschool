// Roles from the server: developer (dev) and admin. See aluma/server/worker.js (rolesRoute).
// - My role: Google accounts are identified by the server from the Google token (their e-mail);
//   demo accounts send d:<user id>, Mashov accounts m:<ID number>. dev/admin turn on the developer view.
// - Admin panel: typing ADMIN_PASSWORD (or a personal admin code) in the custom Gemini key field gives
//   a 12-hour admin token, kept in this tab only (sessionStorage). A developer's own code opens the page too, but not
//   changing roles / publishing versions (the server checks; isAdmin() only hides what would be refused).
import { GEMINI_PROXY_URL } from './config.js';
import * as G from './google.js';
import * as AI from './gemini.js';

const TOKEN = 'aluma-admin';
const call = async (path, body, admin) => {
  const headers = {};
  if (G.accessToken() && !globalThis.ALUMA_MASHOV) headers.Authorization = `Bearer ${G.accessToken()}`;
  if (admin) headers['X-Aluma-Admin'] = admin;
  let res;
  try { res = await AI.serverPost(path, body, headers); }
  catch { const e = new Error('אין חיבור לשרת של אלומה. בדקו את האינטרנט – ואם יש בטלפון סינון (כמו רימון) או VPN, ייתכן שהוא חוסם את השרת.'); e.status = 0; throw e; }
  const { ok, status, data: d } = res;
  if (!ok) { const e = new Error((d.error && d.error.message) || `שגיאה (${status})`); e.status = status; throw e; }
  return d;
};
export const myId = ctx => (ctx.mashovId ? 'm:' + ctx.mashovId : ctx.live ? null : 'd:' + ctx.userId);   // Mashov accounts are live too: their ID number
// what an admin allowed this account beyond its role: WhatsApp (read only, these groups) – filled by myRole()
export const access = { whatsapp: null };
// the last WhatsApp access the server gave each account on this device – used when the server can't be reached
// (no internet). Kept by the account's Mashov / demo user id (not the ID number); only group names, no messages.
const ACCESS_CACHE = 'aluma-access-cache';
const cacheAll = () => { try { return JSON.parse(localStorage.getItem(ACCESS_CACHE) || '{}') || {}; } catch { return {}; } };
const cacheSet = (k, v) => { try { const all = cacheAll(); all[k] = v; localStorage.setItem(ACCESS_CACHE, JSON.stringify(all)); } catch { /* ignore */ } };
export async function myRole(ctx) {
  if (!GEMINI_PROXY_URL) return 'user';
  const k = ctx && ctx.userId;
  try { const d = await call('/roles/me', { id: myId(ctx) }); access.whatsapp = d.whatsapp || null; if (k) cacheSet(k, { whatsapp: access.whatsapp }); return d.role || 'user'; }
  catch { const c = k && cacheAll()[k]; if (c) access.whatsapp = c.whatsapp || null; return null; }   // null = unknown (offline)
}
export function token() {
  try { const t = JSON.parse(sessionStorage.getItem(TOKEN) || 'null'); return t && t.exp > Date.now() ? t : null; } catch { return null; }
}
export const isAdmin = () => { const t = token(); return !!t && t.role !== 'dev'; };
export function leave() { try { sessionStorage.removeItem(TOKEN); } catch { /* ignore */ } }
// true = admin, false = not a password/code
export async function login(secret) {
  const d = await call('/admin/login', { secret });
  if (!d.admin) return false;
  try { sessionStorage.setItem(TOKEN, JSON.stringify({ token: d.token, exp: d.exp, master: d.master, role: d.role || 'admin' })); } catch { /* ignore */ }
  return true;
}
// a Google account that is an admin / a developer: straight in (the server checks the account itself)
export async function auto() {
  try {
    const d = await call('/admin/auto', {});
    if (!d.admin) return false;
    try { sessionStorage.setItem(TOKEN, JSON.stringify({ token: d.token, exp: d.exp, master: false, role: d.role || 'admin' })); } catch { /* ignore */ }
    return true;
  } catch { return false; }
}
const withToken = async (path, body) => {
  const t = token(); if (!t) { const e = new Error('צריך להיכנס שוב לפאנל הניהול.'); e.status = 401; throw e; }
  try { return await call(path, body, t.token); } catch (e) { if (e.status === 401) leave(); throw e; }
};
export const admin = withToken;   // other admin requests (app-files.js)
export const list = () => withToken('/admin/roles');
export const set = body => withToken('/admin/set', body);
export const setPassword = password => withToken('/admin/password', { password });
// test groups: the admin's own groups for checking that Aluma receives WhatsApp messages
export const waTestList = () => withToken('/admin/wa/test/list');
export const waTestSet = body => withToken('/admin/wa/test/set', body);
// the pilot's daily summary, from the team's Google Sheet; the sheet's code goes to the server once and never comes back
export const pilotSummary = () => withToken('/admin/pilot/summary');
export const pilotKey = key => withToken('/admin/pilot/key', { key });
// Aluma's trainer (a PC app): the night's results waiting for approval – the list, and approve / reject / ignore
export const trainerPending = () => withToken('/admin/trainer/pending');
export const trainerDecide = body => withToken('/admin/trainer/decide', body);
// the PC's trainer from the phone: its last state, and start (until an hour, no question limit) / stop
export const trainerRemote = () => withToken('/admin/trainer/remote');
export const trainerCommand = body => withToken('/admin/trainer/command', body);
// the server's automatic review (it only rejects clear junk): on / off / run now + its decisions of 7 days, and undo
export const trainerAuto = (body = {}) => withToken('/admin/trainer/auto', body);
export const trainerUndo = body => withToken('/admin/trainer/undo', body);
// how many wait – only a number, no login (the admin's reminder inside Aluma)
export async function trainerWaiting() {
  if (!GEMINI_PROXY_URL) return null;
  try { return await call('/router/trainer/waiting', {}); } catch { return null; }
}
// a device with WhatsApp access: report messages from the TEST groups only (the server keeps them 48 hours, for the admin)
export const reportTest = (ctx, items) => call('/wa/test/report', { id: myId(ctx), items });

// ---------- class timetables (22.12): a teacher / developer / admin uploads a class's weekly timetable; the class reads it ----------
export const ttGet = (semel, cls) => call('/tt/get', { semel, cls });
export const ttPut = (ctx, body) => call('/tt/put', { id: myId(ctx), ...body });
export const ttDelete = (ctx, semel, cls, teacher) => call('/tt/delete', { id: myId(ctx), semel, cls, teacher });
// the admin's control: every teacher who uploaded (block / unblock) and every class timetable (delete)
export const ttList = () => withToken('/admin/tt/list');
export const ttTeacher = (idh, status) => withToken('/admin/tt/teacher', { idh, status });
export const ttAdminDelete = (semel, cls) => withToken('/admin/tt/delete', { semel, cls });
