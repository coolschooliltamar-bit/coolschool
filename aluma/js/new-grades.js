// New-grade alert (idea 4): after every update from Mashov while Aluma is open (start, every 30 minutes, coming back to
// the app), the grades are compared with the ones this account already saw on this device.
// What is kept on the device: only short fingerprints of the grades (a hash – no subject, no score, nothing readable),
// per account. The notification on the phone / PC says only the subject ("ציון חדש באנגלית") – the score itself is shown
// only inside Aluma, so it is not on the lock screen. Nothing is sent anywhere.
const SEEN = u => `aluma-grades-seen|${u}`, NEW = u => `aluma-grades-new|${u}`, OFF = u => `aluma-grades-alert|${u}`;
export const RECENT_DAYS = 3;       // a new grade stays under the bell this long
const DAY = 864e5;
const read = k => { try { const v = localStorage.getItem(k); return v == null ? null : JSON.parse(v); } catch { return null; } };
const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* full / blocked: no alert this time */ } };
// FNV-1a, 32 bit → base 36: the same grade always gives the same short mark
function hash(s) { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; } return h.toString(36); }
// a grade is "the same" if subject, title, type, date and score are the same (Mashov may re-order the list)
export const sig = g => hash([g.subject, g.title, g.type, String(g.date || '').slice(0, 10), g.score ?? ''].join('|'));

// Mashov did not send the grades this time (the bridge reports "ציונים: <error>" and gives an empty list)
export const gradesFailed = errors => (errors || []).some(e => /^ציונים:/.test(String(e)));
export const on = ctx => !!ctx && read(OFF(ctx.userId)) !== 'off';
export const setOn = (ctx, v) => { if (v) { try { localStorage.removeItem(OFF(ctx.userId)); } catch { /* ignore */ } } else write(OFF(ctx.userId), 'off'); };

// → the grades that are new since the last check (a grade with no score is not new yet). The very first check of an
// account only remembers what is there – no alert for the whole year's grades.
export function check(ctx, grades, { now = Date.now() } = {}) {
  if (!ctx || !Array.isArray(grades)) return [];
  const seen = read(SEEN(ctx.userId)), all = grades.map(sig);
  if (!Array.isArray(seen)) { write(SEEN(ctx.userId), [...new Set(all)].slice(-2000)); return []; }
  const known = new Set(seen);
  const fresh = grades.filter(g => g && g.score != null && g.score !== '' && !known.has(sig(g)));
  write(SEEN(ctx.userId), [...new Set([...seen, ...all])].slice(-2000));
  if (fresh.length) {
    const recent = (read(NEW(ctx.userId)) || []).filter(x => now - x.at < RECENT_DAYS * DAY);
    for (const g of fresh) recent.push({ s: sig(g), at: now });
    write(NEW(ctx.userId), recent.slice(-50));
  }
  return fresh;
}
// logging out: this account's marks go too (the next login starts fresh, without alerts for old grades)
export function clear(ctx) { if (!ctx) return; try { [SEEN, NEW, OFF].forEach(k => localStorage.removeItem(k(ctx.userId))); } catch { /* ignore */ } }

export const scoreText = g => (typeof g.score === 'number' ? String(Math.round(g.score * 10) / 10) : String(g.score));
// the bell: new grades of the last RECENT_DAYS days, with the score (inside Aluma only; level 'info' = never a browser
// notification from reminders.js – that one would show the score)
export function reminders(ctx, grades, { now = Date.now() } = {}) {
  if (!ctx || !on(ctx)) return [];
  const recent = (read(NEW(ctx.userId)) || []).filter(x => now - x.at < RECENT_DAYS * DAY), out = [];
  for (const x of recent) {
    const g = (grades || []).find(y => sig(y) === x.s); if (!g) continue;
    out.push({ key: 'g:' + x.s, kind: 'grade', level: 'info', icon: 'star', at: new Date(x.at).toISOString(),
      text: `ציון חדש ב${g.subject}: ${scoreText(g)}${g.title && g.title !== g.subject ? ` (${g.title})` : ''}` });
  }
  return out;
}
// the notification's text – the subject only, no score (it may show on the lock screen)
export function noticeText(fresh) {
  const subs = [...new Set(fresh.map(g => g.subject).filter(Boolean))];
  if (!subs.length) return null;
  return { title: fresh.length === 1 ? 'ציון חדש במשוב' : `${fresh.length} ציונים חדשים במשוב`,
    body: subs.length === 1 ? `ב${subs[0]} – פתחו את אלומה כדי לראות` : `ב${subs.slice(0, -1).join(', ')} וב${subs[subs.length - 1]} – פתחו את אלומה כדי לראות` };
}
// the notification: the phone app (AlumaMorning.notify) or the PC (the browser's notifications, if allowed)
const plugin = () => { const C = globalThis.Capacitor; return C && C.isNativePlatform && C.isNativePlatform() && C.Plugins && C.Plugins.AlumaMorning; };
export async function notify(fresh) {
  const t = noticeText(fresh); if (!t) return false;
  const P = plugin();
  if (P && P.notify) { try { return !!(await P.notify({ title: t.title, body: t.body, kind: 'grades' })).ok; } catch { return false; } }
  if (typeof Notification !== 'undefined' && Notification.permission === 'granted') { try { new Notification(t.title, { body: t.body, tag: 'aluma-grades', lang: 'he', dir: 'rtl' }); return true; } catch { return false; } }
  return false;
}
// turning it on in the PC app: ask for notifications once (the phone asks by itself – Android 13+)
export async function askPermission() {
  if (plugin() || typeof Notification === 'undefined' || Notification.permission !== 'default') return;
  try { await Notification.requestPermission(); } catch { /* ignore */ }
}
