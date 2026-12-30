// Aluma as the phone's assistant (the Android app only): the user picks Aluma as the "digital assistant app" in the
// phone's settings, and then the gesture that opened Gemini (holding the power button, a swipe from the corner…) opens
// Aluma and she listens: one sentence → the usual ask() of the chat → the answer is read aloud → she listens again;
// silence ends it. The question and the answer stay in the chat like any other question, with the same rules.
// Native part: AssistPlugin.java (the gesture, the settings page, reading aloud). The fingerprint lock comes first.
import * as Voice from './voice.js';

const QUIET = 'aluma-assist-quiet';     // '1' = the answers are only shown, not read aloud
const plugin = () => { const C = globalThis.Capacitor; return C && C.isNativePlatform && C.isNativePlatform() && C.Plugins && C.Plugins.AlumaAssist; };
export const supported = () => !!plugin();
export const aloud = () => { try { return localStorage.getItem(QUIET) !== '1'; } catch { return true; } };
export const setAloud = on => { try { on ? localStorage.removeItem(QUIET) : localStorage.setItem(QUIET, '1'); } catch { /* ignore */ } };
export async function isDefault() { const P = plugin(); if (!P) return false; try { return !!(await P.status()).on; } catch { return false; } }
export const openSettings = () => plugin().openSettings();

// ---------- an answer as text for the ear ----------
const MAX = 700, ROWS = 5;
const day = d => new Date(d).toLocaleDateString('he-IL', { weekday: 'long', day: 'numeric', month: 'long' });
// the answer's text often only opens the cards ("הציונים האחרונים:") – so the first cards are read too
const clock = d => new Date(d).toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit' });
export function cardLines(cards, { subject = s => s, eventNote = () => '' } = {}) {
  const out = [];
  for (const c of cards || []) {
    if (c.type === 'grade') out.push(`${subject(c.subject)}, ${c.title}: ${c.missing ? 'חסר ציון' : c.score}`);
    else if (c.type === 'assignment') out.push(`${subject(c.subject)}, ${c.title}${c.status === 'submitted' ? ', הוגש' : c.due ? `, להגשה ב${day(c.due)}` : ''}`);
    else if (c.type === 'schedule') for (const l of c.lessons || []) out.push(`${l.start} ${subject(l.subject)}${l.change ? `, ${l.change.note}` : ''}`);
    else if (c.type === 'events') for (const e of c.events || []) { const n = eventNote(e); out.push(`${e.allDay ? 'כל היום' : clock(e.start)} ${e.title}${n ? `, ${n}` : ''}`); }   // a cancelled lesson is said as cancelled
    else if (c.type === 'attendance') out.push(`${c.status === 'absent' ? 'היעדרות' : 'איחור'} ב${subject(c.subject)}, ${day(c.date)}`);
    else if (c.type === 'list') for (const r of c.rows || []) out.push(`${r[0]}: ${r[1]}`);
    else if (c.type === 'action') out.push('הכנתי טיוטה. היא תישלח רק אחרי אישור על המסך');
  }
  return out.filter(Boolean);
}
export function spoken(res, opts) {
  const lines = cardLines(res.cards, opts), more = lines.length - ROWS;
  const all = [res.text || '', ...lines.slice(0, more > 0 ? ROWS : lines.length), ...(more > 0 ? ['השאר על המסך'] : [])].join('\n');
  let t = all.replace(/\*\*/g, '').replace(/\s*[–-]\s*מסומן בכתום/g, '').replace(/https?:\/\/\S+/g, '').replace(/[\p{Extended_Pictographic}\u{FE0F}\u{200D}]/gu, '')
    .replace(/^[•\-\s]+/gm, '').replace(/[()«»]/g, ', ').replace(/(\d)\s*–\s*(\d)/g, '$1 עד $2').replace(/\s*[·–]\s*/g, ', ')
    .replace(/\s*\n+\s*/g, '. ').replace(/\s+/g, ' ').replace(/([:,.!?])(\s*[.,])+/g, '$1').replace(/\s+([.,!?:])/g, '$1').trim();
  if (t.length > MAX) { const cut = t.slice(0, MAX), at = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('? '), cut.lastIndexOf('! ')); t = `${at > 200 ? cut.slice(0, at + 1) : cut + '.'} השאר על המסך.`; }
  return t;
}
const langOf = t => (/[א-ת]/.test(t) || !/[a-z]/i.test(t) ? 'he-IL' : 'en-US');

// ---------- the conversation ----------
// app: { ready() – signed in, unlocked, not answering · open() – the chat screen, any other recording stopped ·
//        ask(text) → the answer { text, cards } or null · subject(key) · eventNote(event) · micHelp(message, kind) · icon(name, size) }
let app = null, run = 0, stopListen = null, el = null, waiting = false;
const sleep = ms => new Promise(r => setTimeout(r, ms));
const WAIT_MS = 20e3;                     // signing in / loading: longer than this and she no longer starts to listen by herself
export const active = () => !!el;

export function init(a) {
  const P = plugin(); if (!P || app) return;
  app = a;
  const check = async () => { try { if ((await P.take()).assist) begin(); } catch { /* ignore */ } };
  P.addListener('assist', check); check();
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') close(); });   // never listens or talks in the background
}
const locked = () => document.body.classList.contains('locked');
async function begin() {
  if (waiting || (el && ['listen', 'think'].includes(el.dataset.state))) return;   // already listening / answering
  waiting = true;
  try {
    await sleep(400);                      // coming back from the background: the fingerprint lock shows itself first
    for (let ms = 0; !app.ready(); ms += 200) {
      if (ms > WAIT_MS) return;
      await sleep(200); if (locked()) ms = 0;   // however long the unlocking takes
    }
  } finally { waiting = false; }
  if (document.visibilityState === 'hidden') return;
  app.open(); panel(); talk();
}
// one round after another; a newer round (or closing) makes the older one stop
async function talk() {
  const me = ++run, on = () => me === run && !!el;
  hush();
  while (on()) {
    show('listen', 'מקשיבה…', '');
    const said = await listen(t => { if (on()) show('listen', 'מקשיבה…', t); });
    if (!on()) return;
    if (said === null) { close(); return; }                    // an error – already shown
    if (!said) { show('idle', 'לא שמעתי. לחצו על המיקרופון כדי לדבר', ''); return; }
    if (/^(תודה|תודה רבה|זהו|ביי|סיימתי|עצרי|מספיק|stop|thanks|thank you|bye)[.! ]*$/i.test(said)) { close(); return; }
    show('think', 'חושבת…', said);
    const res = await app.ask(said);
    if (!on()) return;
    if (locked()) { close(); return; }
    if (!res) { show('idle', 'לא הצלחתי לענות. אפשר לנסות שוב', said); return; }
    if (!aloud()) { close(); return; }                         // the answer is in the chat
    show('speak', 'עונה…', said);
    const text = spoken(res, { subject: app.subject, eventNote: app.eventNote });
    let r; try { r = await plugin().speak({ text, lang: langOf(text) }); } catch { r = { ok: false }; }
    if (!on()) return;
    if (!r || r.ok === false) { show('idle', r && r.why === 'no-voice' ? 'אין בטלפון קול בעברית. מוסיפים אותו בהגדרות הטלפון ← המרת טקסט לדיבור' : 'ההקראה לא עבדה. התשובה כתובה בצ׳אט', ''); return; }
  }
}
const listen = onWords => new Promise(done => {
  let text = '', failed = false;
  stopListen = Voice.start({ once: true,
    onText: t => { text = t; onWords(t); },
    onEnd: () => { stopListen = null; done(failed ? null : text.trim()); },
    onError: (m, kind) => { failed = true; app.micHelp(m, kind); } });
});
function hush() { if (stopListen) { try { stopListen(); } catch { /* ignore */ } stopListen = null; } const P = plugin(); if (P) Promise.resolve(P.stopSpeaking()).catch(() => {}); }
export function close() { if (!el) return; run++; hush(); el.remove(); el = null; document.body.classList.remove('assisting'); }

function panel() {
  if (el) return;
  el = document.createElement('section'); el.className = 'assist'; el.id = 'assist'; el.setAttribute('aria-label', 'שיחה קולית עם אלומה');
  el.innerHTML = `<button type="button" class="iconbtn ghost" data-a="close" aria-label="סגירת השיחה הקולית">✕</button>
    <div class="as-t"><b data-a="state" role="status"></b><span data-a="words" dir="auto"></span></div>
    <button type="button" class="as-mic" data-a="mic"></button>`;
  el.querySelector('[data-a=close]').onclick = close;
  el.querySelector('[data-a=mic]').onclick = () => { const s = el.dataset.state; if (s === 'listen') { if (stopListen) stopListen(); } else if (s !== 'think') talk(); };
  document.body.append(el); document.body.classList.add('assisting');
}
function show(state, label, words) {
  if (!el) return;
  el.dataset.state = state;
  const s = el.querySelector('[data-a=state]'); if (s.textContent !== label) s.textContent = label;
  el.querySelector('[data-a=words]').textContent = words;
  const m = el.querySelector('[data-a=mic]'); m.innerHTML = app.icon(state === 'listen' ? 'stop' : 'mic', 22); m.disabled = state === 'think';
  m.setAttribute('aria-label', state === 'listen' ? 'סיימתי לדבר' : state === 'speak' ? 'לעצור ולשאול שוב' : 'לדבר עם אלומה');
}
