// The morning summary (reminders.js digest + morningText). The phone app: Android shows it at the chosen time, also when
// Aluma is closed (MorningReceiver.java – it adds the WhatsApp updates it understood itself). The Windows app: shown by
// Aluma itself when it is open at that time (or opened later that morning). Settings are kept on this device only.
import * as Rem from './reminders.js';
// Settings are PER ACCOUNT (a shared phone: a sister, a parent): only the account that is signed in now gets the
// summary – switching accounts or logging out stops the phone's alarm and deletes its digest (stop()); the next
// account's own settings are handed to the phone when it comes in (useAccount()).
const plugin = () => { const C = globalThis.Capacitor; return C && C.isNativePlatform && C.isNativePlatform() && C.Plugins && C.Plugins.AlumaMorning; };
export const native = () => !!plugin();
// where it can work: the phone app, or the Windows app (open in the morning)
export const supported = () => native() || !!globalThis.alumaSecure;
const OWNER = 'aluma-morning-owner';      // whose summary the phone holds now
const OLD_KEY = 'aluma-morning';            // old: one setting for the whole device – moved to the first account that comes in
let acct = null;
const KEY = () => (acct ? `aluma-morning|${acct}` : OLD_KEY);
export function settings() { try { const s = JSON.parse(localStorage.getItem(KEY()) || 'null'); if (s && /^\d{2}:\d{2}$/.test(s.at)) return s; } catch { /* ignore */ } return { on: false, at: '07:00' }; }
export async function set(on, at = settings().at) {
  const s = { ...settings(), on: !!on, at };
  try { localStorage.setItem(KEY(), JSON.stringify(s)); } catch { /* ignore */ }
  const P = plugin(); if (P) { const [h, m] = at.split(':').map(Number); try { await P.set({ enabled: !!on, hour: h, minute: m }); } catch { /* ignore */ } }
  else if (on && typeof Notification !== 'undefined' && Notification.permission === 'default') { try { await Notification.requestPermission(); } catch { /* ignore */ } }
  return s;
}
// an account came in: the phone forgets the previous account's summary and gets this account's settings
export async function useAccount(userId) {
  acct = userId || null;
  if (acct) { try { const old = localStorage.getItem(OLD_KEY); if (old && !localStorage.getItem(KEY())) localStorage.setItem(KEY(), old); localStorage.removeItem(OLD_KEY); } catch { /* ignore */ } }
  const P = plugin(); if (!P) return;
  let prev = null; try { prev = localStorage.getItem(OWNER); localStorage.setItem(OWNER, acct || ''); } catch { /* ignore */ }
  if (prev !== acct) { try { await P.clear(); } catch { /* ignore */ } }    // another account's digest / alarm: gone
  const s = settings();
  if (acct && s.on) { const [h, m] = s.at.split(':').map(Number); try { await P.set({ enabled: true, hour: h, minute: m }); } catch { /* ignore */ } }
}
// switching to another account: the phone's summary stops (this account's settings stay for when it comes back)
export async function stop() { acct = null; try { localStorage.removeItem(OWNER); } catch { /* ignore */ } const P = plugin(); if (P) { try { await P.clear(); } catch { /* ignore */ } } }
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
const SHOWN = 'aluma-morning-shown';   // the PC: shown today already (by any account – once a morning is enough)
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
// logging out: this account's settings and the phone's summary are deleted
// the trainer's morning check (Android, admins only): at 07:30 the phone asks Aluma's server how many of the trainer's
// results wait for approval (only a number) and notifies when there are any. app.js turns it on for an admin account.
export async function trainerWatch(on) { const P = plugin(); if (!P || !P.trainerWatch) return false; try { await P.trainerWatch({ on: !!on }); return true; } catch { return false; } }
export async function clear() { try { localStorage.removeItem(KEY()); localStorage.removeItem(OLD_KEY); localStorage.removeItem(OWNER); localStorage.removeItem(SHOWN); } catch { /* ignore */ } acct = null; const P = plugin(); if (P) { try { await P.clear(); } catch { /* ignore */ } } }

// ---------- reading the summary aloud (idea 6) ----------
// The phone: Android's own text-to-speech (MorningSpeakService – also from the "🔊 הקראה" button on the morning
// notification, without opening Aluma). The PC: the system's voices (speechSynthesis). Nothing is sent anywhere.
// today's summary as one text: { title, body } (also on a day with nothing – then it says so)
export function todayText(ctx, { lessonsOn, wa = [], now = new Date() } = {}) {
  return Rem.morningText(Rem.digest(ctx, { lessonsOn, days: 0, now })[ymd(now)], wa, { now }) || { title: 'בוקר טוב', body: 'היום אין לימודים, ואין שינויים ידועים.' };
}
// "• א\n• ב" → sentences a voice reads well
export const spoken = t => `${t.title}. ${t.body}`.replace(/^[•\s]+/gm, '').replace(/\n+/g, '. ').replace(/\.\s*\./g, '.').replace(/[()]/g, ', ').replace(/\s+/g, ' ').trim();
export const canSpeak = () => !!plugin() || (typeof speechSynthesis !== 'undefined');
const heVoice = () => { try { return speechSynthesis.getVoices().find(v => /^(he|iw)/i.test(v.lang)) || null; } catch { return null; } };
export async function speak(t) {
  const text = spoken(t), P = plugin();
  if (P && P.speak) { const r = await P.speak({ text }); if (r && r.ok === false) throw new Error(r.message || 'לא הצלחתי להקריא.'); return; }
  if (typeof speechSynthesis === 'undefined') throw new Error('אין במכשיר הזה הקראה.');
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text); u.lang = 'he-IL'; const v = heVoice(); if (v) u.voice = v;
  if (!v && speechSynthesis.getVoices().length) throw new Error('אין במחשב הזה קול בעברית. מוסיפים אותו בהגדרות של Windows ← זמן ושפה ← דיבור.');
  speechSynthesis.speak(u);
}
export function stopSpeaking() { const P = plugin(); if (P && P.stopSpeaking) { P.stopSpeaking().catch(() => {}); return; } try { speechSynthesis.cancel(); } catch { /* ignore */ } }
