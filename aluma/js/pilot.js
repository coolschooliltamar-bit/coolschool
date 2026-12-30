// Pilot numbers (29.12, the user's choice: "to know by itself how many times the opening buttons were pressed, how many
// times people entered and how many questions they asked"). Only in the pilot builds: the build sets
// window.ALUMA_VARIANT to 'R': ONE app for everyone, and the device draws by itself, once, 'A' (the opening screen with the
// question buttons) or 'B' (the same screen without them). It keeps what it drew – a student who saw both would spoil the
// comparison – also after a logout, an update or turning the numbers off; only removing the app draws again.
// 'A' / 'B' in the build = always that one (tests).
// Any other build, the site and the demo: no counting, nothing stored, nothing sent.
//
// What is sent: one line per device per day – NUMBERS only (entries, questions, buttons, thumbs, topics, Gemini tokens), the variant,
// the app's version and the kind of device, with a random code made on this device (so days of use can be counted).
// Never: a name, user id, school, password, the text of a question or an answer, a grade. A question that got the help
// card (safety) is counted only as "a question" – it is never marked in any way.
// Settings → "נתוני שימוש לפיילוט" turns it off: counting stops and what was kept on the device is deleted.
//
// It goes to the owner's Google Sheet through the same Apps Script as the bug reports (integrations/bugs/apps-script.gs),
// tab "נתוני שימוש". The answer cannot be read ('no-cors'), so each send repeats the last days in full and the script
// keeps the highest number of each – sending twice never counts twice.
import { BUG_REPORT_URL } from './config.js';
import { platform, ready } from './bugs.js';

export const TOKEN = 'aluma-usage-1';              // not a secret; different from the bug token, so an old script ignores it
export const KEEP_DAYS = 7;
export const ENTRY_GAP = 5 * 60e3;                 // away for 5 minutes or more = a new entry
const KEY = 'aluma-pilot', OFF = 'aluma-pilot-off', DRAWN = 'aluma-pilot-v';
export const COUNTS = ['entries', 'questions', 'b1', 'b2', 'b3', 'b4', 'typed', 'chips', 'gemini', 'unknown', 'notit', 'up', 'down', 'login_ok', 'login_fail', 'errors', 'bugs', 'warm', 'calls', 'tok_in', 'tok_out'];
// the fast engine's topic → the word in the sheet. A topic that is not here (safety above all) is not written down.
const TOPIC = { grades: 'ציונים', average: 'ציונים', schedule: 'מערכת', cancelled: 'מערכת', week: 'השבוע', weekly: 'השבוע', assignments: 'שיעורי בית', exams: 'מבחנים', quiz: 'מבחנים', attendance: 'נוכחות', announcements: 'הודעות', teachers: 'מורים', subject: 'מקצוע' };

const ls = { get: k => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* full */ } }, del: k => { try { localStorage.removeItem(k); } catch { /* ignore */ } } };
let drew = '';                                                     // also when nothing can be stored: the same one until the app closes
function draw() {
  const v = ls.get(DRAWN); if (v === 'A' || v === 'B') return v;
  if (!drew) drew = crypto.getRandomValues(new Uint8Array(1))[0] & 1 ? 'A' : 'B';
  ls.set(DRAWN, drew); return drew;
}
export const variant = () => { const v = globalThis.ALUMA_VARIANT; return v === 'R' ? draw() : v === 'A' || v === 'B' ? v : ''; };
export const active = () => !!variant();                          // a pilot build
export const isOn = () => active() && ls.get(OFF) !== '1';
export const showButtons = () => variant() !== 'B';               // the only difference between the two variants
export function setOn(on) { if (on) ls.del(OFF); else { ls.set(OFF, '1'); ls.del(KEY); clearTimeout(timer); timer = null; } }

const url_ = () => globalThis.ALUMA_BUG_URL === 'none' ? '' : (globalThis.ALUMA_BUG_URL || BUG_REPORT_URL);
const today = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
function newId() {                                                // starts with a letter: the sheet never reads it as a number
  const a = crypto.getRandomValues(new Uint8Array(10)); return 'd' + [...a].map(x => (x % 36).toString(36)).join('');
}
function load() {
  let s = null; try { s = JSON.parse(ls.get(KEY)); } catch { /* broken: start again */ }
  return s && s.id && s.days ? s : { id: newId(), days: {}, last: 0 };
}
function store(s) {
  Object.keys(s.days).sort().slice(0, -KEEP_DAYS).forEach(d => delete s.days[d]);
  ls.set(KEY, JSON.stringify(s));
}
const dayOf = s => (s.days[today()] = s.days[today()] || { v: variant(), n: {}, t: {} });
function change(fn) { if (!isOn()) return; const s = load(); fn(s, dayOf(s)); store(s); later(); }

export const count = name => { if (COUNTS.includes(name)) change((s, d) => { d.n[name] = (d.n[name] || 0) + 1; d.v = variant(); }); };
export const opened = () => change(() => {});                     // the app was opened (even with no login yet): the device has a line
export const entered = (now = Date.now()) => change((s, d) => { if (now - (s.last || 0) >= ENTRY_GAP) d.n.entries = (d.n.entries || 0) + 1; s.last = now; });
export const left = (now = Date.now()) => { if (!isOn()) return; const s = load(); s.last = now; store(s); };
// from: 'b1'…'b4' (an opening button) · 'chip' (a suggestion under an answer) · anything else = typed / spoken
export function question({ from = '', topic = '', gemini = false, warm = false, unknown = false } = {}) {
  change((s, d) => {
    const add = k => { d.n[k] = (d.n[k] || 0) + 1; };
    add('questions'); add(/^b[1-4]$/.test(from) ? from : from === 'chip' ? 'chips' : 'typed');
    if (gemini) add('gemini'); else if (warm) add('warm');   // warm: Aluma answered, Gemini only reworded it
    if (unknown) add('unknown');
    const t = Object.hasOwn(TOPIC, topic) ? TOPIC[topic] : ''; if (t) d.t[t] = (d.t[t] || 0) + 1;
    s.last = Date.now();
  });
}

// the cost: every Gemini answer, with the tokens Google reported (also a rewording that arrived too late to be shown).
// Not included: an answer the device stopped waiting for – Google may still charge for it, and its tokens are not known here.
export const tokens = ({ promptTokenCount = 0, toolUsePromptTokenCount = 0, candidatesTokenCount = 0, thoughtsTokenCount = 0, model = '' } = {}) => change((s, d) => {
  const add = (k, v) => { d.n[k] = (d.n[k] || 0) + (Number.isFinite(v) && v > 0 ? Math.round(v) : 0); };
  add('calls', 1); add('tok_in', promptTokenCount + toolUsePromptTokenCount); add('tok_out', candidatesTokenCount + thoughtsTokenCount);   // thinking is paid as output
  if (/^gemini-[\w.-]{1,40}$/.test(model)) d.m = model;
});

let version = '';
export function build(s = load()) {
  return { token: TOKEN, id: s.id, version: String(version).slice(0, 30), platform: platform(),
    days: Object.keys(s.days).sort().map(day => ({ day, variant: s.days[day].v, n: s.days[day].n, topics: s.days[day].t, model: s.days[day].m || '' })) };
}
export async function send({ url = url_(), fetchImpl = globalThis.fetch } = {}) {
  clearTimeout(timer); timer = null;
  if (!isOn() || !ready(url)) return false;
  const s = load(); if (!Object.keys(s.days).length) return false;
  try { await fetchImpl(url, { method: 'POST', mode: 'no-cors', keepalive: true, headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(build(s)) }); return true; }
  catch { return false; }                                         // no internet: the numbers stay and go with the next send
}
// not at the same second for a whole class that installs together: 20–80 seconds after the first change
let timer = null;
function later() { if (!timer && typeof window !== 'undefined') timer = setTimeout(() => { timer = null; send(); }, 20e3 + Math.random() * 60e3); }

let started = false;
export function start(isIn = () => false) {
  if (!active() || started) return; started = true;
  fetch('version.json', { cache: 'no-store' }).then(r => r.json()).then(j => { version = j.v || ''; }).catch(() => {});
  opened();
  window.addEventListener('error', e => { if (e.error) count('errors'); });
  window.addEventListener('unhandledrejection', () => count('errors'));
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') { if (isIn()) entered(); } else { if (isIn()) left(); if (timer) send(); }
  });
}
