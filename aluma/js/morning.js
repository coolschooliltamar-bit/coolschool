// The morning summary (reminders.js digest + morningText). The phone app: Android shows it at the chosen time, also when
// Aluma is closed (MorningReceiver.java – it adds the WhatsApp updates it understood itself). The Windows app: shown by
// Aluma itself when it is open at that time (or opened later that morning). Settings are kept on this device only.
import * as Rem from './reminders.js';
const KEY = 'aluma-morning';
const plugin = () => { const C = globalThis.Capacitor; return C && C.isNativePlatform && C.isNativePlatform() && C.Plugins && C.Plugins.AlumaMorning; };
export const native = () => !!plugin();
// where it can work: the phone app, or the Windows app (open in the morning)
export const supported = () => native() || !!globalThis.alumaSecure;
export function settings() { try { const s = JSON.parse(localStorage.getItem(KEY) || 'null'); if (s && /^\d{2}:\d{2}$/.test(s.at)) return s; } catch { /* ignore */ } return { on: false, at: '07:00' }; }
export async function set(on, at = settings().at) {
  const s = { ...settings(), on: !!on, at };
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* ignore */ }
  const P = plugin(); if (P) { const [h, m] = at.split(':').map(Number); try { await P.set({ enabled: !!on, hour: h, minute: m }); } catch { /* ignore */ } }
  else if (on && typeof Notification !== 'undefined' && Notification.permission === 'default') { try { await Notification.requestPermission(); } catch { /* ignore */ } }
  return s;
}
// after each update from Mashov: the next days, for the phone to use in the morning
export async function push(ctx, { lessonsOn, savedAt } = {}) {
  const P = plugin(); if (!P || !settings().on) return;
  try { await P.setDigest({ days: JSON.stringify(Rem.digest(ctx, { lessonsOn })), savedAtMs: savedAt ? Date.parse(savedAt) : Date.now() }); } catch { /* ignore */ }
}
const ymd = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
// "שליחת דוגמה עכשיו"
export async function example(ctx, { lessonsOn, wa = [] } = {}) {
  const P = plugin();
  if (P) { await push(ctx, { lessonsOn }); const r = await P.test(); if (!r || !r.ok) throw new Error('ההתראה לא הוצגה – בדקו שההתראות של אלומה מאושרות בהגדרות הטלפון.'); return; }
  const t = Rem.morningText(Rem.digest(ctx, { lessonsOn, days: 0 })[ymd(new Date())], wa) || { title: 'בוקר טוב', body: 'היום אין לימודים.' };
  show(t);
}
function show(t) {
  if (typeof Notification === 'undefined' || Notification.permission !== 'granted') throw new Error('ההתראות לא מאושרות במחשב הזה.');
  new Notification(t.title, { body: t.body, tag: 'aluma-morning', lang: 'he', dir: 'rtl' });
}
// the Windows app: checked every minute while Aluma is open – once a day, from the chosen time until noon
const SHOWN = 'aluma-morning-shown';
export function tick(ctx, { lessonsOn, wa = () => [], now = new Date() } = {}) {
  const s = settings(); if (!s.on || native() || !ctx) return false;
  const [h, m] = s.at.split(':').map(Number), mins = now.getHours() * 60 + now.getMinutes();
  if (mins < h * 60 + m || now.getHours() >= 12) return false;
  const today = ymd(now);
  try { if (localStorage.getItem(SHOWN) === today) return false; localStorage.setItem(SHOWN, today); } catch { return false; }
  const t = Rem.morningText(Rem.digest(ctx, { lessonsOn, days: 0, now })[today], wa(), { now });
  if (!t) return false;
  try { show(t); return true; } catch { return false; }
}
export async function clear() { try { localStorage.removeItem(KEY); localStorage.removeItem(SHOWN); } catch { /* ignore */ } const P = plugin(); if (P) { try { await P.clear(); } catch { /* ignore */ } } }
