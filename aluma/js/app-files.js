// App versions on Aluma's server (aluma/server/app-files.js): everyone sees and downloads them, an admin uploads new ones.
import { GEMINI_PROXY_URL } from './config.js';
import * as Roles from './roles.js';

let list = null;                                            // null = not known (no server / no internet): config.js MASHOV_APP is used
const SEEN = 'aluma-appver-seen';
export async function load() {
  if (!GEMINI_PROXY_URL) return null;
  try {
    const ctrl = new AbortController(), t = setTimeout(() => ctrl.abort(), 8000);
    const r = await fetch(GEMINI_PROXY_URL + '/app/versions', { signal: ctrl.signal }).finally(() => clearTimeout(t));
    if (r.ok) list = (await r.json()).versions || [];
  } catch { /* keep what we know */ }
  return list;
}
export const versions = app => (list || []).filter(v => v.app === app);
export const latest = app => versions(app)[0] || null;
export const link = v => `${GEMINI_PROXY_URL}/app/file/${encodeURIComponent(v.id)}/${encodeURIComponent(v.file)}`;
// "חדש" next to the settings row: a version that came out since this browser last opened the page (never on the first time)
const ids = () => (list || []).map(v => v.id);
export function isNew() { try { const s = JSON.parse(localStorage.getItem(SEEN) || 'null'); if (!list) return false; if (!s) { markSeen(); return false; } return ['android', 'windows'].some(a => latest(a) && !s.includes(latest(a).id)); } catch { return false; } }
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
