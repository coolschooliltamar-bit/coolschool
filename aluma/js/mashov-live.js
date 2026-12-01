// aluma-mashov: Aluma with a real Mashov account, through the small server that runs on the user's own computer
// (integrations/mashov). Active only on that page (window.ALUMA_MASHOV); the public site never loads Mashov data.
// The password goes from this page to the local server only, and from there to Mashov – never to Aluma's servers.
import { LIVE } from './google.js';

export const ON = globalThis.ALUMA_MASHOV === true;

// in the phone app (ALUMA_DIRECT) there is no local server: the bridge code runs inside the app
export const DIRECT = globalThis.ALUMA_DIRECT === true;
async function call(path, body) {
  if (DIRECT) return (await import('./mashov-direct.js')).call(path, body);
  const r = await fetch(`/api/mashov/${path}`, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {});
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || `השרת המקומי החזיר שגיאה ${r.status}`);
  return j;
}

// the local server's state: { running, loggedIn, mock, name }
export async function status() {
  try { return { running: true, ...(await call('status')) }; }
  catch { return { running: false, loggedIn: false }; }
}

// Mashov data in the same shape as Google's live data (google.js LIVE), so every screen of Aluma works with it
export async function load() {
  const d = await call('live');
  Object.assign(LIVE, {
    source: 'משוב', calSource: 'משוב (מערכת שעות)',
    profile: d.profile, courses: d.courses, grades: d.grades, assignments: d.assignments,
    announcements: d.announcements, events: d.events, attendance: d.attendance || null, teachers: [], errors: d.errors || [], fetchedAt: d.fetchedAt,
  });
  return d.profile;
}

// the schools that use Mashov (public list, through the local server): [{ id, name, years }]
let schoolsP = null;
export function schools() {
  return schoolsP || (schoolsP = call('schools').then(r => r.schools || []).catch(e => { schoolsP = null; throw e; }));
}

export async function login({ schoolId, year, username, password, studentId }, { remember: keep = false } = {}) {
  await call('login', { schoolId, year, username, password, studentId });
  if (keep) await remember({ schoolId, year, username, password, studentId }); else await forget();
  return load();
}

// ---------- "stay signed in on this device" (the apps only) ----------
// The login is kept ONLY in the device's own encrypted storage: Windows' user encryption (Electron safeStorage)
// or the Android Keystore – never in localStorage, never in a plain file. Logging out deletes it.
const VAULT_KEY = 'aluma-mashov-login';
function vault() {
  if (globalThis.alumaSecure) return globalThis.alumaSecure;                        // Windows app (preload.cjs)
  const C = globalThis.Capacitor, P = C && C.Plugins && C.Plugins.SecureStoragePlugin;
  if (P && C.isNativePlatform && C.isNativePlatform()) return {                      // Android app (Android Keystore)
    available: async () => true,
    save: async v => { await P.set({ key: VAULT_KEY, value: v }); return true; },
    load: async () => { try { return (await P.get({ key: VAULT_KEY })).value || null; } catch { return null; } },
    clear: async () => { try { await P.remove({ key: VAULT_KEY }); } catch { /* nothing saved */ } },
  };
  return null;                                                                       // a browser: never kept
}
export async function canRemember() { const v = vault(); try { return !!v && !!(await v.available()); } catch { return false; } }
async function remember(c) {
  if (!(await canRemember())) return false;
  try { return !!(await vault().save(JSON.stringify({ schoolId: c.schoolId, year: c.year, username: c.username, password: c.password, studentId: c.studentId || '' }))); } catch { return false; }
}
export async function forget() { const v = vault(); if (v) { try { await v.clear(); } catch { /* ignore */ } } }
export async function recall() {
  const v = vault(); if (!v) return null;
  try { const s = await v.load(); const c = s ? JSON.parse(s) : null; return c && c.username && c.password ? c : null; } catch { return null; }
}

// ---------- login through Mashov's own site (the Windows app): SMS, the Ministry's unified login, … ----------
export const officialAvailable = () => !!globalThis.alumaMashov;
// silent: on app start, the session kept encrypted by the app ("stay signed in") – { expired: true } if Mashov ended it
export async function officialLogin({ keep = false, silent = false } = {}) {
  const r = await globalThis.alumaMashov.officialLogin({ keep, silent });
  if (!r || !r.ok) { if (r && r.expired) throw Object.assign(new Error('משוב סיים את ההתחברות – התחברו שוב.'), { expired: true }); return null; }
  return load();
}

export async function logout() {
  await forget();                                 // logging out also deletes a saved login
  if (globalThis.alumaMashov) { try { await globalThis.alumaMashov.forget(); } catch { /* ignore */ } }   // and what Mashov's page kept
  try { await call('logout', {}); } catch { /* the server may be closed already */ }
  Object.assign(LIVE, { source: null, calSource: null, profile: null, courses: [], grades: [], assignments: [], announcements: [], events: null, attendance: null, errors: [], fetchedAt: null });
}
