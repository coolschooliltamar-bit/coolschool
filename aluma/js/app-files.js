// App versions on Aluma's server (aluma/server/app-files.js): everyone sees and downloads them, an admin uploads new ones.
import { GEMINI_PROXY_URL } from './config.js';
import * as Roles from './roles.js';

const BETA = () => globalThis.ALUMA_BETA === true;           // "אלומה נסיונות": only its own versions, never the regular app's
export const kinds = () => (BETA() ? ['android-beta', 'windows-beta'] : ['android', 'windows']);
let fresh = false;                                          // did the last check reach the server?
let list = null;                                            // null = not known (no server / no internet): config.js MASHOV_APP is used
const SEEN = 'aluma-appver-seen';
export async function load() {
  if (!GEMINI_PROXY_URL) return null;
  fresh = false;
  try {
    const ctrl = new AbortController(), t = setTimeout(() => ctrl.abort(), 8000);
    const r = await fetch(GEMINI_PROXY_URL + '/app/versions' + (BETA() ? '?beta=1' : ''), { signal: ctrl.signal }).finally(() => clearTimeout(t));
    if (r.ok) { list = (await r.json()).versions || []; fresh = true; }
  } catch { /* keep what we know */ }
  return list;
}
export const versions = app => (list || []).filter(v => v.app === app);
export const latest = app => versions(app)[0] || null;
export const link = v => `${GEMINI_PROXY_URL}/app/file/${encodeURIComponent(v.id)}/${encodeURIComponent(v.file)}`;
// the app this page runs in: { app: 'android' | 'windows', version: '2026.1230.1750' }, written by the app's build
// (window.ALUMA_APP). null on the site; version '' = an app built before the versions were written into it.
export const inApp = () => !!(globalThis.Capacitor || globalThis.ALUMA_MASHOV);
export function installed() {
  const a = globalThis.ALUMA_APP || {};
  if (!inApp()) return null;
  return { app: (APPS.includes(a.app) ? a.app : globalThis.Capacitor ? 'android' : 'windows') + (BETA() ? '-beta' : ''), version: /^\d+(\.\d+)+$/.test(a.version || '') ? a.version : '' };
}
const APPS = ['android', 'windows'];
export function compare(a, b) {                             // by numbers: 2026.1231.900 is before 2026.1231.1000
  const x = String(a).split('.').map(Number), y = String(b).split('.').map(Number);
  for (let i = 0; i < Math.max(x.length, y.length); i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) < (y[i] || 0) ? -1 : 1;
  return 0;
}
// is the installed app the newest? → null (the site) | { state, me, latest }
// 'new' a newer one exists | 'ok' this is the newest | 'old-app' the app does not know its version | 'none' nothing published | 'offline' could not check
export function status() {
  const me = installed(); if (!me) return null;
  const v = latest(me.app);
  return { me, latest: v, state: !fresh ? 'offline' : !v ? 'none' : !me.version ? 'old-app' : compare(v.version, me.version) > 0 ? 'new' : 'ok' };
}
// "חדש" next to the settings row (in an app: only when a newer version than the installed one exists): a version that came out since this browser last opened the page (never on the first time)
const ids = () => (list || []).map(v => v.id);
export function isNew() { const st = status(); if (st) return st.state === 'new' || st.state === 'old-app'; try { const s = JSON.parse(localStorage.getItem(SEEN) || 'null'); if (!list) return false; if (!s) { markSeen(); return false; } return ['android', 'windows'].some(a => latest(a) && !s.includes(latest(a).id)); } catch { return false; } }
export function markSeen() { if (list) try { localStorage.setItem(SEEN, JSON.stringify(ids())); } catch { /* ignore */ } }

export const appOf = file => (/\.apk$/i.test(file.name) ? 'android' : /\.exe$/i.test(file.name) ? 'windows' : null);
export async function upload({ file, version, notes }, onProgress = () => {}) {
  const app = appOf(file); if (!app) throw new Error('בחרו קובץ APK או EXE.');
  const buf = await file.arrayBuffer();
  const sha256 = [...new Uint8Array(await crypto.subtle.digest('SHA-256', buf))].map(b => b.toString(16).padStart(2, '0')).join('');
  const { id, part, parts } = await Roles.admin('/admin/app/start', { app, version, notes, size: buf.byteLength, sha256 });
  for (let n = 0; n < parts; n++) {
    onProgress(n / parts);
    for (let go = 1; ; go++) {
      try { await putPart(id, n, buf.slice(n * part, (n + 1) * part)); break; }
      catch (e) { if (go === 3 || (e.status && e.status < 500)) throw e; await new Promise(r => setTimeout(r, 1500 * go)); }
    }
  }
  onProgress(1);
  for (let go = 1; ; go++) {                                // 503: the storage does not see every part yet
    try { await Roles.admin('/admin/app/finish', { id }); break; } catch (e) { if (e.status !== 503 || go === 5) throw e; await new Promise(r => setTimeout(r, 5000 * go)); }
  }
  await load(); markSeen();
}
async function putPart(id, n, body) {
  const t = Roles.token(); if (!t) throw Object.assign(new Error('צריך להיכנס שוב לפאנל הניהול.'), { status: 401 });
  let r; try { r = await fetch(`${GEMINI_PROXY_URL}/admin/app/part/${id}/${n}`, { method: 'PUT', headers: { 'X-Aluma-Admin': t.token, 'Content-Type': 'application/octet-stream' }, body }); }
  catch { throw new Error('החיבור נפסק באמצע ההעלאה. נסו שוב.'); }
  if (!r.ok) { const d = await r.json().catch(() => ({})); throw Object.assign(new Error((d.error && d.error.message) || `שגיאה (${r.status})`), { status: r.status }); }
}
export async function remove(id) { await Roles.admin('/admin/app/delete', { id }); await load(); }
