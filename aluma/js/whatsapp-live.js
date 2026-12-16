// WhatsApp updates in Aluma (the Windows app): read only, only the groups an admin approved for this account
// (Roles → ctx.whatsapp = { readOnly, groups }). The app (main.cjs + integrations/mashov/src/whatsapp.js) reads the
// groups; this file shows the updates as messages ("הודעות") and uses them for "שינויים במערכת".
// Nothing from WhatsApp is sent to Gemini. The one exception, for checking: messages of the admin's TEST groups
// (ctx.whatsapp.testGroups) are reported to the admin page (Roles.reportTest; kept 48 hours on the server).
import { LIVE } from './google.js';
import * as Roles from './roles.js';

// the phone app: Android notification access (WaNotificationService / WaPlugin) – no connection to WhatsApp at all
const phone = () => { const C = globalThis.Capacitor; return C && C.isNativePlatform && C.isNativePlatform() && C.Plugins && C.Plugins.AlumaWhatsApp; };
export const mode = () => (phone() ? 'notifications' : globalThis.alumaWhatsApp ? 'linked' : null);
const androidAdapter = P => ({
  status: async () => { const r = await P.status(); return { state: r.enabled ? 'connected' : 'off', mode: 'notifications' }; },
  groups: async () => ((await P.seen()).groups || []),
  setGroups: groups => P.setGroups({ groups }),
  start: async (number, groups) => { await P.setGroups({ groups }); await P.openSettings(); return { state: 'waiting' }; },
  list: async groups => { await P.setGroups({ groups }); const r = await P.list(); return (r.items || []).map(o => ({ ...o, at: new Date(Number(o.at)).toISOString() })); },
  logout: async () => { await P.clear(); await P.openSettings(); },
  appInfo: () => P.openAppInfo(),
  saveChosen: groups => P.saveChosen({ groups }),
  getChosen: async () => (await P.getChosen()) || {},
  setDismiss: on => P.setDismiss({ on }),
});
const W = () => (phone() ? androidAdapter(phone()) : globalThis.alumaWhatsApp);
export const available = ctx => !!(ctx && ctx.whatsapp && W());
// the groups: the user picks them (kept on this device); an admin may have limited the choice to some groups
const nrm = s => String(s || '').normalize('NFC').replace(/[״"׳']/g, '').replace(/\s+/g, ' ').trim().toLowerCase();
const KEY = ctx => `aluma-wa-groups|${ctx.userId}`;
const LAST = 'aluma-wa-groups|last';   // the same choice for this device even if the account id changes (sign out / in)
const read = k => { try { const v = localStorage.getItem(k); return v == null ? null : JSON.parse(v); } catch { return null; } };
export const limit = ctx => (ctx.whatsapp && ctx.whatsapp.groups) || [];
// the admin's test groups: always read (on top of the user's choice), and their messages go to the admin page
export const testGroups = ctx => (ctx && ctx.whatsapp && ctx.whatsapp.testGroups) || [];
const isTest = (ctx, g) => testGroups(ctx).map(nrm).includes(nrm(g));
export function reading(ctx) {
  const out = [], seen = new Set();
  for (const g of [...chosen(ctx), ...testGroups(ctx)]) { const k = nrm(g); if (k && !seen.has(k)) { seen.add(k); out.push(g); } }
  return out;
}
export function chosen(ctx) {
  const c = read(KEY(ctx)) || read(LAST) || [];
  const L = limit(ctx).map(nrm);
  return L.length ? c.filter(g => L.includes(nrm(g))) : c;
}
export async function setChosen(ctx, groups) {
  const clean = [...new Set(groups.map(g => String(g).trim()).filter(Boolean))].slice(0, 30);
  try { localStorage.setItem(KEY(ctx), JSON.stringify(clean)); localStorage.setItem(LAST, JSON.stringify(clean)); } catch { /* ignore */ }
  try { const w = W(); if (w.saveChosen) await w.saveChosen(clean); } catch { /* ignore */ }   // the phone keeps it too (updates, sign out/in)
  try { await W().setGroups(reading(ctx)); } catch { /* ignore */ }
  return refresh(ctx);
}
// after an update or signing in again: bring back the groups chosen on this device
export async function restore(ctx) {
  if (read(KEY(ctx)) || !W()) return;
  let g = read(LAST);
  if (!g) { try { const w = W(); g = w.getChosen ? ((await w.getChosen()).groups || []) : null; } catch { g = null; } }
  if (g && g.length) try { localStorage.setItem(KEY(ctx), JSON.stringify(g)); localStorage.setItem(LAST, JSON.stringify(g)); } catch { /* ignore */ }
}
// the phone: clear the picked groups' notifications from the shade once Aluma read them (on unless turned off)
const DIS = 'aluma-wa-dismiss';
export const dismissOn = () => { try { return localStorage.getItem(DIS) !== 'off'; } catch { return true; } };
export async function setDismiss(on) {
  try { localStorage.setItem(DIS, on ? 'on' : 'off'); } catch { /* ignore */ }
  try { const w = W(); if (w && w.setDismiss) await w.setDismiss(!!on); } catch { /* ignore */ }
}
// the groups to pick from: the computer lists the groups of this WhatsApp; the phone knows the groups it saw notifications of
export async function joined(ctx) {
  let g = []; try { g = (await W().groups()) || []; } catch { g = []; }
  const L = limit(ctx);
  const all = [...new Set([...g, ...chosen(ctx), ...L])];
  return L.length ? all.filter(x => L.map(nrm).includes(nrm(x))) : all;
}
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
  if (!available(ctx)) return [];
  let list = []; try { const c = reading(ctx); list = c.length ? await W().list(c) : []; } catch { list = []; }
  LIVE.whatsapp = list; LIVE.whatsappAt = new Date().toISOString(); merge(); report(ctx, list); return list;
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
export const isQuestion = t => /(וו?א?טס[א]?[פף]|ווצא?[פף]|וואצ[פף]|whats\s?app|ווטסאפ)/i.test(String(t || '')) || !!mode() && /(איזה|אילו|מאיזה|מאילו|לאיזה|לאילו|כמה)\s+קבוצ/.test(String(t || '')) && /(מחובר|קורא|רואה|מקבל|יש לך|גישה)/.test(String(t || ''))
  || !!mode() && /(בקבוצה|בקבוצות|הקבוצה של)/.test(String(t || '')) && /(הודע|כתבו|נכתב|חדש|שלחו)/.test(String(t || ''));
const fmt = d => { try { return new Date(d).toLocaleString('he-IL', { weekday: 'short', day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' }); } catch { return ''; } };
export async function answer(ctx, text) {
  const d = await diagnose(ctx);
  const chips = [];
  if (!d.app) return { text: 'לקרוא הודעות מוואטסאפ אני יכולה רק **באפליקציה של אלומה** – בטלפון אנדרואיד (מההתראות) או במחשב Windows. באתר בדפדפן אין לי גישה לוואטסאפ.', cards: [], chips };
  if (!d.allowed) {
    const why = !d.idKnown ? 'לא זיהיתי את מספר תעודת הזהות שלך בהתחברות (למשל בכניסה עם SMS) – אז השרת לא יודע שקיבלת הרשאה. נסו להתנתק ולהתחבר שוב עם תעודת זהות וסיסמה.'
      : !d.roleChecked ? 'לא הצלחתי לבדוק את ההרשאות מול השרת (אולי אין אינטרנט). נסו שוב עוד רגע.'
      : 'מנהל עוד לא נתן לחשבון הזה הרשאה לוואטסאפ. בדף הניהול ← וואטסאפ מוסיפים את תעודת הזהות שלך.';
    return { text: `**עוד אין לי גישה לוואטסאפ בחשבון הזה.** ${why}`, cards: [], chips };
  }
  if (d.state !== 'connected') return { text: d.app === 'notifications' ? 'יש לך הרשאה לוואטסאפ ✓, אבל **"גישה להתראות" לאלומה כבויה** בטלפון. בהגדרות ← וואטסאפ לוחצים "הפעלה" ומדליקים את אלומה.' : 'יש לך הרשאה לוואטסאפ ✓, אבל המחשב **עוד לא מחובר** לוואטסאפ. בהגדרות ← וואטסאפ מקבלים קוד חיבור.', cards: [], chips };
  if (!d.groups.length) return { text: 'יש לי גישה להתראות של וואטסאפ ✓, אבל **עוד לא בחרת קבוצות** לקרוא. בהגדרות ← וואטסאפ מסמנים את הקבוצות.', cards: [], chips };
  const items = (LIVE.whatsapp || []).slice().sort((a, b) => new Date(b.at) - new Date(a.at));
  // a group asked about by name: the whole name as its own word(s) – a one-letter group "א" is not in every question
  const words = ' ' + nrm(text).replace(/[^\p{L}\p{N} ]/gu, ' ').replace(/\s+/g, ' ') + ' ';
  const g = d.groups.filter(x => nrm(x).length >= 2 && words.includes(' ' + nrm(x) + ' ')).sort((a, b) => b.length - a.length)[0];
  const shown = (g ? items.filter(u => nrm(u.group) === nrm(g)) : items).slice(0, 6);
  const mine = chosen(ctx), tests = d.tests.filter(t => !mine.map(nrm).includes(nrm(t)));
  const list = a => a.map(x => `**${x}**`).join(', ');
  const head = `יש לי גישה לוואטסאפ ✓ (קריאה בלבד).\n- הקבוצות שבחרת: ${mine.length ? list(mine) : 'עוד לא בחרת (הגדרות ← וואטסאפ)'}${tests.length ? `\n- קבוצות בדיקה של המנהל: ${list(tests)}` : ''}`;
  if (!shown.length) return { text: `${head}\n\nעוד לא הגיעו הודעות${g ? ` מ"${g}"` : ''} מאז שהפעלת את הגישה. אני רואה רק הודעות חדשות, ולא מקבוצות מושתקות.`, cards: [], chips };
  return { text: `${head}\n\n${g ? `ההודעות האחרונות ב"${g}":` : 'ההודעות האחרונות:'}\n${shown.map(u => `- **${u.group}**${u.from ? ` · ${u.from}` : ''} (${fmt(u.at)}): ${String(u.text || '').slice(0, 200)}`).join('\n')}`, cards: [], chips };
}
function merge() {
  const others = (LIVE.announcements || []).filter(a => !a.whatsapp);
  const wa = (LIVE.whatsapp || []).map(u => ({ id: 'wa-' + u.id, whatsapp: true, subject: `וואטסאפ – ${u.group}`, body: u.text, teacherName: u.from || u.group, date: u.at, source: 'וואטסאפ', external: true }));
  LIVE.announcements = [...wa, ...others].sort((a, b) => new Date(b.date) - new Date(a.date));
}
// timetable changes mentioned in the approved groups in the last days ("מחר השיעור הראשון מבוטל")
const CHANGE = /(מבוטל|מבוטלת|ביטול|בוטל|בוטלה|לא יתקיים|לא תתקיים|שינוי|שינויים|במקום|מוחלף|מחליף|מחליפה|עובר לחדר|בחדר|מתחילים ב|מסיימים ב|יציאה מוקדמת|חופשי|חופשית)/;
export function changes(days = 7) {
  const from = Date.now() - days * 864e5;
  return (LIVE.whatsapp || []).filter(u => new Date(u.at).getTime() >= from && CHANGE.test(u.text));
}
let timer = null;
export function watch(ctx, onNew) {
  clearInterval(timer); if (!available(ctx)) return;
  let last = 0, first = true;
  const tick = async () => {
    if (first) { first = false; await restore(ctx); if (mode() === 'notifications') await setDismiss(dismissOn()); } const s = await status(); if (s.state !== 'connected') return; const l = await refresh(ctx); if (l.length !== last) { last = l.length; onNew && onNew(l); } };
  tick(); timer = setInterval(tick, 60000);
}
