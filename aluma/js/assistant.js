// Aluma as the phone's assistant (the Android app only): the user picks Aluma as the "digital assistant app" in the
// phone's settings, and then the gesture that opened Gemini (holding the power button, a swipe from the corner…) opens
// Aluma and she listens: one sentence → the usual ask() of the chat → the answer is read aloud → she listens again;
// silence ends it. The question and the answer stay in the chat like any other question, with the same rules.
// Native part: AssistPlugin.java (the gesture, the settings page, reading aloud). The fingerprint lock comes first.
// 30.12 (the user: "like Gemini – a floating window, not the app"): the gesture opens AssistActivity, a see-through screen over
// whatever is open, with this same page in it (`floating`): only the card at the bottom shows – question, answer, a line to
// type in, and "פתיחת אלומה" that goes into the app on the same conversation.
import * as Voice from './voice.js';

const QUIET = 'aluma-assist-quiet';     // '1' = the answers are only shown, not read aloud
const plugin = () => { const C = globalThis.Capacitor; return C && C.isNativePlatform && C.isNativePlatform() && C.Plugins && C.Plugins.AlumaAssist; };
export const floating = typeof document !== 'undefined' && document.documentElement.classList.contains('floating');
export const supported = () => !!plugin();
export const aloud = () => { try { return localStorage.getItem(QUIET) !== '1'; } catch { return true; } };
export const setAloud = on => { try { on ? localStorage.removeItem(QUIET) : localStorage.setItem(QUIET, '1'); } catch { /* ignore */ } };
export async function isDefault() { const P = plugin(); if (!P) return false; try { return !!(await P.status()).on; } catch { return false; } }
export const openSettings = () => plugin().openSettings();

// ---------- an answer as text for the ear ----------
const MAX = 450, ROWS = 4;
// 30.12 (the user: "her Hebrew is terrible"): times, dates and hyphens are written for the eye – "08:50" was read
// "אפס שמונה נקודתיים חמישים", "31.12" as a number, "ב-08:00" with a pause. These turn them into words for the ear.
const HOUR = ['שתים עשרה', 'אחת', 'שתיים', 'שלוש', 'ארבע', 'חמש', 'שש', 'שבע', 'שמונה', 'תשע', 'עשר', 'אחת עשרה'];
const MONTH = ['ינואר', 'פברואר', 'מרץ', 'אפריל', 'מאי', 'יוני', 'יולי', 'אוגוסט', 'ספטמבר', 'אוקטובר', 'נובמבר', 'דצמבר'];
export const sayTime = (h, m) => { h = +h; m = +m; const hw = HOUR[h % 12];
  return m === 0 ? hw : m === 15 ? `${hw} ורבע` : m === 30 ? `${hw} וחצי` : m < 10 ? `${hw} ו${HOUR[m]}` : `${hw} ${m}`; };
export function forEar(t) {
  return t
    .replace(/((?:יום )?(?:ראשון|שני|שלישי|רביעי|חמישי|שישי|שבת)),? ?\(?(\d{1,2})\.(\d{1,2})(?:\.\d{2,4})?\)?/g, '$1')   // "יום חמישי (31.12)" → "יום חמישי"
    .replace(/(^|[^\d.])(\d{1,2})\.(\d{1,2})(?:\.(\d{2,4}))?(?![\d.])/g, (m, p, d, mo) => (+mo >= 1 && +mo <= 12 && +d >= 1 && +d <= 31 ? `${p}${+d} ב${MONTH[mo - 1]}` : m))
    .replace(/(^|[\s(])([בלמהו])-(?=\d)/g, '$1$2')                                            // "ב-08:00" → "ב08:00"
    .replace(/(\d{1,2}):(\d{2})/g, (m, h, mi) => sayTime(h, mi));
}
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
  // the cards are read only when the text just opens them ("הציונים האחרונים:") or counts them ("יש לך 3 מטלות");
  // a text that already gives the answer ("השיעור הבא: **מחר ב-08:00** – מתמטיקה") is not followed by the whole day again
  const txt = (res.text || '').trim(), opens = /:\s*$/.test(txt) || /(^|\s)(יש לך|יש|קיבלת|היו לך) \d+ /.test(txt);
  const lines = opens ? cardLines(res.cards, opts) : [], more = lines.length - ROWS;
  const all = [res.text || '', ...lines.slice(0, more > 0 ? ROWS : lines.length), ...(more > 0 ? ['השאר על המסך'] : [])].join('\n');
  let t = all.replace(/\*\*/g, '').replace(/\s*[–-]\s*מסומן בכתום/g, '').replace(/https?:\/\/\S+/g, '').replace(/[\p{Extended_Pictographic}\u{FE0F}\u{200D}]/gu, '')
    .replace(/^[•\-\s]+/gm, '').replace(/[()«»]/g, ', ').replace(/(\d)\s*–\s*(\d)/g, '$1 עד $2').replace(/\s*[·–]\s*/g, ', ')
    .replace(/\s*\n+\s*/g, '. ').replace(/\s+/g, ' ').replace(/([:,.!?])(\s*[.,])+/g, '$1').replace(/\s+([.,!?:])/g, '$1').trim();
  t = forEar(t).replace(/\s+/g, ' ').trim();
  if (t.length > MAX) { const cut = t.slice(0, MAX), at = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('? '), cut.lastIndexOf('! ')); t = `${at > 200 ? cut.slice(0, at + 1) : cut + '.'} השאר על המסך.`; }
  return t;
}
const langOf = t => (/[א-ת]/.test(t) || !/[a-z]/i.test(t) ? 'he-IL' : 'en-US');

// ---------- the conversation ----------
// app: { ready() – signed in, unlocked, not answering · open() – the chat screen, any other recording stopped ·
//        ask(text) → the answer { text, cards } or null · answerEl(answer) · blocked() – why there is no conversation (not signed in…)
//        newChat() – the next question starts a new conversation · leave(conversation too?) – everything saved before the floating window goes · subject(key) · eventNote(event) · micHelp(message, kind) · icon(name, size) }
let app = null, entering = false, trouble = '', asked = '', run = 0, stopListen = null, el = null, waiting = false;
const sleep = ms => new Promise(r => setTimeout(r, ms));
const WAIT_MS = 20e3;                     // signing in / loading: longer than this and she no longer starts to listen by herself
export const active = () => !!el;

export function init(a) {
  const P = plugin(); if (!P || app) return;
  app = a;
  const check = async () => { try { if ((await P.take()).assist) begin(); } catch { /* ignore */ } };
  P.addListener('assist', check); check();
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden' && !(floating && locked())) close(); });   // never listens or talks in the background (the phone's own code screen, while unlocking, is not "leaving")
  if (!floating) return;
  panel(); show('load', 'רגע…', '');
  document.addEventListener('click', e => { if (e.target === document.body || e.target === document.documentElement) close(); });   // a tap outside the card
}
const locked = () => document.body.classList.contains('locked');
async function begin() {
  if (waiting || entering || (el && ['listen', 'think'].includes(el.dataset.state))) return;   // already listening / answering
  waiting = true;
  try {
    await sleep(400);                      // coming back from the background: the fingerprint lock shows itself first
    for (let ms = 0; !app.ready(); ms += 200) {
      const why = floating && !locked() && app.blocked(); if (why) { show('off', why, ''); return; }
      if (ms > WAIT_MS) { show('idle', 'אלומה עוד לא מוכנה. אפשר לנסות שוב', ''); return; }
      await sleep(200); if (locked()) ms = 0;   // however long the unlocking takes
    }
  } finally { waiting = false; }
  if (document.visibilityState === 'hidden') return;
  if (floating) { run++; hush(); app.newChat(); asked = ''; draw(null); }   // every time she is called: a new chat (30.12, the user)
  app.open(); panel(); talk();
}
// one round after another; a newer round (or closing) makes the older one stop
async function talk() {
  const me = ++run, on = () => me === run && !!el;
  hush();
  while (on()) {
    show('listen', 'מקשיבה…', asked);   // floating: the question stays above its answer
    const said = await listen(t => { if (on()) show('listen', 'מקשיבה…', t); });
    if (!on()) return;
    if (said === null) { if (floating) show('idle', trouble, ''); else close(); return; }                    // an error – already shown
    if (!said) { rest(); return; }                             // 30.12 (the user): silence ends the conversation – before, the panel stayed open
    if (/^(תודה|תודה רבה|זהו|זהו זה|ביי|יאללה ביי|סיימתי|עצרי|די|מספיק|לא צריך|stop|thanks|thank you|bye)[.! ]*$/i.test(clean(said))) { close(); return; }
    const res = await answer(clean(said), said);
    if (!on()) return;
    if (locked()) { close(); return; }
    if (!res) { show('idle', 'לא הצלחתי לענות. אפשר לנסות שוב', said); return; }
    if (!aloud()) { rest(); return; }                          // the answer is in the chat
    show('speak', 'עונה…', said);
    const text = spoken(res, { subject: app.subject, eventNote: app.eventNote });
    let r; try { r = await plugin().speak({ text, lang: langOf(text) }); } catch { r = { ok: false }; }
    if (!on()) return;
    if (!r || r.ok === false) { show('idle', r && r.why === 'no-voice' ? 'אין בטלפון קול בעברית. מוסיפים אותו בהגדרות הטלפון ← המרת טקסט לדיבור' : 'ההקראה לא עבדה. התשובה כתובה בצ׳אט', ''); return; }
  }
}
async function answer(q, shown) {
  show('think', 'חושבת…', shown); draw(null); if (floating) asked = shown;
  const res = await app.ask(q);
  if (entering) { goIn(); return null; }
  if (el && res && !locked()) draw(res);
  return res;
}
// the conversation is over: the floating window stays while there is an answer to read (like Gemini), otherwise it closes
function rest() { if (floating && el && el.querySelector('.as-answer').childElementCount) show('idle', '', el.querySelector('[data-a=words]').textContent); else close(); }
async function typed(q) {
  if (!q || !app.ready()) return;
  const me = ++run; hush();
  const res = await answer(q, q);
  if (me === run && el) show('idle', res ? '' : 'לא הצלחתי לענות. אפשר לנסות שוב', q);   // typed → answered in writing only
}
// into Aluma itself, on this conversation; in the middle of an answer – as soon as it is ready (else it would be lost)
export function enter() {
  if (!floating) return;
  if (el && el.dataset.state === 'think') { entering = true; const b = el.querySelector('[data-a=enter]'); b.disabled = true; b.textContent = 'נכנסת…'; return; }
  goIn();
}
async function goIn() { entering = true; run++; hush(); await app.leave(true); Promise.resolve(plugin().openApp()).catch(() => { entering = false; show('idle', 'לא הצלחתי לפתוח את אלומה', ''); }); }

// The phone's recognizer often ignores the silence length it is given and goes on listening, so Aluma stops it herself:
// nothing said for 7 s → the conversation ends; words, then 2 s with no new word → the sentence is over.
export const QUIET_MS = 7000, PAUSE_MS = 2000;
const listen = onWords => new Promise(done => {
  let text = '', failed = false, timer = null, over = false;
  const stopNow = () => { if (stopListen) { try { stopListen(); } catch { /* ignore */ } } };
  const arm = ms => { clearTimeout(timer); timer = setTimeout(stopNow, ms); };
  const end = () => { if (over) return; over = true; clearTimeout(timer); stopListen = null; done(failed ? null : text.trim()); };
  stopListen = Voice.start({ once: true,
    onText: t => { if (t && t !== text) arm(PAUSE_MS); text = t; onWords(t); },
    onEnd: end,
    onError: (m, kind) => { failed = true; trouble = m; if (!floating) app.micHelp(m, kind); } });
  arm(QUIET_MS);
});
// what is heard, before the question goes to the usual ask(): her name and polite openings are not part of the question
export const clean = said => said.replace(/[?!.,]+$/g, '').replace(/^(היי |הי |הלו |שלום |יו )?אלומה[, ]*/, '').replace(/[, ]*אלומה$/, '')
  .replace(/^(את יכולה|תוכלי|אפשר)( בבקשה)? (להגיד|לומר|לספר) לי /, '').replace(/^(תגידי|תגיד|תגידו|תספרי|תספר)( לי)? /, '')
  .replace(/^((אממ+|אמ+|אה+|אוקיי|אוקי|טוב|כן|אז|יאללה)[, ]+)+/, '').replace(/ בבקשה$/, '').trim() || said;
function hush() { if (stopListen) { try { stopListen(); } catch { /* ignore */ } stopListen = null; } const P = plugin(); if (P) Promise.resolve(P.stopSpeaking()).catch(() => {}); }
export function close() {
  if (!el || entering) return;
  if (floating) { entering = true; run++; hush(); app.leave(false).finally(() => plugin().close()); return; }   // the whole window goes
  run++; hush(); el.remove(); el = null; document.body.classList.remove('assisting');
}

function panel() {
  if (el) return;
  el = document.createElement('section'); el.className = 'assist'; el.id = 'assist'; el.setAttribute('aria-label', 'שיחה קולית עם אלומה');
  if (floating) { floatPanel(); return; }
  el.innerHTML = `<button type="button" class="iconbtn ghost" data-a="close" aria-label="סגירת השיחה הקולית">✕</button>
    <div class="as-t"><b data-a="state" role="status"></b><span data-a="words" dir="auto"></span></div>
    <button type="button" class="as-mic" data-a="mic"></button>`;
  bind();
}
function bind() {
  el.querySelector('[data-a=close]').onclick = close;
  el.querySelector('[data-a=mic]').onclick = () => { const s = el.dataset.state; if (s === 'listen') { if (stopListen) stopListen(); } else if (s !== 'think' && (!floating || app.ready())) talk(); };
  document.body.append(el); document.body.classList.add('assisting');
}
function floatPanel() {
  el.classList.add('as-float');
  el.innerHTML = `<header><img src="img/favicon-32.png?v=5" alt="" width="28" height="28"><b class="as-name">אלומה</b>
      <button type="button" class="btn as-enter" data-a="enter">פתיחת אלומה</button><button type="button" class="iconbtn ghost" data-a="close" aria-label="סגירת החלון">✕</button></header>
    <p class="as-q" data-a="words" dir="auto"></p><div class="as-answer" aria-live="polite"></div>
    <b class="as-state" data-a="state" role="status"></b>
    <form><input type="text" enterkeyhint="send" autocomplete="off" placeholder="אפשר גם לכתוב…" aria-label="שאלה לאלומה"><button type="button" class="as-mic" data-a="mic"></button></form>`;
  bind();
  el.querySelector('[data-a=enter]').onclick = enter;
  const inp = el.querySelector('input');
  inp.onfocus = () => { if (el.dataset.state === 'listen' || el.dataset.state === 'speak') { run++; hush(); show('idle', '', asked); } };   // writing: she stops listening / talking
  el.querySelector('form').onsubmit = e => { e.preventDefault(); const q = inp.value.trim(); if (!q || el.dataset.state === 'think' || !app.ready()) return; inp.value = ''; inp.blur(); typed(q); };
}
function draw(res) {   // the answer itself, with its cards, as in the chat
  const box = el && el.querySelector('.as-answer'); if (!box) return;
  box.replaceChildren(...(res ? [app.answerEl(res)] : [])); box.scrollTop = 0;
}
function show(state, label, words) {
  if (!el) return;
  el.dataset.state = state;
  const s = el.querySelector('[data-a=state]'); if (s.textContent !== label) s.textContent = label;
  el.querySelector('[data-a=words]').textContent = words;
  const m = el.querySelector('[data-a=mic]'); m.innerHTML = app.icon(state === 'listen' ? 'stop' : 'mic', 22); m.disabled = ['think', 'load', 'off'].includes(state);
  if (floating) el.querySelector('input').disabled = m.disabled;
  m.setAttribute('aria-label', state === 'listen' ? 'סיימתי לדבר' : state === 'speak' ? 'לעצור ולשאול שוב' : 'לדבר עם אלומה');
}
