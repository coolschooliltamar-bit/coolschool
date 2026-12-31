// aluma-mashov: Aluma with a real Mashov account, through the small server that runs on the user's own computer
// (integrations/mashov). Active only on that page (window.ALUMA_MASHOV); the public site never loads Mashov data.
// The password goes from this page to the local server only, and from there to Mashov – never to Aluma's servers.
import { LIVE } from './google.js';
import * as TimetableFile from './timetable-file.js';
import * as Roles from './roles.js';
import { setLiveKids } from './data.js';
import * as Beta from './beta.js';

export const ON = globalThis.ALUMA_MASHOV === true;

// in the phone app (ALUMA_DIRECT) there is no local server: the bridge code runs inside the app
export const DIRECT = globalThis.ALUMA_DIRECT === true;
async function call(path, body) {
  if (path === 'login' && body && !Beta.on('teacher')) body = { ...body, app: 'students' };   // the staff's login: only where it is on (js/beta.js)
  if (DIRECT) return (await import('./mashov-direct.js')).call(path, body);
  const ask = async () => { const r = await fetch(`/api/mashov/${path}`, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}); return [r, await r.json().catch(() => ({}))]; };
  // 400 with no reason / marked damaged = the request was broken on its way to the server inside this computer (30.12, the
  // user's screenshot). It was never handled, so asking once more is safe – also for a login or a justification.
  const damaged = ([x, y]) => x.status === 400 && (y.damaged || !y.error);
  let got = await ask(); if (damaged(got)) { await new Promise(ok => setTimeout(ok, 400)); got = await ask(); }
  const [r, j] = got;
  if (damaged(got)) throw Object.assign(new Error(`הבקשה נפגמה בדרך, בתוך המחשב הזה, עוד לפני שהגיעה למשוב${j.kind ? ` (${j.kind})` : ''}. זו לא בעיה בסיסמה. סגרו את אלומה ופתחו שוב. אם זה חוזר, ייתכן שתוכנת סינון, VPN או אנטי-וירוס משנה את הבקשה.`), { status: 400 });
  if (!r.ok) throw Object.assign(new Error(j.error || `השרת המקומי החזיר שגיאה ${r.status}`), { status: r.status, missing: j.missing || null, wrongPassword: !!j.wrongPassword, useLogin: !!j.useLogin });
  return j;
}

// ---------- Shahaf, from the Mashov login (integrations/mashov/src/shahaf-link.js) ----------
// offer: { can, connected, site ('' = the school has no Shahaf), missing: fields Mashov could not give, classGuess, class }
export async function shahafOffer() { try { return await call('shahaf/offer'); } catch { return { can: false }; } }
// connect with Mashov's details; body adds only what was missing (schoolId, username, password, cls)
// (an error carries .missing – the fields to ask for – and .wrongPassword when Shahaf did not take the details)
export const shahafConnect = (body = {}) => call('shahaf/connect', body);
export const shahafClass = cls => call('shahaf/class', { cls });
export const shahafDisconnect = () => call('shahaf/disconnect', {});
// the user's choice on this device: { on: true, cls } (connect by itself after the next Mashov login) | { skip: true }
const SH_KEY = id => `aluma-shahaf:${id}`;
export function shahafChoice(id) { try { return JSON.parse(localStorage.getItem(SH_KEY(id)) || 'null'); } catch { return null; } }
export function setShahafChoice(id, v) { try { if (v) localStorage.setItem(SH_KEY(id), JSON.stringify(v)); else localStorage.removeItem(SH_KEY(id)); } catch { /* ignore */ } }

// the local server's state: { running, loggedIn, mock, name }
export async function status() {
  try { return { running: true, ...(await call('status')) }; }
  catch { return { running: false, loggedIn: false }; }
}

// ---------- no internet ----------
// Mashov said no (wrong password, the session ended) – only then is a saved login deleted. Anything else (no internet,
// Mashov not answering) keeps it: the app opens with the last copy of the data and connects again later.
export const isAuthError = e => !!e && (e.expired || e.status === 401 || e.status === 403 || /שגויים|פג תוקף|הסתיימה|סיים את ההתחברות|אין סשן/.test(String(e.message || '')));
export let offline = null;                   // { savedAt } while the app shows the saved copy (no internet)
export const setOnline = () => { offline = null; };
// the last copy of the data: only in the apps, only with "להישאר מחובר"; logout deletes it.
// It is encrypted (AES-GCM) with a random key; the key is kept only in the device's encrypted storage (Android Keystore /
// Windows DPAPI) – the encrypted copy itself in the app's storage is unreadable without it.
const SNAP_KEY = 'aluma-mashov-snap', KEEP_KEY = 'aluma-mashov-keep', SNAP_DATA = 'aluma-mashov-snap-data';
export const SNAP_DAYS = 7;
const b64 = u8 => { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode(...u8.subarray(i, i + 0x8000)); return btoa(s); };
const unb64 = t => Uint8Array.from(atob(t), ch => ch.charCodeAt(0));
const subtle = () => globalThis.crypto && globalThis.crypto.subtle;
// the AES key is shared by every account kept on this device (quick account switch, below): it goes only with the last one
async function clearSnap() { const v = vault(); try { if (v && !(await accounts()).length) await v.clear(SNAP_KEY); } catch { /* ignore */ } try { localStorage.removeItem(SNAP_DATA); localStorage.removeItem('aluma-mashov-justify-queue'); } catch { /* ignore */ } }
async function setKeep(on) {
  const v = vault(); if (!v) return;
  try { if (on) await v.save('1', KEEP_KEY); else { await v.clear(KEEP_KEY); await clearSnap(); } } catch { /* ignore */ }
}
async function kept() { const v = vault(); if (!v) return false; try { return (await v.load(KEEP_KEY)) === '1' || !!(await recall()); } catch { return false; } }
async function saveSnap(d) {
  if (!subtle() || !(await kept())) return;
  try {
    const key = await snapKey(true); if (!key) return;
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const ct = await subtle().encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(JSON.stringify({ v: 1, savedAt: new Date().toISOString(), d, id: lastId })));
    localStorage.setItem(SNAP_DATA, JSON.stringify({ iv: b64(iv), ct: b64(new Uint8Array(ct)) }));
  } catch { /* no storage / too big: no copy */ }
}
// the AES key of the saved copy (made on first use) – also locks the queue of justification requests below
async function snapKey(create) {
  const v = vault(); if (!v || !subtle()) return null;
  let raw = await v.load(SNAP_KEY);
  if (!raw && create) { raw = b64(crypto.getRandomValues(new Uint8Array(32))); if (!(await v.save(raw, SNAP_KEY))) return null; }
  return raw ? subtle().importKey('raw', unb64(raw), 'AES-GCM', false, ['encrypt', 'decrypt']) : null;
}
async function seal(name, obj) {
  const key = await snapKey(true); if (!key) return false;
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await subtle().encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(JSON.stringify(obj)));
  localStorage.setItem(name, JSON.stringify({ iv: b64(iv), ct: b64(new Uint8Array(ct)) }));
  return true;
}
async function unseal(name) {
  try {
    const box = JSON.parse(localStorage.getItem(name) || 'null'); if (!box) return null;
    const key = await snapKey(false); if (!key) return null;
    return JSON.parse(new TextDecoder().decode(await subtle().decrypt({ name: 'AES-GCM', iv: unb64(box.iv) }, key, unb64(box.ct))));
  } catch { return null; }
}
// ---------- the chat history's key (28.12, store.js unlock) ----------
// Its own key, NOT the saved copy's one: that key goes with the last account's logout, the chat history stays (as before).
// Made only when there is no encrypted history yet – if the vault does not answer while an encrypted history exists, a new
// key would make it unreadable, so then: null (store.js keeps it untouched and writes nothing).
const CHAT_KEY = 'aluma-chat-key';
export async function chatSealer(hasSealed) {
  const v = vault(); if (!v || !subtle()) return null;
  let raw = null; try { raw = await v.load(CHAT_KEY); } catch { raw = null; }
  if (!raw) {
    if (hasSealed) return null;
    raw = b64(crypto.getRandomValues(new Uint8Array(32)));
    let ok = false; try { ok = await v.save(raw, CHAT_KEY); } catch { ok = false; }
    if (!ok) return null;                                            // e.g. an older Windows app that does not keep this item: plain, as before
    let back = null; try { back = await v.load(CHAT_KEY); } catch { back = null; }
    if (back !== raw) return null;                                   // the vault did not really keep it: do not encrypt with a key we would lose
  }
  const key = await subtle().importKey('raw', unb64(raw), 'AES-GCM', false, ['encrypt', 'decrypt']);
  return {
    seal: async text => { const iv = crypto.getRandomValues(new Uint8Array(12)); const ct = await subtle().encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(text)); return JSON.stringify({ v: 1, iv: b64(iv), ct: b64(new Uint8Array(ct)) }); },
    open: async box => { try { const o = JSON.parse(box); return new TextDecoder().decode(await subtle().decrypt({ name: 'AES-GCM', iv: unb64(o.iv) }, key, unb64(o.ct))); } catch { return null; } },
  };
}
async function readSnap() {
  const v = vault(); if (!v || !subtle()) return null;
  try {
    const raw = await v.load(SNAP_KEY), box = JSON.parse(localStorage.getItem(SNAP_DATA) || 'null');
    if (!raw || !box) return null;
    const key = await subtle().importKey('raw', unb64(raw), 'AES-GCM', false, ['decrypt']);
    return JSON.parse(new TextDecoder().decode(await subtle().decrypt({ name: 'AES-GCM', iv: unb64(box.iv) }, key, unb64(box.ct))));
  } catch { return null; }
}
// the saved copy, if it is at most SNAP_DAYS old: { profile, savedAt } (and the data goes into LIVE) | { stale, savedAt } | null
export async function useSnap(now = Date.now()) {
  const snap = await readSnap();
  if (!snap || !snap.d || !snap.savedAt) return null;
  const age = now - Date.parse(snap.savedAt);
  if (!(age >= 0 && age <= SNAP_DAYS * 864e5)) return { stale: true, savedAt: snap.savedAt };
  apply(snap.d); offline = { savedAt: snap.savedAt };
  if (!lastId && /^\d{9}$/.test(snap.id || '')) { lastId = snap.id; keepId(); }   // who this is (for the admin's permissions) – in the encrypted copy only
  return { profile: whoOf(snap.d), savedAt: snap.savedAt };
}
// connect again with what this device kept (the saved login / the kept session): the profile, or null when nothing is kept
// A hard time limit: in the phone app Mashov's requests go through the native HTTP layer, which ignores the page's
// own time limit – with a network that does not answer (data off, Wi-Fi without internet) a request could hang for minutes.
export const RECONNECT_MS = 10000;
const noNetNow = () => typeof navigator !== 'undefined' && navigator.onLine === false;
// The limit is only on logging in (is there a connection at all?) – loading all the data after it may take longer
// on a slow mobile network, and has its own, longer limit.
export const LOAD_MS = 90000;
const limit = (p, ms, msg) => { let timer; return Promise.race([p, new Promise((_, no) => { timer = setTimeout(() => no(new Error(msg)), ms); })]).finally(() => clearTimeout(timer)); };
export async function reconnect(ms = RECONNECT_MS) {
  if (noNetNow()) throw new Error('אין חיבור לאינטרנט');
  const saved = await recall();
  const p = saved ? login(saved, { remember: true, noLoad: true }) : officialAvailable() ? officialLogin({ silent: true, noLoad: true }) : Promise.resolve(null);
  if (!(await limit(p, ms, 'משוב לא ענה בזמן'))) return null;            // nothing kept on this device
  return limit(load(), LOAD_MS, 'משוב לא סיים לשלוח את המידע בזמן');
}

// the timetable a teacher / developer / admin uploaded for this class of this school (Aluma's server, /tt/get): kept on
// the device (offline) and applied when it changed. No answer (no internet, a filter) → the kept copy stays.
async function classTimetable(d, root = d) {
  const p = d && d.profile; if (!p || !p.school || !p.cls) return;
  try {
    const r = await Roles.ttGet(p.school, p.cls);
    const old = JSON.stringify(TimetableFile.classSaved(p.sub) || null);
    const now = r && r.plan ? { plan: r.plan, name: r.name, cls: r.cls, by: r.by, at: r.at } : null;
    if (JSON.stringify(now) === old) return;
    TimetableFile.setClass(p.sub, now);
    if (lastRaw === root) { apply(root); if (typeof globalThis.alumaRefreshView === 'function') globalThis.alumaRefreshView(); }
  } catch { /* the kept copy stays */ }
}
// the last data as it came (before the timetable file is put in): uploading or deleting a file re-applies it at once
let lastRaw = null;
export function reapply() { if (lastRaw) apply(lastRaw); }
// a parent (31.12): every child has its own data; LIVE is the chosen child's, LIVE.kids has all of them (js/tools.js liveOf)
let kidNow = null;
const whoOf = d => (Beta.on('family') && d.account) || d.profile;
// Mashov's own timetable changes (js/beta.js 'changes'): off → the plain weekly plan
const eventsOf = list => (Beta.on('changes') || !Array.isArray(list) ? list : list.filter(e => !e.madded).map(e => { if (!e.mchange) return e; const { mchange, ...x } = e; return x; }));
const childKey = id => `aluma-kid-gender:${id}`;
export const kidGender = id => { try { const g = localStorage.getItem(childKey(id)); return g === 'm' || g === 'f' ? g : null; } catch { return null; } };
export function setKidGender(id, g) { try { if (g === 'm' || g === 'f') localStorage.setItem(childKey(id), g); else localStorage.removeItem(childKey(id)); } catch { /* ignore */ } if (lastRaw) apply(lastRaw); }
export const kidIds = () => Object.keys(LIVE.kids || {});
export const kidGuid = id => { const k = (LIVE.kids || {})[id || kidNow]; return k ? k.guid : undefined; };   // undefined: not a parent
export function selectKid(id) { if (!LIVE.kids || !LIVE.kids[id]) return false; kidNow = id; Object.assign(LIVE, LIVE.kids[id].data); return true; }
function apply(raw) {
  lastRaw = raw; LIVE.kids = null;
  LIVE.account = raw.account || null;
  if (Beta.on('family') && raw.kids && raw.kids.length) {
    const kids = {};
    for (const k of raw.kids) kids[`g-${k.id}`] = { guid: k.guid, name: k.name, cls: k.cls, data: fieldsOf(k.data || raw) };
    LIVE.kids = kids;
    setLiveKids(Object.entries(kids).map(([id, k]) => ({ id, name: k.name, gender: kidGender(id) })));
    selectKid(kids[kidNow] ? kidNow : Object.keys(kids)[0]);
    return;
  }
  kidNow = null; setLiveKids([]);
  Object.assign(LIVE, fieldsOf(raw));
}
function fieldsOf(raw) {
  const d = TimetableFile.applyTo(raw);                // a timetable the student uploaded replaces Mashov's fixed one
  return {
    source: 'משוב', calSource: d.calSource || 'משוב (מערכת שעות)', shahaf: d.shahaf || null,
    profile: d.profile, courses: d.courses, grades: d.grades, assignments: d.assignments,
    announcements: d.announcements, events: eventsOf(d.events), attendance: d.attendance || null, behaviour: d.behaviour || null, justifyReasons: d.justifyReasons || [], teachers: [], errors: d.errors || [], fetchedAt: d.fetchedAt,
  };
}
// Mashov data in the same shape as Google's live data (google.js LIVE), so every screen of Aluma works with it
export let loadedAt = null;                  // when the data on screen came from Mashov
export async function load() {
  const d = await call('live');
  apply(d); offline = null; loadedAt = new Date().toISOString();
  classTimetable(d); for (const k of d.kids || []) if (k.data) classTimetable(k.data, d);                                   // the class's timetable from Aluma's server, in the background
  await saveSnap(d);
  return whoOf(d);
}

// the app is open and a refresh found no internet: the data on screen stays, marked as the copy from loadedAt
export const markOffline = () => { offline = offline || { savedAt: loadedAt || (LIVE.fetchedAt ? new Date(LIVE.fetchedAt).toISOString() : new Date().toISOString()) }; };
// new data while the app is open (the session is still on); an ended session → the error says so (isAuthError)
export const refresh = () => {
  if (noNetNow()) return Promise.reject(new Error('אין חיבור לאינטרנט'));
  return limit(load(), LOAD_MS, 'משוב לא סיים לשלוח את המידע בזמן');
};

// ---------- justification requests approved with no internet: kept (encrypted, like the saved copy) and sent later ----------
// Only in the apps with "להישאר מחובר" (the vault); for this account only (its ID); logout deletes them; 7 days at most.
const QUEUE = 'aluma-mashov-justify-queue';
export const QUEUE_DAYS = 7;
export const canQueue = async () => !!subtle() && (await kept());
async function readQueue() { const q = await unseal(QUEUE); return Array.isArray(q) ? q : []; }
async function writeQueue(q) { if (!q.length) { try { localStorage.removeItem(QUEUE); } catch { /* ignore */ } return true; } return seal(QUEUE, q); }
export async function queueJustify(body, labels = []) {
  if (!(await canQueue())) return null;
  const item = { id: 'q' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), tz: lastId || '', at: new Date().toISOString(), body, labels };
  const q = await readQueue(); q.push(item);
  return (await writeQueue(q)) ? item : null;
}
export async function queuedJustify() { return (await readQueue()).filter(x => (x.tz || '') === (lastId || '')); }
export async function dropJustify(id) { const q = await readQueue(); await writeQueue(q.filter(x => x.id !== id)); }
// send what waits: [{ item, out }] for those Mashov answered; too old → dropped ({ item, expired: true }); no internet → kept
export async function flushJustify(now = Date.now()) {
  const done = [];
  for (const item of await queuedJustify()) {
    if (now - Date.parse(item.at) > QUEUE_DAYS * 864e5) { await dropJustify(item.id); done.push({ item, expired: true }); continue; }
    let out;
    try { out = await justify(item.body); } catch { break; }   // still no connection / the session ended: try later
    await dropJustify(item.id); done.push({ item, out });
  }
  return done;
}

// justification requests: sent to Mashov only after the user pressed "אישור ושליחה" – { results: [{ day, code, ok, id, verified, error }] }
// kid (a parent): the child on the card, not whoever is on screen when it is sent
export const justify = body => call('justify', body);
export const unjustify = (id, kid) => call('unjustify', { id, student: kidGuid(kid) });

// ---------- 31.12: actions in Mashov (integrations/mashov/src/actions.js) ----------
export function act(name, body = {}, kid) {
  if (offline || noNetNow()) return Promise.reject(new Error('אין חיבור לאינטרנט, אז אי אפשר לפנות למשוב עכשיו'));
  return call(`act/${name}`, { ...body, ...(kidGuid(kid) ? { student: kidGuid(kid) } : {}) });
}
// one person, two roles (a parent who also teaches): asked from Mashov once, the answer is remembered on this device
// ('yes' | 'no', by the short account id – no ID number) so that a refused login is never tried again and again
const ROLES_KEY = sub => `aluma-mashov-roles:${sub}`;
export const otherRole = sub => { try { return localStorage.getItem(ROLES_KEY(sub)); } catch { return null; } };
const setOther = (sub, v) => { try { localStorage.setItem(ROLES_KEY(sub), v); } catch { /* ignore */ } };
export async function lookForOther(profile) {
  if (!profile || profile.role !== 'parent' || otherRole(profile.sub) || offline) return false;
  try { const r = await call('act/role', { to: 'teacher', look: true }); if (r.ok) setOther(profile.sub, 'yes'); else if (r.refused) setOther(profile.sub, 'no'); return !!r.ok; } catch { return false; }
}
export async function switchRole(profile) {
  const to = profile.role === 'teacher' ? 'student' : 'teacher', r = await act('role', { to });
  if (!r.ok) { if (r.refused) setOther(profile.sub, 'no'); throw new Error(r.needLogin ? 'נכנסתם דרך האתר של משוב, ולכן לכל תפקיד צריך כניסה נפרדת. התנתקו והיכנסו בתפקיד השני.' : 'משוב לא קיבל את הפרטים האלה בתפקיד השני.'); }
  const saved = await recall(); if (saved) await remember({ ...saved, app: to === 'teacher' ? 'teachers' : 'students' });   // the next start opens the same role
  setOther(profile.sub, 'yes');
  const p = await limit(load(), LOAD_MS, 'משוב לא סיים לשלוח את המידע בזמן'); setOther(p.sub, 'yes'); return p;
}

// the schools that use Mashov (public list, through the local server): [{ id, name, years }]
let schoolsP = null;
export function schools() {
  return schoolsP || (schoolsP = call('schools').then(r => r.schools || []).catch(e => { schoolsP = null; throw e; }));
}

// the ID number the user signed in with (Mashov usernames are ID numbers) – kept in memory only, for the developer/admin role
// Also kept in sessionStorage (this window only, gone when it closes): after a reload with the session still open the
// ID is otherwise lost – and then the server can't find the account's role or WhatsApp permission ("no access").
const ID_KEY = 'aluma-mashov-tz';
export let lastId = (() => { try { const t = sessionStorage.getItem(ID_KEY); return /^\d{9}$/.test(t || '') ? t : null; } catch { return null; } })();
const keepId = () => { try { if (lastId) sessionStorage.setItem(ID_KEY, lastId); else sessionStorage.removeItem(ID_KEY); } catch { /* ignore */ } };
const setTz = t => { t = String(t || '').trim(); lastId = /^\d{5,9}$/.test(t) ? t.padStart(9, '0') : lastId; keepId(); };
export async function login({ schoolId, year, username, password, studentId, app }, { remember: keep = false, noLoad = false } = {}) {
  const r = await call('login', { schoolId, year, username, password, studentId, app });
  app = r && r.role === 'teacher' ? 'teachers' : 'students';   // what worked: only that is tried next time
  lastId = /^\d{5,9}$/.test(String(username || '').trim()) ? String(username).trim().padStart(9, '0') : null; keepId();
  if (keep) { await remember({ schoolId, year, username, password, studentId, app }); await setKeep(true); } else { await forget(); await setKeep(false); }
  return noLoad ? true : load();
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
    save: async (v, key = VAULT_KEY) => { await P.set({ key, value: v }); return true; },
    load: async (key = VAULT_KEY) => { try { return (await P.get({ key })).value || null; } catch { return null; } },
    clear: async (key = VAULT_KEY) => { try { await P.remove({ key }); } catch { /* nothing saved */ } },
  };
  return null;                                                                       // a browser: never kept
}
// Android: Mashov's page in the native login screen (with the SMS code read after the user allows it);
// "stay signed in" keeps only that session, in the Android Keystore – checked with Mashov on the next start
async function androidOfficial({ keep, silent, hint, noLoad = false, staff = false }) {
  const v = vault();
  if (silent) {
    const s = v ? await v.load(SESSION_KEY) : null; if (!s) return null;
    let kept = null;
    try { kept = JSON.parse(s); await call('adopt', kept); await call('verify'); setTz(kept.tz); }
    catch (e) {
      if (!isAuthError(e) && kept) throw e;                                  // no internet: the kept session stays
      await v.clear(SESSION_KEY); throw Object.assign(new Error('משוב סיים את ההתחברות – התחברו שוב.'), { expired: true });
    }
    await setKeep(true);                                                     // a kept session = "stay signed in" was chosen
    return noLoad ? true : load();
  }
  const url = staff ? STAFF_URL : OFFICIAL_URL, r = await nativeLogin().open(hint ? { url, hint } : { url });
  if (!r || !r.ok || !r.userId) return null;
  const session = { userId: r.userId, csrf: r.csrf, cookie: r.cookie || '', tz: r.tz || '', role: staff ? 'teacher' : 'student' };
  try { const m = JSON.parse(r.more || '{}'); if (Array.isArray(m.kids)) Object.assign(session, { kids: m.kids, ownId: m.ownId || null, ownName: m.ownName || null }); } catch { /* an older app */ }
  setTz(r.tz);
  await call('adopt', session);
  try { await call('verify'); } catch { throw new Error('ההתחברות במשוב לא הושלמה. נסו שוב, ובסיום פתחו בדף של משוב את עמוד הציונים.'); }
  if (v) { if (keep) await v.save(JSON.stringify(session), SESSION_KEY); else await v.clear(SESSION_KEY); }
  await setKeep(keep);
  return load();
}

export async function canRemember() { const v = vault(); try { return !!v && !!(await v.available()); } catch { return false; } }
async function remember(c) {
  if (!(await canRemember())) return false;
  try { return !!(await vault().save(JSON.stringify({ schoolId: c.schoolId, year: c.year, username: c.username, password: c.password, studentId: c.studentId || '', ...(c.app ? { app: c.app } : {}) }))); } catch { return false; }
}
export async function forget() { const v = vault(); if (v) { try { await v.clear(); } catch { /* ignore */ } } }
export async function recall() {
  const v = vault(); if (!v) return null;
  try { const s = await v.load(); const c = s ? JSON.parse(s) : null; return c && c.username && c.password ? c : null; } catch { return null; }
}

// ---------- login through Mashov's own site (the Windows app): SMS, the Ministry's unified login, … ----------
const nativeLogin = () => { const C = globalThis.Capacitor; return C && C.isNativePlatform && C.isNativePlatform() && C.Plugins && C.Plugins.MashovLogin; };
export const OFFICIAL_URL = 'https://web.mashov.info/students/login';
export const STAFF_URL = 'https://web.mashov.info/teachers/login';
const SESSION_KEY = 'aluma-mashov-session';
export const officialAvailable = () => !!globalThis.alumaMashov || !!nativeLogin();
// silent: on app start, the session kept encrypted by the app ("stay signed in") – { expired: true } if Mashov ended it
export async function officialLogin({ keep = false, silent = false, hint = '', noLoad = false, staff = false } = {}) {
  if (!globalThis.alumaMashov) return androidOfficial({ keep, silent, hint, noLoad, staff });
  const r = await globalThis.alumaMashov.officialLogin({ keep, silent, staff });
  if (r && r.ok) setTz(r.tz);
  if (!r || !r.ok) {
    if (r && r.expired) throw Object.assign(new Error('משוב סיים את ההתחברות – התחברו שוב.'), { expired: true });
    if (r && r.offline) throw new Error('אין חיבור למשוב');                // no internet: the kept session stays
    return null;
  }
  if (!silent) await setKeep(keep); else await setKeep(true);
  return noLoad ? true : load();
}

export async function logout() {
  lastId = null; keepId();
  await forget();                                 // logging out also deletes a saved login
  await setKeep(false); offline = null;           // and the saved copy of the data
  await leave();
}
// out of the account on screen – Mashov's session here, its cookies and the data in memory – without deleting what is kept
// (logout() deletes that first; the account switch parks it)
async function leave() {
  lastId = null; keepId(); offline = null;
  if (globalThis.alumaMashov) { try { await globalThis.alumaMashov.forget(); } catch { /* ignore */ } }   // what Mashov's page kept (and the Windows app's kept session – parked before, if wanted)
  const n = nativeLogin(), v = vault();
  if (n) { try { await n.clear(); } catch { /* ignore */ } if (v) await v.clear(SESSION_KEY); }                    // Android: Mashov's cookies and the kept session
  try { await call('logout', {}); } catch { /* the server may be closed already */ }
  lastRaw = null; kidNow = null; setLiveKids([]);
  Object.assign(LIVE, { kids: null, account: null, behaviour: null, source: null, calSource: null, profile: null, courses: [], grades: [], assignments: [], announcements: [], events: null, attendance: null, justifyReasons: [], errors: [], fetchedAt: null });
}

// ---------- several accounts on one device (a shared phone / PC): quick switch (idea 3) ----------
// Each kept account ("להישאר מחובר") can be PARKED: its saved login or kept session goes to its own place in the device's
// encrypted storage (Android Keystore / Windows DPAPI), and its encrypted copy of the data and its justification queue
// to their own names. The list says only the slot, the account's Aluma id and its name – no password, no ID number.
// Switching = park the account on screen, bring the other one back, and start as usual (the saved copy at once, Mashov
// in the background). Logging out deletes only the account on screen; the parked ones stay.
const ACCTS = 'aluma-mashov-accounts', SLOT_RX = /^[a-z0-9]{8}$/, MAX_ACCTS = 6;
const at = (k, slot) => `${k}|${slot}`;
export async function accounts() {
  const v = vault(); if (!v) return [];
  try { const a = JSON.parse((await v.load(ACCTS)) || '[]'); return Array.isArray(a) ? a.filter(x => x && SLOT_RX.test(x.slot) && x.userId) : []; } catch { return []; }
}
async function setAccounts(list) {
  const v = vault(); if (!v) return;
  for (const a of list.slice(0, Math.max(0, list.length - MAX_ACCTS))) await dropSlot(a.slot);   // the oldest beyond MAX_ACCTS: its saved login is deleted too, not left in the vault
  if (list.length) await v.save(JSON.stringify(list.slice(-MAX_ACCTS)), ACCTS); else await v.clear(ACCTS);
}
const moveLocal = (from, to) => { try { const x = localStorage.getItem(from); if (x != null) localStorage.setItem(to, x); else localStorage.removeItem(to); localStorage.removeItem(from); } catch { /* ignore */ } };
// can this device keep several accounts? (the apps, with real encryption)
export const canSwitch = () => canRemember();
// is the account on screen kept on this device ("להישאר מחובר")? Only then can it be parked.
export const isKept = () => kept();
// park the account on screen: { userId, name } → true (parked) | false (it was not kept – nothing to park)
export async function park({ userId, name }) {
  const v = vault(); if (!v || !(await kept())) return false;
  const slot = Array.from(crypto.getRandomValues(new Uint8Array(8)), b => 'abcdefghijklmnopqrstuvwxyz0123456789'[b % 36]).join('');
  const login = await v.load(VAULT_KEY), sess = await v.load(SESSION_KEY);
  if (login && !(await v.save(login, at(VAULT_KEY, slot)))) return false;
  if (sess) await v.save(sess, at(SESSION_KEY, slot));
  let winSess = false;
  if (globalThis.alumaMashov && globalThis.alumaMashov.park) { try { winSess = !!(await globalThis.alumaMashov.park(slot)); } catch { winSess = false; } }   // the Windows app's kept session (Mashov's site login)
  if (!login && !sess && !winSess) return false;
  moveLocal(SNAP_DATA, at(SNAP_DATA, slot)); moveLocal(QUEUE, at(QUEUE, slot));
  const list = (await accounts()).filter(a => a.userId !== userId);       // the same account parked twice: the newer one
  for (const a of (await accounts()).filter(a => a.userId === userId)) await dropSlot(a.slot);
  list.push({ slot, userId, name: String(name || '').slice(0, 40), at: Date.now() });
  await setAccounts(list);
  await v.clear(VAULT_KEY); await v.clear(SESSION_KEY); await v.clear(KEEP_KEY);
  await leave();
  return true;
}
// sign out of the account on screen without parking it (it was not kept) – used before adding / switching
export async function leaveUnkept() { await forget(); await setKeep(false); await leave(); }
// bring a parked account back as the account of this device; the app then starts as usual (resume)
export async function unpark(slot) {
  const v = vault(), a = (await accounts()).find(x => x.slot === slot); if (!v || !a) return false;
  const login = await v.load(at(VAULT_KEY, slot)), sess = await v.load(at(SESSION_KEY, slot));
  if (login) await v.save(login, VAULT_KEY); else await v.clear(VAULT_KEY);
  if (sess) await v.save(sess, SESSION_KEY); else await v.clear(SESSION_KEY);
  if (globalThis.alumaMashov && globalThis.alumaMashov.unpark) { try { await globalThis.alumaMashov.unpark(slot); } catch { /* ignore */ } }
  moveLocal(at(SNAP_DATA, slot), SNAP_DATA); moveLocal(at(QUEUE, slot), QUEUE);
  await v.save('1', KEEP_KEY);
  await v.clear(at(VAULT_KEY, slot)); await v.clear(at(SESSION_KEY, slot));
  await setAccounts((await accounts()).filter(x => x.slot !== slot));
  return true;
}
async function dropSlot(slot) {
  const v = vault(); if (!v) return;
  await v.clear(at(VAULT_KEY, slot)); await v.clear(at(SESSION_KEY, slot));
  if (globalThis.alumaMashov && globalThis.alumaMashov.dropParked) { try { await globalThis.alumaMashov.dropParked(slot); } catch { /* ignore */ } }
  try { localStorage.removeItem(at(SNAP_DATA, slot)); localStorage.removeItem(at(QUEUE, slot)); } catch { /* ignore */ }
}
// "הסרה מהמכשיר": a parked account is deleted from this device (its login, its data copy, its queue)
export async function dropAccount(slot) {
  await dropSlot(slot);
  const rest = (await accounts()).filter(x => x.slot !== slot);
  await setAccounts(rest);
  if (!rest.length && !(await kept())) { const v = vault(); try { if (v) await v.clear(SNAP_KEY); } catch { /* ignore */ } }
}
