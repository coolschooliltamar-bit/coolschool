// Personal details never reach Gemini (31.12, the user's request). gemini.js runs EVERY request through hide() just before
// it is sent and every answer through show(), so all callers (chat, warm wording, paths, intros, projects) are covered.
//  - names of the people this device knows (the user, children, teachers, demo people) → [[P1]], [[P2]]…
//  - ID numbers, phone numbers, e-mails, street addresses, a password written in the message, "קוראים לי …" → [[D1]]…
// The table that turns a token back into the real words is kept in memory on the device only.
// NOT covered (cannot be done on text): what is inside a photo / scanned PDF / voice recording, and the name of somebody
// Aluma does not know that was typed freely ("יוסי מהכיתה…").
import { STUDENTS, TEACHERS, PARENTS, ADMINS } from './data.js';
import { LIVE } from './google.js';

const toTok = new Map(), toReal = new Map(); let np = 0, nd = 0;
function token(kind, real) {
  const k = kind + real; if (toTok.has(k)) return toTok.get(k);
  const id = kind === 'P' ? `P${++np}` : `D${++nd}`; toTok.set(k, `[[${id}]]`); toReal.set(id, real); return `[[${id}]]`;
}
const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// first / last names that are also everyday words: alone they stay (else "מה מהירות האור?" breaks); the full name is always hidden
const WORDS = new Set('אור שיר טל אביב שחר ברק זהב גל ים נוי עדן רז חן דור עוז אלון אורן ארז תמר הדס רימון יונה דבורה זאב אריה דוב צבי איל יעל רותם נרקיס ורד לילך סיגל פז ספיר ענבר אגם מעיין שקד שלום נועם טוב יום לב אשר מור עומר ליל שני חיים אביטל כרמל גליל ניצן קשת עמית חבר מלך נחום ברוך שמש ירח כוכב הראל מורה תלמיד הורה חשבון משוב שחף מזכירות יועצת הנהלה רכז רכזת מנהל מנהלת בית ספר ישיבת מחנך מחנכת הרב רב דר׳ מר גב׳ כיתה צוות'.split(' '));
const NOT_A_PERSON = /^(משוב|שחף|חשבון משוב|וואטסאפ|מזכירות|הנהלה|בית הספר)$/;

function names(ctx) {
  const full = new Set(), add = n => String(n || '').split(',').forEach(x => { x = x.trim(); if (x.length >= 2 && x.length <= 60 && !NOT_A_PERSON.test(x)) full.add(x); });
  for (const p of [...STUDENTS, ...TEACHERS, ...PARENTS, ...(ADMINS || [])]) add(p.name);
  if (ctx && ctx.user) add(ctx.user.name);
  if (LIVE.profile && !LIVE.profile.noName) add(LIVE.profile.name);
  for (const t of LIVE.teachers || []) add(t && t.name);
  for (const k of ['announcements', 'events', 'grades', 'assignments', 'courses']) for (const x of LIVE[k] || []) { add(x && x.teacherName); add(x && x.teacher); }
  const all = new Set();
  for (const n of full) {
    const parts = n.split(/\s+/);
    if (parts.length > 1) { all.add(n); all.add([...parts.slice(1), parts[0]].join(' ')); all.add([parts[parts.length - 1], ...parts.slice(0, -1)].join(' ')); }   // Mashov writes "כהן דנה"
    for (const p of parts) if (p.length >= 2 && !WORDS.has(p) && !/["״׳'.]$/.test(p)) all.add(p);
    if (parts.length === 1 && !WORDS.has(n)) all.add(n);
  }
  return [...all].sort((a, b) => b.length - a.length);
}
const L = '\\u0590-\\u05FFA-Za-z';
let cacheKey = '', cacheRe = null;
function nameRe(ctx) {
  const list = [...new Set([...names(ctx), ...toldSet])].sort((a, b) => b.length - a.length), key = list.join('|'); if (key === cacheKey) return cacheRe;
  cacheKey = key;
  // with the Hebrew letters that stick to a name ("לדנה", "ושל דנה", "שדנה")
  cacheRe = list.length ? new RegExp(`(?<![${L}])([ושהבלכמ]{0,2})(${list.map(n => n.split(/\s+/).map(esc).join('\\s+')).join('|')})(?![${L}])`, 'g') : null;
  return cacheRe;
}
const DETAILS = [
  /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g,                                                        // e-mail
  /(?<![\dA-Za-z])(?:\+?972[-\s]?\(?0?\)?|0)(?:[23489]|[57]\d)[-\s]?\d{3}[-\s]?\d{4}(?!\d)/g,   // phone: mobile and landline
  /(?<![\dA-Za-z.])\d{8}-?\d(?!\d)/g, /(?<![\dA-Za-z.])\d{8}(?!\d)/g,                         // ID number (also without its first 0 / with a dash)
  /(?<![\dA-Za-z.])\d{1,3}[-\s]\d{3}[-\s]\d{3}(?!\d)/g,                                        // ID number in groups
];
const AFTER = [                                                                               // the words before stay, the detail is hidden
  /((?:קוראים לי|השם שלי(?: הוא)?|שמי(?: הוא)?|my name is)\s+)([א-תA-Za-z'׳-]{2,}(?:\s+(?!(?:ו|אני|אבל|בן|בת|מ|ב|כי|תלמיד|and|i|but|from)(?![א-תA-Za-z])|ו?אני|ב?כית|ואנ|ואת|מכית|מה|מתי|תלמיד)[א-תA-Za-z'׳-]{2,})?)/gi,
  /((?:ה?סיסמ[אה] שלי|password)(?: (?:היא|הוא|זה|is))?\s*:?\s+)(\S{3,})/gi,
  /((?<![א-ת])ב?(?:רחוב|רח['׳])\s+)([א-ת"״'׳-]+(?:\s+[א-ת"״'׳-]+){0,3}\s+\d{1,3})/g,
];
const TOK = /(\[\[[PD]\d+\]\])/;
const outside = (s, fn) => s.split(TOK).map((x, i) => (i % 2 ? x : fn(x))).join('');       // never inside a token that is already there
// a name / password the user told us once is hidden from then on, also where it stands alone ("היי יוסי" in the chat history)
const toldSet = new Set();
const told = w => { if (!WORDS.has(w)) toldSet.add(w); return token('D', w); };
export function hideText(ctx, s) {
  s = String(s);
  AFTER.forEach((re, i) => { s = outside(s, x => x.replace(re, (m, a, b) => a + (i ? token('D', b) : b.split(/\s+/).map(w => told(w)).join(' ')))); });
  for (const re of DETAILS) s = outside(s, x => x.replace(re, m => token('D', m)));
  const re = nameRe(ctx);
  return re ? outside(s, x => x.replace(re, (m, pre, n) => pre + token(toldSet.has(n) ? 'D' : 'P', n))) : s;
}
// a token the model wrote a little differently ("[P1]") still counts; one that was never given out is dropped
export const showText = s => String(s).replace(/\[{1,2}\s*([PD]\d+)\s*\]{1,2}/g, (m, id) => (toReal.has(id) ? toReal.get(id) : m.startsWith('[[') ? '' : m));

const SKIP = new Set(['data', 'thoughtSignature', 'thought_signature', 'mimeType', 'responseSchema']);   // files, signatures: untouched
function walk(v, fn) {
  if (typeof v === 'string') return fn(v);
  if (Array.isArray(v)) return v.map(x => walk(x, fn));
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, SKIP.has(k) ? x : walk(x, fn)]));
  return v;
}
const NOTE = 'פרטיות: אסימונים כמו [[P1]] הם שמות של אנשים ו-[[D1]] הם פרטים אישיים שהוסתרו ממך. העתיקי אותם בדיוק כמו שהם כשצריך (גם בקריאה לכלי). אל תנחשי מה מסתתר בהם, אל תבקשי שם מלא, תעודת זהות, טלפון, כתובת או סיסמה, ואל תסבירי למשתמש על האסימונים.';
export function hide(ctx, body) {
  const out = walk(body, s => hideText(ctx, s));
  if (TOK.test(JSON.stringify(out))) { const si = out.systemInstruction || { parts: [] }; out.systemInstruction = { ...si, parts: [...(si.parts || []), { text: NOTE }] }; }
  return out;
}
// json: the text is JSON – a quote mark in a name must not break it
export const show = (j, json = false) => ({ ...j, candidates: walk(j.candidates || [], s => (json ? s.replace(/\[{1,2}\s*[PD]\d+\s*\]{1,2}/g, m => JSON.stringify(showText(m)).slice(1, -1)) : showText(s))) });
