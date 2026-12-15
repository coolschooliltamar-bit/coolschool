// Roles from the server: developer (dev) and admin. See aluma/server/worker.js (rolesRoute).
// - My role: Google accounts are identified by the server from the Google token (their e-mail);
//   demo accounts send d:<user id>, Mashov accounts m:<ID number>. dev/admin turn on the developer view.
// - Admin panel: typing ADMIN_PASSWORD (or a personal admin code) in the custom Gemini key field gives
//   a 12-hour admin token, kept in this tab only (sessionStorage).
import { GEMINI_PROXY_URL } from './config.js';
import * as G from './google.js';
import * as AI from './gemini.js';

const TOKEN = 'aluma-admin';
const call = async (path, body, admin) => {
  const headers = {};
  if (G.accessToken() && !globalThis.ALUMA_MASHOV) headers.Authorization = `Bearer ${G.accessToken()}`;
  if (admin) headers['X-Aluma-Admin'] = admin;
<<<<<<< HEAD
  const { ok, status, data: d } = await AI.serverPost(path, body, headers);
  if (!ok) { const e = new Error((d.error && d.error.message) || `שגיאה (${status})`); e.status = status; throw e; }
=======
  let r;
  try { r = await fetch(GEMINI_PROXY_URL + path, { method: 'POST', headers, body: JSON.stringify(body || {}) }); }
  catch { const e = new Error('אין חיבור לשרת של אלומה. בדקו את האינטרנט – ואם יש בטלפון סינון (כמו רימון) או VPN, ייתכן שהוא חוסם את השרת.'); e.status = 0; throw e; }
  const d = await r.json().catch(() => ({}));
  if (!r.ok) { const e = new Error((d.error && d.error.message) || `שגיאה (${r.status})`); e.status = r.status; throw e; }
>>>>>>> main
  return d;
};
export const myId = ctx => (ctx.mashovId ? 'm:' + ctx.mashovId : ctx.live ? null : 'd:' + ctx.userId);   // Mashov accounts are live too: their ID number
// what an admin allowed this account beyond its role: WhatsApp (read only, these groups) – filled by myRole()
export const access = { whatsapp: null };
export async function myRole(ctx) {
  if (!GEMINI_PROXY_URL) return 'user';
  try { const d = await call('/roles/me', { id: myId(ctx) }); access.whatsapp = d.whatsapp || null; return d.role || 'user'; } catch { return null; }   // null = unknown (offline)
}
export function token() {
  try { const t = JSON.parse(sessionStorage.getItem(TOKEN) || 'null'); return t && t.exp > Date.now() ? t : null; } catch { return null; }
}
export function leave() { try { sessionStorage.removeItem(TOKEN); } catch { /* ignore */ } }
// true = admin, false = not a password/code
export async function login(secret) {
  const d = await call('/admin/login', { secret });
  if (!d.admin) return false;
  try { sessionStorage.setItem(TOKEN, JSON.stringify({ token: d.token, exp: d.exp, master: d.master })); } catch { /* ignore */ }
  return true;
}
// a Google account that is an admin: straight in (the server checks the account itself)
export async function auto() {
  try {
    const d = await call('/admin/auto', {});
    if (!d.admin) return false;
    try { sessionStorage.setItem(TOKEN, JSON.stringify({ token: d.token, exp: d.exp, master: false })); } catch { /* ignore */ }
    return true;
  } catch { return false; }
}
const withToken = async (path, body) => {
  const t = token(); if (!t) { const e = new Error('צריך להיכנס שוב לפאנל הניהול.'); e.status = 401; throw e; }
  try { return await call(path, body, t.token); } catch (e) { if (e.status === 401) leave(); throw e; }
};
export const list = () => withToken('/admin/roles');
export const set = body => withToken('/admin/set', body);
export const setPassword = password => withToken('/admin/password', { password });
export const waList = () => withToken('/admin/wa/list');
export const waSet = body => withToken('/admin/wa/set', body);
// test groups: the admin's own groups for checking that Aluma receives WhatsApp messages
export const waTestList = () => withToken('/admin/wa/test/list');
export const waTestSet = body => withToken('/admin/wa/test/set', body);
// a device with WhatsApp access: report messages from the TEST groups only (the server keeps them 48 hours, for the admin)
export const reportTest = (ctx, items) => call('/wa/test/report', { id: myId(ctx), items });
