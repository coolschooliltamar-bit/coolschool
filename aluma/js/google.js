// Real Google Classroom connection (spec 05) – read only, straight from the browser.
// Uses Google Identity Services (token model): only the public OAuth Client ID is needed.
// The client SECRET is never used here – a static site must not contain it.
// The access token lives in memory only (never in storage).
// Staying signed in: when Aluma's server is set up for it, sign-in uses Google's code flow – the server keeps the
// refresh token (encrypted) and this browser keeps only a random session id, which it trades for a fresh 1-hour
// access token when the page opens again or the token is about to expire. Without it: the old token flow (this tab only).
import { GOOGLE_CLIENT_ID, GEMINI_PROXY_URL } from './config.js';

const SCOPES = [
  'openid', 'profile', 'email',
  'https://www.googleapis.com/auth/classroom.courses.readonly',          // the student's courses
  'https://www.googleapis.com/auth/classroom.coursework.me.readonly',    // their coursework, submissions and grades
  'https://www.googleapis.com/auth/classroom.announcements.readonly',    // class announcements
].join(' ');
const API = 'https://classroom.googleapis.com/v1';

let token = null;
let granted = new Set();
// ---------- staying signed in ----------
const STAY = 'aluma-stay';                     // the session id only – never a Google token
const savedSid = () => { try { return localStorage.getItem(STAY) || null; } catch { return null; } };
const setSid = v => { try { v ? localStorage.setItem(STAY, v) : localStorage.removeItem(STAY); } catch { /* ignore */ } };
export const hasSavedSession = () => !!savedSid();
let stayOn = null, renewTimer = null, tokenExp = 0, renewing = null;
async function checkStay() {
  if (stayOn !== null || !GEMINI_PROXY_URL) return !!stayOn;
  try { stayOn = !!(await (await fetch(GEMINI_PROXY_URL + '/health')).json()).stay; } catch { stayOn = false; }
  return stayOn;
}
async function authPost(path, body) {
  const r = await fetch(GEMINI_PROXY_URL + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error((j.error && j.error.message) || 'ההתחברות נכשלה.'), { status: r.status });
  return j;
}
function useToken(t) {
  token = t.access_token; tokenExp = Date.now() + (Number(t.expires_in) || 3600) * 1000;
  (t.scope || '').split(' ').filter(Boolean).forEach(x => granted.add(x));
  clearTimeout(renewTimer);
  if (savedSid()) renewTimer = setTimeout(() => renew().catch(() => {}), Math.max(60, (Number(t.expires_in) || 3600) - 300) * 1000);
}
// a fresh access token from the server (the timer may sleep in a background tab, so this is also called on return)
export function renew() {
  if (!savedSid()) return Promise.resolve(false);
  return renewing || (renewing = authPost('/auth/refresh', { session: savedSid() })
    .then(t => { useToken(t); return true; })
    .catch(e => { if (e.status === 401) { setSid(null); token = null; } throw e; })
    .finally(() => { renewing = null; }));
}
if (typeof document !== 'undefined') document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && token && savedSid() && tokenExp - Date.now() < 10 * 60e3) renew().catch(() => {});
});
// opening the site again: the saved session gives a new token – no Google window
export async function resume() {
  if (!savedSid()) return null;
  try { await renew(); } catch { return null; }
  await refresh();
  return LIVE.profile;
}
function requestCode(scope) {
  return new Promise((resolve, reject) => {
    google.accounts.oauth2.initCodeClient({
      client_id: GOOGLE_CLIENT_ID, scope, ux_mode: 'popup', include_granted_scopes: true,
      callback: r => (r && r.code ? resolve(r.code) : reject(new Error(r && r.error_description || 'ההתחברות בוטלה.'))),
      error_callback: e => reject(new Error(e && e.type === 'popup_closed' ? 'חלון ההתחברות נסגר.' : 'ההתחברות נכשלה.')),
    }).requestCode();
  });
}
// one Google window; with the server's help the result is a lasting session, otherwise a token for this tab
async function authorize(scope, prompt = '') {
  if (!stayOn) { token = await requestToken(scope, prompt); tokenExp = Date.now() + 3600e3; return; }
  const code = await requestCode(scope);
  const t = await authPost('/auth/exchange', { code, session: savedSid() || undefined });
  if (t.need_consent) {
    // Google already trusts Aluma but gave no lasting permission: drop the old permission, so the next sign-in asks once
    try { google.accounts.oauth2.revoke(t.access_token, () => {}); } catch { /* ignore */ }
    throw new Error('כדי שאלומה תישאר מחוברת צריך לאשר אותה פעם אחת מחדש. לחצו שוב על "התחברות עם Google".');
  }
  if (t.session) setSid(t.session);
  useToken(t);
}
export const LIVE = { profile: null, courses: [], assignments: [], grades: [], announcements: [], teachers: [], events: null, errors: [], fetchedAt: null };

// Extra Google services, connected one by one (incremental consent) with the same Client ID.
export const SERVICES = {
  calendar: { label: 'Google Calendar', desc: 'אירועים, מבחנים וקישורי Meet מהיומן', scopes: ['https://www.googleapis.com/auth/calendar.readonly'] },
  // drive.file: Aluma sees ONLY the files the user picks in Google's own file picker – never the whole Drive
  drive: { label: 'Google Drive · Docs · Sheets · Slides', desc: 'צירוף קבצים שבוחרים מ-Drive (רק הקבצים שבחרתם)', scopes: ['https://www.googleapis.com/auth/drive.file'] },
  gmail: { label: 'Gmail', desc: 'שליחת הודעות למורים – רק אחרי אישור שלך', scopes: ['https://www.googleapis.com/auth/gmail.send', 'https://www.googleapis.com/auth/classroom.rosters.readonly', 'https://www.googleapis.com/auth/classroom.profile.emails'] },
};
let paused = new Set();          // services the user turned off inside Aluma
const SAVED = 'aluma-google-tools';   // names of tools the user connected, so signing in again restores them
const savedTools = () => { try { return JSON.parse(localStorage.getItem(SAVED) || '[]').filter(k => SERVICES[k]); } catch { return []; } };
const setSavedTools = list => { try { localStorage.setItem(SAVED, JSON.stringify([...new Set(list)])); } catch { /* ignore */ } };
export const hasService = k => !paused.has(k) && SERVICES[k].scopes.every(x => granted.has(x));

function requestToken(scope, prompt = '') {
  return new Promise((resolve, reject) => {
    const client = google.accounts.oauth2.initTokenClient({
      client_id: GOOGLE_CLIENT_ID, scope, prompt, include_granted_scopes: true,
      callback: r => {
        if (!r || !r.access_token) return reject(new Error(r && r.error_description || 'ההתחברות בוטלה.'));
        (r.scope || scope).split(' ').forEach(x => granted.add(x));
        resolve(r.access_token);
      },
      error_callback: e => reject(new Error(e && e.type === 'popup_closed' ? 'חלון ההתחברות נסגר.' : 'ההתחברות נכשלה.')),
    });
    client.requestAccessToken();
  });
}
// Connect several services in ONE Google consent window.
export async function connectServices(keys) {
  keys = keys.filter(k => SERVICES[k]);
  if (!keys.length) return [];
  if (!gisReady()) await loadGis();
  keys.forEach(k => paused.delete(k));
  const need = keys.flatMap(k => SERVICES[k].scopes).filter(x => !granted.has(x));
  if (need.length) await authorize([...new Set([...SCOPES.split(' '), ...granted, ...need])].join(' '), 'consent');
  const missing = keys.filter(k => !hasService(k));
  if (keys.includes('gmail') && hasService('gmail')) await loadTeachers();
  if (keys.includes('calendar') && hasService('calendar')) LIVE.events = await calendarEvents(new Date(), 14);
  setSavedTools([...savedTools(), ...keys.filter(k => hasService(k))]);
  if (missing.length) throw new Error(`לא ניתנה הרשאה ל: ${missing.map(k => SERVICES[k].label).join(', ')}.`);
  return keys;
}
export const connectService = k => connectServices([k]);

// Turn a service off inside Aluma: it stops being used and its data is cleared from memory.
// (Google cannot take back a single permission from a browser app; "disconnect all" revokes everything.)
export function disconnectService(k) {
  setSavedTools(savedTools().filter(x => x !== k));
  paused.add(k);
  if (k === 'calendar') LIVE.events = null;
  if (k === 'gmail') LIVE.teachers = [];
}
// Revoke Aluma's whole access at Google (all services, including Classroom) and clear everything.
export function disconnectAll() { setSavedTools([]); signOut({ revoke: true }); paused = new Set(); }

// The Google script is loaded as soon as the page opens, so that when the user clicks, the
// sign-in window opens inside that same click (browsers block pop-ups opened later – which made
// people click twice).
let gisPromise = null;
function loadGis() {
  if (window.google && google.accounts && google.accounts.oauth2) return Promise.resolve();
  if (gisPromise) return gisPromise;
  gisPromise = new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = 'https://accounts.google.com/gsi/client'; s.async = true;
    s.onload = () => resolve(); s.onerror = () => { gisPromise = null; reject(new Error('לא הצלחתי לטעון את ההתחברות של Google.')); };
    document.head.appendChild(s);
  });
  return gisPromise;
}
export const gisReady = () => !!(window.google && google.accounts && google.accounts.oauth2);
export function preload() { loadGis().catch(() => {}); checkStay(); }

export async function signIn() {
  if (!GOOGLE_CLIENT_ID) throw new Error('לא הוגדר Client ID של Google.');
  if (!gisReady()) await loadGis();          // normally already loaded by preload(), so no wait before the pop-up
  const restore = savedTools().flatMap(k => SERVICES[k].scopes);    // tools connected last time come back automatically
  await authorize([...new Set([...SCOPES.split(' '), ...restore])].join(' '));
  await refresh();
  return LIVE.profile;
}

// Normal sign-out only forgets the token in this tab – the Google permissions stay, so the tools are
// still connected next time. revoke: true (from "disconnect from all Google services") removes them at Google.
export function signOut({ revoke = false } = {}) {
  if (revoke && token && window.google && google.accounts && google.accounts.oauth2) google.accounts.oauth2.revoke(token, () => {});
  const sid = savedSid();
  if (sid) { authPost('/auth/logout', { session: sid, revoke }).catch(() => {}); setSid(null); }
  clearTimeout(renewTimer); tokenExp = 0;
  token = null; granted = new Set(); paused = new Set(); loadNo++; loading = null;   // a load still on its way is dropped
  Object.assign(LIVE, { profile: null, courses: [], assignments: [], grades: [], announcements: [], teachers: [], events: null, fetchedAt: null });
}
export const isLive = () => !!token;
export const accessToken = () => token;   // sent to Aluma's own server only, which checks it with Google

async function get(url, again = true) {
  const used = token;
  const r = await fetch(url, { headers: { Authorization: `Bearer ${used}` } });
  if (r.status === 401 && again && savedSid() && await renew().catch(() => false)) return get(url, false);
  if (r.status === 401) { if (token === used) token = null; throw new Error('ההתחברות ל-Google פגה. התחברו מחדש.'); }
  if (r.status === 403) throw new Error('אין הרשאה ל-Classroom בחשבון הזה (ייתכן שבית הספר צריך לאשר את האפליקציה).');
  if (!r.ok) throw new Error(`Classroom החזיר שגיאה (${r.status}).`);
  return r.json();
}
async function getAll(url, key) {
  let out = [], page = '';
  for (let i = 0; i < 10; i++) {
    const d = await get(url + (url.includes('?') ? '&' : '?') + 'pageSize=100' + (page ? `&pageToken=${page}` : ''));
    out = out.concat(d[key] || []);
    if (!d.nextPageToken) break; page = d.nextPageToken;
  }
  return out;
}
const dueOf = w => w.dueDate ? new Date(Date.UTC(w.dueDate.year, w.dueDate.month - 1, w.dueDate.day, w.dueTime ? w.dueTime.hours || 0 : 21, w.dueTime ? w.dueTime.minutes || 59 : 59)) : null;

// Fetch and normalise into the same shapes as the demo data (spec 03 records_*).
// Everything is loaded first and put in LIVE at once, so an answer never sees half of it. A part that failed keeps
// what was there before (and is listed in LIVE.errors) – one bad request must not empty a class.
let loading = null, loadNo = 0;
export function refresh(opts) {
  if (loading) return loading;
  const p = load(opts).finally(() => { if (loading === p) loading = null; });
  return (loading = p);
}
// when a grade was given: the submission's own updateTime also changes when the student hands in again
const gradedAt = s => (s.submissionHistory || []).map(h => h.gradeHistory).filter(h => h && h.gradeChangeType === 'ASSIGNED_GRADE_POINTS_EARNED_CHANGE').map(h => h.gradeTimestamp).sort().pop() || s.updateTime || null;
async function load({ teachers = true } = {}) {
  const no = loadNo, now = new Date().toISOString();
  const me = await get('https://www.googleapis.com/oauth2/v3/userinfo');
  const errors = [], FAILED = null;
  const note = where => e => { errors.push(`${where}: ${e.message}`); return FAILED; };
  // courses where the account is a student AND where it is a teacher (a personal Gmail often owns its own classes)
  const coursesAs = async (role, param, where) => {
    const list = await getAll(`${API}/courses?${param}=me&courseStates=ACTIVE`, 'courses').catch(note(where));
    return list ? list.map(c => ({ id: c.id, name: c.name, section: c.section || '', link: c.alternateLink, role })) : LIVE.courses.filter(c => c.role === role);
  };
  const seen = new Set();
  const courses = (await Promise.all([coursesAs('student', 'studentId', 'כיתות כתלמיד'), coursesAs('teacher', 'teacherId', 'כיתות כמורה')])).flat()
    .filter(c => !seen.has(c.id) && seen.add(c.id)).map(c => ({ ...c }));
  const asg = [], grades = [], ann = [];
  await Promise.all(courses.map(async c => {
    const [work, subs, anns] = await Promise.all([
      getAll(`${API}/courses/${c.id}/courseWork?orderBy=dueDate%20desc`, 'courseWork').catch(note(`מטלות ב"${c.name}"`)),
      c.role === 'student' ? getAll(`${API}/courses/${c.id}/courseWork/-/studentSubmissions?userId=me`, 'studentSubmissions').catch(note(`הגשות ב"${c.name}"`)) : [],
      get(`${API}/courses/${c.id}/announcements?pageSize=10`).then(d => d.announcements || []).catch(note(`הודעות ב"${c.name}"`)),
    ]);
    const old = LIVE.courses.find(x => x.id === c.id) || {}, mine = x => x.courseId === c.id;
    const keepWork = old.workLoaded && !(work && subs);      // half of it would show handed-in work as missing
    c.workLoaded = !!(work && subs) || !!old.workLoaded; c.annLoaded = !!anns || !!old.annLoaded;
    if (keepWork) { asg.push(...LIVE.assignments.filter(mine)); grades.push(...LIVE.grades.filter(mine)); }
    else {
      const subBy = Object.fromEntries((subs || []).map(s => [s.courseWorkId, s]));
      for (const w of work || []) {
        const s = subBy[w.id] || {};
        const due = dueOf(w);
        const done = ['TURNED_IN', 'RETURNED'].includes(s.state);
        asg.push({ id: `gc-${w.id}`, courseId: c.id, subject: c.name, title: w.title, due: due ? due.toISOString() : null, created: w.scheduledTime || w.creationTime || null, link: w.alternateLink, courseRole: c.role,
          status: c.role === 'teacher' ? 'open' : done ? 'submitted' : (due && due < new Date() ? 'missing' : 'open'), late: !!s.late, source: 'Google Classroom', fetchedAt: now });
        if (s.assignedGrade != null) grades.push({ id: `gg-${w.id}`, courseId: c.id, subject: c.name, type: 'assignment', title: w.title, score: s.assignedGrade,
          max: w.maxPoints || 100, date: s.updateTime || w.updateTime || now, gradedAt: gradedAt(s), link: w.alternateLink, source: 'Google Classroom', fetchedAt: now });
      }
    }
    if (!anns) ann.push(...LIVE.announcements.filter(mine));
    else for (const a of anns) ann.push({ id: `ga-${a.id}`, courseId: c.id, subject: c.name, teacherName: c.name, date: a.updateTime || a.creationTime, created: a.scheduledTime || a.creationTime || null, link: a.alternateLink, body: a.text || '', external: true });
  }));
  const events = hasService('calendar') ? await calendarEvents(new Date(), 14).catch(note('יומן')) || LIVE.events || [] : undefined;
  if (no !== loadNo) throw new Error('ההתחברות הסתיימה.');        // signed out (or another account) in the meantime
  Object.assign(LIVE, { profile: { sub: me.sub, name: me.name || me.email, email: me.email }, courses, assignments: asg, grades, announcements: ann, errors, fetchedAt: now });
  if (events && hasService('calendar')) LIVE.events = events;
  if (teachers && hasService('gmail')) await loadTeachers().catch(note('מורים'));
}

// ---------- Calendar (and Meet links inside events) ----------
export async function calendarEvents(fromDate, days = 1) {
  const from = new Date(fromDate); from.setHours(0, 0, 0, 0);
  const to = new Date(from.getTime() + days * 864e5);
  const d = await get(`https://www.googleapis.com/calendar/v3/calendars/primary/events?singleEvents=true&orderBy=startTime&maxResults=50&timeMin=${from.toISOString()}&timeMax=${to.toISOString()}`);
  return (d.items || []).map(e => ({ id: e.id, series: e.recurringEventId || null, created: e.created || null, own: !!(e.creator && e.creator.self), title: e.summary || '(ללא כותרת)', start: e.start.dateTime || e.start.date, end: e.end && (e.end.dateTime || e.end.date),
    allDay: !e.start.dateTime, meet: e.hangoutLink || null, link: e.htmlLink, location: e.location || '' }));
}

// ---------- Drive (Docs / Sheets / Slides are Drive files) ----------
// Google Picker: the user chooses a file; with drive.file Aluma can then read that file only.
const PROJECT_NUMBER = GOOGLE_CLIENT_ID.split('-')[0];
let pickerPromise = null;
function loadPicker() {
  if (window.google && google.picker) return Promise.resolve();
  return pickerPromise || (pickerPromise = new Promise((resolve, reject) => {
    const s = document.createElement('script'); s.src = 'https://apis.google.com/js/api.js'; s.async = true;
    s.onload = () => window.gapi.load('picker', { callback: resolve, onerror: () => { pickerPromise = null; reject(new Error('לא הצלחתי לפתוח את Google Drive.')); } });
    s.onerror = () => { pickerPromise = null; reject(new Error('לא הצלחתי לפתוח את Google Drive.')); };
    document.head.appendChild(s);
  }));
}
export const preloadPicker = () => { loadPicker().catch(() => {}); };
// opens Google's picker; resolves with { id, name, mimeType } or null when the user closes it
export async function pickDriveFile() {
  if (!token) throw new Error('צריך להתחבר עם Google.');
  await loadPicker();
  return new Promise(resolve => {
    const view = new google.picker.DocsView(google.picker.ViewId.DOCS).setIncludeFolders(false).setSelectFolderEnabled(false)
      .setMimeTypes(['application/vnd.google-apps.document', 'application/vnd.google-apps.presentation', 'application/vnd.google-apps.spreadsheet',
        'application/pdf', 'text/plain', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'].join(','));
    new google.picker.PickerBuilder().addView(view).setOAuthToken(token).setAppId(PROJECT_NUMBER).setLocale('iw').setTitle('בחירת קובץ לאלומה')
      .setCallback(d => {
        if (d.action === google.picker.Action.PICKED) { const f = d.docs[0]; resolve({ id: f.id, name: f.name, mimeType: f.mimeType }); }
        else if (d.action === google.picker.Action.CANCEL) resolve(null);
      }).build().setVisible(true);
  });
}
// the picked file as a File (Google Docs/Slides as text, Sheets as CSV, others as they are) – read like a file from the computer
export async function driveAsFile(f) {
  const exportAs = { 'application/vnd.google-apps.document': ['text/plain', '.txt'], 'application/vnd.google-apps.presentation': ['text/plain', '.txt'], 'application/vnd.google-apps.spreadsheet': ['text/csv', '.csv'] }[f.mimeType];
  const url = exportAs ? `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(f.id)}/export?mimeType=${encodeURIComponent(exportAs[0])}`
    : `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(f.id)}?alt=media`;
  const r = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
  if (!r.ok) throw new Error(`לא הצלחתי לקרוא את הקובץ מ-Drive (${r.status}).`);
  const blob = await r.blob();
  const name = exportAs && !f.name.toLowerCase().endsWith(exportAs[1]) ? f.name + exportAs[1] : f.name;
  return new File([blob], name, { type: blob.type || f.mimeType });
}
const KIND = { 'application/vnd.google-apps.document': 'מסמך', 'application/vnd.google-apps.spreadsheet': 'גיליון', 'application/vnd.google-apps.presentation': 'מצגת', 'application/pdf': 'PDF', 'application/vnd.google-apps.form': 'טופס' };
export async function driveSearch(query) {
  const q = encodeURIComponent(`trashed=false and (name contains '${query.replace(/'/g, "\\'")}' or fullText contains '${query.replace(/'/g, "\\'")}')`);
  const d = await get(`https://www.googleapis.com/drive/v3/files?q=${q}&pageSize=10&orderBy=modifiedTime desc&fields=files(id,name,mimeType,webViewLink,modifiedTime)`);
  return (d.files || []).map(f => ({ id: f.id, name: f.name, kind: KIND[f.mimeType] || 'קובץ', link: f.webViewLink, modified: f.modifiedTime, mimeType: f.mimeType }));
}
export async function driveRead(id) {
  const meta = await get(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(id)}?fields=id,name,mimeType,webViewLink`);
  const exportAs = { 'application/vnd.google-apps.document': 'text/plain', 'application/vnd.google-apps.presentation': 'text/plain', 'application/vnd.google-apps.spreadsheet': 'text/csv' }[meta.mimeType];
  const url = exportAs ? `https://www.googleapis.com/drive/v3/files/${meta.id}/export?mimeType=${encodeURIComponent(exportAs)}`
    : /^text\//.test(meta.mimeType) ? `https://www.googleapis.com/drive/v3/files/${meta.id}?alt=media` : null;
  if (!url) return { name: meta.name, link: meta.webViewLink, text: null, note: 'אי אפשר לקרוא את סוג הקובץ הזה כטקסט.' };
  const r = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
  if (!r.ok) throw new Error(`לא הצלחתי לקרוא את הקובץ (${r.status}).`);
  const text = (await r.text()).slice(0, 12000);
  return { name: meta.name, link: meta.webViewLink, text };
}

// ---------- Gmail (send only) + the student's real teachers from Classroom ----------
export async function loadTeachers() {
  const out = [];
  await Promise.all(LIVE.courses.map(async c => {
    const d = await get(`${API}/courses/${c.id}/teachers`).catch(() => ({}));
    for (const t of d.teachers || []) if (t.profile && t.profile.emailAddress)
      out.push({ id: t.profile.emailAddress, name: t.profile.name ? t.profile.name.fullName : t.profile.emailAddress, email: t.profile.emailAddress, subjects: [c.name], subjectIds: [c.name], homeroom: false, gender: null });
  }));
  const seen = new Map(); out.forEach(t => { if (seen.has(t.id)) seen.get(t.id).subjects.push(...t.subjects); else seen.set(t.id, t); });
  LIVE.teachers = [...seen.values()];
}
const b64url = s => btoa(unescape(encodeURIComponent(s))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const encodeHeader = s => `=?UTF-8?B?${btoa(unescape(encodeURIComponent(s)))}?=`;
export async function gmailSend({ to, subject, body }) {
  const raw = [`To: ${to}`, `Subject: ${encodeHeader(subject)}`, 'MIME-Version: 1.0', 'Content-Type: text/plain; charset="UTF-8"', 'Content-Transfer-Encoding: 8bit', '',
    `${body}\n\n—\nנוסחה בעזרת אלומה ואושרה על ידי השולח/ת.`].join('\r\n');
  const r = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
    method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ raw: b64url(raw) }) });
  if (!r.ok) throw new Error(`Gmail לא שלח את ההודעה (${r.status}).`);
  return r.json();
}
