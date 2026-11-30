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

export async function login({ schoolId, year, username, password, studentId }) {
  await call('login', { schoolId, year, username, password, studentId });
  return load();
}

export async function logout() {
  try { await call('logout', {}); } catch { /* the server may be closed already */ }
  Object.assign(LIVE, { source: null, calSource: null, profile: null, courses: [], grades: [], assignments: [], announcements: [], events: null, attendance: null, errors: [], fetchedAt: null });
}
