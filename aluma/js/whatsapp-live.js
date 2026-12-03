// WhatsApp updates in Aluma (the Windows app): read only, only the groups an admin approved for this account
// (Roles → ctx.whatsapp = { readOnly, groups }). The app (main.cjs + integrations/mashov/src/whatsapp.js) reads the
// groups; this file shows the updates as messages ("הודעות") and uses them for "שינויים במערכת".
// Nothing from WhatsApp is sent to Gemini or to any server.
import { LIVE } from './google.js';

// the phone app: Android notification access (WaNotificationService / WaPlugin) – no connection to WhatsApp at all
const phone = () => { const C = globalThis.Capacitor; return C && C.isNativePlatform && C.isNativePlatform() && C.Plugins && C.Plugins.AlumaWhatsApp; };
export const mode = () => (phone() ? 'notifications' : globalThis.alumaWhatsApp ? 'linked' : null);
const androidAdapter = P => ({
  status: async () => { const r = await P.status(); return { state: r.enabled ? 'connected' : 'off', mode: 'notifications' }; },
  start: async (number, groups) => { await P.setGroups({ groups }); await P.openSettings(); return { state: 'waiting' }; },
  list: async groups => { await P.setGroups({ groups }); const r = await P.list(); return (r.items || []).map(o => ({ ...o, at: new Date(Number(o.at)).toISOString() })); },
  logout: async () => { await P.clear(); await P.openSettings(); },
  appInfo: () => P.openAppInfo(),
});
const W = () => (phone() ? androidAdapter(phone()) : globalThis.alumaWhatsApp);
export const available = ctx => !!(ctx && ctx.whatsapp && ctx.whatsapp.groups && ctx.whatsapp.groups.length && W());
// 05X… → 9725X… (WhatsApp wants the international number)
export const intl = p => { const d = String(p || '').replace(/\D/g, ''); return d.startsWith('0') ? '972' + d.slice(1) : d; };
export async function status() { try { return W() ? await W().status() : { state: 'off' }; } catch { return { state: 'off' }; } }
export async function start(ctx, phone) {
  const r = await W().start(intl(phone), ctx.whatsapp.groups);
  if (r && r.error) throw new Error(r.error);
  return r;
}
export const openAppInfo = () => { const w = W(); return w && w.appInfo && w.appInfo(); };
export async function logout() { try { await W().logout(); } catch { /* ignore */ } LIVE.whatsapp = []; merge(); }
// the latest updates → LIVE.whatsapp and the messages list (source "וואטסאפ – <group>")
export async function refresh(ctx) {
  if (!available(ctx)) return [];
  let list = []; try { list = await W().list(ctx.whatsapp.groups); } catch { list = []; }
  LIVE.whatsapp = list; merge(); return list;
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
  let last = 0;
  const tick = async () => { const s = await status(); if (s.state !== 'connected') return; const l = await refresh(ctx); if (l.length !== last) { last = l.length; onNew && onNew(l); } };
  tick(); timer = setInterval(tick, 60000);
}
