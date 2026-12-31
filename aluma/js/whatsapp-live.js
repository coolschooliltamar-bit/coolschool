// WhatsApp updates in Aluma (the phone app): read only, only the groups this user picked. Since 17.12 every account
// may pick its own groups without an admin (personal access); no approval and no limit by an admin (removed 30.12); an admin only adds
// test groups (Roles → ctx.whatsapp = { readOnly, groups, testGroups }). The app (main.cjs + integrations/mashov/src/whatsapp.js) reads the
// groups; this file shows the updates as messages ("הודעות") and uses them for "שינויים במערכת".
// Nothing from WhatsApp is sent to Gemini. The one exception, for checking: messages of the admin's TEST groups
// (ctx.whatsapp.testGroups) are reported to the admin page (Roles.reportTest; kept 48 hours on the server).
import { LIVE } from './google.js';
import * as Roles from './roles.js';
import * as WG from './wa-groups.js';
import { understand, homework as hwOf, ymd, sameSubject, signatureSubject, wordSubject } from './wa-understand.js';

// the phone app: Android notification access (WaNotificationService / WaPlugin) – no connection to WhatsApp at all
const phone = () => { const C = globalThis.Capacitor; return C && C.isNativePlatform && C.isNativePlatform() && C.Plugins && C.Plugins.AlumaWhatsApp; };
// 31.12, the user's choice: the Windows app's own connection to WhatsApp (an unofficial linked device – WhatsApp may block such
// accounts) is OFF, so 'linked' is never returned; the Windows branches further down are only there in case it comes back.
export const mode = () => (phone() ? 'notifications' : null);
export const offOnPc = () => !phone() && !!(globalThis.alumaMashov || globalThis.alumaWhatsApp);   // the Windows app: the settings say why
export const PC_OFF = 'במחשב אלומה לא מתחברת לוואטסאפ: זה חיבור לא רשמי, ו-WhatsApp עלולה לחסום חשבונות שמשתמשים בו. הודעות מקבוצות נקראות רק באפליקציה של אלומה בטלפון אנדרואיד, מתוך ההתראות.';
const androidAdapter = P => ({
  status: async () => { const r = await P.status(); let seenAt = {}; try { seenAt = JSON.parse(r.seenAt || '{}'); } catch { /* ignore */ }
    return { state: r.enabled ? 'connected' : 'off', mode: 'notifications', notify: r.notify !== false, lastAny: Number(r.lastAny) || 0, enabledAt: Number(r.enabledAt) || 0, seenAt, waInstalled: r.waInstalled !== false }; },
  openWaNotifications: () => P.openWaNotifications && P.openWaNotifications(),
  groups: async () => ((await P.seen()).groups || []),
  setGroups: groups => P.setGroups({ groups, account: owner || '' }),
  start: async (number, groups) => { await P.setGroups({ groups, account: owner || '' }); await P.openSettings(); return { state: 'waiting' }; },
  list: async groups => { await P.setGroups({ groups, account: owner || '' }); const r = await P.list(); return (r.items || []).map(o => ({ ...o, at: new Date(Number(o.at)).toISOString() })); },
  logout: async () => { await P.clear(); await P.openSettings(); },
  appInfo: () => P.openAppInfo(),
  saveChosen: groups => P.saveChosen({ groups }),
  saveTrust: trust => P.saveTrust({ trust: JSON.stringify(trust) }),
  saveHints: hints => (P.saveHints ? P.saveHints({ hints: JSON.stringify(hints) }) : null),
  setContext: lessons => P.setContext({ lessons: JSON.stringify(lessons) }),
  setAlerts: on => P.setAlerts({ on }),
  setHwAlerts: on => P.setHwAlerts({ on }),
  getChosen: async () => (await P.getChosen()) || {},
  setDismiss: on => P.setDismiss({ on }),
  setDismissAll: on => (P.setDismissAll ? P.setDismissAll({ on }) : null),
  shahafNotes: async () => (P.shahafNotes ? await P.shahafNotes() : null),
  setShahafNotes: async on => (P.setShahafNotes ? await P.setShahafNotes({ on }) : null),
  openSettings: () => P.openSettings(),
  invite: async code => { const H = globalThis.Capacitor.Plugins.CapacitorHttp; const r = await H.get({ url: `https://chat.whatsapp.com/${code}`, headers: { Accept: 'text/html', 'Accept-Language': 'he,en' }, responseType: 'text', connectTimeout: 8000, readTimeout: 8000 }); return r.status === 200 ? String(r.data || '') : ''; },
});
const W = () => (phone() ? androidAdapter(phone()) : null);
export const available = ctx => !!(ctx && ctx.whatsapp && W());

// ---------- Shahaf's app notifications (27.12, the user's choice) ----------
// Most students use the Shahaf app with the Ministry's login, which Aluma cannot use. On the phone, the notifications the
// Shahaf app shows ("בוטל", "מילוי מקום"…) are read through the same notification access (native ShahafNotes.java) –
// only while this switch is on – and go through the SAME understanding as the WhatsApp updates (wa-understand.js, on the
// phone, never an AI): the bell, the timetable marks, the morning summary and "מה יש לי מחר?". Labelled "שחף".
const SHN = 'aluma-shahaf-notes';
export const shahafNotesAvailable = () => !!phone();
export const shahafNotesOn = () => { try { return localStorage.getItem(SHN) === 'on'; } catch { return false; } };
export async function setShahafNotes(on) {
  try { localStorage.setItem(SHN, on ? 'on' : 'off'); } catch { /* ignore */ }
  let r = null; try { const w = W(); if (w && w.setShahafNotes) r = await w.setShahafNotes(!!on); } catch { /* ignore */ }
  if (!on) LIVE.shahafNotes = [];
  return { on: !!on, enabled: !!(r && r.enabled) };           // enabled = Aluma has notification access on this phone
}
export const openNotificationAccess = () => { try { const w = W(); return w && w.openSettings && w.openSettings(); } catch { /* ignore */ } };
// a Shahaf note in the shape of a WhatsApp update (group 'שחף', no sender – no trust list, so it counts)
export const shahafItem = o => ({ id: 'sh-' + o.id, src: 'shahaf', group: 'שחף', from: '', text: [o.title, o.text].filter(Boolean).join(': '), at: new Date(Number(o.at) || o.at).toISOString() });
async function readShahaf() {
  if (!phone() || !shahafNotesOn()) { LIVE.shahafNotes = []; return; }
  try { const w = W(), r = w && w.shahafNotes ? await w.shahafNotes() : null; LIVE.shahafNotes = ((r && r.items) || []).map(shahafItem); } catch { /* keep the last */ }
}
const srcOf = u => (u && u.src === 'shahaf' ? 'אפליקציית שחף' : `וואטסאפ – ${u.group}`);
// the groups: the user picks them (kept on this device)
// invisible marks WhatsApp may put around a name (direction marks, isolates, zero-width) – "⁨9th grade Group A⁩" is the same group
const nrm = s => String(s || '').normalize('NFC').replace(/[\u00ad\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g, '').replace(/[״"׳']/g, '').replace(/\s+/g, ' ').trim().toLowerCase();
// Everything a user picks is kept PER ACCOUNT: another account on the same phone (a sister, a parent) starts with no
// groups and no trusted senders – never with the previous account's. The phone's own copy carries the account it belongs to.
const KEY = ctx => `aluma-wa-groups|${ctx.userId}`;
const OLD_LAST = 'aluma-wa-groups|last';   // old: one choice for the whole device – no longer used (it leaked between accounts)
const OWNER = '\u2063owner:';              // the first item of the phone's copy: whose choice it is
let owner = null;                           // the account Aluma is showing now
const own = ctx => { if (ctx && ctx.userId && owner !== ctx.userId) owner = ctx.userId; };
const read = k => { try { const v = localStorage.getItem(k); return v == null ? null : JSON.parse(v); } catch { return null; } };
// the admin's test groups: always read (on top of the user's choice), and their messages go to the admin page
export const testGroups = ctx => (ctx && ctx.whatsapp && ctx.whatsapp.testGroups) || [];
const isTest = (ctx, g) => testGroups(ctx).map(nrm).includes(nrm(g));
export function reading(ctx) {
  const out = [], seen = new Set();
  for (const g of [...chosen(ctx), ...testGroups(ctx)]) { const k = nrm(g); if (k && !seen.has(k)) { seen.add(k); out.push(g); } }
  return out;
}
export function chosen(ctx) {
  own(ctx);
  return read(KEY(ctx)) || [];
}
export async function setChosen(ctx, groups) {
  const clean = [...new Set(groups.map(g => String(g).trim()).filter(Boolean))].slice(0, WG.MAX_GROUPS);
  own(ctx);
  try { localStorage.setItem(KEY(ctx), JSON.stringify(clean)); } catch { /* ignore */ }
  try { const w = W(); if (w.saveChosen) await w.saveChosen([OWNER + ctx.userId, ...clean]); } catch { /* ignore */ }   // the phone keeps it too (an update), marked with the account
  try { await W().setGroups(reading(ctx)); } catch { /* ignore */ }
  return refresh(ctx);
}
// after an update or signing in again: bring back the groups chosen on this device
// only this account's own choice – the phone's copy counts only if it is marked as this account's
export async function restore(ctx) {
  own(ctx);
  try { localStorage.removeItem(OLD_LAST); } catch { /* ignore */ }
  if (!W()) return;
  if (!read(KEY(ctx))) {
    let g = null; try { const w = W(); g = w.getChosen ? ((await w.getChosen()).groups || []) : null; } catch { g = null; }
    if (g && g[0] === OWNER + ctx.userId && g.length > 1) try { localStorage.setItem(KEY(ctx), JSON.stringify(g.slice(1))); } catch { /* ignore */ }
  }
  try { const w = W(); if (w.saveTrust) await w.saveTrust(trust()); } catch { /* ignore */ }   // the phone's alerts: this account's trusted senders
  try { await W().setGroups(reading(ctx)); } catch { /* ignore */ }                           // and only this account's groups
}
// logging out: the phone KEEPS reading that account's groups (the user's choice) and saving the messages, so they are
// there at the next login. Only this page forgets them. Another account logging in switches the phone to ITS groups
// (restore) – and the phone hands out only the messages of the groups it is reading now.
export async function signOut() { owner = null; LIVE.waOffer = null; askedAt = 0; LIVE.whatsapp = []; LIVE.waAlerts = []; }
// ---------- trusted senders: per group, whose updates count (empty = everyone in the group) ----------
// WhatsApp shows a sender who is not in the contacts as "~ name" – the "~" and spaces don't matter
const OLD_TRUST = 'aluma-wa-trust';   // old: one list for the whole device
const TRUST = () => `aluma-wa-trust|${owner || '-'}`;
const who = s => nrm(s).replace(/^[~\s]+/, '');
export const sameGroup = (a, b) => nrm(a) === nrm(b);   // invisible marks and quotes don't matter
export function trust() {
  const mine = read(TRUST()); if (mine || !owner) return mine || {};
  // first time after the update: from the old device-wide list, only the groups this account picked itself
  const old = read(OLD_TRUST); if (!old) return {};
  const ch = (read(`aluma-wa-groups|${owner}`) || []).map(nrm), out = {};
  for (const [g, n] of Object.entries(old)) if (ch.includes(g)) out[g] = n;
  try { localStorage.setItem(TRUST(), JSON.stringify(out)); } catch { /* ignore */ }
  return out;
}
export const trustOf = g => trust()[nrm(g)] || [];
export async function setTrust(group, names) {
  const all = trust(), clean = [...new Set(names.map(n => String(n).replace(/^[~\s]+/, '').trim()).filter(Boolean))].slice(0, 20);
  if (clean.length) all[nrm(group)] = clean; else delete all[nrm(group)];
  try { localStorage.setItem(TRUST(), JSON.stringify(all)); } catch { /* ignore */ }
  try { const w = W(); if (w && w.saveTrust) await w.saveTrust(all); } catch { /* ignore */ }
  update();
}
// the same person: the same name, or one name's words are all whole words of the other ("מירב" = "מירב צבירי") –
// never part of a word ("חיה" is not "אחיה", "דני" is not "דניאל")
const words = s => s.replace(/[^\p{L}\p{N}]+/gu, ' ').trim().split(' ').filter(Boolean);
export function sameName(a, b) {
  const x = words(who(a)), y = words(who(b)); if (!x.length || !y.length) return false;
  const [s, l] = x.length <= y.length ? [x, y] : [y, x]; return s.every(w => l.includes(w));
}
export function trusted(u) {
  const t = trustOf(u.group); if (!t.length) return true;
  const f = who(u.from); return !!f && t.some(n => sameName(f, who(n)));
}
// the senders seen in a group (to tap and mark as trusted)
export const senders = g => [...new Set((LIVE.whatsapp || []).filter(u => nrm(u.group) === nrm(g) && u.from).map(u => String(u.from).replace(/^[~\s]+/, '').trim()))].slice(0, 12);

// ---------- understanding: trusted updates about the timetable → alerts ----------
const hm = d => { const x = new Date(d); return isNaN(x) ? null : `${String(x.getHours()).padStart(2, '0')}:${String(x.getMinutes()).padStart(2, '0')}`; };
export const lessons = () => (LIVE.events || []).filter(e => e && e.title && e.start).map(e => ({ subject: e.title, day: ymd(new Date(e.start)), lesson: e.lesson ?? null, start: e.allDay ? null : hm(e.start), teacher: e.teacher || '' }));
// the subject a trusted sender teaches, learned from her signature ("תמנע, המורה לאנגלית.") – per group and sender, kept
// on this device and handed to the phone service; used when a message names no subject ("השיעור בוטל")
const HINTS = 'aluma-wa-sender-subject';
const hintKey = u => nrm(u.group) + '|' + who(u.from);
function learnHints() {
  const h = read(HINTS) || {}; let changed = false;
  for (const u of LIVE.whatsapp || []) {
    if (!u || !u.from || !u.text || !trusted(u)) continue;
    const s = signatureSubject(u.text); if (s && h[hintKey(u)] !== s) { h[hintKey(u)] = s; changed = true; }
  }
  if (changed) { try { localStorage.setItem(HINTS, JSON.stringify(h)); } catch { /* ignore */ } try { const w = W(); if (w && w.saveHints) w.saveHints(h); } catch { /* ignore */ } }
}
const hintFor = u => (u && u.from ? (read(HINTS) || {})[hintKey(u)] || '' : '');
const groupOf = u => [u.group || '', hintFor(u)].filter(Boolean).join(' ');   // the group's name + what the sender teaches
export function understood(u) { try { return placed(u, understand(u.text, { lessons: lessons(), now: new Date(u.at), group: groupOf(u) })); } catch { return null; } }
// ---------- "על איזה שיעור?": an update that names no lesson ("השיעור בוטל") – the user picks the lesson in one tap ----------
// Kept on this device only: { [message id]: { subject, lesson, start } | { none: true } }. The sender's subject is learned too
// (like a signature), so their next "השיעור בוטל" is placed by itself – here and in the phone's alerts.
const PLACED = 'aluma-wa-placed';
const SURE = /(מבוטל|מבוטלת|בוטל|בוטלה|ביטול|לא יתקיים|לא תתקיים|לא מתקיים|לא מתקיימת|אין שיעור|לא יהיה שיעור)/;
const DAY_NAMES = ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת'];
const dayWord = day => { const t = ymd(new Date()), m = ymd(new Date(Date.now() + 864e5)); return day === t ? 'היום' : day === m ? 'מחר' : `ביום ${DAY_NAMES[new Date(day + 'T12:00').getDay()]}`; };
function placed(u, info) {
  if (!info) return info;
  const p = (read(PLACED) || {})[String(u.id)]; if (!p || p.none) return info;   // (picked for this message: wins over a learned subject)
  const at = p.lesson != null ? ` (שיעור ${p.lesson}${p.start ? `, ${p.start}` : ''})` : '';
  const what = `שיעור ${p.subject} ${dayWord(info.day)}${at}`;
  const sure = SURE.test(String(u.text || ''));
  const summary = info.kind === 'cancel' ? (sure ? `${what} התבטל${info.reason ? ` – ${info.reason}` : ''}` : `${what} – ${info.reason || 'המורה לא מגיע/ה'}, כנראה אין שיעור`)
    : info.kind === 'sub' ? `${what} מתקיים עם מילוי מקום` : info.kind === 'self' ? `${what} בלי המורה – עבודה עצמית`
    : info.kind === 'room' ? `${what} עובר ל${info.room || 'מקום אחר'}` : info.kind === 'time' ? `${what} – שינוי בזמן` : `${what}: ${info.summary}`;
  return { ...info, subject: p.subject, lesson: p.lesson, start: p.start || null, picked: true, relevant: true, summary };
}
// the lessons of one day, to pick from
export const lessonsOn = day => lessons().filter(l => l.day === day).sort((a, b) => (a.lesson ?? 99) - (b.lesson ?? 99) || String(a.start).localeCompare(String(b.start)));
// i: the index in lessonsOn(day), or null = "not about my lessons" (the note goes away)
export function place(id, day, i) {
  const all = read(PLACED) || {}, l = i == null ? null : lessonsOn(day)[i];
  all[String(id)] = l ? { subject: l.subject, lesson: l.lesson ?? null, start: l.start || null } : { none: true };
  const keep = Object.fromEntries(Object.entries(all).slice(-300));
  try { localStorage.setItem(PLACED, JSON.stringify(keep)); } catch { /* ignore */ }
  const u = [...(LIVE.whatsapp || []), ...(LIVE.shahafNotes || [])].find(x => String(x.id) === String(id)), s = l ? wordSubject(l.subject) : null;
  if (u && u.from && s) {                                       // the sender teaches this subject: remembered for next time
    const h = read(HINTS) || {}; h[hintKey(u)] = s;
    try { localStorage.setItem(HINTS, JSON.stringify(h)); } catch { /* ignore */ }
    try { const w = W(); if (w && w.saveHints) w.saveHints(h); } catch { /* ignore */ }
  }
  update();
}
// the alerts: from trusted senders, understood, about today or later, and (when the timetable is known) about your lessons
export function alerts(list = LIVE.whatsapp || []) {
  const today = ymd(new Date());
  return list.filter(u => trusted(u) && Date.now() - new Date(u.at) < 4 * 864e5).map(u => ({ ...u, info: understood(u) }))
    .filter(u => u.info && u.info.relevant !== false && u.info.day >= today).sort((a, b) => new Date(b.at) - new Date(a.at));
}
const ALERTS = 'aluma-wa-alerts';
export const alertsOn = () => { try { return localStorage.getItem(ALERTS) !== 'off'; } catch { return true; } };
export async function setAlerts(on) {
  try { localStorage.setItem(ALERTS, on ? 'on' : 'off'); } catch { /* ignore */ }
  try { const w = W(); if (w && w.setAlerts) await w.setAlerts(!!on); } catch { /* ignore */ }
}
// the phone shows the alerts itself (WaNotificationService – also when Aluma is closed); the computer: a notification here
const NOTIFIED = 'aluma-wa-notified';
function notifyHere(list) {
  if (mode() !== 'linked' || !alertsOn() || typeof Notification === 'undefined') return;
  let done = read(NOTIFIED) || [];
  for (const u of list.filter(u => !done.includes(String(u.id)) && Date.now() - new Date(u.at) < 6 * 3600e3).slice(0, 3)) {
    try { new Notification('אלומה · שינוי במערכת', { body: `${u.info.summary}\n(${srcOf(u)})`, tag: 'wa-' + u.id, lang: 'he', dir: 'rtl' }); } catch { /* ignore */ }
    done.push(String(u.id));
  }
  try { localStorage.setItem(NOTIFIED, JSON.stringify(done.slice(-200))); } catch { /* ignore */ }
}
// the timetable goes to the phone service so it can understand messages while Aluma is closed
async function sendContext() { try { const w = W(); if (w && w.setContext) await w.setContext(lessons().filter(l => l.day >= ymd(new Date()))); } catch { /* ignore */ } }
function update() { learnHints(); LIVE.waAlerts = [...alerts(), ...alerts(LIVE.shahafNotes || [])].sort((a, b) => new Date(b.at) - new Date(a.at)); }
// the bell: every alert, until dismissed
export const reminders = () => (LIVE.waAlerts || []).filter(u => !((read(PLACED) || {})[String(u.id)] || {}).none).map(u => ({ key: 'wa:' + u.id, kind: 'change', level: u.info.day === ymd(new Date()) ? 'urgent' : 'soon', icon: 'calendar', at: u.at,
  place: isUnplaced(u) && lessonsOn(u.info.day).length ? { id: u.id, day: u.info.day } : null,
  text: `${u.info.summary} (${srcOf(u)}${u.from ? `, ${String(u.from).replace(/^[~\s]+/, '')}` : ''})` }));

// the timetable in Aluma: what the WhatsApp alerts say about one lesson (a calendar event) – the newest alert wins,
// so "the lesson is on after all" (normal) undoes an earlier "cancelled". → null | { kind: 'cancelled'|'changed', note, from }
const LESSON_NAMED = /(שיעור(?:ים)?\s*(?:מס'?\s*)?\d|שיעור (?:ה)?(?:ראשון|שני|שלישי|רביעי|חמישי|שישי|שביעי|שמיני|תשיעי)|השיעור (?:ה)?(?:ראשון|שני|שלישי|רביעי|חמישי|שישי|שביעי|שמיני|תשיעי)|(?:^|\s)ש\.? ?\d|\d{1,2}:\d{2})/;
export function changeFor(e) {
  if (!e || !e.start) return null;
  const d = new Date(e.start), day = ymd(d), start = e.allDay ? null : hm(e.start), title = e.title || e.summary || '';
  for (const u of LIVE.waAlerts || []) {
    const i = u.info; if (!i || i.day !== day) continue;
    const from = `${i.summary} (${srcOf(u)})`;
    if (i.kind === 'off') return { kind: 'cancelled', note: 'אין לימודים', from };
    if (i.kind === 'remote') { const p = (i.summary.match(/\((ב[^)]+)\)$/) || [])[1]; return { kind: 'changed', note: `מרחוק${p ? ' ' + p : ''}`, from }; }
    if (i.kind === 'early') {   // "יציאה מוקדמת – ב-12:30" / "– אחרי שיעור 4": the lessons after it are off
      const at = (i.summary.match(/ב-(\d{1,2}:\d{2})/) || [])[1], after = (i.summary.match(/אחרי שיעור (\d+)/) || [])[1];
      const gone = at ? start && start >= at.padStart(5, '0') : after ? e.lesson != null && Number(e.lesson) > Number(after) : false;
      if (gone) return { kind: 'cancelled', note: 'יציאה מוקדמת', from };
      continue;
    }
    const one = i.lesson != null && e.lesson != null && (i.picked || LESSON_NAMED.test(u.text || ''));   // "השיעור השני בוטל" → only that one; else every lesson of the subject that day
    const same = i.subject ? sameSubject(title, i.subject) && (!one || Number(e.lesson) === Number(i.lesson)) : i.lesson != null && e.lesson != null && Number(e.lesson) === Number(i.lesson);
    if (!same) continue;
    if (i.kind === 'normal') return null;
    if (i.kind === 'cancel') return /כנראה/.test(i.summary) ? { kind: 'cancelled', note: `כנראה בוטל – ${i.reason || 'המורה לא מגיע/ה'}`, maybe: true, from } : { kind: 'cancelled', note: 'בוטל', from };
    if (i.kind === 'sub') return { kind: 'changed', note: 'מילוי מקום', from };
    if (i.kind === 'self') return { kind: 'changed', note: 'עבודה עצמית, בלי המורה', from };
    if (i.kind === 'room') return { kind: 'changed', note: i.room ? `עובר ל${i.room}` : 'שינוי מקום', from };
    if (i.kind === 'time') { const h = (i.summary.match(/שינוי בשעה: (\d{1,2}:\d{2})/) || [])[1]; return { kind: 'changed', note: /עובר (ל|ליום)/.test(i.summary) ? i.summary.replace(/^.*?(עובר .*)$/, '$1') : h ? `בשעה ${h}` : 'שינוי בזמן', from }; }
  }
  return null;
}

const isUnplaced = u => !!u.info && !u.info.subject && u.info.lesson == null && !['off', 'remote', 'early', 'normal'].includes(u.info.kind) && !((read(PLACED) || {})[String(u.id)] || {}).none;
// the morning summary: what the trusted senders wrote about today
export const todayUpdates = () => (LIVE.waAlerts || []).filter(u => u.info && u.info.day === ymd(new Date())).map(u => u.info.summary);
// updates about a day that name no lesson ("השיעור בוטל" – which one?): nothing can be marked, so the timetable says so
export function unplaced(date) {
  const d = date instanceof Date ? date : new Date(date); if (isNaN(d)) return [];
  return (LIVE.waAlerts || []).filter(isUnplaced).filter(u => u.info.day === ymd(d))
    .map(u => ({ id: u.id, src: u.src || 'whatsapp', day: u.info.day, text: String(u.text || '').slice(0, 80), group: u.group, from: String(u.from || '').replace(/^[~\s]+/, '') }));
}
// "מה יש לי מחר?": what the trusted senders wrote about that day – added under the timetable in the chat (on the device,
// after any Gemini step; never sent to it). '' when nothing was written about that day.
export function dayNote(date) {
  const d = date instanceof Date ? date : new Date(date); if (isNaN(d)) return '';
  const list = (LIVE.waAlerts || []).filter(u => u.info && u.info.day === ymd(d));
  if (!list.length) return '';
  return `**${list.every(u => u.src === 'shahaf') ? 'עדכון משחף' : 'עדכון מוואטסאפ'} ${list.length === 1 ? '' : `(${list.length}) `}ליום הזה:**\n${list.map(u => `- ${u.info.summary} (${u.src === 'shahaf' ? 'אפליקציית שחף' : u.group}${u.from ? ` – ${String(u.from).replace(/^[~\s]+/, '')}` : ''})`).join('\n')}`;
}

// the phone: clear the picked groups' notifications from the shade once Aluma read them (on unless turned off)
const DIS = 'aluma-wa-dismiss';
export const dismissOn = () => { try { return localStorage.getItem(DIS) !== 'off'; } catch { return true; } };
export async function setDismiss(on) {
  try { localStorage.setItem(DIS, on ? 'on' : 'off'); } catch { /* ignore */ }
  try { const w = W(); if (w && w.setDismiss) await w.setDismiss(!!on); } catch { /* ignore */ }
}
// the phone: clear EVERY WhatsApp notification (private chats and other groups too – only removed, never read); off unless turned on
const DIS_ALL = 'aluma-wa-dismiss-all';
export const dismissAllOn = () => { try { return localStorage.getItem(DIS_ALL) === 'on'; } catch { return false; } };
export async function setDismissAll(on) {
  try { localStorage.setItem(DIS_ALL, on ? 'on' : 'off'); } catch { /* ignore */ }
  try { const w = W(); if (w && w.setDismissAll) await w.setDismissAll(!!on); } catch { /* ignore */ }
}
// the groups to pick from: the computer lists the groups of this WhatsApp; the phone knows the groups it saw notifications of
export async function joined(ctx) {
  let g = []; try { g = (await W().groups()) || []; } catch { g = []; }
  return [...new Set([...g, ...chosen(ctx)])];
}
// ---------- adding groups (30.12): by a near name, an invite link, a class code, from the chat, or offered (wa-groups.js) ----------
// adds to the groups already chosen (never replaces them) → what happened to each name
export async function addGroups(ctx, names) {
  const mine = chosen(ctx), out = { added: [], already: [], full: [] };
  for (const raw of names) {
    const g = phone() ? WG.phoneName(raw) : WG.cleanName(raw); if (!g || g.length > WG.MAX_NAME) continue;
    if ([...mine, ...out.added].some(m => nrm(m) === nrm(g))) out.already.push(g);
    else if (mine.length + out.added.length >= WG.MAX_GROUPS) out.full.push(g);
    else out.added.push(g);
  }
  if (out.added.length) { unhide(ctx, out.added); await setChosen(ctx, [...mine, ...out.added]); await suggest(ctx, true); }
  return out;
}
// the name of the group behind an invite link: its public invite page, asked straight from this device. Aluma does not join.
export async function inviteName(code) {
  const w = W(); if (!w || !w.invite) return null;
  try { return WG.inviteTitle(await Promise.race([w.invite(code), new Promise((_, no) => setTimeout(() => no(new Error('slow')), 10000))])); } catch { return null; }
}
// what was typed / shared / asked → one row for each group. { rows: [matchNames…], dead: how many links gave no name }
export async function lookUp(ctx, { codes = [], names = [] }) {
  const found = await Promise.all(codes.map(inviteName)), known = await joined(ctx);
  const fix = n => (phone() ? WG.phoneName(n) : n);
  return { rows: WG.matchNames([...new Set([...found.filter(Boolean), ...names].map(fix))], known, chosen(ctx)), dead: found.filter(x => !x).length };
}
// offers: a chosen name that is not one of this device's groups but looks like one ("is this it?"), and school groups that
// were not chosen yet. Each is offered until answered; "no" is remembered per account.
const NOPE = ctx => `aluma-wa-nope|${ctx.userId}`;
let askedAt = 0;
export async function suggest(ctx, now = false) {
  if (!available(ctx)) { LIVE.waOffer = null; return null; }
  if (!now && Date.now() - askedAt < (phone() ? 50e3 : 30 * 60e3)) return LIVE.waOffer || null;   // the PC asks WhatsApp for the list: rarely
  askedAt = Date.now();
  let seen = []; try { seen = (await W().groups()) || []; } catch { seen = []; }
  const nope = read(NOPE(ctx)) || [], mine = chosen(ctx), known = seen.map(nrm);
  const free = seen.filter(g => !mine.some(m => nrm(m) === nrm(g)) && !isTest(ctx, g) && !isHidden(ctx, g));
  const match = seen.length ? mine.filter(m => !known.includes(nrm(m))).map(want => ({ want, found: WG.similar(want, free).find(f => !nope.includes(`${nrm(want)}>${nrm(f)}`)) })).filter(x => x.found) : [];
  const fresh = free.filter(g => WG.schoolish(g) && !nope.includes(nrm(g)) && !match.some(x => nrm(x.found) === nrm(g))).slice(0, 8);
  LIVE.waOffer = match.length || fresh.length ? { match, fresh, id: ctx.userId } : null;
  return LIVE.waOffer;
}
export const offer = ctx => (LIVE.waOffer && ctx && LIVE.waOffer.id === ctx.userId ? LIVE.waOffer : null);
export async function refuse(ctx, keys) {
  try { localStorage.setItem(NOPE(ctx), JSON.stringify([...new Set([...(read(NOPE(ctx)) || []), ...keys.map(k => (Array.isArray(k) ? `${nrm(k[0])}>${nrm(k[1])}` : nrm(k)))])].slice(-300))); } catch { /* ignore */ }
  return suggest(ctx, true);
}
// ---------- groups deleted from the suggestions (30.12, the user) ----------
// Only names in a list on this device: nothing changes in WhatsApp, and a group that is being read is never deleted here.
// "לא להציע לי שוב" → kept per account; without it, the group is offered again the next time Aluma opens.
const HIDE = ctx => `aluma-wa-hide|${ctx.userId}`;
const later = new Set();   // `${userId}|${name}` – until Aluma is closed
export const hiddenFor = ctx => read(HIDE(ctx)) || [];   // the names as they were shown
export const isHidden = (ctx, g) => later.has(`${ctx.userId}|${nrm(g)}`) || hiddenFor(ctx).some(h => nrm(h) === nrm(g));
const keepHidden = (ctx, list) => { try { localStorage.setItem(HIDE(ctx), JSON.stringify(list.slice(-500))); } catch { /* ignore */ } };
export async function hide(ctx, names, forever) {
  if (forever) keepHidden(ctx, [...hiddenFor(ctx).filter(h => !names.some(n => nrm(n) === nrm(h))), ...names]);
  else names.forEach(n => later.add(`${ctx.userId}|${nrm(n)}`));
  return suggest(ctx, true);
}
export function unhide(ctx, names) {   // names: null = all of them
  for (const k of [...later]) if (k.startsWith(`${ctx.userId}|`) && (!names || names.some(n => k === `${ctx.userId}|${nrm(n)}`))) later.delete(k);
  if (hiddenFor(ctx).length) keepHidden(ctx, names ? hiddenFor(ctx).filter(h => !names.some(n => nrm(n) === nrm(h))) : []);
}
// the groups Aluma may suggest: known on this device, not read yet, not deleted
export const suggestable = async ctx => { const mine = chosen(ctx).map(nrm); return (await joined(ctx)).filter(g => !mine.includes(nrm(g)) && !isHidden(ctx, g)); };
// "yes, this is the group": the real name takes the place of the typed one, with its trusted senders
export async function replaceGroup(ctx, want, found) {
  const t = trustOf(want); if (t.length && !trustOf(found).length) { await setTrust(found, t); await setTrust(want, []); }
  await setChosen(ctx, chosen(ctx).map(g => (nrm(g) === nrm(want) ? found : g))); return suggest(ctx, true);
}
// what another app shared to Aluma (Android's share sheet / the class-code page) – given once
export async function takeShared() { const P = phone(); if (!P || !P.takeShared) return ''; try { return String((await P.takeShared()).text || ''); } catch { return ''; } }
export function onShared(fn) { const P = phone(); try { if (P && P.addListener) P.addListener('shared', fn); } catch { /* ignore */ } }
export const canShare = () => { const P = phone(); return !!(P && P.shareText); };
export const shareText = text => phone().shareText({ text });

// 05X… → 9725X… (WhatsApp wants the international number)
export const intl = p => { const d = String(p || '').replace(/\D/g, ''); return d.startsWith('0') ? '972' + d.slice(1) : d; };
export async function status() { try { return W() ? await W().status() : { state: 'off' }; } catch { return { state: 'off' }; } }
export async function start(ctx, phone) {
  const r = await W().start(intl(phone), reading(ctx));
  if (r && r.error) throw new Error(r.error);
  return r;
}
export const openAppInfo = () => { const w = W(); return w && w.appInfo && w.appInfo(); };
export async function logout() { try { await W().logout(); } catch { /* ignore */ } LIVE.whatsapp = []; merge(); }
// the latest updates → LIVE.whatsapp and the messages list (source "וואטסאפ – <group>")
export async function refresh(ctx) {
  await readShahaf();                                           // Shahaf's app notifications – no WhatsApp access needed
  if (!available(ctx)) { update(); return []; }
  let list = []; try { const c = reading(ctx); list = c.length ? await W().list(c) : []; } catch { list = []; }
  LIVE.whatsapp = list; LIVE.whatsappAt = new Date().toISOString(); merge(); report(ctx, list);
  update(); notifyHere(LIVE.waAlerts); lastCtx = ctx; notifyHomeworkHere(ctx); sendContext(); checkSetup(ctx).catch(() => {});
  return list;
}
// test groups only: send the new messages to the admin page (each one once – remembered on this device)
const SENT = 'aluma-wa-test-sent';
async function report(ctx, list) {
  if (!testGroups(ctx).length) return;
  let sent = []; try { sent = JSON.parse(localStorage.getItem(SENT) || '[]'); } catch { sent = []; }
  const fresh = list.filter(u => isTest(ctx, u.group) && !sent.includes(String(u.id)) && Date.now() - new Date(u.at) < 48 * 3600e3).slice(0, 20);
  if (!fresh.length) return;
  try {
    await Roles.reportTest(ctx, fresh.map(u => ({ group: u.group, from: u.from || '', text: String(u.text || '').slice(0, 300), at: u.at })));
    sent = [...sent, ...fresh.map(u => String(u.id))].slice(-300);
    try { localStorage.setItem(SENT, JSON.stringify(sent)); } catch { /* ignore */ }
  } catch { /* offline / server not updated: try again next time */ }
}
// why Aluma does / does not read WhatsApp here – for the settings and for "יש לך גישה לוואטסאפ?"
export async function diagnose(ctx) {
  const d = { app: mode(), allowed: !!(ctx && ctx.whatsapp), idKnown: !!(ctx && Roles.myId(ctx)), roleChecked: !!(ctx && ctx.serverRole), state: 'off', groups: [], tests: testGroups(ctx), count: 0, last: null };
  if (!d.app || !d.allowed) return d;
  d.state = (await status()).state; d.groups = reading(ctx);
  if (d.state === 'connected') { const l = await refresh(ctx); d.count = l.length; d.last = l.slice().sort((a, b) => new Date(b.at) - new Date(a.at))[0] || null; }
  return d;
}
// "מה כתבו בקבוצה?", "יש לך גישה להודעות בוואטסאפ?", "מה חדש בוואטסאפ"
// "תתריעי לי אם שיעור מתבטל?", "את יכולה לשלוח לי התראות על שינויים?"
const ALERT_Q = /(התראה|התראות|להתריע|תתריעי|תודיעי|להודיע לי|תעדכני אותי|לעדכן אותי|תגידי לי אם|תשלחי לי)/;
const ALERT_ABOUT = /(שינוי|שינויים|ביטול|בוטל|מבוטל|מתבטל|שיעור|מערכת|חדר|וו?א?טס|ווצ|וואצ|קבוצ|מילוי מקום)/;
export const isAlertQuestion = t => !!mode() && ALERT_Q.test(String(t || '')) && (ALERT_ABOUT.test(String(t || '')) || /התראות/.test(String(t || '')));   // in the app, "send me notifications" means these
export const isQuestion = t => isAlertQuestion(t) || /(וו?א?טס[א]?[פף]|ווצא?[פף]|וואצ[פף]|whats\s?app|ווטסאפ)/i.test(String(t || '')) || !!mode() && /(איזה|אילו|מאיזה|מאילו|לאיזה|לאילו|כמה)\s+קבוצ/.test(String(t || '')) && /(מחובר|קורא|רואה|מקבל|יש לך|גישה)/.test(String(t || ''))
  || !!mode() && /(בקבוצה|בקבוצות|הקבוצה של)/.test(String(t || '')) && /(הודע|כתבו|נכתב|חדש|שלחו)/.test(String(t || ''));
const fmt = d => { try { return new Date(d).toLocaleString('he-IL', { weekday: 'short', day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' }); } catch { return ''; } };
export async function answer(ctx, text) {
  const d = await diagnose(ctx);
  const chips = [];
  if (!d.app) return { text: 'לקרוא הודעות מוואטסאפ אני יכולה רק **באפליקציה של אלומה בטלפון אנדרואיד** (מההתראות). במחשב ובאתר אין לי גישה לוואטסאפ.', cards: [], chips };
  if (!d.allowed) {
    return { text: 'עוד רגע – אלומה מסיימת להתחבר. אפשר לשאול אותי שוב בעוד כמה שניות.', cards: [], chips };
  }
  if (d.state !== 'connected') return { text: d.app === 'notifications' ? 'הכול מוכן כאן, אבל **"גישה להתראות" לאלומה כבויה** בטלפון. בהגדרות ← וואטסאפ לוחצים "הפעלה" ומדליקים את אלומה.' : 'הכול מוכן כאן, אבל המחשב **עוד לא מחובר** לוואטסאפ. בהגדרות ← וואטסאפ מקבלים קוד חיבור.', cards: [], chips };
  if (!d.groups.length) return { text: 'יש לי גישה להתראות של וואטסאפ ✓, אבל **עוד לא בחרת קבוצות** לקרוא. בהגדרות ← וואטסאפ מסמנים את הקבוצות.', cards: [], chips };
  if (isAlertQuestion(text)) {
    const st = await status(), names = d.groups.map(g => { const t = trustOf(g); return `- **${g}**: ${t.length ? `רק ${t.join(', ')}` : 'כל מי שכותב בקבוצה'}`; }).join('\n');
    const last = (LIVE.waAlerts || [])[0];
    if (!alertsOn()) return { text: 'אני יכולה – אבל **ההתראות על שינויים כבויות** אצלך. מדליקים בהגדרות ← וואטסאפ ← "לשלוח לי התראה כשנכתב על שינוי".', cards: [], chips };
    if (st.notify === false) return { text: 'ההתראות על שינויים דלוקות אצלי ✓, אבל **אנדרואיד חוסם התראות מאלומה**. בהגדרות הטלפון ← יישומים ← אלומה ← התראות ← "אפשר התראות". אחר כך זה יעבוד גם כשאלומה סגורה.', cards: [], chips };
    return { text: `כן – **זה כבר פועל** ✓. כשמישהו אמין כותב בקבוצה על שינוי (שיעור שבוטל, מילוי מקום, החלפת חדר, יציאה מוקדמת), אני מבינה את ההודעה, בודקת מול המערכת שלך ושולחת לך התראה${mode() === 'notifications' ? ' לטלפון – גם כשאלומה סגורה' : ''}. אם השיעור לא במערכת שלך – לא אטריד.\n\nממי אני מקבלת שינויים:\n${names}\n\nאפשר לשנות בהגדרות ← וואטסאפ ← "עריכה" ליד הקבוצה.${last ? `\n\nהשינוי האחרון שזיהיתי: **${last.info.summary}**` : ''}`, cards: [], chips };
  }
  const items = (LIVE.whatsapp || []).slice().sort((a, b) => new Date(b.at) - new Date(a.at));
  // a group asked about by name: the whole name as its own word(s) – a one-letter group "א" is not in every question
  const words = ' ' + nrm(text).replace(/[^\p{L}\p{N} ]/gu, ' ').replace(/\s+/g, ' ') + ' ';
  const g = d.groups.filter(x => nrm(x).length >= 2 && words.includes(' ' + nrm(x) + ' ')).sort((a, b) => b.length - a.length)[0];
  const pool = g ? items.filter(u => nrm(u.group) === nrm(g)) : items;
  const shown = pool.filter(trusted).slice(0, 6), hidden = pool.filter(u => !trusted(u)).length;   // only trusted senders' messages are shown
  const mine = chosen(ctx), tests = d.tests.filter(t => !mine.map(nrm).includes(nrm(t)));
  const list = a => a.map(x => `**${x}**`).join(', ');
  let head = `יש לי גישה לוואטסאפ ✓ (קריאה בלבד).\n- הקבוצות שבחרת: ${mine.length ? list(mine) : 'עוד לא בחרת (הגדרות ← וואטסאפ)'}${tests.length ? `\n- קבוצות בדיקה של המנהל: ${list(tests)}` : ''}`;
  const probs = setupProblems(ctx, await status());   // the settings check, in the answer too
  if (probs.length) head += `\n\n**בדיקת הגדרות בטלפון:**\n${probs.map(x => '- ' + x.text.replace(/<\/?b>/g, '**').replace(/<[^>]+>/g, '')).join('\n')}\nמתקנים בלחיצה בהגדרות ← וואטסאפ.`;
  const who = (g ? [g] : mine).map(x => { const t = trustOf(x); return `- **${x}**: ${t.length ? `רק ${t.join(', ')}` : 'כל מי שכותב בקבוצה'}`; }).join('\n');
  if (who) head += `\n\n**ממי אני קוראת:**\n${who}`;
  const hid = hidden ? `\n\n(${hidden === 1 ? 'יש עוד הודעה אחת' : `יש עוד ${hidden} הודעות`} מאנשים שלא סימנת כאמינים – אני לא מציגה ${hidden === 1 ? 'אותה' : 'אותן'} ולא משתמשת ${hidden === 1 ? 'בה' : 'בהן'}. משנים בהגדרות ← וואטסאפ ← "עריכה" ליד הקבוצה.)` : '';
  if (!shown.length && hidden) return { text: `${head}\n\nאין הודעות חדשות מהשולחים האמינים.${hid}`, cards: [], chips };
  if (!shown.length) return { text: `${head}\n\nעוד לא הגיעו הודעות${g ? ` מ"${g}"` : ''} מאז שהפעלת את הגישה. אני רואה רק הודעות חדשות, ולא מקבוצות מושתקות.`, cards: [], chips };
  const line = u => { const i = understood(u);
    return `- **${u.group}**${u.from ? ` · ${u.from}` : ''} (${fmt(u.at)}): ${String(u.text || '').slice(0, 200)}${i ? `\n  ← הבנתי: **${i.summary}**` : ''}`; };
  const al = (LIVE.waAlerts || []).slice(0, 3);
  return { text: `${head}${al.length ? `\n\n**שינויים שזיהיתי:**\n${al.map(u => `- ${u.info.summary}`).join('\n')}` : ''}\n\n${g ? `ההודעות האחרונות ב"${g}":` : 'ההודעות האחרונות:'}\n${shown.map(line).join('\n')}${hid}`, cards: [], chips };
}
function merge() {
  const others = (LIVE.announcements || []).filter(a => !a.whatsapp);
  const wa = (LIVE.whatsapp || []).filter(trusted).map(u =>   // "הודעות": only trusted senders
    ({ id: 'wa-' + u.id, whatsapp: true, subject: `וואטסאפ – ${u.group}`, body: u.text, teacherName: u.from || u.group, date: u.at, source: 'וואטסאפ', external: true }));
  LIVE.announcements = [...wa, ...others].sort((a, b) => new Date(b.date) - new Date(a.date));
}
// timetable changes written in the groups by trusted senders (understood) – for "יש שינויים במערכת?"
export function changes(days = 7) {
  const from = Date.now() - days * 864e5;
  return (LIVE.whatsapp || []).filter(u => new Date(u.at).getTime() >= from && trusted(u)).map(u => ({ ...u, info: understood(u) })).filter(u => u.info && u.info.relevant !== false);
}
let timer = null;
export function watch(ctx, onNew) {
  clearInterval(timer); if (!available(ctx)) return;
  let last = 0, first = true, offered = '';
  const tick = async () => {
    if (first) { first = false; await restore(ctx); if (mode() === 'notifications') { await setDismiss(dismissOn()); await setDismissAll(dismissAllOn()); await setAlerts(alertsOn()); await setHwAlerts(hwAlertsOn()); try { const w = W(); if (w && w.saveTrust) await w.saveTrust(trust()); if (w && w.saveHints) await w.saveHints(read(HINTS) || {}); } catch { /* ignore */ } } } const s = await status(); if (s.state !== 'connected') return; const l = await refresh(ctx), o = JSON.stringify((await suggest(ctx)) || ''); if (l.length !== last || o !== offered) { last = l.length; offered = o; onNew && onNew(l); } };
  tick(); timer = setInterval(tick, 60000);
}

// ---------- homework: messages from trusted senders that look like homework, per group ----------
// Kept on this device only (localStorage, 21 days) so they stay even after the phone's notification list rolls over.
const HW = 'aluma-wa-homework', HW_DONE = 'aluma-wa-hw-done', HW_ALERTS = 'aluma-wa-hw-alerts', HW_NOTIFIED = 'aluma-wa-hw-notified';
const HW_DAYS = 21;
export function homeworkInfo(u) { try { return hwOf(u.text, { lessons: lessons(), group: groupOf(u) }); } catch { return null; } }
function keepHomework() {
  const from = Date.now() - HW_DAYS * 864e5;
  const kept = (read(HW) || []).filter(u => new Date(u.at).getTime() >= from);
  const ids = new Set(kept.map(u => u.id));
  for (const u of LIVE.whatsapp || []) {
    if (!u || !u.text || ids.has(u.id) || new Date(u.at).getTime() < from || !trusted(u)) continue;
    const info = homeworkInfo(u); if (!info) continue;
    kept.push({ id: u.id, group: u.group, from: u.from || '', text: String(u.text).slice(0, 1000), at: u.at, info }); ids.add(u.id);
  }
  kept.sort((a, b) => new Date(b.at) - new Date(a.at));
  try { localStorage.setItem(HW, JSON.stringify(kept.slice(0, 300))); } catch { /* ignore */ }
  return kept.filter(u => trusted(u));          // still-trusted only (the trusted list may have changed since)
}
// "done" marks – per homework message, on this device
export const doneSet = () => new Set(read(HW_DONE) || []);
export function setDone(id, on) {
  const d = doneSet(); on ? d.add(String(id)) : d.delete(String(id));
  try { localStorage.setItem(HW_DONE, JSON.stringify([...d].slice(-500))); } catch { /* ignore */ }
}
// the groups Aluma reads (chosen + test groups); a group with homework not marked done comes first (newest first) and glows
export function homework(ctx) {
  const live = keepHomework(), done = doneSet();
  const groups = ctx && ctx.whatsapp ? reading(ctx) : [];
  const out = groups.map(g => {
    const items = live.filter(u => nrm(u.group) === nrm(g)).map(u => ({ ...u, done: done.has(String(u.id)) }));
    const open = items.filter(u => !u.done);
    return { group: g, test: isTest(ctx, g), items, pending: open.length, latest: open.length ? Math.max(...open.map(u => new Date(u.at).getTime())) : 0 };
  });
  return out.map((g, i) => [g, i]).sort((a, b) => (b[0].latest - a[0].latest) || (a[1] - b[1])).map(x => x[0]);
}
export const pendingHomework = ctx => homework(ctx).flatMap(g => g.items.filter(u => !u.done));
// homework alerts (the phone service shows them also when Aluma is closed; the computer: a notification here)
export const hwAlertsOn = () => { try { return localStorage.getItem(HW_ALERTS) !== 'off'; } catch { return true; } };
export async function setHwAlerts(on) {
  try { localStorage.setItem(HW_ALERTS, on ? 'on' : 'off'); } catch { /* ignore */ }
  try { const w = W(); if (w && w.setHwAlerts) await w.setHwAlerts(!!on); } catch { /* ignore */ }
}
// "שיעורי בית במתמטיקה – עמ' 45, תרגילים 1-8 (עד יום ראשון)" – the same words as the phone's alert (WaNotificationService)
const dueText = d => !d ? '' : /^היום עד|^בעוד/.test(d) ? d : d === 'שבוע הבא' ? 'לשבוע הבא' : `עד ${d}`;
export const hwSummary = u => { const i = u.info || {}; const what = [i.pages ? `עמ' ${i.pages}` : '', i.exercises || ''].filter(Boolean).join(', '); return `שיעורי בית${i.subject ? ` ב${i.subject}` : ''}${what ? ` – ${what}` : ''}${i.due ? ` (${dueText(i.due)})` : ''}`; };
function notifyHomeworkHere(ctx) {
  if (mode() !== 'linked' || !hwAlertsOn() || typeof Notification === 'undefined') return;
  const done = read(HW_NOTIFIED) || [];
  for (const u of pendingHomework(ctx).filter(u => !done.includes(String(u.id)) && Date.now() - new Date(u.at) < 24 * 3600e3).slice(0, 3)) {
    try { new Notification('אלומה · ' + hwSummary(u), { body: `${u.text.slice(0, 140)}\n(וואטסאפ – ${u.group})`, tag: 'wa-hw-' + u.id, lang: 'he', dir: 'rtl' }); } catch { /* ignore */ }
    done.push(String(u.id));
  }
  try { localStorage.setItem(HW_NOTIFIED, JSON.stringify(done.slice(-200))); } catch { /* ignore */ }
}
// the bell: new homework (last 2 days, not marked done), while homework alerts are on
let lastCtx = null;
export const homeworkReminders = () => !lastCtx || !hwAlertsOn() ? [] : pendingHomework(lastCtx).filter(u => Date.now() - new Date(u.at) < 2 * 864e5)
  .map(u => ({ key: 'wa-hw:' + u.id, kind: 'homework', level: u.info.due === 'מחר' ? 'urgent' : 'soon', icon: 'book', at: u.at, text: `${hwSummary(u)} (וואטסאפ – ${u.group}${u.from ? `, ${String(u.from).replace(/^[~\s]+/, '')}` : ''})` }));
// the chat: "מה שיעורי הבית?" – what the trusted senders wrote, by group (no AI)
export const isHomeworkQuestion = t => /(שיעורי[- ]?(?:ה)?בית|ש"ב|מה (?:צריך|יש) (?:להכין|להגיש|לעשות)|מה להכין|מה להגיש|יש (?:לי )?שיעורים|שיעורים ל(?:מחר|שבוע))/.test(String(t || ''));
export function homeworkAnswer(ctx) {
  if (!available(ctx)) return '';
  const groups = homework(ctx).filter(g => g.items.length);
  if (!groups.length) return 'בקבוצות הוואטסאפ שאני קוראת עוד לא נשלחו שיעורי בית מהשולחים האמינים.';
  const when = d => { try { return new Date(d).toLocaleString('he-IL', { weekday: 'short', day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' }); } catch { return ''; } };
  const lines = ['**שיעורי בית מקבוצות הוואטסאפ:**'];
  for (const g of groups) {
    const open = g.items.filter(u => !u.done), shown = (open.length ? open : g.items).slice(0, 4);
    lines.push('', `**${g.group}**${open.length ? ` – ${open.length} שלא סימנת שעשית` : ' – הכול מסומן שעשית'}`);
    for (const u of shown) lines.push(`• ${hwSummary(u)}${u.done ? ' ✓' : ''} – "${u.text.length > 120 ? u.text.slice(0, 118) + '…' : u.text}" (${String(u.from || '').replace(/^[~\s]+/, '') || 'לא ידוע'}, ${when(u.at)})`);
  }
  lines.push('', 'אפשר לסמן מה עשית בדף "שיעורי בית" בתפריט.');
  return lines.join('\n');
}

// ---------- the settings check (phone): is WhatsApp letting Aluma see anything? ----------
// Android lets no app read or change ANOTHER app's notification settings, so this goes by what arrives:
// no WhatsApp notification at all for a long time → WhatsApp's notifications are probably off;
// other chats arrive but a picked group is silent for days → that group is probably muted.
export const openWaNotifications = () => { const w = W(); return w && w.openWaNotifications ? w.openWaNotifications() : null; };
const H = 3600e3;
export function setupProblems(ctx, st, now = Date.now()) {
  const out = [];
  if (mode() !== 'notifications' || !st || st.state !== 'connected') return out;
  if (st.waInstalled === false) { out.push({ id: 'nowa', level: 'bad', text: 'לא מצאתי את וואטסאפ בטלפון הזה.' }); return out; }
  const kept = Math.max(0, ...(LIVE.whatsapp || []).map(u => new Date(u.at).getTime() || 0));   // a kept message also proves notifications arrive (older app versions do not report lastAny)
  st = { ...st, lastAny: Math.max(st.lastAny || 0, kept) };
  const since = st.enabledAt ? now - st.enabledAt : 0, quiet = st.lastAny ? now - st.lastAny : Infinity;
  if (!st.lastAny && since < 6 * H) out.push({ id: 'waunknown', level: 'info', fix: 'wa', text: 'שלב אחרון: לוודא ש<b>וואטסאפ מורשה להציג התראות</b> בטלפון. בלי זה אלומה לא רואה שום הודעה. במסך שנפתח מדליקים "אפשר התראות" (אפשר לבחור "שקט").' });
  else if (quiet > 48 * H) out.push({ id: 'waoff', level: 'bad', fix: 'wa', text: `${st.lastAny ? `כבר ${Math.round(quiet / 864e5) || 2} ימים לא` : 'מאז שהפעלת את הקריאה לא'} הגיעה אף התראה מוואטסאפ – כנראה <b>וואטסאפ לא מורשה להציג התראות</b> בטלפון. במסך שנפתח מדליקים "אפשר התראות" (אפשר לבחור "שקט" – בלי צליל ובלי קפיצה).` });
  if (quiet < 48 * H && since > 48 * H) {
    for (const g of reading(ctx)) {
      const at = st.seenAt && st.seenAt[nrm(g)], days = at ? (now - at) / 864e5 : null;
      if (!at) out.push({ id: 'never:' + g, level: 'warn', text: `מהקבוצה <b>${g.replace(/[<>&]/g, '')}</b> עוד לא הגיעה אף התראה, אף שמצ׳אטים אחרים כן. בדקו שהשם זהה לשם בוואטסאפ ושהקבוצה <b>לא מושתקת</b> (בקבוצה ← השם למעלה ← התראות).` });
      else if (days > 5) out.push({ id: 'muted:' + g, level: 'warn', text: `מהקבוצה <b>${g.replace(/[<>&]/g, '')}</b> לא הגיעה התראה כבר ${Math.floor(days)} ימים, אף שמצ׳אטים אחרים כן – ייתכן שהיא <b>מושתקת</b> בוואטסאפ (בקבוצה ← השם למעלה ← התראות ← לבטל השתקה; אפשר צליל "ללא").` });
    }
  }
  if (st.notify === false && (alertsOn() || hwAlertsOn())) out.push({ id: 'aluma', level: 'warn', fix: 'aluma', text: 'אנדרואיד <b>חוסם התראות מאלומה</b>, אז לא תקבלו התראות על שינויים ושיעורי בית. בפרטי האפליקציה ← התראות ← "אפשר התראות".' });
  return out;
}
export async function checkSetup(ctx) { const st = await status(); LIVE.waSetup = setupProblems(ctx, st); return LIVE.waSetup; }
export const setupReminders = () => (LIVE.waSetup || []).filter(p => p.level === 'bad').map(p => ({ key: 'wa-setup:' + p.id + ':' + new Date().toDateString(), kind: 'setup', level: 'urgent', icon: 'alert', at: new Date().toISOString(), text: p.text.replace(/<[^>]+>/g, '') }));

// ---------- backup of the WhatsApp settings to a file (idea 2) ----------
// Only the user's own choices: the groups picked, the trusted senders per group and the subject learned per sender.
// No message from WhatsApp is in the file. It stays where the user saves it (the phone / the PC / their own Drive) –
// Aluma sends it nowhere. Restoring brings it back for the account signed in now (after a new phone, a reinstall…).
const BACKUP_KIND = 'aluma-whatsapp-settings';
const acctMark = id => { let h = 0x811c9dc5; const s = String(id || ''); for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; } return h.toString(36); };   // which account – without its ID
export function backup(ctx) {
  own(ctx);
  const groups = read(KEY(ctx)) || [], t = trust(), keep = groups.map(nrm), hints = {};
  for (const [k, v] of Object.entries(read(HINTS) || {})) if (keep.includes(k.split('|')[0])) hints[k] = v;
  return { kind: BACKUP_KIND, v: 1, savedAt: new Date().toISOString(), account: acctMark(ctx.userId), groups, trust: t, hints };
}
export const backupName = () => `aluma-whatsapp-${new Date().toISOString().slice(0, 10)}.json`;
// → { ok, groups, trusted, other (it was made by another account) } | throws with a Hebrew reason
export function checkBackup(ctx, obj) {
  if (!obj || obj.kind !== BACKUP_KIND || !Array.isArray(obj.groups)) throw new Error('זה לא קובץ גיבוי של הגדרות וואטסאפ מאלומה.');
  return { groups: obj.groups.length, trusted: Object.keys(obj.trust || {}).length, other: obj.account !== acctMark(ctx.userId), savedAt: obj.savedAt || '' };
}
export async function restoreBackup(ctx, obj) {
  checkBackup(ctx, obj);
  own(ctx);
  const t = {};
  for (const [g, names] of Object.entries(obj.trust && typeof obj.trust === 'object' ? obj.trust : {})) {
    const clean = (Array.isArray(names) ? names : []).map(n => String(n).replace(/^[~\s]+/, '').trim()).filter(Boolean).slice(0, 20);
    if (clean.length) t[nrm(g)] = clean;
  }
  try { localStorage.setItem(TRUST(), JSON.stringify(t)); } catch { /* ignore */ }
  try { const w = W(); if (w && w.saveTrust) await w.saveTrust(t); } catch { /* ignore */ }
  if (obj.hints && typeof obj.hints === 'object') {
    const h = { ...(read(HINTS) || {}) };
    for (const [k, v] of Object.entries(obj.hints)) if (typeof v === 'string' && k.includes('|')) h[k] = v.slice(0, 40);
    try { localStorage.setItem(HINTS, JSON.stringify(h)); } catch { /* ignore */ }
    try { const w = W(); if (w && w.saveHints) await w.saveHints(h); } catch { /* ignore */ }
  }
  return setChosen(ctx, obj.groups.map(String));
}
// saving the file: the phone asks where (its files / Drive – Android's own "save as"); the PC downloads it
export async function saveBackupFile(ctx) {
  const text = JSON.stringify(backup(ctx), null, 2), name = backupName(), P = phone();
  if (P && P.saveFile) { const r = await P.saveFile({ name, text }); return !!(r && r.ok); }
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' })); a.download = name;
  document.body.append(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
  return true;
}
