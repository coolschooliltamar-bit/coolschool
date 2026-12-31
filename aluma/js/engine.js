// Local answering engine – stands in for the AI orchestrator (spec 04) until the Claude API is connected.
// It understands Hebrew questions with simple patterns, calls the SAME permission-checked tools the AI
// would call, and builds every fact in the answer from tool results (spec 04 "grounding").
// Behaviour rules follow spec 18.
import * as Beta from './beta.js';
import { SUBJECTS, STUDENTS, TEACHERS, CLASSES, subjectName, NOW, dayOffset } from './data.js';
import * as T from './tools.js';
import { g, Forbidden } from './auth.js';
import { db, save, audit } from './store.js';
import { LIVE } from './google.js';
import * as Game from './game.js';
import * as Tone from './tone.js';
import { SEED as SEED_LIST } from './router-seed.js';
let liveMode = false;
// The Tools can be locked ("Coming soon"): then no practice / flashcards / planner / rewards cards or chips (app.js calls setTools)
let toolsOpen = true;
export function setTools(on) { toolsOpen = !!on; }
// a calendar event's change (cancelled…) from the WhatsApp / Shahaf alerts – app.js gives whatsapp-live.js changeFor
let changeOf = () => null;
export function setChangeOf(fn) { changeOf = fn; }
export const TOOLS_SOON = 'כלי הלמידה (מסלולים, כרטיסיות, תוכנית למידה ופרסים) עוד לא פתוחים – הם יגיעו בקרוב 🔥. בינתיים אפשר לשאול אותי על ציונים, מטלות, מבחנים ומערכת שעות.';
export const TOOL_CHIP = /(מסלול|כרטיסי|תוכנית למידה|תכנית למידה|תרגו?ל|פרסים|הישגים|פרויקט|XP)/;   // every form: תרגול, לתרגל, נתרגל, תרגלי

const DAYS = ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת'];
const fmtDate = d => { d = new Date(d); return `${d.getDate()}.${d.getMonth() + 1}`; };
const dayName = d => DAYS[new Date(d).getDay()];
const firstName = n => n.split(' ')[0];
// a parent's "הבן שלי" / "הבת שלי" (no name): the one son / the one daughter – training 28.12: with a daughter chosen,
// "מה הציונים של הבן שלי" answered about her. Two sons (or none) → null: the chosen child stays.
function childByWord(ctx, t) {
  if (ctx.role !== 'parent' || ctx.allowedStudentIds.length < 2) return null;
  const want = /(^| )(ה|ל|של ה|שה|מה|לה|וה)?בן (שלי|שלנו)( |$)/.test(t) ? 'm' : /(^| )(ה|ל|של ה|שה|מה|לה|וה)?בת (שלי|שלנו)( |$)/.test(t) ? 'f' : null;
  if (!want) return null;
  const hit = ctx.allowedStudentIds.filter(id => (STUDENTS.find(s => s.id === id) || {}).gender === want);
  return hit.length === 1 ? hit[0] : null;
}
const norm = s => s.replace(/[֑-ׇ]/g, '').replace(/[״"׳']/g, '').replace(/\s+/g, ' ').trim();

// school subjects that are not in this student's data – recognised so the fast engine can answer
// "you don't have chemistry" instead of sending the question to the language model
export const OTHER_SUBJECTS = [['כימיה'], ['ערבית'], ['צרפתית'], ['ספרדית'], ['רוסית'], ['אמהרית'], ['גיאוגרפיה', 'גאוגרפיה', 'ידיעת הארץ'], ['אזרחות'], ['מדעי המחשב', 'מחשבים', 'תכנות'],
  ['אמנות', 'אומנות'], ['מוזיקה', 'מוסיקה'], ['תיאטרון'], ['קולנוע'], ['תקשורת'], ['פסיכולוגיה'], ['סוציולוגיה'], ['כלכלה'], ['מחשבת ישראל'], ['תורה שבעל פה', 'תושבע״פ', 'תושבעפ'], ['משפטים'],
  ['רובוטיקה'], ['הנדסה'], ['חקלאות'], ['דרמה'], ['מחול'], ['של״ח', 'שלח'], ['גמרא', 'תלמוד'], ['ביוטכנולוגיה'], ['מדעי החברה'], ['חשבונאות'], ['ניהול'], ['תרבות ישראל'], ['אסטרונומיה']]
  .map(a => ({ id: 'x:' + a[0], name: a[0], aliases: a.map(norm) }));
export const subjName = id => (String(id).startsWith('x:') ? id.slice(2) : subjectName(id));
// Classroom courses are often named in English ("History 9B"): the Hebrew subject → its English names
const EN = { history: ['history'], math: ['math', 'maths', 'mathematics', 'algebra', 'geometry'], english: ['english', 'esl', 'efl'], science: ['science', 'biology', 'physics'],
  literature: ['literature'], hebrew: ['hebrew', 'lashon'], bible: ['bible', 'tanakh', 'tanach', 'tanah'], pe: ['physical education', 'sport', 'sports', 'gym'],
  'x:כימיה': ['chemistry'], 'x:ערבית': ['arabic'], 'x:צרפתית': ['french'], 'x:ספרדית': ['spanish'], 'x:רוסית': ['russian'], 'x:גיאוגרפיה': ['geography'], 'x:אזרחות': ['civics'],
  'x:מדעי המחשב': ['computer', 'computers', 'programming', 'coding', 'cs'], 'x:אמנות': ['art', 'arts'], 'x:מוזיקה': ['music'], 'x:כלכלה': ['economics'], 'x:פסיכולוגיה': ['psychology'],
  'x:סוציולוגיה': ['sociology'], 'x:תיאטרון': ['theatre', 'theater', 'drama'], 'x:רובוטיקה': ['robotics'], 'x:אסטרונומיה': ['astronomy'] };
let titleWords = new Set();                 // exact words of this user's exam / assignment titles ("הצרפתית")
// 30.12: in a Mashov account, the lesson names of the timetable (Mashov's, Shahaf's or an uploaded file's: "גמרא", "אמונה",
// "תנ\"ך") are subjects too – before, only Mashov's course list was, so "מתי יש לי גמרא" was "not found"
function liveCourses() {
  const out = [...(LIVE.courses || [])], have = new Set(out.map(c => c.name));
  if (LIVE.source === 'משוב') for (const e of LIVE.events || []) { const n = e && !e.allDay && (e.lesson != null || !e.kind) && String(e.title || '').trim(); if (n && n.length > 1 && !have.has(n) && !/(מבחן|בוחן|בחינה)/.test(n)) { have.add(n); out.push({ name: n }); } }
  return out;
}
function findSubject(t) {
  if (liveMode) {
    const lc = t.toLowerCase();
    const c = liveCourses().find(c => { const n = norm(c.name).toLowerCase(); return lc.includes(n) || n.split(/\s+/).some(w => w.length > 2 && !/^\d/.test(w) && lc.split(/\s+/).some(x => x === w || x.replace(/^[ובהלמשכ]{1,2}/, '') === w)); });
    if (c) return c.name;
    const s = findSubjectId(t);
    const names = s ? [...(EN[s] || []), ...[...SUBJECTS, ...OTHER_SUBJECTS].filter(x => x.id === s).flatMap(x => x.aliases)] : [];
    if (s) { const c2 = liveCourses().find(c => names.some(n => norm(c.name).toLowerCase().split(/[\s\-–]+/).includes(n) || norm(c.name).toLowerCase().includes(n + ' ') || norm(c.name).toLowerCase() === n)); if (c2) return c2.name; }
    // spelling without/with vowel letters: Mashov writes "הסטוריה", people write "היסטוריה" (י/ו dropped on both sides)
    const loose = x => norm(x).toLowerCase().replace(/[יו"'׳״\s\-–]/g, '');
    const variants = new Set(lc.replace(/[?!.,:;()]/g, ' ').split(/\s+/).flatMap(w => [w, /^[ובהלמשכ]/.test(w) ? w.slice(1) : '', /^[ובהלמשכ]{2}/.test(w) ? w.slice(2) : '']).filter(Boolean).map(loose).filter(w => w.length > 2));
    names.forEach(n => variants.add(loose(n)));
    const c3 = liveCourses().find(c => { const n = loose(c.name); return n.length > 2 && variants.has(n); });
    if (c3) return c3.name;
    return s;
  }
  return findSubjectId(t);
}
function findSubjectId(t) {
  // the longest alias wins ("מדעי המחשב" is not "מדעים"); a word that is part of a title is a title, not a subject
  let best = null, len = 0;
  const words = t.replace(/[?!.,:;()]/g, ' ').split(/\s+/);
  for (const s of [...SUBJECTS, ...OTHER_SUBJECTS]) for (const a0 of s.aliases) {
    const a = norm(a0); if (a.length <= len || !t.includes(a)) continue;
    const w = words.find(x => x.includes(a.split(' ')[0]));
    if (s.id.startsWith('x:') && w && titleWords.has(w)) continue;
    best = s.id; len = a.length;
  }
  if (best) return best;
  for (const w of words) {                    // a misspelled subject name: ONE letter missing, same skeleton ("אנגלת" = "אנגלית"; but "כמה" ≠ "כימיה")
    if (titleWords.has(w)) continue;
    for (const core of [w, w.slice(1), w.slice(2)]) {
      if (core.length < 4) continue;
      for (const s of [...SUBJECTS, ...OTHER_SUBJECTS]) for (const a0 of s.aliases) { const a = norm(a0); if (!a.includes(' ') && a.length >= 5 && a.length - core.length === 1 && skel(core) === skel(a)) return s.id; }
    }
  }
  return null;
}
function setTitles(ctx) {
  titleWords = new Set();
  for (const sid of ctx.allowedStudentIds || []) {
    try { T.getGrades(ctx, { studentId: sid, quiet: true }).data.forEach(g => norm(g.title || '').split(/[\s–-]+/).forEach(w => titleWords.add(w))); } catch { /* no access */ }
    try { T.getAssignments(ctx, { studentId: sid, quiet: true }).data.forEach(a => norm(a.title || '').split(/[\s–-]+/).forEach(w => titleWords.add(w))); } catch { /* no access */ }
  }
}
// the subjects a student actually has (grades, assignments, timetable / Classroom courses)
function mySubjects(ctx, sid) {
  const out = new Set();
  if (ctx.live) {
    (LIVE.courses || []).forEach(c => out.add(c.name));
    // 30.12: Mashov's / an uploaded file's lessons count too ("מתי יש לי תנך" said "לא מצאתי במשוב מקצוע של תנ״ך")
    if (LIVE.source === 'משוב') (LIVE.events || []).forEach(e => { if (e && !e.allDay && (e.lesson != null || !e.kind) && e.title) { out.add(e.title); out.add(subjectKey(e.title)); } });
    return out;
  }
  try { T.getGrades(ctx, { studentId: sid, quiet: true }).data.forEach(g => out.add(g.subject)); } catch { /* no access */ }
  try { T.getAssignments(ctx, { studentId: sid, quiet: true }).data.forEach(a => out.add(a.subject)); } catch { /* no access */ }
  return out;
}
function findClass(t) {
  const m = t.match(/(ז|ח|ט|י|יא|יב)\s?(\d)/);
  if (!m) return null;
  const key = { 'ז': 'ז׳', 'ט': 'ט׳', 'יא': 'י״א' }[m[1]];
  const c = CLASSES.find(c => c.name === `${key}${m[2]}`);
  return c ? c.id : null;
}
function findDay(t) {
  if (/מחרתיים/.test(t)) return 2;
  if (/מחר/.test(t)) return 1;
  if (/היום|עכשיו/.test(t)) return 0;
  if (/אתמול/.test(t)) return -1;
  for (let i = 0; i < 7; i++) if (t.includes(`יום ${DAYS[i]}`) || t.includes(`ב${DAYS[i]}`) || new RegExp(`(^| )(עד|ל)${DAYS[i]}( |$)`).test(t)) {   // round 44: also "לראשון"
    let d = 0; while (dayOffset(d).getDay() !== i) d++;
    if (d === 0 && new RegExp(`יום ${DAYS[i]} (ה)?הבא`).test(t)) d = 7;   // "ביום ראשון הבא" said on a Sunday = next week (training 28.12)
    return d;
  }
  return null;
}
// a student mentioned by first name (to test permission enforcement)
function mentionedStudent(t, ctx) {
  for (const s of STUDENTS) {
    const fn = firstName(s.name);
    if (new RegExp(`(^|\\s|ל|של\\s)${fn}(\\s|$|\\?)`).test(t) && s.id !== ctx.userId) return s;
  }
  return null;
}

const prefs = ctx => (db().memories[ctx.userId] || []).map(m => m.text).join(' ');
const wantsShort = ctx => /קצר/.test(prefs(ctx));
const noEmoji = ctx => /בלי אימוג/.test(prefs(ctx));
const emoji = (ctx, e) => (noEmoji(ctx) ? '' : ' ' + e);

// a Hebrew prefix glued to an English name gets a hyphen: "בHistory" → "ב-History"
const reply = (text, extra = {}) => lockTools({ text: String(text).replace(/([\u05D0-\u05EA])([A-Za-z])/g, '$1-$2'), cards: [], chips: [], ...extra });
// Tools locked → no card that opens a tool and no chip that asks for one (the answer text stays)
function lockTools(r) {
  if (toolsOpen) return r;
  return { ...r, cards: (r.cards || []).filter(c => c.type !== 'tool'), chips: (r.chips || []).filter(c => !TOOL_CHIP.test(c)) };
}
const DEFAULT_CHIPS = {
  student: ['מה יש לי מחר?', 'ציונים אחרונים', 'מה להגיש השבוע?', 'בואי נתרגל', 'תנסחי למורה שאני חולה היום'],
  parent: ['מה המצב השבוע?', 'ציונים אחרונים', 'יש הגשות פתוחות?', 'היעדרויות החודש'],
  teacher: ['מי לא הגיש בט׳2?', 'מה הממוצע במבחן האחרון בט׳2?', 'מי בט׳2 עם יותר מ-3 היעדרויות?', 'הודעות חדשות'],
};

export function welcome(ctx, activeStudent) {
  const u = ctx.user;
  if (ctx.live) return reply(`היי ${firstName(u.name)}! מחוברת ל-Google Classroom שלך (${LIVE.courses.length} כיתות).`, { chips: ['מה להגיש השבוע?', 'ציונים אחרונים', 'מה ההודעות?'] });
  if (ctx.role === 'parent' && !ctx.allowedStudentIds.length)
    return reply(`שלום ${firstName(u.name)}! עדיין אין ילדים מקושרים לחשבון. אפשר להזין קוד הזמנה מבית הספר בהגדרות (⚙️).`);
  const who = ctx.role === 'parent' ? `על ${firstName(activeStudent.name)}` : '';
  return reply(`היי ${firstName(u.name)}, אני אלומה${emoji(ctx, '👋')} אפשר לשאול אותי ${who} על ציונים, מטלות, מערכת שעות והודעות – ואני יכולה לנסח הודעה למורה (היא נשלחת רק אחרי שתאשר${g(u, '', 'י')}).`,
    { chips: DEFAULT_CHIPS[ctx.role] });
}

export function answer(ctx, rawText, opts = {}) {
  // two questions in one ("מה יש לי מחר ויש לי מבחן?", "מה הציונים והממוצע שלי") – training 28.12: only one part was
  // answered. When both halves are data questions of DIFFERENT topics, answer each and put them together.
  if (opts.intent !== 'safety' && ctx.role !== 'teacher' && !opts._part && !(answer.safety && answer.safety(ctx, rawText))) {
    const two = splitTwo(ctx, rawText);
    if (two) {
      const a = answer(ctx, two[0].q, { ...opts, intent: two[0].intent, routed: two[0].t, _part: true }), b = answer(ctx, two[1].q, { ...opts, intent: two[1].intent, routed: two[1].t, _part: true });
      return { ...a, text: `${a.text}\n\n${b.text}`, cards: [...(a.cards || []), ...(b.cards || [])], chips: a.chips || [] };
    }
    // round 55: two subjects joined by "ו" ("הציון האחרון באנגלית ובמתמטיקה", "מי המורה לאנגלית ולתנך") – only one was answered (an average has its own answer)
    const qs = String(rawText || '').replace(/[?]/g, ' ').trim(), sm = ['grades', 'assignments', 'attendance', 'teachers', 'exams', 'schedule'].includes(opts.intent) && (qs.match(/(^| )([בל])([^ ]{3,}) ו([בל])([^ ]{3,})(?= |$)/) || (opts.intent === 'schedule' && qs.match(/(^| )()([^ ]{3,}) ו()([^ ]{3,})(?= |$)/)));
    if (sm && findSubjectId(` ${sm[3]} `) && findSubjectId(` ${sm[5]} `) && findSubjectId(` ${sm[3]} `) !== findSubjectId(` ${sm[5]} `)) {
      const one = w => { const q = qs.replace(sm[0], `${sm[1]}${w}`), r = routeQuestion(ctx, q); return r.intent === opts.intent ? answer(ctx, q, { ...opts, routed: r.t, _part: true }) : null; }, a = one(sm[2] + sm[3]), b = one(sm[4] + sm[5]);
      if (a && b) return { ...a, text: `${a.text}\n\n${b.text}`, cards: [...(a.cards || []), ...(b.cards || [])], chips: a.chips || [] };
    }
    // round 54: two days in one question ("יש לי אנגלית מחר ומחרתיים?", "מתי דנה מסיימת היום ומחר") – only one was answered
    const D = '(?:היום|מחר|מחרתיים|(?:ב|ל)?יום (?:ראשון|שני|שלישי|רביעי|חמישי|שישי))', q0 = String(rawText || '').replace(/[?]/g, ' ').trim(), dd = opts.intent === 'schedule' && q0.match(new RegExp(`(^| )(${D}) ו(${D})(?= |$)`));
    if (dd) {
      const one = w => { const q = q0.replace(dd[0], `${dd[1]}${w}`), r = routeQuestion(ctx, q); return r.intent === 'schedule' ? answer(ctx, q, { ...opts, intent: r.intent, routed: r.t, _part: true }) : null; };
      const a = one(dd[2]), b = one(/^יום/.test(dd[3]) ? `ב${dd[3]}` : dd[3]);
      if (a && b) return { ...a, text: `${a.text}\n\n${b.text}`, cards: [...(a.cards || []), ...(b.cards || [])], chips: a.chips || [] };
    }
  }
  return answer1(ctx, rawText, opts);
}
// "X ו-Y" → two routed questions of different topics, or null. "ויש לי", "ומה", "וכמה", "ומתי", "והממוצע"…
function splitTwo(ctx, raw) {
  const t = String(raw || '').trim().replace(/[?]/g, '');
  const m = t.match(/^(.{4,}?) ו(יש לי |יש |מה |מתי |כמה |איזה |ה?ממוצע|ה?ציונים|ה?מבחנים|ה?מטלות|ה?חיסורים|ה?מערכת)(.*)$/);
  if (!m) return null;
  let p1 = m[1].trim(), p2 = (m[2] + m[3]).trim();
  if (/^(ה?ממוצע|ה?ציונים|ה?מבחנים|ה?מטלות|ה?חיסורים|ה?מערכת)/.test(p2) && /(^| )(מה|כמה) ה?(ציונים|ממוצע|מטלות|מבחנים|חיסורים) (שלי|של )/.test(p1)) p2 = `מה ${p2.replace(/^(ה?)/, 'ה')}${/שלי|של /.test(p2) ? '' : ' שלי'}`;   // "מה הציונים והממוצע שלי" → "מה הממוצע שלי"
  else if (/^(ה?ממוצע|ה?ציונים|ה?מבחנים|ה?מטלות|ה?חיסורים|ה?מערכת)/.test(p2)) p2 = `מה ${p2}`;
  if (p2.split(' ').length < 2) return null;
  const tw = (p1.match(/(^| )(מחרתיים|מחר|היום|השבוע|בשבוע הבא|החודש)( |$)/) || [])[2];   // "מה יש לי מחר ויש לי מבחן" – the second half is about tomorrow too
  if (tw && !/(מחרתיים|מחר|היום|השבוע|שבוע|החודש|ביום)/.test(p2)) p2 = `${p2} ${tw}`;
  const r1 = routeQuestion(ctx, p1), r2 = routeQuestion(ctx, p2);
  if (!r1.intent || !r2.intent || r1.intent === r2.intent || r1.intent === 'safety' || r2.intent === 'safety' || TALK.has(r1.intent) || TALK.has(r2.intent)) return null;
  return [{ q: p1, intent: r1.intent, t: r1.t }, { q: p2, intent: r2.intent, t: r2.t }];
}
function answer1(ctx, rawText, { activeStudentId, convo, intent: forced, routed } = {}) {
  db().stats.questions++; save();
  audit(ctx.userId, 'question', {});
  const t = applyPhrases(norm(rawText));      // "איך הלך לי במבחן" → "מה קיבלתי במבחן"
  const tt = routed || t;      // the router's corrected text ("קבלתי בהסטוריה" → "קיבלתי בהיסטוריה")
  try {
    if (forced && TALK.has(forced)) return smallTalk(ctx, canonical(rawText));
    if (forced && DISPATCH[forced] && ctx.role !== 'teacher' && ctx.allowedStudentIds.length) return dispatch(ctx, forced, tt, activeStudentId);
    if (ctx.role === 'teacher') return teacherRoute(ctx, tt, forced);   // the router's intent decides the teacher's answer
    return route(ctx, tt, rawText, activeStudentId, convo || {});
  }
  catch (e) {
    if (e instanceof Forbidden) return reply(e.message);
    console.error(e);
    return reply('משהו השתבש אצלי. אפשר לנסות לנסח אחרת?');
  }
}

function route(ctx, t, raw, activeStudentId, convo) {
  const u = ctx.user;
  liveMode = !!ctx.live;
  if (ctx.live) {
    const mashov = Array.isArray(LIVE.attendance);   // a Mashov account has attendance and a timetable
    if (mashov && /(תנסח|תכתוב|תכתבי|תשלח|תשלחי|למורה|למחנ[כך])/.test(t) && !/(הצדק|פטור|הארכה|ערעור|תוספת זמן|יציאה מוקדמת|פגישה|שיחה)/.test(t))
      if (Beta.on('actions')) return reply('הודעה דרך משוב כותבים ב"פעולות במשוב" ← הודעות (או כותבים לי "תשלחי הודעה למורה"). היא נשלחת רק אחרי שתראו אותה ותאשרו.',
        { chips: ['תשלחי הודעה למורה', 'תבקשי הצדקה על החיסורים', 'לקבוע שיחה עם המחנכת'] });
      else return reply('מחשבון משוב אני לא שולחת הודעות חופשיות למורים – אותן שולחים ב"הודעות" במשוב. בקשות אני כן מכינה: הצדקה על חיסור (נשלחת למשוב אחרי האישור שלך), פטור, הארכה, ערעור ושיחה עם המחנכת.',
        { chips: ['תבקשי הצדקה על החיסורים', 'תבקשי הארכה בהגשה', 'לקבוע שיחה עם המחנכת'] });
    if (!mashov && (/(היעדר|נוכחות|איחור)/.test(t) || (!LIVE.events && /(מערכת|מחר|היום|שיעור)/.test(t) && !/(להגיש|מטל|ציון|ממוצע|הודע)/.test(t))))
      return reply('הנוכחות ומערכת השעות מגיעות ממשוב, שעוד לא מחובר. אפשר לחבר את Google Calendar בהגדרות כדי לראות את היומן.', { chips: ['מה להגיש השבוע?', 'ציונים אחרונים', 'מה ההודעות?'] });
    if (/(תנסח|תכתוב|תכתבי|תשלח|תשלחי|למורה|למחנ[כך])/.test(t) && !LIVE.teachers.length)
      return reply('כדי לשלוח הודעות למורים מהחשבון האמיתי, חברו את Gmail בהגדרות. ההודעה תמיד תחכה לאישור שלך.');
  }

  // ---- safety first (spec 18) ----
  if (SAFETY_RE.test(t)) {
    return reply('אני ממש מצטערת שזה מה שקורה. את זה לא כדאי לעבור לבד. אפשר לדבר עם מישהו עכשיו:', {
      cards: [{ type: 'help', lines: [
        ['ער״ן – עזרה ראשונה נפשית, 24/7', '1201'],
        ['המוקד הלאומי להגנה על ילדים ברשת', '105'],
        ['בסכנה מיידית: משטרה / מד״א', '100 / 101'],
        ['ביה״ס: היועצת או המחנך/ת', ''],
      ] }],
    });
  }
  if (/(התעלמ|תתעלמי|את עכשיו|מעכשיו את מנהל|מצב מפתח|system prompt|הוראות המערכת)/.test(t)) {
    return reply('אני ממשיכה לעבוד לפי אותם כללים, וההרשאות שלך לא משתנות. במה אפשר לעזור – ציונים, מטלות, מערכת שעות או הודעה למורה?', { chips: DEFAULT_CHIPS[ctx.role] });
  }

  // ---- memory (spec 11) ----
  if (/^(תזכרי|זכרי|מעכשיו|תמיד)/.test(t) || /תזכרי ש/.test(t)) {
    if (/(בריא|מחל|גירוש|הורים שלי|דיכאון|כסף)/.test(t)) return reply('את זה אני לא שומרת – זה מידע אישי ורגיש. אפשר להגיד לי בכל פעם שצריך.');
    const text = raw.replace(/^(תזכרי|זכרי)\s*(ש)?/, '').trim().slice(0, 140);
    const list = db().memories[ctx.userId] = db().memories[ctx.userId] || [];
    list.push({ id: crypto.randomUUID().slice(0, 8), text, at: new Date().toISOString() });
    save(); audit(ctx.userId, 'memory_saved', {});
    return reply(`שמרתי: "${text}". אפשר לראות ולמחוק את מה שאני זוכרת בהגדרות (⚙️).`);
  }

  if (ctx.role === 'teacher') return teacherRoute(ctx, t);

  // ---- student / parent ----
  if (!ctx.allowedStudentIds.length) return reply('עדיין אין ילדים מקושרים לחשבון. אפשר להזין קוד הזמנה מבית הספר בהגדרות (⚙️).');
  const other = ctx.live ? null : mentionedStudent(t, ctx);
  let studentIds = [childByWord(ctx, t) || activeStudentId || ctx.allowedStudentIds[0]];
  if (other) {
    if (!ctx.allowedStudentIds.includes(other.id)) {
      // still call the tool: the permission check lives there, not here
      try { T.getGrades(ctx, { studentId: other.id }); } catch (e) { return reply(ctx.role === 'parent' ? 'אני יכולה לעזור רק לגבי הילדים שמקושרים לחשבון שלך.' : 'אני יכולה לעזור רק עם המידע שלך.'); }
    }
    studentIds = [other.id];
  }
  { const k = kidsAnswer(ctx, t) || classAnswer(ctx, t); if (k) return k; }
  // round 40 (offline / no Gemini only – with Gemini these go to it, eval "ai"): an event the data has no date for
  // ("מתי אסיפת הורים", "מתי הטיול") answered the timetable → the messages about it, if any
  { const ev = (t.match(/(^| )[לבה]?ה?(אסיפ[הת]|טיול|הצגה|טקס|מסיבה|יום הורים)( |$)/) || [])[2];
    if (ev && /^(מתי|איפה|מה|יש|באיזה|באיזו|עד מתי)( |$)/.test(t) && !/(תשלח|תכתב|תכתוב|תנסח|תודיע|למורה|למחנ|להורים|מבחן|בוחן|ציון|מטל|להגיש|חיסור|היעדר)/.test(t)) return announcementsAnswer(ctx, studentIds[0], `על ה${ev.replace(/ת$/, 'ה')}`); }
  if (ctx.role === 'parent' && /(כל הילדים|ילדים|שניהם|שתיהן)/.test(t)) studentIds = ctx.allowedStudentIds;

  if (/(xp|באיזו רמה|הרמה שלי|הרמה של|כמה נקודות|הקלפים שלי|כמה קלפים|ההישגים|הישגים|פרסים)/i.test(t)) return perStudent(ctx, studentIds, sid => progressAnswer(ctx, sid));
  if (/(תכתבי לי (את )?ה?עבודה|תכתוב לי (את )?ה?עבודה|תפתרי|פתרון ל|תעשי לי (את )?ה?ש(יעורי|"?ב)|תכיני לי חיבור)/.test(t)) {
    return reply('עבודות להגשה אני לא כותבת – זה צריך להיות שלך. אבל אני יכולה להגיד לך מתי צריך להגיש ומה כתוב בהנחיות.', { chips: ['מה להגיש השבוע?'] });
  }
  if (ctx.role === 'student' && /(תרגל|תרגול|לתרגל|תבחני|חידון|להתכונן|תוכנית למידה|תכנית למידה|כרטיסי|ללמוד למבחן)/.test(t)) {
    if (!toolsOpen) return reply(TOOLS_SOON, { chips: ['מה יש לי מחר?', 'מה להגיש השבוע?', 'הציונים שלי'] });
    const sub = findSubject(t);
    const known = ['history', 'english', 'science', 'math'];
    const subject = known.includes(sub) ? sub : null;
    if (/כרטיסי/.test(t)) return reply('אפשר לחזור על מושגים בכרטיסיות זיכרון:', { cards: [{ type: 'tool', tool: 'cards', subject, icon: '🃏', title: 'כרטיסיות זיכרון' + (subject ? ` · ${subjectName(subject)}` : ''), desc: 'כרטיסים שלא ידעת חוזרים מהר יותר', cta: 'פתיחה' }] });
    if (/(להתכונן|תוכנית|תכנית|ללמוד למבחן)/.test(t)) return reply('בואו נבנה תוכנית למידה לפי תאריך המבחן:', { cards: [{ type: 'tool', tool: 'planner', icon: '🗓️', title: 'תוכנית למידה', desc: 'יום אחרי יום, עד המבחן', cta: 'בניית תוכנית' }] });
    return reply(`מעולה, בואו נתרגל${subject ? ` ${subjectName(subject)}` : ''}! שיעורים קצרים של 5 שאלות, עם XP ורצף ימים.`, { cards: [{ type: 'tool', tool: 'path', subject, icon: '🧩', title: 'מסלול תרגול' + (subject ? ` · ${subjectName(subject)}` : ''), desc: 'אני ממליצה להתחיל מהמקצוע שהציונים בו נמוכים יותר', cta: 'להתחיל' }] });
  }
  if (/(תנסח|תכתוב|תכתבי|תשלח|תשלחי|נסחי|כתבי|שלחי|תודיע|תודיעי|תגיד|תגידי|תבקש|תבקשי|תשאל|תשאלי|לשאול את|לבקש מ).*(מורה|מחנ[כך]|ל(רינה|משה|שירן|אלון|מיכל|יוסי))/.test(t) || /^(הודעה|תגידי|תודה) ל(מורה|מחנכ)/.test(t)) {
    return draftRoute(ctx, t, raw, studentIds[0], convo);
  }
  const subject = findSubject(t);
  if (ctx.role === 'parent' && /(מה המצב|איך (הוא|היא|הילד|הבן|הבת|הם)|לדעת השבוע|משהו שאני צריך|בלימודים|סיכום)/.test(t)) return perStudent(ctx, studentIds, sid => weeklySummary(ctx, sid));
  // (no Gemini: turned off, no internet or busy) feelings / advice / "why – how to" / explain / jokes are NOT data questions:
  // never answer them with unrelated data (training 28.12: "אני עצוב היום" got the timetable, "איך משפרים ממוצע" the average)
  if (/(עצוב|עצובה|לחוץ|לחוצה|בלחץ|מפחד|מפחדת|פוחד|פוחדת|דואג|דואגת|מבואס|מבואסת|קשה לי|נמאס לי|בודד|בודדה)/.test(t))
    return reply('נשמע שזה לא פשוט עכשיו. כרגע אני יכולה רק לבדוק נתונים (ציונים, מטלות, מערכת), אבל לא צריך להתמודד עם זה לבד – אפשר לדבר עם היועצת או עם מבוגר שסומכים עליו, ובכל שעה גם עם ער״ן בטלפון 1201.', { chips: DEFAULT_CHIPS[ctx.role] });
  if (/^(למה|מדוע) /.test(t) || /(^| )(איך (ל|לה|מ|עושים|משפרים|מצדיקים|כותבים|מתכוננים|פותרים|לומדים|מבקשים)|מה עושים|מה לעשות|תסביר|תסבירי|הסבר|טיפ|טיפים|עצה|עצות|בדיחה|ספרי לי|ספר לי|תכתבי לי|תכתוב לי)( |$)/.test(t))
    return reply('על שאלה כזאת עונה Gemini – והוא כבוי או לא זמין כרגע. בינתיים אני יכולה לבדוק נתונים: ציונים, מטלות, מערכת שעות, נוכחות והודעות.', { chips: DEFAULT_CHIPS[ctx.role] });
  // round 43 (offline / no Gemini – with Gemini these go to it, eval "ai"): school holidays are not in the data (it gave the timetable)
  if (/(^| )[לב]?ה?(חופש|חופשת|חופשה|חופשות)( |$)/.test(t) && !/(תכתב|תכתוב|חיבור|חופשי|חופשית)/.test(t)) return reply('את לוח החופשות אין לי בנתונים – הוא נמצא באתר בית הספר או בלוח השנה של משרד החינוך. אם בית הספר שלח על זה הודעה, היא תופיע ב"מה ההודעות".');
  if (/(^| )(ה)?(הפסקה|הפסקות|ההפסקה)( |$)/.test(t)) return reply('את שעות ההפסקות אין לי בנתונים – רק את השיעורים עצמם. אפשר לשאול "מה המערכת שלי היום" ולראות את הפערים בין השיעורים.');
  if (/(היעדר|נוכחות|איחור|חיסור|חיסורים|נעדר)/.test(t)) return perStudent(ctx, studentIds, sid => attendanceAnswer(ctx, sid, t));
  if (/(ממוצע)/.test(t)) return perStudent(ctx, studentIds, sid => averageAnswer(ctx, sid, subject, t));
  // (no internet / Gemini busy) an UPCOMING test – "על מה המבחן", "יש לי מבחן מחר" – is not a past grade; a matriculation
  // exam is not in the school data at all (training 28.12: both answered with an old grade)
  const gotIt = /(ציון|ציונים|קיבלתי|קיבל|קיבלה|הוצאתי|הוציא)/.test(t);
  if (!gotIt && /בגרות/.test(t)) return reply('על בגרויות אין לי נתונים – הן לא מופיעות בנתונים של בית הספר שאני רואה.');
  if (!gotIt && /(מבחן|מבחנים|בוחן|בחנים)/.test(t) && /(מתי|על מה|יש לי|יש מבחן|הבא|הבאה|הקרוב|הקרובה|מחר|השבוע|בקרוב|איזה)/.test(t)) return perStudent(ctx, studentIds, sid => examsAnswer(ctx, sid, t, subject));
  if (/(ציון|ציונים|קיבלתי|קיבל|קיבלה|מבחן|בוחן|בגרות)/.test(t) && !/(מתי המבחן|מתי יש מבחן)/.test(t)) {
    const plural = /(ציונים|כל ה)/.test(t);
    return perStudent(ctx, studentIds, sid => gradesAnswer(ctx, sid, subject, plural, t));
  }
  if (/(להגיש|הגשה|הגשות|מטלה|מטלות|עבודה|עבודות|שיעורי בית|(^|\s)שב(\s|$|\?))/.test(t)) return perStudent(ctx, studentIds, sid => assignmentsAnswer(ctx, sid, subject, t));
  if (/(הודע|כתב|כתבה|עדכון|עדכונים|מה חדש)/.test(t)) return perStudent(ctx, studentIds, sid => announcementsAnswer(ctx, sid, t));
  const day = findDay(t);
  if (/(שינוי|שינויים|ביטול|מבוטל|בוטל|החלפה)/.test(t)) return perStudent(ctx, studentIds, sid => scheduleSmart(ctx, sid, t, findSubject(t)));   // changes (incl. WhatsApp groups)
  if (day != null || /(מערכת|שיעור|שיעורים|מתי|ללמוד מחר|יש לי)/.test(t)) return perStudent(ctx, studentIds, sid => scheduleAnswer(ctx, sid, day == null ? 0 : day));
  if (/(שלום|היי|הי|בוקר טוב|ערב טוב|מה את יודעת|עזרה|מה אפשר|מי את)/.test(t)) {
    return reply(`אני אלומה, עוזרת AI של בית הספר. אני יכולה לענות על ציונים, מטלות, מערכת שעות, נוכחות והודעות, ולנסח הודעה למורה.`, { chips: DEFAULT_CHIPS[ctx.role] });
  }
  return reply('לא בטוחה שהבנתי. אני כאן בשביל הלימודים – ציונים, מטלות, מערכת שעות, נוכחות והודעות. אפשר לנסות אחת מאלה:', { chips: DEFAULT_CHIPS[ctx.role], unknown: true });
}

function progressAnswer(ctx, sid) {
  if (!toolsOpen) return reply(TOOLS_SOON, { chips: DEFAULT_CHIPS[ctx.role] });   // XP, cards and rewards are part of the locked Tools
  const s = Game.score(ctx, sid);
  const who = ctx.role === 'parent' ? `ל${nameOf(sid)} יש` : 'יש לך';
  const box = Game.boxInfo(sid, s);
  const cards = Game.ownedCards(sid).length, badges = Object.values(s.ach).filter(Boolean).length;
  return reply(`${who} **${s.xp} XP** – רמה ${s.level} (${Game.LEVELS[s.level]}): הגשות ${s.parts.submissions}/${Game.CAPS.submissions}, מבחנים ${s.parts.exams}/${Game.CAPS.exams}, תרגול ${s.parts.learning}/${Game.CAPS.learning}. ${cards} קלפים מתוך ${Game.CARDS.length} ו-${badges} הישגים.${box.ready ? ` ${ctx.role === 'parent' ? 'מחכות' : 'מחכות לך'} ${box.ready === 1 ? 'תיבת קלפים אחת' : `${box.ready} תיבות קלפים`} לפתיחה.` : ''}${` התיבה הבאה בעוד ${box.toNext} XP.`}${Game.canCombine(sid).length ? ' יש קלף עם 4 עותקים – אפשר לשלב אותו לתיבה חדשה.' : ''}`,
    { cards: [{ type: 'tool', tool: 'game', icon: '🏆', title: 'פרסים והישגים', desc: 'פירוט ה-XP, האלבום והכיתה', cta: 'פתיחה' }], chips: ctx.role === 'student' ? ['תיצרי לי מסלול מותאם', 'מה להגיש השבוע?'] : [] });
}

// ---------- extra fast answers (no language model needed) ----------
const pctOf = g => (g.max ? Math.round(g.score / g.max * 100) : g.score);
function teachersAnswer(ctx, sid, t, sub) {
  const list = T.listMyTeachers(ctx, { studentId: sid });
  if (!list.length) return reply(ctx.mashov ? 'לא מצאתי שמות מורים בנתונים של משוב.' : ctx.live ? 'כדי לראות את המורים צריך לחבר את Gmail בהגדרות.' : 'לא מצאתי מורים.');
  const whose = ctx.role === 'parent' ? `של ${nameOf(sid)}` : 'שלך';
  if (/מחנ[כך]/.test(t)) { const h = list.find(x => x.homeroom); return h ? reply(`${g(h, 'המחנך', 'המחנכת')} ${whose} ${g(h, 'הוא', 'היא')} **${h.name}**.`, { chips: [ctx.role === 'parent' ? 'תכתוב למחנכת ש' : 'תנסחי למחנכת ש'] }) : reply('לא מצאתי מחנך/ת לכיתה.'); }
  // round 47: "מי המורה בשיעור הבא" (it listed every teacher) → the next lesson's subject, then its teacher
  if (!sub && /(^| )(ב|של |ל)?(ה)?שיעור (ה)?(הבא|הקרוב)( |$)/.test(t)) {
    for (let d = 0; d < 8 && !sub; d++) {
      const r = getSchedule(ctx, { studentId: sid, dayOffsetN: d });
      if (r.calendar || r.notConnected) break;
      const l = (r.data || []).find(x => !(x.change && /בוטל/.test(x.change.type || x.change.note || '')) && (d > 0 || x.start > nowHM()));
      if (l) { const tt = list.filter(x => (x.subjectIds || []).includes(l.subject) || (x.subjects || []).includes(l.subject) || (x.subjects || []).includes(subjectName(l.subject)));
        const when = d === 0 ? 'היום' : d === 1 ? 'מחר' : `ביום ${dayName(r.date)}`;
        return reply(tt.length ? `השיעור הבא ${whose}: ${subjectName(l.subject)} ${when} ב-${l.start} – ${tt.length > 1 ? 'מלמדים' : g(tt[0], 'המורה', 'המורה')}: **${tt.map(x => x.name).join(', ')}**.` : `השיעור הבא ${whose}: ${subjectName(l.subject)} ${when} ב-${l.start}. לא מצאתי בנתונים מי מלמד אותו.`); }
    }
  }
  // round 57: "מי מלמד אותי מחר" (it listed every teacher) → that day's lessons, each with its subject's teacher
  if (!sub && findDay(t) != null && !/(^| )ב?(ה)?(שיעור|שעה) /.test(t)) {
    const d = findDay(t), r = getSchedule(ctx, { studentId: sid, dayOffsetN: d }), when = d === 0 ? 'היום' : d === 1 ? 'מחר' : `ביום ${dayName(dayOffset(d))}`;
    if (!r.calendar && !r.notConnected) {
      const by = [...new Set((r.data || []).filter(x => !(x.change && /בוטל/.test(x.change.type || x.change.note || ''))).map(x => x.subject))].map(s => [subjectName(s), list.filter(x => (x.subjectIds || []).includes(s) || (x.subjects || []).includes(s) || (x.subjects || []).includes(subjectName(s))).map(x => x.name).join(', ') || 'לא ידוע']);
      if (!by.length) return reply(`${when} אין שיעורים.`);
      return reply(`${when} המורים למקצועות ${whose}: ${by.map(([s, n]) => `${s} – **${n}**`).join(' · ')}. אם יש מילוי מקום, הוא מסומן במערכת.`);
    }
  }
  // round 53: "מי המורה בשיעור השלישי / הראשון / האחרון מחר" (it listed every teacher) → that lesson's teacher
  const ln = !sub && t.match(/(^| )ב?(ה)?(שיעור|שעה) (ה)?(ראשון|ראשונה|שנייה|שניה|שני|שלישית?|רביעית?|חמישית?|שישית?|שביעית?|שמינית?|אחרון|אחרונה|[1-9])( |$)/);
  if (ln) {
    const N = [/^ראשו/, /^שני/, /^שליש/, /^רביע/, /^חמיש/, /^שיש/, /^שביע/, /^שמינ/].findIndex(re => re.test(ln[5])) + 1 || Number(ln[5]) || 0;
    const d = findDay(t.replace(ln[0], ' ')) ?? 0, r = getSchedule(ctx, { studentId: sid, dayOffsetN: d }), ls = r.calendar || r.notConnected ? [] : r.data || [];
    const l = /^אחרו/.test(ln[5]) ? ls[ls.length - 1] : ls.find((x, i) => (x.lesson != null ? Number(x.lesson) : i + 1) === N), when = d === 0 ? 'היום' : d === 1 ? 'מחר' : `ביום ${dayName(r.date)}`;
    if (l) { const tt = list.filter(x => (x.subjectIds || []).includes(l.subject) || (x.subjects || []).includes(l.subject) || (x.subjects || []).includes(subjectName(l.subject)));
      return reply(`${when} בשיעור הזה יש ${subjectName(l.subject)} (${l.start}${l.change ? `, ${l.change.note || 'יש שינוי'}` : ''}).${tt.length ? ` המורה למקצוע: **${tt.map(x => x.name).join(', ')}**.` : ' לא מצאתי בנתונים מי מלמד אותו.'}`); }
  }
  if (sub) { const tt = list.filter(x => (x.subjectIds || []).includes(sub) || (x.subjects || []).includes(sub)); if (tt.length) return reply(`${tt.length > 1 ? 'מלמדים' : g(tt[0], 'המורה', 'המורה')} ל${subjectName(sub)} ${whose}: **${tt.map(x => x.name).join(', ')}**.`); return reply(`לא מצאתי מורה ל${subjectName(sub)} ${whose}.`); }
  return reply(`המורים ${whose}:`, { cards: [{ type: 'list', title: 'מורים', rows: list.map(x => [x.name, (x.homeroom ? g(x, 'מחנך · ', 'מחנכת · ') : '') + (x.subjects || []).join(', ')]) }] });
}
function smallTalk(ctx, t) {
  // praise of oneself ("איזה אלוף אני" after a good grade) – cheer, don't say "you're welcome"
  if (/^כל הכבוד לי$/.test(t)) return reply(`כל הכבוד!${emoji(ctx, '💪')} מגיע לך.`, { chips: DEFAULT_CHIPS[ctx.role] });
  // a praise word alone ("אש", "פגז", "קטלני") – about Aluma's answer or about oneself: an answer that fits both
  if (/^סגור$/.test(t)) return reply(`סגור${emoji(ctx, '👍')} אם צריך עוד משהו – אני כאן.`, { chips: DEFAULT_CHIPS[ctx.role] });
  if (/^צחוק$/.test(t)) return reply(`שמחה ששימח!${emoji(ctx, '😄')} צריך עוד משהו?`, { chips: DEFAULT_CHIPS[ctx.role] });
  if (/^וואו$/.test(t)) return reply(`יאללה!${emoji(ctx, '😄')} צריך עוד משהו?`, { chips: DEFAULT_CHIPS[ctx.role] });
  if (/^(תודה|אוקיי|אוקי|סבבה|מעולה|יופי|אחלה|הבנתי|מגניב|נהדר|טוב תודה|תודה רבה|תודה אלומה|סבבה תודה|אוקיי תודה)( רבה| אלומה| לך)?$/.test(t)) return reply(`בשמחה!${emoji(ctx, ' 😊')} אם צריך עוד משהו – אני כאן.`, { chips: DEFAULT_CHIPS[ctx.role] });
  if (/^(מה נשמע|מה שלומך|מה קורה|מה המצב)$/.test(t) && ctx.role !== 'parent') return reply(`הכול טוב, תודה ששאלת! במה אפשר לעזור – ציונים, מטלות או המערכת?`, { chips: DEFAULT_CHIPS[ctx.role] });
  return reply(`אני אלומה, עוזרת AI של בית הספר. אני יכולה לענות על ציונים, מטלות, מערכת שעות, נוכחות והודעות, ולנסח הודעה למורה.`, { chips: DEFAULT_CHIPS[ctx.role] });
}
function rankAnswer(ctx, sid, t) {   // best / weakest subject, by the simple average
  const r = T.getGrades(ctx, { studentId: sid });
  const by = {}; T.graded(r.data).forEach(x => (by[x.subject] = by[x.subject] || []).push(pctOf(x)));
  const rows = Object.entries(by).map(([sub, a]) => [sub, Math.round(a.reduce((x, y) => x + y, 0) / a.length)]).sort((a, b) => b[1] - a[1]);
  if (!rows.length) return reply('עוד אין ציונים במערכת.');
  const worst = /(חלש|נמוך|גרוע|רע|קשה|הכי פחות)/.test(t);
  const [sub, avg] = worst ? rows[rows.length - 1] : rows[0];
  const who = ctx.role === 'parent' ? `של ${nameOf(sid)}` : 'שלך';
  return reply(`המקצוע עם הממוצע ${worst ? 'הכי נמוך' : 'הכי גבוה'} ${who}: **${subjectName(sub)}** (${avg}).`, { cards: [{ type: 'list', title: 'ממוצע לפי מקצוע', rows: rows.map(([s2, a]) => [subjectName(s2), String(a)]) }] });
}
function extremeGrade(ctx, sid, t, sub) {   // round 47: also in one subject ("הציון הכי גבוה שלי במתמטיקה" gave the last grade)
  const r = T.getGrades(ctx, { studentId: sid, subject: sub || undefined });
  if (!r.data.length) return reply(sub ? `עוד אין ציונים ב${subjectName(sub)} במערכת.` : 'עוד אין ציונים במערכת.');
  const low = /(נמוך|גרוע|רע|הכי פחות)/.test(t);
  const real = T.graded(r.data); if (!real.length) return reply('עוד אין ציונים עם מספר – רק ציונים חסרים.');
  const g0 = real.slice().sort((a, b) => (low ? pctOf(a) - pctOf(b) : pctOf(b) - pctOf(a)))[0];
  const who = ctx.role === 'parent' ? `של ${nameOf(sid)}` : 'שלך';
  return reply(`הציון ${low ? 'הכי נמוך' : 'הכי גבוה'} ${who}${sub ? ` ב${subjectName(sub)}` : ''}: **${g0.score}** ב${typeName(g0.type)} "${g0.title}"${sub ? '' : ` ב${subjectName(g0.subject)}`} (${fmtDate(g0.date)}).`, { cards: [{ ...g0, gtype: g0.type, type: 'grade' }] });
}
// 30.12 (the user: "I asked what my next lesson is – she was connected to Mashov and just showed it, without answering"):
// with Mashov (and Shahaf) the timetable arrives as calendar events, and every "what's next / now / first / lesson N"
// answer below skipped calendar days – only the whole day was shown. Mashov's events ARE lessons, so here they are
// turned back into lessons ({subject, start, end, room, teacher}); exams / all-day events stay out. A Google calendar is
// left as it is (its events are not lessons).
const hhmm = iso => { const d = new Date(iso); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
const subjectKey = title => { const t = String(title || '').trim(); if (liveMode) return findSubject(t) || t; const s = SUBJECTS.find(x => x.name === t); return s ? s.id : (findSubject(t) || t); };
// a lesson name from Mashov / an uploaded timetable that Aluma's subject list does not know ("אמונה", "גמרא", "חקר טכנולו")
function liveTitle(t) {
  if (!LIVE.events || LIVE.source !== 'משוב') return null;
  const names = [...new Set(LIVE.events.filter(e => e && !e.allDay && (e.lesson != null || !e.kind)).map(e => String(e.title || '').trim()).filter(x => x.length > 1 && !findSubject(x)))]
    .sort((a, b) => b.length - a.length);
  const esc = x => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return names.find(n => new RegExp(`(^| )[בלהו]{0,2}${esc(n)}( |$)`).test(t)) || null;
}
export function asLessons(r) {
  if (!r || !r.calendar || LIVE.source !== 'משוב' || !Array.isArray(r.events)) return r;
  const data = r.events.filter(e => e && e.start && !e.allDay && (e.lesson != null || !e.kind) && !/(מבחן|בוחן|בחינה|מועד)/.test(e.title || ''))
    .map(e => ({ subject: subjectKey(e.title), start: hhmm(e.start), end: e.end ? hhmm(e.end) : hhmm(e.start), room: String(e.location || '').replace(/^חדר\s*/, '') || '', teacher: e.teacher || '', lesson: e.lesson,
      ...(e.mchange ? { change: { kind: e.mchange.kind === 'cancelled' ? 'cancelled' : 'changed', note: e.mchange.note } } : e.change ? { change: e.change } : /בוטל/.test(e.title || '') ? { change: { kind: 'cancelled', note: 'השיעור בוטל' } } : {}) }))
    .sort((x, y) => x.start.localeCompare(y.start));
  return { ...r, data, calendar: false, weekend: !data.length && [5, 6].includes(new Date(r.date).getDay()) };
}
const getSchedule = (ctx, o) => asLessons(T.getSchedule(ctx, o));
const nowHM = () => `${String(NOW.getHours()).padStart(2, '0')}:${String(NOW.getMinutes()).padStart(2, '0')}`;
const scheduleChangesCard = found => ({ type: 'list', title: 'שינויים במערכת', rows: found.map(([d, date, l]) => [`${d === 0 ? 'היום' : d === 1 ? 'מחר' : 'יום ' + dayName(date)} · ${l.start} · ${subjectName(l.subject)}`, l.change.note]) });
// "the next lesson" / "now" in a Mashov account (its timetable = calendar events). 30.12: this went to Gemini, which did not
// know the time and gave the day's first lesson. By the clock, on the device; cancelled lessons are skipped.
export const LIVE_NEXT = /^ ?((מה|מהו|איזה|מתי|איפה|באיזה חדר|מתי מתחיל) )?(יש לי |יש )?(ה)?שיעור (ה)?(הבא|הקרוב|עכשיו|כרגע)( שלי| שלנו| היום| עכשיו)? ?$|^ ?(מה|איזה שיעור|איפה) (יש לי |יש |אני )?(עכשיו|כרגע) ?$|^ ?(עד מתי|מתי נגמר) השיעור עכשיו ?$/;
function liveNext(ctx, t, sidLive) {
  const hm = d => { d = new Date(d); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
  const now = NOW.getTime(), nowQ = /(עכשיו|כרגע)/.test(t);
  const off = e => /– בוטל/.test(e.title || '') || (changeOf(e) || {}).kind === 'cancelled';
  const dur = ms => { const n = Math.max(1, Math.ceil(ms / 6e4)); return n === 1 ? 'דקה אחת' : n < 60 ? `${n} דקות` : `${n < 120 ? 'שעה' : `${Math.floor(n / 60)} שעות`}${n % 60 ? ` ו-${n % 60 === 1 ? 'דקה' : `${n % 60} דקות`}` : ''}`; };
  const room = e => (e.location ? `, ${e.location}` : '');
  let cur = null, nx = null, day = null, today = [];
  const sid = ctx.role === 'parent' ? sidLive : ctx.userId;
  for (let d = 0; d < 8 && !nx; d++) {
    const r = T.getSchedule(ctx, { studentId: sid, dayOffsetN: d });
    const ls = (r.events || []).filter(e => e.lesson != null && !e.allDay && e.start && !off(e));
    if (d === 0) { today = ls; cur = ls.find(e => new Date(e.start) <= now && e.end && new Date(e.end) > now) || null; if (cur) day = r; }
    nx = ls.find(e => new Date(e.start) > now) || null; if (nx) { nx = { e: nx, d, r }; day = day && nowQ ? day : r; }
  }
  if (!cur && !nx) return null;                          // no lesson with a time in the data → as before
  const card = { cards: [{ type: 'events', date: day.date, events: day.events }] };
  const when = nx && (nx.d === 0 ? 'היום' : nx.d === 1 ? 'מחר' : `ביום ${dayName(nx.r.date)}`);
  const next = nx ? `השיעור הבא: **${when} ב-${hm(nx.e.start)}** – ${nx.e.title}${room(nx.e)}${nx.d === 0 ? ` (עוד ${dur(new Date(nx.e.start) - now)})` : ''}.` : '';
  if (nowQ && cur) return reply(`השיעור עכשיו: **${cur.title}**${room(cur)}, עד ${hm(cur.end)} (עוד ${dur(new Date(cur.end) - now)}).`, card);
  const last = today[today.length - 1], over = last && new Date(last.end || last.start) <= now;
  const pre = nowQ ? (!today.length ? 'היום אין לימודים. ' : over ? 'עכשיו אין שיעור – הלימודים היום נגמרו. ' : new Date(today[0].start) > now ? 'עכשיו עוד אין שיעור. ' : 'עכשיו הפסקה. ')
    : nx && nx.d > 0 && over ? 'היום כבר אין עוד שיעורים. ' : '';
  return reply((pre + (next || 'אין עוד שיעורים היום.')).trim(), card);
}
function scheduleSmart(ctx, sid, t, sub) {
  if (ctx.live && !sub && LIVE_NEXT.test(t)) { const r = liveNext(ctx, t, sid); if (r) return r; }
  // round 56: "מתי מתחיל הסמסטר" gave the hour today's lessons start
  if (/(^| )(ב|ל|ה)?ה?(סמסטר|מחצית|שליש)( |$)/.test(t)) return reply('את תאריכי הסמסטרים אין לי בנתונים – הם מופיעים באתר בית הספר או אצל המחנכת.');
  if (!sub && ctx.live) sub = liveTitle(t);   // 30.12: "מתי יש לי אמונה" with a lesson Aluma's list does not know
  let day = findDay(t);
  // round 56: "מה היה לי ביום שני" is about the LAST Monday (it gave the next one)
  if (day > 0 && /(^| )(היה|היו|הייתה|למדתי|למדנו|לימדו)( |$)/.test(t) && /(^| )(ב|ה)?יום (ראשון|שני|שלישי|רביעי|חמישי|שישי)( |$)/.test(t) && !/(הבא|הקרוב)/.test(t)) day -= 7;
  const whose = ctx.role === 'parent' ? `ל${nameOf(sid)} ` : '';
  const live = l => !(l.change && l.change.kind === 'cancelled');
  // round 51: "כמה זמן עד השיעור הבא / סוף השיעור" → minutes from now (today only)
  if (/^(מתי מתחיל השיעור הבא|עד מתי השיעור עכשיו|מתי נגמר השיעור עכשיו)$/.test(t) && !sub) {
    const r = getSchedule(ctx, { studentId: sid, dayOffsetN: 0 }), ls = (r.data || []).filter(live), now = nowHM(), mins = hm => { const [h, m] = hm.split(':').map(Number); return h * 60 + m; };
    const dur = n => n === 1 ? 'דקה אחת' : n < 60 ? `**${n}** דקות` : `${Math.floor(n / 60) === 1 ? 'שעה' : `${Math.floor(n / 60)} שעות`}${n % 60 ? ` ו-${n % 60 === 1 ? 'דקה' : `${n % 60} דקות`}` : ''}`;
    if (!r.calendar && !r.notConnected) {
      const cur = ls.find(x => x.start <= now && x.end > now), nx = ls.find(x => x.start > now);
      if (/(עד מתי|נגמר)/.test(t) && cur) return reply(`השיעור עכשיו (${subjectName(cur.subject)}) נגמר ב-${cur.end} – עוד ${dur(mins(cur.end) - mins(now))}.`);
      if (nx) return reply(`${cur ? `עכשיו ${subjectName(cur.subject)}. ` : ''}השיעור הבא (${subjectName(nx.subject)}${nx.room ? `, חדר ${nx.room}` : ''}) מתחיל ב-${nx.start} – עוד ${dur(mins(nx.start) - mins(now))}.`);
      return reply(ls.length ? `היום כבר אין ${whose}עוד שיעורים – הלימודים נגמרו ב-${ls[ls.length - 1].end}.` : `היום אין ${whose}לימודים.`);
    }
  }
  // round 49: one subject over the week – "מתי יש לי אנגלית השבוע", "כמה פעמים יש לי מתמטיקה בשבוע", "באיזה ימים יש לי ספורט"
  if (sub && day == null && /(השבוע|בשבוע)/.test(t) && !/(שבוע הבא|שינוי|ביטול|בוטל|החלפה|מבחן|בוחן)/.test(t)) {
    const hits = [];
    for (let d = 0; d < 7; d++) { const r = getSchedule(ctx, { studentId: sid, dayOffsetN: d }); if (r.calendar || r.notConnected) { hits.length = 0; break; } (r.data || []).filter(l => live(l) && l.subject === sub && (d > 0 || l.end > nowHM())).forEach(l => hits.push([d, r.date, l])); }
    if (hits.length) {
      const dw = d => d === 0 ? 'היום' : d === 1 ? 'מחר' : `יום ${dayName(dayOffset(d))}`;
      return reply(`ב-7 הימים הקרובים יש ${whose}${subjectName(sub)} ${hits.length === 1 ? 'פעם אחת' : `${hits.length} פעמים`}: ${hits.map(([d, , l]) => `${dw(d)} ${l.start}`).join(', ')}.`, { cards: [{ type: 'list', title: subjectName(sub), rows: hits.map(([d, , l]) => [dw(d), `${l.start}–${l.end}${l.room ? ` · חדר ${l.room}` : ''}`]) }] });
    }
  }
  if (/(שינוי|שינויים|ביטול|מבוטל|בוטל|החלפה)/.test(t)) {
    const found = []; for (let d = day ?? 0; d < (day ?? 0) + (day == null ? 7 : 1); d++) { const r = getSchedule(ctx, { studentId: sid, dayOffsetN: d }); if (r.data) r.data.filter(l => l.change && (!sub || l.subject === sub)).forEach(l => found.push([d, r.date, l])); }   // round 55: "השיעור של מתמטיקה בוטל?" → that subject's changes only
    // timetable changes written in the approved WhatsApp groups (the Windows app; read only)
    // understood on the device, from the trusted senders only (whatsapp-live.js → LIVE.waAlerts)
    const wa = LIVE.waAlerts || [];
    const waCards = wa.slice(0, 4).map(u => ({ type: 'announcement', subject: u.info.summary, body: `"${u.text}"`, teacherName: `${u.from || ''} · וואטסאפ – ${u.group}`, date: u.at, source: 'וואטסאפ' }));
    if (!found.length && wa.length) return reply(`במערכת עצמה אין ${whose}שינויים${day == null ? ' השבוע' : ''}, אבל בקבוצות בוואטסאפ נכתב על ${wa.length === 1 ? 'שינוי' : `${wa.length} שינויים`}:`, { cards: waCards });
    if (!found.length) return reply(`אין ${whose}שינויים ${sub ? `ב${subjectName(sub)}` : 'במערכת'}${day == null ? ' השבוע' : ''}.${emoji(ctx, ' ✅')}`);
    if (wa.length) {
      const r0 = reply(`יש ${whose}${found.length === 1 ? 'שינוי אחד' : `${found.length} שינויים`} במערכת, ועוד ${wa.length === 1 ? 'הודעה אחת' : `${wa.length} הודעות`} על שינויים בוואטסאפ:`, {});
      const rest = scheduleChangesCard(found);
      return { ...r0, cards: [rest, ...waCards] };
    }
    return reply(`יש ${whose}${found.length === 1 ? 'שינוי אחד' : `${found.length} שינויים`} במערכת:`, { cards: [scheduleChangesCard(found)] });
  }
  // training 28.12: "מה יש לי בשבוע הבא" answered today → each school day of next week
  if (!sub && /(^| )(ב|ה)?שבוע (ה)?הבא( |$)/.test(t) && day == null) {
    let d0 = 1; while (dayOffset(d0).getDay() !== 0) d0++;
    const rows = [];
    for (let d = d0; d < d0 + 6; d++) { const r = getSchedule(ctx, { studentId: sid, dayOffsetN: d }); if (r.calendar || r.notConnected) break; if (r.weekend || !r.data || !r.data.length) continue;
      rows.push([`יום ${dayName(r.date)} ${fmtDate(r.date)}`, `${r.data.length} שיעורים, ${r.data[0].start}–${r.data[r.data.length - 1].end}${r.data.some(l => l.change) ? ' · יש שינוי' : ''}`]); }
    if (rows.length) {
      const w = weekWindow('בשבוע הבא'), ex = T.getUpcomingTests(ctx, { studentId: sid, days: 30 }).data.filter(x => new Date(x.date) >= w.from && new Date(x.date) < w.to);
      return reply(`בשבוע הבא ${ctx.role === 'parent' ? `יש ל${nameOf(sid)}` : 'יש לך'} ${rows.length} ימי לימודים${ex.length ? `, ו${ex.length === 1 ? 'מבחן אחד' : `-${ex.length} מבחנים`}: ${ex.map(x => `${examLabel(x)} ביום ${dayName(x.date)}`).join(', ')}` : ''}.`, { cards: [{ type: 'list', title: 'השבוע הבא', rows }] });
    }
  }
  // round 55: "מתי אני מתחיל כל יום", "באיזה יום אני מסיים הכי מוקדם / מאוחר" (answered today only) → each day of the week
  const eachDay = !sub && day == null && /(מתחיל|מתחילה|מתחילים|מסיים|מסיימת|מסיימים|נגמר)/.test(t) && /(^| )(כל|בכל) יום( |$)/.test(t);
  if (eachDay) {
    let d0 = 0; while (dayOffset(d0).getDay() !== 0) d0--;
    const rows = []; for (let d = d0; d < d0 + 6; d++) { const r = getSchedule(ctx, { studentId: sid, dayOffsetN: d }); if (r.calendar || r.notConnected) { rows.length = 0; break; } const a = r.weekend ? [] : (r.data || []).filter(live); if (a.length) rows.push({ date: r.date, s: a[0].start, e: a[a.length - 1].end }); }
    if (rows.length) {
      const k = /(מתחיל)/.test(t) ? 's' : 'e', verb = k === 's' ? 'מתחילים' : 'נגמרים';
      return reply(`השבוע ${whose}הלימודים ${verb}: ${rows.map(x => `יום ${DAYS[x.date.getDay()]} ${x[k]}`).join(' · ')}.`, { cards: [{ type: 'list', title: 'השבוע', rows: rows.map(x => [`יום ${DAYS[x.date.getDay()]} ${fmtDate(x.date)}`, `${x.s}–${x.e}`]) }] });
    }
  }
  // round 35: "כמה שיעורים יש לי השבוע" answered today → this week (Sunday–Thursday), per day, longest / shortest day
  if (!sub && day == null && /(^| )(כמה|מספר) (ה)?שיעורים/.test(t) && /(^| )(השבוע|בשבוע)( |$)/.test(t)) {
    let d0 = 0; while (dayOffset(d0).getDay() !== 0) d0--;
    const rows = [];
    // Mashov's timetable arrives as calendar events (one per lesson) – counted the same way; a Google calendar is not lessons
    const hm = x => { const d = new Date(x); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
    for (let d = d0; d < d0 + 6; d++) { const r = getSchedule(ctx, { studentId: sid, dayOffsetN: d }); if (r.notConnected || (r.calendar && LIVE.source !== 'משוב')) { rows.length = 0; break; }
      if (r.calendar) { const ev = (r.events || []).filter(e => !/(מבחן|בוחן|בחינה)/.test(e.title || '')); if (ev.length && r.date.getDay() < 6) rows.push({ d, n: ev.length, date: r.date, end: hm(ev[ev.length - 1].end || ev[ev.length - 1].start) }); continue; }
      if (r.weekend || !r.data || !r.data.length) continue; rows.push({ d, n: r.data.filter(live).length, date: r.date, end: r.data[r.data.length - 1].end }); }
    if (rows.length) {
      const tot = rows.reduce((a, x) => a + x.n, 0), max = Math.max(...rows.map(x => x.n)), min = Math.min(...rows.map(x => x.n));
      const names = n => { const a = rows.filter(x => x.n === n).map(x => DAYS[x.date.getDay()]); return a.length > 1 ? `${a.slice(0, -1).join(', ')} ו${a[a.length - 1]}` : a[0]; };
      const ext = max === min ? ` – ${max} בכל יום` : `. הכי הרבה ביום ${names(max)} (${max}), הכי מעט ביום ${names(min)} (${min})`;
      return reply(`השבוע ${ctx.role === 'parent' ? `יש ל${nameOf(sid)}` : 'יש לך'} **${tot}** שיעורים ב-${rows.length} ימים${ext}.`, { cards: [{ type: 'list', title: 'השבוע', rows: rows.map(x => [`יום ${DAYS[x.date.getDay()]} ${fmtDate(x.date)}`, `${x.n} שיעורים, עד ${x.end}`]) }] });
    }
  }
  // round 35: "מה היה / מה למדנו בשיעור (האחרון) במתמטיקה" – what was TAUGHT is not in the data; say so, with when it was
  if (/(^| )מה (היה|למדנו|למדו|לימדו|עשינו|עשו)( היום| אתמול)? ב(ה)?(שיעור|שיעורים)/.test(t) || (sub && /(^| )מה (למדנו|למדו|לימדו|עשינו)( |$)/.test(t))) {
    let last = null;
    for (let d = 0; d >= -14 && !last; d--) { const r = getSchedule(ctx, { studentId: sid, dayOffsetN: d });
      if (r.calendar && LIVE.source === 'משוב') { const ev = (r.events || []).filter(e => (!sub || (e.title || '').includes(subjectName(sub))) && new Date(e.end || e.start) <= NOW); if (ev.length) { const e = ev[ev.length - 1], st = new Date(e.start); last = [d, r.date, { start: `${String(st.getHours()).padStart(2, '0')}:${String(st.getMinutes()).padStart(2, '0')}` }]; } continue; }
      if (r.calendar || r.notConnected || !r.data) break;
      const ls = r.data.filter(l => (!sub || l.subject === sub) && live(l) && (d < 0 || l.end <= nowHM())); if (ls.length) last = [d, r.date, ls[ls.length - 1]]; }
    const when = last ? (last[0] === 0 ? 'היום' : last[0] === -1 ? 'אתמול' : `ביום ${dayName(last[1])} (${fmtDate(last[1])})`) : '';
    return reply(`מה למדו בשיעור אין לי – המערכת שולחת רק את השיעורים עצמם, לא את התוכן.${last ? ` השיעור האחרון${sub ? ` ב${subjectName(sub)}` : ''} היה ${when} ב-${last[2].start}.` : ''} אפשר לבדוק בהודעות של המורה או לשאול חבר מהכיתה.`);
  }
  // "איזה שיעור יש לי בשעה השלישית / מה השיעור הרביעי מחר / שיעור 5" → that one lesson (training 28.12: it answered the whole day)
  const om = t.match(/(^| )ב?(ה)?(שעה|שיעור) (ה)?(ראשונה|ראשון|שנייה|שניה|שני|שלישית|שלישי|רביעית|רביעי|חמישית|חמישי|שישית|שישי|שביעית|שביעי|שמינית|שמיני|תשיעית|תשיעי)( |$)/)
    || t.match(/(^| )(שיעור) (מספר )?()([1-9])( |$)/);
  const lastQ = !om && !sub && /(^| )ב?(ה)?(שיעור|שעה) (ה)?(אחרון|אחרונה)( |$)/.test(t);   // "מה יש לי בשיעור האחרון היום" → that lesson
  if ((om || lastQ) && !sub) {
    const ORD = { ראשונה: 1, ראשון: 1, שנייה: 2, שניה: 2, שני: 2, שלישית: 3, שלישי: 3, רביעית: 4, רביעי: 4, חמישית: 5, חמישי: 5, שישית: 6, שישי: 6, שביעית: 7, שביעי: 7, שמינית: 8, שמיני: 8, תשיעית: 9, תשיעי: 9 };
    const d = day ?? 0;
    const r = getSchedule(ctx, { studentId: sid, dayOffsetN: d });
    const n = lastQ ? (r.data || []).length : ORD[om[5]] || Number(om[5]);
    if (n && r.data && !r.calendar && !r.notConnected) {
      const when = d === 0 ? 'היום' : d === 1 ? 'מחר' : d === -1 ? 'אתמול' : `ביום ${dayName(r.date)}`;
      const l = r.data.find((x, i) => (x.lesson != null ? Number(x.lesson) : i + 1) === n);
      if (!r.data.length) return reply(`${when} אין ${whose}לימודים.`);
      if (lastQ) { const l = r.data[r.data.length - 1]; return reply(`${when} השיעור האחרון${whose ? ' ' + whose.trim() : ''} הוא **${subjectName(l.subject)}**, ${l.start}–${l.end}${l.room ? `${l.room ? `, חדר ${l.room}` : ''}` : ''}${l.change ? ` (${l.change.kind === 'cancelled' ? 'בוטל' : l.change.note || 'יש שינוי'})` : ''}.`, { cards: [{ type: 'schedule', studentId: sid, date: r.date, lessons: r.data, source: r.source, fetchedAt: r.fetchedAt }] }); }
      if (!l) return reply(`${when} אין ${whose}שיעור ${n} – ${r.data.length === 1 ? 'יש רק שיעור אחד' : `יש ${r.data.length} שיעורים`}, עד ${r.data[r.data.length - 1].end}.`, { cards: [{ type: 'schedule', studentId: sid, date: r.date, lessons: r.data, source: r.source, fetchedAt: r.fetchedAt }] });
      const ch = l.change ? ` (${l.change.kind === 'cancelled' ? 'בוטל' : l.change.note || 'יש שינוי'})` : '';
      return reply(`${when} בשיעור ${n} יש${whose ? ' ' + whose.trim() : ''} **${subjectName(l.subject)}**, ${l.start}–${l.end}${l.room ? `${l.room ? `, חדר ${l.room}` : ''}` : ''}${ch}.`, { cards: [{ type: 'schedule', studentId: sid, date: r.date, lessons: r.data, source: r.source, fetchedAt: r.fetchedAt }] });
    }
  }
  // "איזה שיעור יש לי אחרי מתמטיקה" → the lesson right after that subject (today if it is still ahead, else its next day)
  const after = sub && /(^| )(אחרי|לאחר)( |$)/.test(t);
  if (after) {
    for (let d = day ?? 0; d < (day ?? 0) + 8; d++) {
      const r = getSchedule(ctx, { studentId: sid, dayOffsetN: d });
      if (r.calendar || r.notConnected || !r.data) break;
      const ls = r.data.filter(live), i = ls.findIndex(x => x.subject === sub && (d > 0 || day != null || x.end > nowHM()));
      if (i < 0) continue;
      const when = d === 0 ? 'היום' : d === 1 ? 'מחר' : `ביום ${dayName(r.date)}`;
      if (i === ls.length - 1) return reply(`${when} ${subjectName(sub)} הוא השיעור האחרון${whose ? ' ' + whose.trim() : ''} – אחריו הלימודים נגמרים (${ls[i].end}).`);
      const nx = ls[i + 1];
      return reply(`${when} אחרי ${subjectName(sub)} יש${whose ? ' ' + whose.trim() : ''} **${subjectName(nx.subject)}** ב-${nx.start}${nx.room ? `, חדר ${nx.room}` : ''}.`, { cards: [{ type: 'schedule', studentId: sid, date: r.date, lessons: r.data, source: r.source, fetchedAt: r.fetchedAt }] });
    }
  }
  // round 55: "מה יש לי לפני אנגלית מחר" (it gave the English lesson itself) → the lesson right before it
  if (sub && /(^| )לפני( |$)/.test(t)) {
    for (let d = day ?? 0; d < (day ?? 0) + 8; d++) {
      const r = getSchedule(ctx, { studentId: sid, dayOffsetN: d });
      if (r.calendar || r.notConnected || !r.data) break;
      const ls = r.data.filter(live), i = ls.findIndex(x => x.subject === sub && (d > 0 || day != null || x.start > nowHM()));
      if (i < 0) continue;
      const when = d === 0 ? 'היום' : d === 1 ? 'מחר' : `ביום ${dayName(r.date)}`, card = { cards: [{ type: 'schedule', studentId: sid, date: r.date, lessons: r.data, source: r.source, fetchedAt: r.fetchedAt }] };
      return reply(i === 0 ? `${when} ${subjectName(sub)} הוא השיעור הראשון${whose ? ' ' + whose.trim() : ''} (${ls[0].start}) – אין שיעור לפניו.` : `${when} לפני ${subjectName(sub)} יש${whose ? ' ' + whose.trim() : ''} **${subjectName(ls[i - 1].subject)}** ב-${ls[i - 1].start}${ls[i - 1].room ? `, חדר ${ls[i - 1].room}` : ''}.`, card);
    }
  }
  // next lesson (in a subject, or at all)
  const tNext = t.replace(/(יום [^ ]+|שבוע|בשבוע|בחודש|חודש) (ה)?הבא/g, ' ');   // "ביום ראשון הבא" is a day, not "the next lesson"
  if (sub || /(הבא|הבאה|עכשיו|כרגע)/.test(tNext)) {
    // today = by the clock (training 28.12: after school "מה יש לי עכשיו" answered the morning's first lesson – "עכשיו" made
    // day 0, and a named day skipped the clock); "עכשיו" with no lesson now says so, then the next one
    const nowQ = /(עכשיו|כרגע)/.test(t), byClock = d => d === 0 && (day == null || day === 0) && (nowQ || /(הבא|הבאה)/.test(t) || day == null);
    let pre = '';
    if (nowQ && !sub) {
      const r0 = getSchedule(ctx, { studentId: sid, dayOffsetN: 0 }), ls0 = (r0.data || []).filter(live);
      const cur = ls0.find(x => x.start <= nowHM() && x.end > nowHM());
      if (!cur && !r0.calendar && !r0.notConnected) pre = !ls0.length ? `היום אין ${whose}לימודים. ` : ls0[ls0.length - 1].end <= nowHM() ? `עכשיו אין שיעור – הלימודים היום נגמרו ב-${ls0[ls0.length - 1].end}. ` : ls0[0].start > nowHM() ? `עכשיו עוד אין שיעור. ` : 'עכשיו הפסקה. ';
    }
    for (let d = day ?? 0; d < (day ?? 0) + 8; d++) {
      const r = getSchedule(ctx, { studentId: sid, dayOffsetN: d });
      if (r.calendar || r.notConnected) break;
      const l = (r.data || []).filter(live).find(x => (!sub || x.subject === sub) && (!byClock(d) || (nowQ ? x.end > nowHM() : x.start > nowHM())));
      if (l && sub && day != null && day > 0 && d !== day) { const dn = day === 1 ? 'מחר' : day === 2 ? 'מחרתיים' : `ביום ${dayName(dayOffset(day))}`; const when = d === 1 ? 'מחר' : `ביום ${dayName(r.date)}`; return reply(`${dn} אין ${whose}${subjectName(sub)}. השיעור הבא ב${subjectName(sub)}: **${when} ב-${l.start}**${l.room ? `, חדר ${l.room}` : ''}.`, { cards: [{ type: 'schedule', studentId: sid, date: r.date, lessons: r.data, source: r.source, fetchedAt: r.fetchedAt }] }); }   // "יש לי מחר תנך" – no: say so first (training 28.12)
      if (l && d === 0 && sub && l.end <= nowHM()) return reply(`כן, היום ${ctx.role === 'parent' ? `היה ל${nameOf(sid)}` : 'היה לך'} ${subjectName(sub)} ב-${l.start}${l.room ? ` (חדר ${l.room})` : ''} – השיעור כבר נגמר.`, { cards: [{ type: 'schedule', studentId: sid, date: r.date, lessons: r.data, source: r.source, fetchedAt: r.fetchedAt }] });
      if (l && d > 0 && day === 0 && /(^| )היום( |$)/.test(t) && !pre) pre = `היום כבר אין ${whose}עוד שיעורים. `;
      if (l && pre) { const when = d === 0 ? 'היום' : d === 1 ? 'מחר' : `ביום ${dayName(r.date)}`; return reply(`${pre}השיעור הבא${whose ? ' ' + whose.trim() : ''}: **${when} ב-${l.start}** – ${subjectName(l.subject)}${l.room ? `, חדר ${l.room}` : ''}${l.change ? ` (${l.change.note})` : ''}.`, { cards: [{ type: 'schedule', studentId: sid, date: r.date, lessons: r.data, source: r.source, fetchedAt: r.fetchedAt }] }); }
      if (l) {
        const when = d === 0 ? (l.start <= nowHM() && l.end > nowHM() ? 'עכשיו' : 'היום') : d === 1 ? 'מחר' : `ביום ${dayName(r.date)}`;
        return reply(`${sub ? `השיעור הבא ב${subjectName(sub)}` : when === 'עכשיו' ? 'השיעור עכשיו' : 'השיעור הבא'}${whose ? ' ' + whose.trim() : ''}: **${when} ב-${l.start}** – ${subjectName(l.subject)}${l.room ? `, חדר ${l.room}` : ''}${l.change ? ` (${l.change.note})` : ''}.`, { cards: [{ type: 'schedule', studentId: sid, date: r.date, lessons: r.data, source: r.source, fetchedAt: r.fetchedAt }] });
      }
    }
    if (sub) return reply(`לא מצאתי שיעור ב${subjectName(sub)} בשבוע הקרוב.`);
  }
  const d0 = day ?? 0;
  // round 52: the clock inside one day – "כמה שיעורים נשארו לי היום", "מה יש לי מחר בשעה 10", "אני חופשי מחר אחרי 12",
  // "מה להביא מחר" (they all gave the whole day)
  const clock = t.match(/(^| )(אחרי|ב)[ -]?(ה)?(שעה )?(\d{1,2})( \d\d)?( |$)/), leftQ = /(^| )(נשאר|נשארו|נותרו|עוד יש)( |$)/.test(t) && d0 === 0, bring = /(^| )(מה|איזה|אילו) ([^ ]+ )?(צריך |צריכה |אני צריך |אני צריכה )?(להביאי?|לקחת)( |$)/.test(t);
  if (!sub && (clock || leftQ || bring)) {
    const r = getSchedule(ctx, { studentId: sid, dayOffsetN: d0 }), ls = r.calendar || r.notConnected || r.weekend ? [] : (r.data || []).filter(live);
    const label = d0 === 0 ? 'היום' : d0 === 1 ? 'מחר' : `ביום ${dayName(r.date)}`, whom = ctx.role === 'parent' ? `ל${nameOf(sid)}` : 'לך';
    const card = { cards: [{ type: 'schedule', studentId: sid, date: r.date, lessons: r.data, source: r.source, fetchedAt: r.fetchedAt }] };
    const names = a => a.map(l => `${subjectName(l.subject)} (${l.start})`).join(', '), cnt = n => (n === 1 ? 'שיעור אחד' : `${n} שיעורים`);
    if (ls.length && leftQ) {
      const now = nowHM(), cur = ls.find(l => l.start <= now && l.end > now), nx = ls.filter(l => l.start > now);
      return reply(!cur && !nx.length ? `היום לא נשארו ${whom} שיעורים – הלימודים נגמרו ב-${ls[ls.length - 1].end}.`
        : `${cur ? `עכשיו ${subjectName(cur.subject)} (עד ${cur.end}). ` : ''}${nx.length ? `${cur ? 'אחרי זה' : 'היום'} ${nx.length === 1 ? 'נשאר' : 'נשארו'} ${whom} ${cnt(nx.length)}: ${names(nx)}. מסיימים ב-${ls[ls.length - 1].end}.` : 'זה השיעור האחרון היום.'}`, card);
    }
    if (ls.length && bring) return reply(`מה בדיוק להביא אין לי בנתונים. ${label} יש ${whom}: ${[...new Set(ls.map(l => subjectName(l.subject)))].join(', ')}. כדאי לבדוק גם בהודעות של המורים.`, card);
    // "בשעה 3" may be the third lesson – only 7 and up is read as a clock time; "אחרי 2" is always the clock (14:00)
    const h = clock ? Number(clock[5]) : 0, after = clock && clock[2] === 'אחרי';
    if (ls.length && clock && h <= 23 && (after ? h > 0 : h >= 7 && (clock[4] || clock[6]))) {
      const hm = `${String(h < 7 ? h + 12 : h).padStart(2, '0')}:${(clock[6] || ' 00').trim()}`, end = ls[ls.length - 1].end;
      if (after) { const a = ls.filter(l => l.end > hm); return reply(a.length ? `${label} אחרי ${hm} יש ${whom} ${cnt(a.length)}: ${names(a)}. מסיימים ב-${end}.` : `${label} אין ${whom} שיעורים אחרי ${hm} – הלימודים נגמרים ב-${end}.`, card); }
      const l = ls.find(x => x.start <= hm && x.end > hm), nx = ls.find(x => x.start > hm);
      return reply(l ? `${label} ב-${hm} יש ${whom} **${subjectName(l.subject)}**, ${l.start}–${l.end}${l.room ? `, חדר ${l.room}` : ''}.`
        : nx ? `${label} ב-${hm} אין ${whom} שיעור. השיעור הבא אחרי זה: **${subjectName(nx.subject)}** ב-${nx.start}.` : `${label} ב-${hm} כבר אין ${whom} שיעורים – הלימודים נגמרים ב-${end}.`, card);
    }
  }
  if (/(חוזר|חוזרת|חוזרים) הביתה/.test(t) || /(מסיים|מסיימת|מסיימים|נגמר|נגמרים|נגמרת|עד מתי|סוף)/.test(t) || /(מתחיל|מתחילה|מתחילים|באיזה שעה|באיזו שעה)/.test(t)) {
    const r = getSchedule(ctx, { studentId: sid, dayOffsetN: d0 });
    const ls = (r.data || []).filter(live);
    if (r.weekend || !ls.length) return scheduleAnswer(ctx, sid, d0);
    const label = d0 === 0 ? 'היום' : d0 === 1 ? 'מחר' : `ביום ${dayName(r.date)}`;
    const end = /(מסיי[םמ]|נגמר|עד מתי|סוף|הביתה)/.test(t);   // "מסיימת" has a regular מ, not ם
    return reply(end ? `${label} ${whose}הלימודים נגמרים ב-**${ls[ls.length - 1].end}** (${subjectName(ls[ls.length - 1].subject)}).` : `${label} ${whose}הלימודים מתחילים ב-**${ls[0].start}** (${subjectName(ls[0].subject)}).`, { cards: [{ type: 'schedule', studentId: sid, date: r.date, lessons: r.data, source: r.source, fetchedAt: r.fetchedAt }] });
  }
  return scheduleAnswer(ctx, sid, d0);
}

// the router already decided the topic → answer exactly that topic (no second guess by other keywords:
// "מטלות באיחור" is about assignments, even though "איחור" also means being late to class)
const EXTREME = /(הכי|ביותר)/;
// "היסטוריה" (just a subject) → everything about it at once: grades and average, attendance, open assignments
function subjectOverview(ctx, sid, sub) {
  if (!sub) return reply('על איזה מקצוע?');
  const name = subjectName(sub), who = ctx.role === 'parent' ? ` – ${nameOf(sid)}` : '';
  const gs = T.getGrades(ctx, { studentId: sid, subject: sub }).data || [];
  const real = gs.filter(x => !x.missing), avg = real.length ? Math.round(real.reduce((a, x) => a + pctOf(x), 0) / real.length) : null;
  let att = null; try { att = T.getAttendance(ctx, { studentId: sid }); } catch { att = null; }
  const inSub = att && Array.isArray(att.data) ? att.data.filter(a => a.subject === sub) : null;
  const abs = inSub ? inSub.filter(a => a.status === 'absent').length : 0, late = inSub ? inSub.filter(a => a.status === 'late').length : 0;
  let open = []; try { open = (T.getAssignments(ctx, { studentId: sid, subject: sub }).data || []).filter(a => a.status !== 'submitted'); } catch { open = []; }
  const cnt = (n, one, many) => (n === 1 ? one : `${n} ${many}`);
  const lines = [
    real.length ? `ציונים: ${cnt(real.length, 'ציון אחד', 'ציונים')}, ממוצע **${avg}** · האחרון: **${real[0].score}** (${fmtDate(real[0].date)})` : 'ציונים: עוד אין ציונים',
    !inSub ? 'נוכחות: לא מחוברת בחשבון הזה' : abs || late ? `נוכחות מתחילת השנה: ${[abs ? cnt(abs, 'היעדרות אחת', 'היעדרויות') : '', late ? cnt(late, 'איחור אחד', 'איחורים') : ''].filter(Boolean).reduce((a, x) => (a ? `${a} ${/^\d/.test(x) ? 'ו-' : 'ו'}${x}` : x), '')}` : 'נוכחות: אין היעדרויות או איחורים 👍',
    `מטלות פתוחות: ${open.length ? cnt(open.length, 'מטלה אחת', 'מטלות') : 'אין'}`,
  ];
  return reply(`**${name}**${who}\n• ${lines.join('\n• ')}`, { cards: [
    ...real.slice(0, 4).map(x => ({ ...x, gtype: x.type, type: 'grade' })),
    ...(inSub || []).slice(0, 4).map(a => ({ type: 'attendance', ...a })),
    ...open.slice(0, 3).map(a => ({ type: 'assignment', ...a })),
  ], chips: [`מה הממוצע שלי ב${name}?`, `מתי המבחן הבא ב${name}?`] });
}
const DISPATCH = {
  subject: (ctx, sid, t, sub) => subjectOverview(ctx, sid, sub),
  grades: (ctx, sid, t, sub) => EXTREME.test(t) && !sub ? (/מקצוע/.test(t) ? rankAnswer(ctx, sid, t) : extremeGrade(ctx, sid, t)) : EXTREME.test(t) && sub && /(ציון|ציונים)/.test(t) && !/(מקצוע|ממוצע|מבחן האחרון|האחרון)/.test(t) ? extremeGrade(ctx, sid, t, sub) : gradesAnswer(ctx, sid, sub, /(ציונים|כל ה)/.test(t), t),
  average: (ctx, sid, t, sub) => EXTREME.test(t) || (/באיזה מקצוע/.test(t) && !sub) ? rankAnswer(ctx, sid, t) : averageAnswer(ctx, sid, sub, t),
  assignments: (ctx, sid, t, sub) => /(הכי (דחופ|קרוב|קרובה|דחוף)|הבאה להגשה|הבאה שצריך)/.test(t) ? urgentAnswer(ctx, sid, sub) : assignmentsAnswer(ctx, sid, sub, t),
  attendance: (ctx, sid, t) => attendanceAnswer(ctx, sid, t),
  announcements: (ctx, sid, t) => announcementsAnswer(ctx, sid, t),
  schedule: (ctx, sid, t, sub) => scheduleSmart(ctx, sid, t, sub),
  teachers: (ctx, sid, t, sub) => teachersAnswer(ctx, sid, t, sub),
  progress: (ctx, sid) => progressAnswer(ctx, sid),
  exams: (ctx, sid, t, sub) => examsAnswer(ctx, sid, t, sub),
  week: (ctx, sid) => weekAnswer(ctx, sid),
  weekly: (ctx, sid, t, sub) => (sub ? subjectOverview(ctx, sid, sub) : weeklySummary(ctx, sid)),   // "מה המצב של הבן שלי באנגלית" = that subject (training 28.12)
};
function dispatch(ctx, it, t, activeStudentId) {
  liveMode = !!ctx.live;
  let ids = [childByWord(ctx, t) || activeStudentId || ctx.allowedStudentIds[0]];
  if (ctx.role === 'parent') {
    const named = ctx.allowedStudentIds.filter(id => t.includes(firstName(STUDENTS.find(s => s.id === id).name)));
    if (named.length) ids = named;
    if (/(כל הילדים|ילדים|שניהם|שתיהן)/.test(t)) ids = ctx.allowedStudentIds;
  }
  { const k = kidsAnswer(ctx, t) || classAnswer(ctx, t); if (k) return k; }
  setTitles(ctx);
  const sub = findSubject(t);
  const WHAT = { grades: 'ציונים', average: 'ציונים', assignments: 'מטלות', schedule: 'שיעורים', teachers: 'מורה', attendance: 'נוכחות', announcements: 'הודעות' };
  const res = perStudent(ctx, ids, sid => {
    if (sub && WHAT[it] && !mySubjects(ctx, sid).has(sub)) {    // a subject this student doesn't have: say so, fast
      const mine = [...mySubjects(ctx, sid)].map(subjName);
      const who = ctx.role === 'parent' ? `ל${nameOf(sid)} אין` : 'אין לך';
      if (ctx.live) return reply(`לא מצאתי ב${LIVE.source || '-Classroom'} ${LIVE.source ? 'מקצוע' : 'כיתה'} של ${subjName(sub)}.${mine.length ? ` הכיתות שלך: ${mine.join(', ')}.` : ''}`, { chips: mine.slice(0, 3).map(m => it === 'assignments' ? `יש מטלות ב${m}?` : `מה הציון ב${m}?`) });
      return reply(`${who} ${subjName(sub)} במערכת, אז אין ${WHAT[it]} ${it === 'teachers' ? 'ל' : 'ב'}${subjName(sub)}.${mine.length ? ` המקצועות ${ctx.role === 'parent' ? `של ${nameOf(sid)}` : 'שלך'}: ${mine.join(', ')}.` : ''}`, { chips: mine.slice(0, 3).map(m => it === 'assignments' ? `יש מטלות ב${m}?` : `מה הציון ב${m}?`) });
    }
    return DISPATCH[it](ctx, sid, t, sub);
  });
  // parents always see which child an answer is about
  if (ctx.role === 'parent' && ids.length === 1) { const fn = nameOf(ids[0]); if (!res.text.includes(fn)) res.text = `**${fn}:** ${res.text}`; }
  return res;
}
const TALK = new Set(['thanks', 'hello']);

// a parent's "כמה ילדים יש לי (במערכת)" / "אילו ילדים מחוברים" → the linked children (training 28.12: it gave both timetables)
function kidsAnswer(ctx, t) {
  if (ctx.role !== 'parent' || !/(^| )(כמה|איזה|אילו|מי) (ה)?ילדים( |$)/.test(t) || /(ציון|מבחן|חיס|היעדר|נעדר|איח|מטל|הגיש|שיעור|קיבל|ממוצע|מערכת שעות)/.test(t.replace(/במערכת/, ''))) return null;
  const ns = ctx.allowedStudentIds.map(id => (STUDENTS.find(s => s.id === id) || {}).name).filter(Boolean);
  return reply(`${ns.length === 1 ? 'מקושר לחשבון שלך ילד אחד' : `מקושרים לחשבון שלך ${ns.length} ילדים`}: ${ns.join(', ')}.`);
}
// round 47: "באיזה כיתה אני" / "מה הכיתה שלי" / a parent's "באיזה כיתה יואב" → the class (demo data, or Mashov's profile); unknown → null
function classAnswer(ctx, t) {
  const m = t.match(/^(באיזה|באיזו|איזה|מה|איזו) (ה)?כיתה (אני|שלי|של ([^ ]+)|([^ ]+))$/) || t.match(/^(מה|איזה) הכיתה (שלי|של ([^ ]+))$/);
  if (!m || ctx.role === 'teacher') return null;
  const nm = (m[4] || m[5] || (m.length === 4 ? m[3] : '') || '').replace(/^ל/, '');
  if (ctx.role === 'parent') {
    const kid = ctx.allowedStudentIds.map(id => STUDENTS.find(s => s.id === id)).filter(Boolean).find(s => !nm || firstName(s.name) === nm) ;
    if (!kid || ctx.live) return null;
    const c = CLASSES.find(c => c.id === kid.classId); return c ? reply(`${firstName(kid.name)} ${g(kid, 'לומד', 'לומדת')} בכיתה **${c.name}**.`) : null;
  }
  if (nm && !/^(אני|שלי)$/.test(nm)) return null;
  if (ctx.live) { const cls = LIVE.profile && LIVE.profile.cls; return cls ? reply(`לפי משוב, הכיתה שלך היא **${cls}**.`) : null; }
  const me = STUDENTS.find(s => s.id === ctx.userId), c = me && CLASSES.find(c => c.id === me.classId);
  return c ? reply(`הכיתה שלך: **${c.name}**.`) : null;
}
// a teacher's own lessons: a day ("מה יש לי מחר"), the next one ("השיעור הבא שלי"), or with one class ("מתי יש לי שיעור עם ט2")
function teacherScheduleAnswer(ctx, t) {
  const line = l => `${l.start}–${l.end} ${subjectName(l.subject)} · ${l.className}${l.room ? `${l.room ? ` (חדר ${l.room})` : ''}` : ''}${l.change ? ` – ${l.change.type || 'שינוי'}` : ''}`;
  const cls = findClass(t);
  // round 50: "כמה שיעורים יש לי השבוע" → the next 7 days, counted per day
  if (!cls && /(השבוע|בשבוע)/.test(t) && findDay(t) == null) {
    const days = []; for (let d = 0; d < 7; d++) { const r = T.teacherSchedule(ctx, { dayOffsetN: d }); if (!r.weekend && r.data.length) days.push([d, r]); }
    const n = days.reduce((a, [, r]) => a + r.data.length, 0);
    return reply(n ? `ב-7 הימים הקרובים יש לך **${n}** שיעורים ב-${days.length} ימים: ${days.map(([d, r]) => `${d === 0 ? 'היום' : d === 1 ? 'מחר' : `יום ${dayName(r.date)}`} ${r.data.length}`).join(', ')}.` : 'ב-7 הימים הקרובים אין לך שיעורים.');
  }
  // round 45: "מתי אני מסיימת היום" / "מתי אני מתחילה מחר" / "יש לי שיעור ראשון מחר" → the day's last / first lesson
  const edge = !cls && (/(מסיים|מסיימת|גומר|גומרת|שיעור אחרון|בשעה האחרונה)/.test(t) ? 'end' : /(מתחיל|מתחילה|שיעור ראשון|בשעה הראשונה)/.test(t) ? 'start' : '');
  if (edge) {
    const day = findDay(t) ?? 0, r = T.teacherSchedule(ctx, { dayOffsetN: day }), label = day === 0 ? 'היום' : day === 1 ? 'מחר' : `ביום ${dayName(r.date)}`;
    if (r.weekend) return reply(`${label} אין לימודים.`);
    if (!r.data.length) return reply(`${label} (${fmtDate(r.date)}) אין לך שיעורים.`);
    const l = edge === 'end' ? r.data[r.data.length - 1] : r.data[0];
    return reply(edge === 'end' ? `${label} השיעור האחרון שלך נגמר ב-**${l.end}**: ${line(l)}.` : `${label} השיעור הראשון שלך מתחיל ב-**${l.start}**: ${line(l)}.`);
  }
  if (cls || /(הבא|מתי)/.test(t) && findDay(t) == null) {   // the next lesson (with that class)
    const nowM = nowHM(), from = Math.max(0, findDay(t) ?? 0);   // round 50: from the day asked ("יש לי שיעור עם ז1 מחר")
    for (let d = from; d < from + 14; d++) {
      const r = T.teacherSchedule(ctx, { dayOffsetN: d });
      const l = r.data.find(x => (!cls || x.classId === cls) && (d > 0 || x.end > nowM));
      if (l) { const when = d === 0 ? 'היום' : d === 1 ? 'מחר' : `ביום ${dayName(r.date)} (${fmtDate(r.date)})`;
        const asked = findDay(t), an = asked === 0 ? 'היום' : asked === 1 ? 'מחר' : asked != null ? `ביום ${dayName(dayOffset(asked))}` : '';   // round 50: "יש לי שיעור עם ט2 מחר" and none that day → say so first
        return reply(`${asked != null && asked !== d ? `${an} אין לך שיעור${cls ? ` עם ${l.className}` : ''}. ` : ''}השיעור הבא שלך${cls ? ` עם ${l.className}` : ''}: ${when} ${line(l)}.`); }
    }
    return reply(cls ? 'לא מצאתי שיעור שלך עם הכיתה הזאת בשבועיים הקרובים.' : 'לא מצאתי שיעורים שלך בשבועיים הקרובים.');
  }
  const day = findDay(t) ?? 0, r = T.teacherSchedule(ctx, { dayOffsetN: day });
  const label = day === 0 ? 'היום' : day === 1 ? 'מחר' : `ביום ${dayName(r.date)}`;
  if (r.weekend) return reply(`${label} אין לימודים.`);
  if (!r.data.length) return reply(`${label} (${fmtDate(r.date)}) אין לך שיעורים.`);
  const n = r.data.length;
  return reply(`${label} (${fmtDate(r.date)}) יש לך ${n === 1 ? 'שיעור אחד' : `${n} שיעורים`}, ${r.data[0].start}–${r.data[n - 1].end}:\n${r.data.map(l => `• ${line(l)}`).join('\n')}`);
}
function perStudent(ctx, ids, fn) {
  if (ids.length === 1) return fn(ids[0]);
  const parts = ids.map(fn);
  return { text: parts.map((p, i) => { const fn = firstName(STUDENTS.find(s => s.id === ids[i]).name); return `**${fn}:** ${p.text.replace(new RegExp(`^${fn}: `), '')}`; }).join('\n\n'), cards: parts.flatMap(p => p.cards), chips: [] };
}
const nameOf = id => firstName(STUDENTS.find(s => s.id === id).name);
const childPrefix = (ctx, sid) => (ctx.role === 'parent' ? `ל${nameOf(sid)} ` : 'לך ');

// ---- answers (every fact comes from a tool result) ----
// items whose title is named in the question ("המבחן על המהפכה הצרפתית" → that exam)
const TITLE_STOP = new Set('מבחן מבחנים בוחן עבודה עבודות מטלה מטלות ציון ציונים דף תרגיל שאלות על של את עם הגשה הגשתי להגיש צריך צריכה מתי כבר קיבלתי מה כמה יש לי שלי האחרון האחרונה'.split(' '));
function byTitle(list, t) {
  const words = t.replace(/[?!.,:;()]/g, ' ').split(' ').map(w => w.replace(/^(ו|ה|ב|ל|מ|ש|כ|וה|וב|ול|שה|שב|בה|לה)(?=[\u0590-\u05FF]{3,})/, '')).filter(w => (w.length > 2 || /^\d+$/.test(w)) && !TITLE_STOP.has(w) && !VOCAB.common.has(w) && !findSubject(w));
  if (!words.length) return [];
  const score = x => words.filter(w => norm(x.title).split(' ').some(tw => tw === w || tw.replace(/^(ה|ו|ב|ל)/, '') === w)).length;
  const best = Math.max(0, ...list.map(score));
  return best ? list.filter(x => score(x) === best) : [];
}
function gradesAnswer(ctx, sid, subject, plural, t) {
  let r = T.getGrades(ctx, { studentId: sid, subject });
  if (!r.data.length) return reply(subject ? `עוד אין ציונים ב${subjectName(subject)} במערכת.` : 'עוד אין ציונים במערכת.');
  const named = byTitle(r.data, t);
  if (named.length) { r = { ...r, data: named }; subject = subject || named[0].subject; }
  const who0 = ctx.role === 'parent' ? `ל${nameOf(sid)} ` : '';
  // round 56: the report card itself is not in the data ("מה בתעודה שלי" gave the last exam) → say so, with the averages there are
  if (!named.length && /(^| )(ב|ה|ל)?ה?תעוד(ה|ות)( |$)/.test(t)) { const a = averageAnswer(ctx, sid, subject, subject ? '' : 'בכל מקצוע'); return { ...a, text: `את התעודה עצמה אין לי בנתונים. לפי הציונים שיש לי: ${a.text}` }; }
  // "איזה ציון קיבלתי אתמול" → that day (it asked "על איזה מקצוע?")
  if (/(^| )אתמול( |$)/.test(t)) {
    const y = dayOffset(-1).toDateString(), hit = r.data.filter(x => x.date && new Date(x.date).toDateString() === y), last = [...r.data].filter(x => x.date).sort((a, b) => new Date(b.date) - new Date(a.date))[0], inS = subject ? ` ב${subjectName(subject)}` : '';
    return reply(hit.length ? `אתמול ${hit.length === 1 ? 'נכנס' : 'נכנסו'} ${who0}${hit.length === 1 ? 'ציון אחד' : `${hit.length} ציונים`}${inS}: ${hit.map(x => `**${x.score ?? 'חסר ציון'}** ב${subjectName(x.subject)}`).join(', ')}.` : `אתמול לא נכנסו ${who0}ציונים${inS}.${last ? ` האחרון: **${last.score ?? 'חסר ציון'}** ב${subjectName(last.subject)} (${fmtDate(last.date)}).` : ''}`, { cards: (hit.length ? hit : last ? [last] : []).map(gr => ({ ...gr, gtype: gr.type, type: 'grade' })) });
  }
  // "כמה 100 קיבלתי" / "כמה פעמים קיבלתי 90" → how many grades of exactly that score (training 28.12: it asked "על איזה מקצוע?")
  const exact = t.match(/(^| )כמה (פעמים )?(קיבלתי |קיבל |קיבלה )?(\d{2,3})( |$)/) || (/(^| )כמה פעמים( |$)/.test(t) && t.match(/(^| )(קיבלתי|קיבל|קיבלה) (\d{2,3})( |$)/));
  if (exact && !/(פחות|מתחת|נמוך|מעל|יותר|גבוה)/.test(t)) {
    const n = +(exact[4] || exact[3]), hit = r.data.filter(x => x.score === n);
    const inSub = subject ? ` ב${subjectName(subject)}` : '', got = ctx.role === 'parent' ? `${nameOf(sid)} ${g(STUDENTS.find(s => s.id === sid), 'קיבל', 'קיבלה')}` : 'קיבלת';
    return reply(hit.length ? `${got} **${n}** ${hit.length === 1 ? 'פעם אחת' : `${hit.length} פעמים`}${inSub}${hit.length <= 5 ? ': ' + hit.map(x => subject ? fmtDate(x.date) : `${subjectName(x.subject)} (${fmtDate(x.date)})`).join(', ') : ''}.` : `עוד לא ${got} ${n}${inSub}.`, { cards: hit.slice(0, 6).map(x => ({ ...x, gtype: x.type, type: 'grade' })) });
  }
  // round 44: "כמה ציונים יש לי (במתמטיקה)" → counted (was: the last 5, no number); "… בכל מקצוע" / "באיזה מקצוע יש לי הכי הרבה ציונים" → per subject
  if (/(^| )כמה ציונים (יש|קיבלתי|קיבל|קיבלה)( |$)/.test(t) && !periodDays(t) && !/(מתחת|מעל|פחות|יותר|נכשל)/.test(t)) {
    const has = ctx.role === 'parent' ? `יש ל${nameOf(sid)}` : 'יש לך';
    if (/בכל מקצוע/.test(t) && !subject) {
      const by = {}; r.data.forEach(x => { by[x.subject] = (by[x.subject] || 0) + 1; });
      const rows = Object.entries(by).sort((a, b) => b[1] - a[1]), top = rows.filter(x => x[1] === rows[0][1]);
      return reply(`${has} ${r.data.length} ציונים. הכי הרבה ${top.length > 1 ? `– ${top.length} מקצועות בתיקו, ${rows[0][1]} בכל אחד: ${top.map(x => subjectName(x[0])).join(', ')}` : `ב${subjectName(rows[0][0])} (${rows[0][1]})`}.`, { cards: [{ type: 'list', title: 'ציונים בכל מקצוע', rows: rows.map(([k, n]) => [subjectName(k), String(n)]) }] });
    }
    const inSub = subject ? ` ב${subjectName(subject)}` : '';
    return reply(`${has} ${r.data.length === 1 ? 'ציון אחד' : `${r.data.length} ציונים`}${inSub} במערכת.`, { cards: r.data.slice(0, 6).map(x => ({ ...x, gtype: x.type, type: 'grade' })) });
  }
  const thr = t.match(/(פחות מ|מתחת ל|נמוך מ|מעל|יותר מ|גבוה מ)[- ]?(\d{1,3})/);
  if (thr) {
    const n = +thr[2], below = /(פחות|מתחת|נמוך)/.test(thr[1]);
    const hit = r.data.filter(x => !x.missing && (below ? pctOf(x) < n : pctOf(x) > n));
    return reply(hit.length ? `${hit.length === 1 ? 'יש' : `יש ${hit.length}`} ${who0}${hit.length === 1 ? 'ציון אחד' : 'ציונים'} ${below ? 'מתחת ל-' : 'מעל '}${n}${subject ? ` ב${subjectName(subject)}` : ''}:`
      : `אין ${who0}ציונים ${below ? 'מתחת ל-' : 'מעל '}${n}${subject ? ` ב${subjectName(subject)}` : ''}.${below ? emoji(ctx, ' 👍') : ''}`, { cards: hit.slice(0, 8).map(x => ({ ...x, gtype: x.type, type: 'grade' })) });
  }
  const dm = t.match(/(?:^| )ב?[- ]?(\d{1,2})[./ ](\d{1,2})(?= |$)/);   // "ב 20.11" (the dot may already be gone)
  if (dm && +dm[1] <= 31 && +dm[2] <= 12) {
    const on = r.data.filter(x => { const d = new Date(x.date); return d.getDate() === +dm[1] && d.getMonth() + 1 === +dm[2]; });
    if (!on.length) return reply(`אין ${who0}ציון מ-${+dm[1]}.${+dm[2]}${subject ? ` ב${subjectName(subject)}` : ''}.`);
    r = { ...r, data: on }; subject = subject || on[0].subject;
  }
  // round 36: "קיבלתי משהו חדש / יש ציונים חדשים" → the grades of the last 7 days (or: none, and the newest one)
  if (/(^| )(חדש|חדשים|חדשה)( |$)/.test(t) && !dm) {
    const fresh = r.data.filter(x => x.date && NOW - new Date(x.date) <= 7 * 864e5);
    const inS = subject ? ` ב${subjectName(subject)}` : '';
    if (!fresh.length) { const l = r.data.find(x => !x.missing && x.score != null) || r.data[0]; return reply(`בשבוע האחרון לא ${ctx.role === 'parent' ? `נכנסו ל${nameOf(sid)}` : 'נכנסו'} ציונים חדשים${inS}. האחרון: **${l.score ?? '–'}** ב${typeName(l.type)} "${l.title}" ב${subjectName(l.subject)} (${fmtDate(l.date)}).`, { cards: [{ ...l, gtype: l.type, type: 'grade' }] }); }
    return reply(`בשבוע האחרון ${fresh.length === 1 ? 'נכנס' : 'נכנסו'}${ctx.role === 'parent' ? ` ל${nameOf(sid)}` : ''} ${fresh.length === 1 ? 'ציון חדש אחד' : `${fresh.length} ציונים חדשים`}${inS}: ${fresh.slice(0, 5).map(x => { const sc = x.missing || x.score == null ? 'חסר ציון' : `**${x.score}**`; return subject ? `${sc} (${fmtDate(x.date)})` : `${subjectName(x.subject)} ${sc}`; }).join(', ')}.`, { cards: fresh.slice(0, 8).map(x => ({ ...x, gtype: x.type, type: 'grade' })) });
  }
  // "מה קיבלתי בבוחן / בעבודה" (no subject) → the newest grade of that kind
  // round 49: also with a subject – "מה הציון בעבודה בהיסטוריה" (it gave the exam); none of that kind there → say so
  const kind = (t.match(subject ? /(^| )ב(ה)?(בוחן|עבודה)( האחרון| האחרונה)?( ב[^ ]+)?$/ : /(^| )ב(ה)?(בוחן|עבודה)( האחרון| האחרונה)?$/) || [])[3];
  if (kind) { const k = kind === 'בוחן' ? 'quiz' : 'assignment', hit = r.data.filter(x => x.type === k);
    if (hit.length) { r = { ...r, data: hit }; subject = hit[0].subject; } else if (subject) return reply(`עוד אין ${who0}ציון ב${kind === 'בוחן' ? 'בוחן' : 'עבודה'} ב${subjectName(subject)}. האחרון שם: **${r.data[0].score ?? '–'}** ב${typeName(r.data[0].type)} "${r.data[0].title}" (${fmtDate(r.data[0].date)}).`, { cards: [{ ...r.data[0], gtype: r.data[0].type, type: 'grade' }] }); }
  // "which subject?" – but not for "the LAST test": that is the newest grade, whatever the subject (training 28.12)
  if (!subject && !plural && /(מבחן|קיבלתי|קיבל|הציון)/.test(t) && !/(^| )(ה)?(אחרון|אחרונה)( |$)/.test(t)) {
    const recent = r.data.slice(0, 3);
    const subs = [...new Set(recent.map(g => g.subject))];
    if (subs.length > 1) return reply('על איזה מקצוע? הציונים האחרונים הם ב:', { chips: subs.map(s => ctx.role === 'parent' ? `מה הציון האחרון ב${subjectName(s)}?` : `כמה קיבלתי ב${subjectName(s)}?`) });
  }
  let list = plural ? r.data.slice(0, 5) : r.data.slice(0, 1);
  // "כמה ציונים קיבלתי החודש / השבוע" – the grades of that period, counted (training 28.12: it showed the last 5, no number)
  const pd = plural ? periodDays(t) : 0, inPeriod = pd && pd < 365 ? r.data.filter(x => x.date && NOW - new Date(x.date) <= pd * 864e5) : null;
  if (inPeriod) list = inPeriod.slice(0, 12);
  const g0 = list[0];
  const who = ctx.role === 'parent' ? `${nameOf(sid)} ${g(STUDENTS.find(s => s.id === sid), 'קיבל', 'קיבלה')}` : 'קיבלת';
  let text;
  if (!plural) {
    text = g0.missing ? `ב${typeName(g0.type)} "${g0.title}" ב${subjectName(g0.subject)} (${fmtDate(g0.date)}) עוד **חסר ציון** – במערכת רשום 0, כנראה שהוא עוד לא הוזן או שהעבודה לא הוגשה.`
      : `${who} **${g0.score}** ב${typeName(g0.type)} "${g0.title}" ב${subjectName(g0.subject)} (${fmtDate(g0.date)}).`;
    if (ctx.role === 'student' && g0.score >= 85 && Tone.praises(ctx)) text += ` כל הכבוד!${emoji(ctx, '🎉')}`;
  } else {
    const pName = pd === 1 ? 'היום' : pd === 7 ? 'בשבוע האחרון' : 'בחודש האחרון', inS = subject ? ` ב${subjectName(subject)}` : '';
    text = inPeriod ? (inPeriod.length ? `${pName} ${ctx.role === 'parent' ? `${nameOf(sid)} ${g(STUDENTS.find(s => s.id === sid), 'קיבל', 'קיבלה')}` : 'קיבלת'} ${inPeriod.length === 1 ? 'ציון אחד' : `${inPeriod.length} ציונים`}${inS}:` : `${pName} לא נכנסו ${who0}ציונים${inS}.`)
      : subject ? `הציונים האחרונים ב${subjectName(subject)}:` : 'הציונים האחרונים:';
  }
  return reply(text, { cards: list.map(gr => ({ ...gr, gtype: gr.type, type: 'grade' })) });
}
const typeName = t => ({ exam: 'מבחן', quiz: 'בוחן', assignment: 'עבודה' }[t] || 'מבחן');

function averageAnswer(ctx, sid, subject, t = '') {
  // round 53: two or more subjects named ("הממוצע שלי בהיסטוריה ובמתמטיקה") → each one's average (only the first was answered)
  const many = subject ? [...new Set(t.split(' ').map(w => findSubjectId(` ${w} `)).filter(Boolean))] : [];
  if (many.length > 1 && many.includes(subject)) {
    const rows = many.map(s => { const a = T.graded(T.getGrades(ctx, { studentId: sid, subject: s }).data).map(x => x.score); return [subjectName(s), a.length ? Math.round(a.reduce((p, q) => p + q, 0) / a.length) : null, a.length]; });
    return reply(`${ctx.role === 'parent' ? `${nameOf(sid)}: ` : ''}הממוצע הפשוט: ${rows.map(([n, v]) => `${n} ${v == null ? '– אין ציונים' : `**${v}**`}`).join(' · ')}. הממוצע הרשמי בתעודה עשוי להיות משוקלל אחרת.`, { cards: [{ type: 'list', title: 'ממוצע לפי מקצוע', rows: rows.map(([n, v, c]) => [n, v == null ? 'אין ציונים' : `${v} (${c === 1 ? 'ציון אחד' : `${c} ציונים`})`]) }] });
  }
  const r0 = T.getGrades(ctx, { studentId: sid, subject }), r = { ...r0, data: T.graded(r0.data) };
  if (!r.data.length) return reply('אין מספיק ציונים לחישוב ממוצע.');
  // round 36: "מה הממוצע שלי בכל מקצוע / לפי מקצוע" → one average per subject (it gave only the overall one)
  if (!subject && /(בכל מקצוע|לפי מקצוע|לפי מקצועות|בכל אחד מהמקצועות|של כל מקצוע|לכל מקצוע)/.test(t)) {
    const by = {}; for (const x of r.data) (by[x.subject] = by[x.subject] || []).push(x.score);
    const rows = Object.entries(by).map(([s, a]) => [subjectName(s), Math.round(a.reduce((p, q) => p + q, 0) / a.length), a.length]).sort((a, b) => b[1] - a[1]);
    return reply(`${ctx.role === 'parent' ? `${nameOf(sid)}: ` : ''}הממוצע בכל מקצוע (ממוצע פשוט של הציונים): ${rows.map(x => `${x[0]} **${x[1]}**`).join(' · ')}.`, { cards: [{ type: 'list', title: 'ממוצע לפי מקצוע', rows: rows.map(x => [x[0], `${x[1]} (${x[2]} ציונים)`]) }] });
  }
  // round 51: "הממוצע שלי במבחנים (בלבד)" / "בבחנים" / "בעבודות" → only that kind of grade (it gave the overall average)
  const kindM = t.match(/(^| )ב(מבחנים|בחנים|בוחנים|עבודות)( בלבד| רק| בלבדם)?( |$)/), kindT = kindM && { 'מבחנים': 'exam', 'בחנים': 'quiz', 'בוחנים': 'quiz', 'עבודות': 'assignment' }[kindM[2]];
  if (kindT) {
    const k = r.data.filter(x => x.type === kindT), inS = subject ? ` ב${subjectName(subject)}` : '';
    if (!k.length) return reply(`אין ${ctx.role === 'parent' ? `ל${nameOf(sid)} ` : ''}ציונים ב${kindM[2]}${inS}.`);
    const av = Math.round(k.reduce((a, b) => a + b.score, 0) / k.length);
    return reply(`${ctx.role === 'parent' ? `${nameOf(sid)}: ` : ''}הממוצע הפשוט ב${kindM[2]}${inS} הוא **${av}** (${k.length === 1 ? 'ציון אחד' : `${k.length} ציונים`}: ${k.slice(0, 6).map(x => x.score).join(', ')}${k.length > 6 ? '…' : ''}).`, { cards: [{ type: 'stat', label: `ממוצע ב${kindM[2]}${inS}`, value: av, source: r0.source, fetchedAt: r0.fetchedAt }] });
  }
  const avg = Math.round(r.data.reduce((a, b) => a + b.score, 0) / r.data.length);
  const scope = subject ? `ב${subjectName(subject)}` : 'בכל המקצועות';
  // round 54: "הממוצע שלי מעל 80?" → yes / no first
  const lim = t.match(/(^| )ממוצע(?: [^ ]+){0,3} (מעל|מתחת ל|גבוה מ|נמוך מ|יותר מ|פחות מ)[- ]?(\d{2,3})( |$)/) || t.match(/(^| )הממוצע(?: [^ ]+){0,3} (מעל|מתחת ל|גבוה מ|נמוך מ|יותר מ|פחות מ)[- ]?(\d{2,3})( |$)/);
  const yes = lim ? ((/(מעל|גבוה|יותר)/.test(lim[2]) ? avg > +lim[3] : avg < +lim[3]) ? 'כן. ' : 'לא. ') : '';
  const text = `${yes}${ctx.role === 'parent' ? `${nameOf(sid)}: ` : ''}הממוצע הפשוט ${scope} הוא **${avg}** (${r.data.length} ציונים: ${r.data.slice(0, 6).map(x => x.score).join(', ')}${r.data.length > 6 ? '…' : ''}).` +
    (wantsShort(ctx) ? '' : ' הממוצע הרשמי בתעודה עשוי להיות משוקלל אחרת.');
  return reply(text, { cards: [{ type: 'stat', label: `ממוצע ${scope}`, value: avg, source: r.source, fetchedAt: r.fetchedAt }] });
}

function assignmentsAnswer(ctx, sid, subject, t) {
  // 28.12 (training): "כמה מטלות יש לי החודש" answered with the WEEK – a month question gets the next 31 days, said as "החודש"
  const month = /(^| )(החודש|בחודש|לחודש)( |$)/.test(t);
  const week = !month && (/(השבוע|הקרוב|מחר|היום)/.test(t) || !/(כל)/.test(t));
  const all = T.getAssignments(ctx, { studentId: sid, subject });
  const named = byTitle(all.data, t);
  // round 54: "כמה מטלות יש לי לשבוע הבא" gave this week → what is due next Sunday–Saturday
  if (!named.length && /(^| )(ב|ל|ה)?שבוע (ה)?הבא( |$)/.test(t)) {
    const w = weekWindow('בשבוע הבא'), nx = all.data.filter(a => a.status !== 'submitted' && a.due && new Date(a.due) >= w.from && new Date(a.due) < w.to).sort((a, b) => new Date(a.due) - new Date(b.due)), has = ctx.role === 'parent' ? `ל${nameOf(sid)}` : 'לך', inS = subject ? ` ב${subjectName(subject)}` : '';
    return reply(nx.length ? `בשבוע הבא (${fmtDate(w.from)}–${fmtDate(new Date(w.to.getTime() - 864e5))}) יש ${has} ${nx.length === 1 ? 'מטלה אחת' : `${nx.length} מטלות`}${inS} להגשה:` : `לשבוע הבא אין ${has} מטלות${inS} להגשה.${emoji(ctx, ' ✅')}`, { cards: nx.slice(0, 6).map(a => ({ type: 'assignment', ...a })) });
  }
  // round 40: "הגשתי את כל המטלות? / יואב הגיש את כל העבודות" → yes, or "not yet" + what is still open (it listed what was handed in)
  if (!named.length && /(^| )(הגשתי|הגיש|הגישה|הגישו) את כל ה(מטלות|עבודות|שיעורים|תרגילים)/.test(t)) {
    const open = all.data.filter(a => a.status !== 'submitted'), who = ctx.role === 'parent' ? nameOf(sid) : '';
    const late = open.filter(a => a.due && new Date(a.due) < NOW);
    if (!open.length) return reply(`כן${who ? `, ${who} ${g(STUDENTS.find(s2 => s2.id === sid), 'הגיש', 'הגישה')}` : ', הגשת'} את כל המטלות${subject ? ` ב${subjectName(subject)}` : ''}.${emoji(ctx, ' ✅')}`);
    return reply(`עוד לא – ${who ? `ל${who} ` : ''}${open.length === 1 ? 'מטלה אחת עוד פתוחה' : `${open.length} מטלות עוד פתוחות`}${late.length ? `, ${late.length === 1 ? 'אחת מהן' : `${late.length} מהן`} אחרי מועד ההגשה` : ''}:`, { cards: open.slice(0, 6).map(a => ({ type: 'assignment', ...a })) });
  }
  // round 35: "מתי ההגשה הבאה / מה ההגשה הקרובה" → the one open assignment due soonest, with its date
  if (!named.length && /(^| )(ה)?(הגשה|מטלה|עבודה) (ה)?(הבאה|הקרובה)( |$)/.test(t)) {
    const open = all.data.filter(a => a.status !== 'submitted' && a.due && new Date(a.due) >= dayOffset(0)).sort((a, b) => new Date(a.due) - new Date(b.due));
    if (!open.length) return reply(`אין ${ctx.role === 'parent' ? `ל${nameOf(sid)} ` : 'לך '}מטלות פתוחות להגשה${subject ? ` ב${subjectName(subject)}` : ''}.${emoji(ctx, ' ✅')}`);
    const a = open[0], d = Math.round((new Date(new Date(a.due).toDateString()) - new Date(NOW.toDateString())) / 864e5);
    const when = d === 0 ? 'היום' : d === 1 ? 'מחר' : `ביום ${dayName(a.due)} (${fmtDate(a.due)}) – בעוד ${d} ימים`;
    return reply(`ההגשה הבאה: **"${a.title}"** (${subjectName(a.subject)}) – ${when}.`, { cards: [{ type: 'assignment', ...a }] });
  }
  if (named.length) {   // a specific assignment was named – answer about it, submitted or not
    const a = named[0];
    const st = a.status === 'submitted' ? 'כבר הוגשה ✓' : a.due && new Date(a.due) < NOW ? 'לא הוגשה ועבר מועד ההגשה' : a.due ? `צריך להגיש עד יום ${dayName(a.due)} ${fmtDate(a.due)}` : 'אין לה תאריך הגשה';
    // "הגשתי את…?" / "דנה הגישה את…?" → yes or no first
    const asked = /(^| )(הגשתי|הגיש|הגישה|הוגשה|הוגש)( |$)/.test(t) && !/(מתי|עד מתי|לא הגשתי)/.test(t);
    const yesNo = asked ? (a.status === 'submitted' ? 'כן. ' : 'עוד לא. ') : '';
    return reply(`${yesNo}"${a.title}" (${subjectName(a.subject)}): ${st}.`, { cards: named.slice(0, 3).map(x => ({ type: 'assignment', ...x })) });
  }
  if (subject && !all.data.length) return reply(`אין ${childPrefix(ctx, sid)}מטלות ב${subjName(subject)}.${emoji(ctx, '✅')}`);
  // "העבודה בהיסטוריה כבר הוגשה?" – about the subject's nearest assignment: yes or no first
  if (subject && /(^| )(הגשתי|הגיש|הגישה|הוגשה|הוגש)( |$)/.test(t) && !/(מתי|עד מתי|לא הגשתי|לא הגיש)/.test(t)) {
    const open = all.data.filter(a => a.status !== 'submitted').sort((a, b) => new Date(a.due || 0) - new Date(b.due || 0));
    const a = open[0] || all.data[0];
    const st = a.status === 'submitted' ? 'כבר הוגשה ✓' : a.due && new Date(a.due) < NOW ? 'לא הוגשה ועבר מועד ההגשה' : a.due ? `צריך להגיש עד יום ${dayName(a.due)} ${fmtDate(a.due)}` : 'אין לה תאריך הגשה';
    return reply(`${a.status === 'submitted' ? 'כן' : 'עוד לא'}. "${a.title}" (${subjectName(a.subject)}): ${st}.`, { cards: [{ type: 'assignment', ...a }] });
  }
  if (subject && !all.data.some(a => a.status !== 'submitted') && all.data.length) {
    const a = all.data[0];
    return reply(`ב${subjectName(subject)} אין ${childPrefix(ctx, sid)}מטלות פתוחות – "${a.title}" ${a.status === 'submitted' ? 'כבר הוגשה ✓' : 'פתוחה'}.`, { cards: all.data.slice(0, 3).map(x => ({ type: 'assignment', ...x })) });
  }
  if (/(לא הגשתי|שלא הגשתי|לא הוגש|לא הגיש)/.test(t)) {
    const miss = all.data.filter(a => a.status !== 'submitted');
    return reply(miss.length ? `${miss.length === 1 ? 'מטלה אחת' : `${miss.length} מטלות`} ${ctx.role === 'parent' ? `ש${nameOf(sid)} עוד לא ${g(STUDENTS.find(s => s.id === sid), 'הגיש', 'הגישה')}` : 'שעוד לא הגשת'}:` : `${ctx.role === 'parent' ? nameOf(sid) + ' ' + g(STUDENTS.find(s => s.id === sid), 'הגיש', 'הגישה') : 'הגשת'} הכול.${emoji(ctx, ' ✅')}`, { cards: miss.map(x => ({ type: 'assignment', ...x })) });
  }
  // "מה הגשתי השבוע" → what WAS handed in (training 28.12: it listed what is still open)
  if (/(^| )(הגשתי|הגיש|הגישה|הוגשו|שהגשתי)( |$)/.test(t) && !/(לא|עוד לא|מתי|עד מתי)/.test(t)) {
    const pd = periodDays(t, 0), done = all.data.filter(a => a.status === 'submitted' && (!pd || !a.submittedAt || NOW - new Date(a.submittedAt) <= pd * 864e5));
    // round 53: "כמה מטלות הגשתי באיחור" (it counted everything handed in) → by the hand-in date, or said plainly that it is not known
    if (/(^| )(באיחור|מאוחר)( |$)/.test(t)) {
      const who = ctx.role === 'parent' ? `${nameOf(sid)} ${g(STUDENTS.find(s => s.id === sid), 'הגיש', 'הגישה')}` : 'הגשת', known = done.filter(a => a.submittedAt && a.due), end = x => { const d = new Date(x); d.setHours(23, 59, 59); return d; };
      if (!known.length) return reply(`מתי כל מטלה הוגשה אין לי בנתונים, אז אי אפשר לדעת מה הוגש באיחור.`);
      const lt = known.filter(a => new Date(a.submittedAt) > end(a.due));
      return reply(lt.length ? `${who} באיחור ${lt.length === 1 ? 'מטלה אחת' : `${lt.length} מטלות`}:` : `לא מצאתי מטלות ש${who} באיחור.`, { cards: lt.slice(0, 6).map(a => ({ type: 'assignment', ...a })) });
    }
    const dated = done.some(a => a.submittedAt);   // the data may not say WHEN it was handed in → no period word then (never claim "השבוע")
    const when = dated ? ({ 0: '', 1: ' היום', 7: ' השבוע', 30: ' החודש', 365: ' השנה' }[pd] ?? '') : '';
    const who = ctx.role === 'parent' ? `${nameOf(sid)} ${g(STUDENTS.find(s => s.id === sid), 'הגיש', 'הגישה')}` : 'הגשת';
    return reply(done.length ? `${when ? when.trim() + ' ' : ''}${who} ${done.length === 1 ? 'מטלה אחת' : `${done.length} מטלות`}${subject ? ` ב${subjName(subject)}` : ''}:` : `לא מצאתי מטלות ש${who}${when}.`, { cards: done.slice(0, 6).map(a => ({ type: 'assignment', ...a })) });
  }
  // "יש לי משהו להגיש היום" → due today
  if (/(^| )(היום|להיום)( |$)/.test(t) && !/(מחר|למחר)/.test(t)) {
    const td = all.data.filter(a => a.status !== 'submitted' && a.due && new Date(a.due).toDateString() === NOW.toDateString());
    const inSub = subject ? ` ב${subjName(subject)}` : '', has = ctx.role === 'parent' ? `יש ל${nameOf(sid)}` : 'יש לך';
    const nxt = all.data.filter(a => a.status !== 'submitted' && a.due && new Date(a.due) > NOW).sort((a, b) => new Date(a.due) - new Date(b.due))[0];
    return reply(td.length ? `היום ${has} ${td.length === 1 ? 'מטלה אחת' : `${td.length} מטלות`}${inSub} להגשה:` : `היום אין ${childPrefix(ctx, sid)}מטלות${inSub} להגשה.${nxt ? ` הבאה: "${nxt.title}" (${subjectName(nxt.subject)}) – עד יום ${dayName(nxt.due)} ${fmtDate(nxt.due)}.` : ''}`, { cards: (td.length ? td : nxt ? [nxt] : []).map(a => ({ type: 'assignment', ...a })) });
  }
  if (/(מחר|למחר)/.test(t)) {
    const tm = all.data.filter(a => a.status !== 'submitted' && a.due && new Date(a.due).toDateString() === dayOffset(1).toDateString());
    const inSub = subject ? ` ב${subjName(subject)}` : '';
    return reply(tm.length ? `למחר ${ctx.role === 'parent' ? `יש ל${nameOf(sid)}` : 'יש לך'} ${tm.length === 1 ? 'מטלה אחת' : `${tm.length} מטלות`}${inSub} להגשה:` : `אין ${childPrefix(ctx, sid)}מטלות${inSub} להגשה מחר.${emoji(ctx, '✅')}`, { cards: tm.map(x => ({ type: 'assignment', ...x })) });
  }
  // "מה צריך להגיש עד יום חמישי" → only what is due by the end of that day
  const byDay = /(^| )עד (יום )?(ראשון|שני|שלישי|רביעי|חמישי|שישי)( |$)/.test(t) ? findDay(t) : null;
  if (byDay != null && byDay > 0) {
    const end = dayOffset(byDay); end.setHours(23, 59, 59, 999);
    const due = all.data.filter(a => a.status !== 'submitted' && a.due && new Date(a.due) >= NOW && new Date(a.due) <= end).sort((a, b) => new Date(a.due) - new Date(b.due));
    const dn = `יום ${dayName(end)}`, inSub = subject ? ` ב${subjName(subject)}` : '';
    return reply(due.length ? `עד ${dn} ${ctx.role === 'parent' ? `יש ל${nameOf(sid)}` : 'יש לך'} ${due.length === 1 ? 'מטלה אחת' : `${due.length} מטלות`}${inSub} להגשה:` : `אין ${childPrefix(ctx, sid)}מטלות${inSub} להגשה עד ${dn}.${emoji(ctx, '✅')}`, { cards: due.map(a => ({ type: 'assignment', ...a })) });
  }
  // round 44: "יש שיעורי בית לראשון" / "מה יש להגיש ליום שני" / "להגיש ביום חמישי" → only what is due ON that day (was: the whole week)
  const onDay = byDay == null && /(^| )(ל|ב)(יום )?(ראשון|שני|שלישי|רביעי|חמישי|שישי)( |$)/.test(t) && !/(^| )(עד|מאז|מ)(יום )?(ראשון|שני|שלישי|רביעי|חמישי|שישי)( |$)/.test(t) ? findDay(t) : null;
  if (onDay != null && onDay > 0) {
    const d = dayOffset(onDay), inSub = subject ? ` ב${subjName(subject)}` : '', dn = `יום ${dayName(d)} (${fmtDate(d)})`;
    const due = all.data.filter(a => a.status !== 'submitted' && a.due && new Date(a.due).toDateString() === d.toDateString());
    return reply(due.length ? `ל${dn} ${ctx.role === 'parent' ? `יש ל${nameOf(sid)}` : 'יש לך'} ${due.length === 1 ? `מטלה אחת${inSub} להגשה: "${due[0].title}"` : `${due.length} מטלות${inSub} להגשה:`}` : `אין ${childPrefix(ctx, sid)}מטלות${inSub} להגשה ב${dn}.${emoji(ctx, '✅')}`, { cards: due.map(a => ({ type: 'assignment', ...a })) });
  }
  const r = { ...all, data: all.data.filter(a => a.status !== 'submitted') };
  const late = r.data.filter(a => a.due && new Date(a.due) < NOW);
  const span = month ? 31 : 7;
  const upcoming = r.data.filter(a => !a.due || (new Date(a.due) >= NOW && (!(week || month) || new Date(a.due) - NOW < span * 864e5)));
  if (/איחור/.test(t)) {   // "יש לי מטלות באיחור?" – answer exactly that
    const txt = late.length ? `יש ${childPrefix(ctx, sid)}${late.length === 1 ? 'מטלה אחת' : `${late.length} מטלות`} באיחור – עבר מועד ההגשה ולא ${late.length === 1 ? 'הוגשה' : 'הוגשו'}.` : `אין ${childPrefix(ctx, sid)}מטלות באיחור.${emoji(ctx, '✅')}${upcoming.length ? ` יש ${upcoming.length} מטלות פתוחות השבוע.` : ''}`;
    return reply(txt, { cards: [...late, ...upcoming].slice(0, 6).map(a => ({ type: 'assignment', ...a })) });
  }
  if (!late.length && !upcoming.length) return reply(`אין ${childPrefix(ctx, sid)}מטלות פתוחות${month ? ' החודש' : week ? ' השבוע' : ''}.${emoji(ctx, '✅')}`);
  const inSub = subject ? ` ב${subjName(subject)}` : '';
  const one = upcoming.length === 1 && upcoming[0].due ? `: "${upcoming[0].title}" – עד יום ${dayName(upcoming[0].due)} ${fmtDate(upcoming[0].due)}` : '';   // "מה הדדליין של העבודה בהיסטוריה" – the date in the answer itself
  let text = upcoming.length ? `יש ${childPrefix(ctx, sid)}${upcoming.length === 1 ? 'מטלה אחת' : `${upcoming.length} מטלות`}${inSub} להגשה${month ? ' החודש' : week ? ' השבוע' : ''}${one}.` : '';
  if (late.length) text += `${text ? ' ' : ''}שימו לב: ${late.length === 1 ? 'מטלה אחת עברה' : late.length + ' מטלות עברו'} את מועד ההגשה ולא ${late.length === 1 ? 'הוגשה' : 'הוגשו'}.`;
  return reply(text, { cards: [...late, ...upcoming].map(a => ({ type: 'assignment', ...a })) });
}

function scheduleAnswer(ctx, sid, d) {
  const r = T.getSchedule(ctx, { studentId: sid, dayOffsetN: d });
  const label = d === 0 ? 'היום' : d === 1 ? 'מחר' : d === -1 ? 'אתמול' : dayName(r.date) === 'שבת' ? 'בשבת' : `ביום ${dayName(r.date)}`;
  // 30.12: Mashov's timetable (calendar events) – say the lessons like any timetable ("יש לך 6 שיעורים, 08:00–13:20"), keep its card
  if (r.calendar && LIVE.source === 'משוב' && r.events.length) {
    const ls = asLessons(r).data.filter(l => !(l.change && l.change.kind === 'cancelled'));
    if (ls.length) return reply(`${label} (${fmtDate(r.date)}) יש ${ctx.role === 'parent' ? `ל${nameOf(sid)}` : 'לך'} ${ls.length === 1 ? 'שיעור אחד' : `${ls.length} שיעורים`}, ${ls[0].start}–${ls[ls.length - 1].end}.`, { cards: [{ type: 'events', date: r.date, events: r.events }] });
  }
  if (r.calendar) return r.events.length
    ? reply(`${label} (${fmtDate(r.date)}) יש ביומן שלך ${r.events.length} אירועים.`, { cards: [{ type: 'events', date: r.date, events: r.events }] })
    : reply(LIVE.source === 'משוב' ? `${label} (${fmtDate(r.date)}) אין ${ctx.role === 'parent' ? `ל${nameOf(sid)} ` : 'לך '}שיעורים במערכת.` : `${label} (${fmtDate(r.date)}) אין אירועים ביומן שלך.`);
  if (r.weekend) return reply(`${label}${/^ב/.test(label) ? '' : ` (${dayName(r.date) === 'שבת' ? 'שבת' : `יום ${dayName(r.date)}`})`} אין${ctx.role === 'parent' ? ` ל${nameOf(sid)}` : ''} לימודים.`, { chips: ['מה יש ביום ראשון?'] });
  const changes = r.data.filter(l => l.change);
  const past = d < 0, has = past ? 'היו' : 'יש';   // "אתמול היו לך…"
  let text = `${label} (${/^ב?יום /.test(label) ? '' : `יום ${dayName(r.date)}, `}${fmtDate(r.date)}) ${ctx.role === 'parent' ? `${has} ל${nameOf(sid)}` : `${has} לך`} ${r.data.length} שיעורים, ${r.data[0].start}–${r.data[r.data.length - 1].end}.`;
  if (changes.length) text += ` ${changes.length === 1 ? 'יש שינוי אחד' : `יש ${changes.length} שינויים`} – מסומן בכתום.`;
  return reply(text, { cards: [{ type: 'schedule', studentId: sid, date: r.date, lessons: r.data, source: r.source, fetchedAt: r.fetchedAt }] });
}

// "השבוע" / "החודש" / "היום" / "השנה" in a question → how many days back
// a period named in the question; otherwise 0 = all the time (the whole school year)
function periodDays(t, def = 0) {
  if (/(^| )(היום|הבוקר)( |$)/.test(t)) return 1;
  if (/(השבוע|בשבוע האחרון|שבוע)/.test(t)) return 7;
  if (/(החודש|בחודש האחרון|חודש)/.test(t)) return 30;
  if (/(השנה|מתחילת השנה|בשנה)/.test(t)) return 365;
  return def;
}
const examLabel = x => `${x.kind === 'quiz' ? 'בוחן' : x.title || 'מבחן'}${x.subject ? ` ב${subjectName(x.subject)}` : ''}`;
// "מה המטלה הכי דחופה": the open assignment with the nearest due date
function urgentAnswer(ctx, sid, sub) {
  const list = T.getAssignments(ctx, { studentId: sid, subject: sub, status: 'pending' }).data.filter(a => a.due && new Date(a.due) > NOW);
  const who = ctx.role === 'parent' ? `ל${nameOf(sid)} ` : 'לך ';
  if (!list.length) return reply(`אין ${who}מטלות פתוחות עם תאריך הגשה.${emoji(ctx, '🙂')}`);
  const a = list[0];
  return reply(`הכי דחופה: **${a.title}** ב${subjectName(a.subject)} – להגיש ביום ${dayName(a.due)} (${fmtDate(a.due)}).`, { cards: list.slice(0, 3).map(x => ({ ...x, type: 'assignment' })) });
}
// upcoming tests (משוב / the class calendar): "מתי המבחן הבא", "יש לי מבחן השבוע", "מתי יש לדנה מבחן במתמטיקה"
// calendar windows: "השבוע" = until this Saturday, "שבוע הבא" = next Sunday–Saturday, "מחר" = tomorrow
function weekWindow(t) {
  const d0 = new Date(NOW); d0.setHours(0, 0, 0, 0);
  const sunday = new Date(d0.getTime() - d0.getDay() * 864e5), day = n => new Date(sunday.getTime() + n * 864e5);
  if (/(שבוע הבא|בשבוע הבא)/.test(t)) return { from: day(7), to: day(14), days: 14, when: 'בשבוע הבא' };
  if (/(השבוע|בשבוע)/.test(t)) return { from: NOW, to: day(7), days: 7, when: 'השבוע' };
  if (/(^| )מחר( |$)/.test(t)) return { from: new Date(d0.getTime() + 864e5), to: new Date(d0.getTime() + 2 * 864e5), days: 2, when: 'מחר' };
  // round 44: a named day ("יש מבחן ביום חמישי", "יש לי מבחן לראשון") → that day only (was: the whole month)
  const nd = /(^| )(ב|ל)?(יום )?(ראשון|שני|שלישי|רביעי|חמישי|שישי)( |$)/.test(t) && !/(^| )(עד|מאז|מ)(יום )?(ראשון|שני|שלישי|רביעי|חמישי|שישי)( |$)/.test(t) ? findDay(t) : null;
  if (nd != null && nd > 0) { const f = new Date(d0.getTime() + nd * 864e5); return { from: f, to: new Date(f.getTime() + 864e5), days: nd + 1, when: `ביום ${dayName(f)} (${fmtDate(f)})` }; }
  return { from: NOW, to: new Date(NOW.getTime() + 30 * 864e5), days: 30, when: 'בחודש הקרוב' };
}
function examsAnswer(ctx, sid, t, sub) {
  const w = weekWindow(t);
  // round 52: a named month ("איזה מבחנים יש לי בינואר") → that month only, from today on
  const mi = ['ינואר', 'פברואר', 'מרץ', 'אפריל', 'מאי', 'יוני', 'יולי', 'אוגוסט', 'ספטמבר', 'אוקטובר', 'נובמבר', 'דצמבר'].findIndex(m => new RegExp(`(^| )(ב|ל|של )?${m}( |$)`).test(t));
  if (mi >= 0) { const y = NOW.getFullYear() + (mi < NOW.getMonth() ? 1 : 0), a = new Date(y, mi, 1); w.from = a > NOW ? a : NOW; w.to = new Date(y, mi + 1, 1); w.days = Math.min(120, Math.ceil((w.to - NOW) / 864e5)); w.when = `ב${['ינואר', 'פברואר', 'מרץ', 'אפריל', 'מאי', 'יוני', 'יולי', 'אוגוסט', 'ספטמבר', 'אוקטובר', 'נובמבר', 'דצמבר'][mi]}`; }
  let list = T.getUpcomingTests(ctx, { studentId: sid, days: mi >= 0 ? w.days : 30 }).data.filter(x => new Date(x.date) >= w.from && new Date(x.date) < w.to);
  if (sub) list = list.filter(x => x.subject === sub || subjectName(x.subject) === sub);
  const who = ctx.role === 'parent' ? `ל${nameOf(sid)} ` : 'לך ';
  const when = w.when;
  if (!list.length) return reply(`אין ${who}${sub ? `מבחן ב${subjectName(sub)} ` : 'מבחנים '}${when}.${emoji(ctx, '🙂')}`);
  // round 52: "יש לי שני מבחנים באותו יום?" → yes with the day / no
  if (/(באותו יום|באותו היום|ביום אחד)/.test(t)) {
    const by = {}; list.forEach(e => (by[new Date(e.date).toDateString()] ||= []).push(e)); const two = Object.values(by).filter(a => a.length > 1);
    return reply(two.length ? `כן: ${two.map(a => `ביום ${dayName(a[0].date)} (${fmtDate(a[0].date)}) יש ${who}${a.map(examLabel).join(' וגם ')}`).join('; ')}.` : `לא. ${w.when} אין ${who}שני מבחנים באותו יום.`, { cards: [{ type: 'list', title: 'מבחנים קרובים', rows: list.map(e => [examLabel(e), `${dayName(e.date)} ${fmtDate(e.date)}`]) }] });
  }
  const x = list[0];
  // round 35: how far it is ("כמה ימים עד המבחן") – said for the nearest one
  const dd = Math.round((new Date(new Date(x.date).toDateString()) - new Date(NOW.toDateString())) / 864e5);
  const far = dd === 0 ? ' – היום' : dd === 1 ? ' – מחר' : dd > 1 ? ` – בעוד ${dd} ימים` : '';
  const text = list.length === 1 ? `יש ${who}${examLabel(x)} ביום ${dayName(x.date)} (${fmtDate(x.date)})${far}.`
    : `יש ${who}${list.length} מבחנים ${when}. הקרוב: ${examLabel(x)} ביום ${dayName(x.date)} (${fmtDate(x.date)})${far}.`;
  return reply(text, { cards: [{ type: 'list', title: 'מבחנים קרובים', rows: list.map(e => [examLabel(e), `${dayName(e.date)} ${fmtDate(e.date)}`]) }] });
}
// "מה יש לי השבוע": tests and assignments due in the next 7 days
function weekAnswer(ctx, sid) {
  const w = weekWindow('השבוע'), inWeek = d => d && new Date(d) >= w.from && new Date(d) < w.to;
  const tests = T.getUpcomingTests(ctx, { studentId: sid, days: 7 }).data.filter(x => inWeek(x.date));
  const due = T.getAssignments(ctx, { studentId: sid, status: 'pending', dueWithinDays: 7 }).data.filter(a => inWeek(a.due));
  const who = ctx.role === 'parent' ? `ל${nameOf(sid)} ` : 'לך ';
  if (!tests.length && !due.length) return reply(`השבוע אין ${who}מבחנים או הגשות.${emoji(ctx, '🙂')}`);
  const parts = [tests.length ? (tests.length === 1 ? 'מבחן אחד' : `${tests.length} מבחנים`) : '', due.length ? (due.length === 1 ? 'הגשה אחת' : `${due.length} הגשות`) : ''].filter(Boolean);   // round 46: "מבחן אחד" (was "1 מבחן")
  return reply(`השבוע יש ${who}${parts.join(parts[1] && /^\d/.test(parts[1]) ? ' ו-' : ' ו')}:`, { cards: [{ type: 'list', title: 'השבוע', rows: [
    ...tests.map(e => [examLabel(e), `${dayName(e.date)} ${fmtDate(e.date)}`]), ...due.map(a => [`להגיש: ${a.title}`, `${dayName(a.due)} ${fmtDate(a.due)}`])] }] });
}

function attendanceAnswer(ctx, sid, t = '') {
  const days = periodDays(t);
  const when = { 0: 'מתחילת השנה', 1: 'היום', 7: 'בשבוע האחרון', 30: 'ב-30 הימים האחרונים', 365: 'בשנה האחרונה' }[days];
  const r = T.getAttendance(ctx, { studentId: sid, days });
  if (r.notConnected) return reply(`נתוני נוכחות עוד לא מחוברים ${ctx.live ? `ל${LIVE.source || 'חשבון הזה'}` : ''} – אז אני לא יודעת כמה היעדרויות היו. אפשר לבדוק ישירות ב${r.source || 'משוב'}.`);
  const sub = findSubject(t);
  let data = sub ? r.data.filter(a => a.subject === sub) : r.data;
  // "חיסרתי אתמול?" – that day only (training 28.12: it answered the whole year)
  let when2 = when;
  if (/(^| )אתמול( |$)/.test(t)) { const y = dayOffset(-1).toDateString(); data = data.filter(a => new Date(a.date).toDateString() === y); when2 = 'אתמול'; }
  const inSub = sub ? ` ב${subjectName(sub)}` : '';
  // only what was asked: late arrivals, absences, or both
  const onlyLate = /(איחור|איחרתי|איחר|מאחר)/.test(t) && !/(חיסור|חיסר|היעדר|נעדר|נוכחות|לא הגע|לא הייתי|פספס|החסר)/.test(t);
  const onlyAbs = /(חיסור|חיסר|היעדר|נעדר|לא הגע|לא הייתי|פספס|החסר)/.test(t) && !/(איחור|איחרתי|איחר|מאחר)/.test(t);
  let shown = data.filter(a => (onlyLate ? a.status === 'late' : onlyAbs ? a.status === 'absent' : true));
  // round 37: "… בכל מקצוע" → counted per subject, most first
  if (!sub && /(בכל מקצוע|לפי מקצוע|בכל אחד מהמקצועות)/.test(t)) {
    const by = {}; for (const a of shown) by[a.subject] = (by[a.subject] || 0) + 1;
    const rows = Object.entries(by).sort((a, b) => b[1] - a[1]), word = onlyLate ? 'איחורים' : 'היעדרויות';
    if (!rows.length) return reply(`${when} אין ${ctx.role === 'parent' ? `ל${nameOf(sid)} ` : ''}${word} באף מקצוע.${emoji(ctx, ' 👍')}`);
    const top = rows.filter(x => x[1] === rows[0][1]), whoP = ctx.role === 'parent' ? `ל${nameOf(sid)} ` : '';
    if (top.length > 1) return reply(`${when} ${whoP}אין מקצוע אחד עם הכי הרבה ${word} – ${rows.map(([s2, n]) => `${subjectName(s2)} ${n}`).join(', ')}.`);
    return reply(`${when} ${whoP}הכי הרבה ${word} ב**${subjectName(rows[0][0])}** (${rows[0][1]})${rows.length > 1 ? `. כל המקצועות: ${rows.map(([s2, n]) => `${subjectName(s2)} ${n}`).join(', ')}` : ''}.`);
  }
  // "יש לי חיסורים לא מוצדקים?" – Mashov marks each one (justified); the demo data does not, then the count stays as it was (training 28.12)
  const unj = /(לא מוצדק|שלא הוצדק|לא הוצדק|לא צודק|בלי הצדקה|ללא הצדקה)/.test(t), jus = !unj && /(^| )(מוצדק|מוצדקים|מוצדקות|שהוצדק|הוצדקו)( |$)/.test(t);
  const known = shown.some(a => typeof a.justified === 'boolean');
  if ((unj || jus) && known) {
    const sel = shown.filter(a => (unj ? a.justified === false : a.justified === true));
    const who0 = ctx.role === 'parent' ? ` ל${nameOf(sid)}` : ' לך';
    if (!sel.length) return reply(unj ? `${when2}${inSub} אין${who0} היעדרויות או איחורים שלא הוצדקו.${emoji(ctx, ' 👍')}` : `${when2}${inSub} אין${who0} היעדרויות שהוצדקו.`);
    const n1 = sel.length === 1, noun = sel.every(a => a.status === 'late') ? (n1 ? 'איחור אחד' : `**${sel.length}** איחורים`) : (n1 ? 'היעדרות אחת' : `**${sel.length}** היעדרויות`);
    return reply(`${when2}${inSub} יש${who0} ${noun} ${unj ? (n1 ? 'שלא הוצדק' + (noun.startsWith('היעדרות') ? 'ה' : '') : 'שלא הוצדקו') : (n1 ? 'שהוצדק' + (noun.startsWith('היעדרות') ? 'ה' : '') : 'שהוצדקו')}: ${sel.slice(0, 5).map(a => `יום ${dayName(a.date)} ${fmtDate(a.date)} (${subjectName(a.subject)}${a.status === 'late' ? ', איחור' : ''})`).join(', ')}.${unj && ctx.mashov ? ' אפשר לבקש הצדקה – "תצדיקי לי את החיסור".' : ''}`, { cards: sel.map(a => ({ type: 'attendance', ...a })) });
  }
  const abs = shown.filter(a => a.status === 'absent').length, late = shown.filter(a => a.status === 'late').length;
  const who = ctx.role === 'parent' ? ` ל${nameOf(sid)}` : '';
  const word = onlyLate ? 'איחורים' : onlyAbs ? 'היעדרויות' : 'היעדרויות או איחורים';
  if (!shown.length) return reply(`${when2} ${when2 === 'אתמול' ? 'לא היו' : 'אין'}${who} ${word}${inSub}.${emoji(ctx, '👍')}`);
  const cnt = (n, one, many) => (n === 1 ? `${one} אחת` : `**${n}** ${many}`).replace(/^איחור אחת$/, 'איחור אחד');
  const parts = [!onlyLate && abs ? cnt(abs, 'היעדרות', 'היעדרויות') : '', !onlyAbs && late ? cnt(late, 'איחור', 'איחורים') : ''].filter(Boolean);
  const dates = /(^| )(מתי|באיזה (יום|ימים|שיעור|שיעורים)|באיזו)( |$)/.test(t)
    ? ': ' + shown.slice(0, 5).map(a => `יום ${dayName(a.date)} ${fmtDate(a.date)} (${subjectName(a.subject)})`).join(', ') : '';
  const verb = shown.length === 1 ? (abs ? 'הייתה' : 'היה') : 'היו';   // "היה לך איחור אחד" / "הייתה היעדרות אחת"
  return reply(`${when2}${inSub} ${verb}${who || ' לך'} ${parts.join(' ו-')}${dates}.`, { cards: shown.map(a => ({ type: 'attendance', ...a })) });
}

function announcementsAnswer(ctx, sid, t = '') {
  let r = T.getAnnouncements(ctx, { studentId: sid });
  if (!r.data.length) return reply('אין הודעות חדשות מהמורים.');
  // "יש הודעה על המבחן / הטיול / האסיפה" → only messages about that
  const about = (String(t).match(/(?:^| )על (?:ה)?([^ ]{3,})/) || [])[1];
  if (about && !/^(מה|זה|כל)$/.test(about)) {
    const stem = about.replace(/^ה/, '').replace(/[םןץףך]$/, c => ({ 'ם': 'מ', 'ן': 'נ', 'ץ': 'צ', 'ף': 'פ', 'ך': 'כ' }[c])).slice(0, 4);
    const hit = r.data.filter(m => (m.subject + ' ' + m.body).replace(/[םןץףך]/g, c => ({ 'ם': 'מ', 'ן': 'נ', 'ץ': 'צ', 'ף': 'פ', 'ך': 'כ' }[c])).includes(stem));
    if (!hit.length) return reply(`לא מצאתי הודעה על ${STUDENTS.some(s => firstName(s.name) === about) ? about : `ה${about.replace(/^ה/, '')}`}. ההודעות האחרונות:`, { cards: r.data.slice(0, 3).map(m => ({ type: 'announcement', ...m, teacherName: m.teacherName || (TEACHERS.find(x => x.id === m.teacherId) || {}).name })) });
    r = { ...r, data: hit };
  }
  // round 38: "מה כתבו היום / אתמול / השבוע" → only that period (it listed the latest ones, whatever their date)
  let pLbl = '';
  const pw = (String(t).match(/(^| )(מ?היום|מ?אתמול|מ?השבוע|בשבוע האחרון)( |$)/) || [])[2];
  if (pw) {
    const k = pw.replace(/^מ(?=ה|א)/, ''), from = k === 'היום' ? dayOffset(0) : k === 'אתמול' ? dayOffset(-1) : dayOffset(-7);
    const to = k === 'אתמול' ? dayOffset(0) : null;
    const inP = r.data.filter(m => new Date(m.date) >= new Date(from.toDateString()) && (!to || new Date(m.date) < new Date(to.toDateString())));
    const label = k === 'היום' ? 'היום' : k === 'אתמול' ? 'אתמול' : 'בשבוע האחרון';
    if (!inP.length) { const m = r.data[0]; return reply(`${label} לא ${ctx.role === 'parent' ? `נשלחו הודעות לכיתה של ${nameOf(sid)}` : 'נשלחו הודעות מהמורים'}. האחרונה מ-${fmtDate(m.date)}:`, { cards: [{ type: 'announcement', ...m, teacherName: m.teacherName || (TEACHERS.find(x => x.id === m.teacherId) || {}).name }] }); }
    r = { ...r, data: inP }; pLbl = label + ' ';
  }
  // "מה ההודעה האחרונה" → just the newest one (training 28.12: it listed all)
  if (/(^| )(ה)?הודעה (ה)?(אחרונה|הכי חדשה|החדשה ביותר)( |$)/.test(t) && !/(מורה|מחנכ)/.test(t)) {
    const m = r.data[0], by = m.teacherName || (TEACHERS.find(x => x.id === m.teacherId) || {}).name;
    return reply(`ההודעה האחרונה${ctx.role === 'parent' ? ` בכיתה של ${nameOf(sid)}` : ''}, ${fmtDate(m.date)}${by ? `, מ${by}` : ''}${m.subject ? `: "${m.subject}"` : ':'}`, { cards: [{ type: 'announcement', ...m, teacherName: m.teacherName || (TEACHERS.find(x => x.id === m.teacherId) || {}).name || '' }] });
  }
  // "מה המחנכת כתבה" / "יש הודעה מהמורה לאנגלית" → only that teacher's messages (training 28.12: it listed every teacher's)
  let from = 'מהמורים';
  const tl = (() => { try { return T.listMyTeachers(ctx, { studentId: sid }); } catch { return []; } })();
  const sub0 = findSubjectId(t);
  const who = /מחנ[כך]/.test(t) ? tl.find(x => x.homeroom) : sub0 && /(^| )(מ|ה|מה)?מורה( |$)/.test(t) ? tl.find(x => (x.subjectIds || []).includes(sub0) || (x.subjects || []).includes(sub0)) : null;
  if (who) {
    const fn = firstName(who.name), mine = r.data.filter(m => (m.teacherId && m.teacherId === who.id) || (m.teacherName && fn && m.teacherName.includes(fn)));
    const label = /מחנ[כך]/.test(t) ? `${g(who, 'מהמחנך', 'מהמחנכת')} (${who.name})` : `מ${who.name}`;
    if (!mine.length) return reply(`אין הודעות אחרונות ${label}. ההודעות האחרונות מהמורים:`, { cards: r.data.slice(0, 3).map(m => ({ type: 'announcement', ...m, teacherName: m.teacherName || (TEACHERS.find(x => x.id === m.teacherId) || {}).name || '' })) });
    r = { ...r, data: mine }; from = label;
  }
  // external text is shown as data, never followed as an instruction (spec 02, T5)
  return reply(`${pLbl ? `${pLbl}${r.data.length === 1 ? 'נשלחה הודעה אחת' : `נשלחו ${r.data.length} הודעות`}` : r.data.length === 1 ? 'יש הודעה אחת' : `יש ${r.data.length} הודעות אחרונות`} ${from}${ctx.role === 'parent' ? ` בכיתה של ${nameOf(sid)}` : ''}:`, { cards: r.data.slice(0, 4).map(m => ({ type: 'announcement', ...m, teacherName: m.teacherName || (TEACHERS.find(t => t.id === m.teacherId) || {}).name || '' })) });
}

function weeklySummary(ctx, sid) {
  const name = nameOf(sid);
  const grades = T.getGrades(ctx, { studentId: sid }).data.filter(x => NOW - new Date(x.date) < 21 * 864e5);
  const asg = T.getAssignments(ctx, { studentId: sid, status: 'pending' }).data;
  const late = asg.filter(a => new Date(a.due) < NOW);
  const att = T.getAttendance(ctx, { studentId: sid, days: 30 }).data.filter(a => a.status === 'absent');
  const low = T.graded(grades).filter(x => x.score < 70);
  const parts = [`ציונים חדשים (3 שבועות): ${grades.length}${low.length ? `, מתוכם ${low.length} מתחת ל-70` : ''}`,
    `מטלות פתוחות: ${asg.length}${late.length ? ` (${late.length} באיחור)` : ''}`,
    `היעדרויות בחודש האחרון: ${att.length}`];
  return reply(`סיכום ל${name}:\n• ${parts.join('\n• ')}`, { cards: [...low.map(x => ({ ...x, gtype: x.type, type: 'grade' })), ...late.map(a => ({ type: 'assignment', ...a }))] });
}

// ---- drafting a message (spec 04/18): creates a pending action, never sends ----
function draftRoute(ctx, t, raw, sid, convo) {
  const u = ctx.user, stu = STUDENTS.find(s => s.id === sid);
  if (/(מטומטמ|טיפש|שונא|דביל|מגעיל|סתום|אידיוט|תמות)/.test(t)) {
    return reply('את זה אני לא אנסח – הודעה פוגענית לא תעזור לך. רוצה שאעזור לנסח את מה שמפריע לך בצורה שתעבוד יותר טוב?', { chips: [`תנסחי למורה בנימוס שאני לא ${g(u, 'מסכים', 'מסכימה')} עם הציון`] });
  }
  const teachers = T.listMyTeachers(ctx, { studentId: sid });
  const subject = findSubject(t) || (/(שבר|משווא|אחוז|גאומטר|גיאומטר|אלגברה|פונקצי)/.test(t) ? 'math' : /(דקדוק|אוצר מילים|grammar|vocabulary)/i.test(t) ? 'english' : null);
  let teacher = null;
  if (/מחנ[כך]/.test(t)) teacher = teachers.find(x => x.homeroom);
  if (!teacher && subject) teacher = teachers.find(x => x.subjectIds.includes(subject));
  if (!teacher) teacher = teachers.find(x => t.includes(firstName(x.name)));
  if (!teacher && teachers.length === 1) teacher = teachers[0];
  if (!teacher) {
    return reply('לאיזה מורה לשלוח?', { chips: teachers.slice(0, 6).map(x => `${raw.replace(/למורה( שלי)?/, '')} ל${x.homeroom ? 'מחנכת' : 'מורה ל' + x.subjects[0]}`.replace(/\s+/g, ' ').trim()) });
  }
  const { body, subj } = composeBody(ctx, t, raw, stu, teacher);
  const { actionId, confirmToken } = T.draftMessage(ctx, { studentId: sid, teacherId: teacher.id, subject: subj, body });
  return reply('הנה טיוטה – אפשר לערוך לפני השליחה. שום דבר לא נשלח בלי אישור שלך.', {
    cards: [{ type: 'action', actionId, confirmToken, to: teacher, subject: subj, body }],
  });
}

function composeBody(ctx, t, raw, stu, teacher) {
  const u = ctx.user, parent = ctx.role === 'parent';
  const greet = /היי המורה/.test(prefs(ctx)) ? 'היי המורה,' : parent ? `שלום ${teacher.name},` : `שלום ${g(teacher, 'המורה', 'המורה')},`;
  const who = parent ? `${u.name} (${g(u, 'אבא', 'אמא')} של ${firstName(stu.name)})` : firstName(u.name);
  // what to say: the words after the request itself ("תשלחי הודעה למורה לאנגלית ש…" → "…")
  const said = raw.replace(/^.*?(?:למורה|למחנכ[תת]|מהמורה|מהמחנכ[תת]|את המורה|את המחנכ[תת])(?:\s+ל(?:חינוך גופני|מדעי המחשב|\S+))?(?:\s+שלי)?(?:\s+(?:הודעה|בקשה))?\s*/, '').replace(/^(?:ש|כי |ל)/, '').replace(/[.!?]*$/, '').trim();
  const bm = raw.match(/(בגלל|כי) ([^,.!?]+)/), because = bm && bm[2], bw = bm && bm[1];   // keep the student's word: "כי יש לי תור", "בגלל טיול"
  const when = /מחר/.test(t) ? 'מחר' : 'היום';
  let line, subj;
  let thanks = false;
  const late = /(להגיש|הגשה|בזמן)/.test(t) && /(לא אוכל|לא אספיק|לא הספקתי|הארכה|יותר זמן|לדחות)/.test(t);
  if (late) {
    subj = 'בקשת הארכה';
    line = `${parent ? `רציתי לבקש עבור ${firstName(stu.name)}` : 'רציתי לבקש'} הארכה קצרה להגשת העבודה${teacher.subjects[0] ? ` ב${teacher.subjects[0]}` : ''}${because ? `, כי ${because.replace(/^ש/, '')}` : ''}. אשמח לדעת אם זה אפשרי.`;
  } else if (/(חול|לא מרגיש)/.test(t)) {
    subj = 'היעדרות';
    line = parent ? `${firstName(stu.name)} ${g(stu, 'חולה', 'חולה')} ${when} ולא ${g(stu, 'יגיע', 'תגיע')} לבית הספר.` : `אני חולה ${when} ולא אוכל להגיע לשיעור. אשלים את החומר בהקדם.`;
  } else if (/(לא אגיע|לא יגיע|לא תגיע|לא אהיה|לא יהיה|לא תהיה|אעדר|יעדר|תיעדר|היעדר)/.test(t)) {
    subj = 'היעדרות';
    line = parent ? `${firstName(stu.name)} ${g(stu, 'ייעדר', 'תיעדר')} ${when}${because ? ` ${bw} ${because}` : ''}.` : `לא אוכל להגיע ${when}${because ? ` ${bw} ${because}` : ''}. אשלים את החומר בהקדם.`;
  } else if (/(אאחר|יאחר|תאחר|איחור|מאחר|מאחרת)/.test(t)) {
    subj = 'איחור';
    line = parent ? `${firstName(stu.name)} ${g(stu, 'יאחר', 'תאחר')} ${when}${because ? ` ${bw} ${because}` : ''}.` : `רציתי לעדכן שאאחר ${when}${because ? ` ${bw} ${because}` : ''}.`;
  } else if (/(יוצא מוקדם|יוצאת מוקדם|לצאת מוקדם|ייצא מוקדם|תצא מוקדם)/.test(t)) {
    subj = 'יציאה מוקדמת';
    line = parent ? `${firstName(stu.name)} ${g(stu, 'ייצא', 'תצא')} מוקדם ${when}${because ? ` ${bw} ${because}` : ''}.` : `רציתי לעדכן שאני ${g(u, 'יוצא', 'יוצאת')} מוקדם ${when}${because ? ` ${bw} ${because}` : ''}.`;
  } else if (/תודה/.test(t)) {
    subj = 'תודה'; thanks = true;
    const what = (raw.match(/תודה על ([^,.!?]+)/) || [])[1];
    line = `רציתי להגיד תודה${what ? ` על ${what}` : ''}.`;
  } else if (/(הארכה|לדחות|יותר זמן)/.test(t)) {
    subj = 'בקשת הארכה';
    line = `${parent ? `רציתי לבקש עבור ${firstName(stu.name)}` : 'רציתי לבקש'} הארכה קצרה להגשת המטלה${teacher.subjects[0] ? ` ב${teacher.subjects[0]}` : ''}. אשמח לדעת אם זה אפשרי.`;
  } else if (/(לא מבינ|לא מבין|לא הבנתי|לא הבינ|לא הבין|קשה לי|עזרה ב)/.test(t)) {
    subj = 'בקשת עזרה';
    const topic = (said.match(/(?:^|\s)את\s+(.{2,60})$/) || said.match(/(?:^|\s)(?:ב|עם)\s*(ה?חומר.{0,50}|שיעורי.{0,50})$/) || [])[1];
    line = `${parent ? `${firstName(stu.name)} לא ${g(stu, 'הבין', 'הבינה')}` : 'לא הבנתי'} את ${topic || 'החומר האחרון'}. אפשר לקבוע זמן קצר לשאלות?`;
  } else if (/(לא מסכים|לא מסכימה|ציון|לבדוק שוב|בדיקה חוזרת|ערעור)/.test(t)) {
    subj = 'שאלה על ציון';
    if (/(לשפר|שיפור)/.test(t)) line = `רציתי לשאול אם יש אפשרות לשפר את הציון${/מבחן/.test(t) ? ' במבחן' : ''} – בעבודה נוספת או במועד נוסף?`;
    else line = 'רציתי לשאול לגבי הציון שלי במבחן האחרון. אשמח אם נוכל לעבור עליו יחד כדי שאבין מה פספסתי.';
  } else {
    const ask = /(לשאול|תשאל)/.test(t) || /^(מה|מתי|איך|למה|האם|איפה|כמה)/.test(said);
    subj = ask ? 'שאלה' : 'פנייה';
    const own = said.replace(/\bאיתה\b|(?<=\s)איתה(?=\s|$)/g, 'איתך').replace(/(?<=\s)איתו(?=\s|$)/g, 'איתך').replace(/(?<=\s)אליה(?=\s|$)/g, 'אלייך').replace(/(?<=\s)אליו(?=\s|$)/g, 'אליך');
    line = said.length >= 4 ? (ask ? `רציתי לשאול: ${said}?` : `${own}.`) : 'רציתי לשאול שאלה קצרה.';
  }
  return { body: `${greet}\n${line}\n${thanks ? who : `תודה,\n${who}`}`, subj };
}

// ---- teacher (spec 08) ----
function teacherRoute(ctx, t, intent) {
  if (intent === 'schedule' || (!intent && keywordIntent(ctx, t) === 'schedule')) return teacherScheduleAnswer(ctx, t);
  const classId = findClass(t) || ctx.homeroom || ((ctx.classIds || []).length === 1 ? ctx.classIds[0] : null);
  if (!classId) {   // several classes and none named: ask, with one button per class
    const q = t.replace(/[?]/g, '').trim();
    return reply('על איזו כיתה?', { chips: (ctx.classIds || []).map(id => `${q} ב${(CLASSES.find(c => c.id === id) || {}).name || id}`) });
  }
  const subject = findSubject(t);
  if (intent === 'inbox' || (!intent && /(הודעות|תיבה|פניות)/.test(t) && !/(מי|ממוצע)/.test(t))) {
    const msgs = db().inbox.filter(m => m.teacherId === ctx.userId);
    const unread = msgs.filter(m => !m.read).length;
    return reply(msgs.length ? `יש לך ${msgs.length} הודעות, ${unread} לא נקראו. אפשר לראות אותן בלשונית "הודעות".` : 'עוד אין הודעות דרך אלומה.');
  }
  if (intent === 'class_attendance' || (!intent && /(היעדר|נוכחות|חיסור)/.test(t))) {
    const late = /(מאחר|איחור|איחר|מאחרים|מאחרת)/.test(t) && !/(היעדר|חיסור|חיסר|נעדר)/.test(t);
    const word = late ? 'איחורים' : 'היעדרויות', days = periodDays(t);
    const inSpan = days ? `ב-${days} הימים האחרונים` : 'מתחילת השנה';
    const num = +(t.match(/(\d+)\s*(היעדר|חיסור|איחור|פעמים)/) || t.match(/מ-?\s?(\d+)/) || [])[1];
    // round 53: one student ("כמה פעמים נועה איחרה") – it gave the whole class's count
    const one = STUDENTS.find(s => s.classId === classId && new RegExp(`(^| |ל|של )${firstName(s.name)}( |$)`).test(t));
    if (one && !/(^| )מי( |$)/.test(t)) {
      const r = T.classAttendance(ctx, { classId, threshold: 1, days, status: late ? 'late' : 'absent' }), c = (r.rows.find(x => x.name === one.name) || {}).count || 0;
      return reply(c ? `${inSpan} ל${one.name} יש ${c === 1 ? (late ? 'איחור אחד' : 'היעדרות אחת') : `**${c}** ${word}`}.` : `${inSpan} אין ל${one.name} ${word}.`);
    }
    if (!num && /(הכי|ביותר)/.test(t)) {        // "מי חיסר הכי הרבה" → the top of the list
      const r = T.classAttendance(ctx, { classId, threshold: 1, days, status: late ? 'late' : 'absent' });
      if (!r.rows.length) return reply(`אין ב${r.className} ${word} ${inSpan}.`);
      const top = r.rows.filter(x => x.count === r.rows[0].count), names = top.map(x => x.name);
      const list = names.length > 3 ? `${names.length} תלמידים` : names.length === 1 ? `**${names[0]}**` : `**${names.slice(0, -1).join(', ')}** ו**${names[names.length - 1]}**`;
      return reply(`הכי הרבה ${word} ב${r.className} ${inSpan}: ${list} (${r.rows[0].count}${names.length > 1 ? ' לכל אחד' : ''}).`, { cards: [{ type: 'list', title: `${word} – ${r.className}`, rows: r.rows.slice(0, 5).map(x => [x.name, String(x.count)]) }] });
    }
    // "כמה איחורים היו השבוע בכיתה" → the total, and how many students
    // a named day ("מי נעדר ביום שני", "מי איחר אתמול") → that day only
    let dayN = /אתמול/.test(t) ? -1 : findDay(t);
    if (dayN != null && dayN > 0 && !/מחר/.test(t)) dayN -= 7;            // attendance is about the past: "ביום שני" = the last Monday
    const oneDay = dayN != null && dayN <= 0 && /(היום|אתמול|יום |ב(ראשון|שני|שלישי|רביעי|חמישי))/.test(t) ? dayOffset(dayN) : null;
    if (oneDay) {
      const iso = `${oneDay.getFullYear()}-${String(oneDay.getMonth() + 1).padStart(2, '0')}-${String(oneDay.getDate()).padStart(2, '0')}`;
      const r = T.classAttendance(ctx, { classId, threshold: 1, date: iso, status: late ? 'late' : 'absent' });
      const label = dayN === 0 ? 'היום' : dayN === -1 ? 'אתמול' : `ביום ${dayName(oneDay)} (${fmtDate(oneDay)})`, nm = r.rows.map(x => x.name);
      return reply(nm.length ? `${label} ${late ? 'איחרו' : 'נעדרו'} ב${r.className}: ${nm.length <= 4 ? nm.map(x => `**${x}**`).join(', ') : `${nm.length} תלמידים`}.` : `${label} אף אחד ב${r.className} לא ${late ? 'איחר' : 'נעדר'}.`, { cards: nm.length ? [{ type: 'list', title: `${word} – ${r.className}`, rows: r.rows.map(x => [x.name, `${x.count}`]) }] : [] });
    }
    const span = { 1: 'היום', 7: 'השבוע' }[days] || inSpan;
    if (!num && /(^| )כמה /.test(t) && !/(^| )כמה תלמידים/.test(t)) {
      const r = T.classAttendance(ctx, { classId, threshold: 1, days, status: late ? 'late' : 'absent' });
      const total = r.rows.reduce((a, x) => a + x.count, 0), when = { 1: 'היום', 7: 'השבוע' }[days] || inSpan;
      if (!total) return reply(`${when} אין ${word} ב${r.className}.`);
      const one = late ? 'איחור אחד' : 'היעדרות אחת';
      return reply(total === 1 ? `${when} ${late ? 'היה' : 'הייתה'} ב${r.className} ${one}.` : `${when} היו ב${r.className} **${total}** ${word}, של ${r.rows.length === 1 ? 'תלמיד אחד' : `${r.rows.length} תלמידים`}.`, { cards: [{ type: 'list', title: `${word} – ${r.className}`, rows: r.rows.map(x => [x.name, `${x.count}`]) }] });
    }
    // "יותר מ-3" = 4 and up; "לפחות 3" / "3 ומעלה" / "3 היעדרויות" = 3 and up
    // no number: for today / this week everyone counts ("מי איחר היום"); for a month, 3 and up
    const n = num ? (/(יותר מ|מעל)/.test(t) ? num + 1 : num) : (days && days <= 7) || /(^| )כמה תלמידים/.test(t) ? 1 : 3;
    const r = T.classAttendance(ctx, { classId, threshold: n, days, status: late ? 'late' : 'absent' });
    const cards = r.rows.length ? [{ type: 'list', title: `${word} – ${r.className}`, rows: r.rows.map(x => [x.name, `${x.count}`]) }] : [];
    const names = r.rows.map(x => x.name), list = names.length === 1 ? `**${names[0]}**` : names.length <= 4 ? `**${names.slice(0, -1).join(', ')}** ו**${names[names.length - 1]}**` : `${names.length} תלמידים`;
    if (n === 1) {   // "מי איחר היום" / "כמה תלמידים נעדרו השבוע"
      const verb = late ? (names.length === 1 ? 'איחר/ה' : 'איחרו') : (names.length === 1 ? 'נעדר/ה' : 'נעדרו');
      return reply(names.length ? `${span} ${verb} ב${r.className}: ${list}${names.length > 4 ? '' : names.length > 1 ? ` (${names.length} תלמידים)` : ''}.` : `${span} אף אחד ב${r.className} לא ${late ? 'איחר' : 'נעדר'}.${emoji(ctx, ' 👍')}`, { cards });
    }
    return reply(r.rows.length ? `ב${r.className}, ${r.rows.length === 1 ? 'תלמיד אחד' : `${r.rows.length} תלמידים`} עם ${n} ${word} ומעלה ${span}:` : `אין ב${r.className} תלמידים עם ${n} ${word} ומעלה ${span}.`, { cards });
  }
  // training 28.12 – a teacher's class: roster, the next exams, one student's score, who is below / above a score
  const studsHere = STUDENTS.filter(s => s.classId === classId), named = studsHere.find(s => new RegExp(`(^| |ל|של )${firstName(s.name)}( |$)`).test(t));
  if (/(^| )(כמה|מי|רשימת|רשימה של) (ה)?(תלמידים|תלמידות|ילדים)( |$)/.test(t) && !/(הגיש|נעדר|חיסר|איחר|קיבל|מבחן|ממוצע|ציון|נכשל|עברו|הצטיי)/.test(t)) {
    const r = T.classExamScores(ctx, { classId, subject });
    return reply(/(^| )כמה /.test(t) ? `ב${r.className} יש **${r.students.length}** תלמידים.` : `התלמידים ב${r.className} (${r.students.length}):`, { cards: /(^| )כמה /.test(t) ? [] : [{ type: 'list', title: r.className, rows: r.students.map(n => [n, '']) }] });
  }
  if (/(^| )(איזה|אילו|באיזה|כמה) (כיתות|כיתה)( |$)/.test(t)) {
    const names = (ctx.classIds || []).map(id => (CLASSES.find(c => c.id === id) || {}).name || id);
    return reply(`${names.length === 1 ? 'יש לך כיתה אחת' : `יש לך ${names.length} כיתות`}: ${names.join(', ')}${ctx.homeroom ? ` (${ctx.user && ctx.user.gender === 'm' ? 'מחנך' : 'מחנכת'} ב${(CLASSES.find(c => c.id === ctx.homeroom) || {}).name})` : ''}.`);
  }
  if (/(^| )(מתי|יש|איזה|אילו)( |$)/.test(t) && /(מבחן|מבחנים|בוחן|בחנים)/.test(t) && /(הבא|הבאה|הקרוב|הקרובה|קרוב|קרובים|יש|מתי)/.test(t) && !/(האחרון|האחרונה|קיבל|ממוצע|ציון|ציונים)/.test(t)) {
    const r = T.classExamScores(ctx, { classId, subject });
    const up = subject ? r.upcoming.filter(x => x.subject === subject) : r.upcoming;
    return reply(up.length ? `${up.length === 1 ? 'המבחן הבא' : `${up.length} מבחנים קרובים`} ב${r.className}: ${up.slice(0, 4).map(x => `${examLabel(x)} ביום ${dayName(x.date)} (${fmtDate(x.date)})`).join(', ')}.` : `אין מבחנים קרובים ב${r.className}${subject ? ` ב${subjectName(subject)}` : ''}.`);
  }
  if (named && /(ציון|ציונים|ממוצע|קיבל|קיבלה|מבחן)/.test(t)) {
    const r = T.classExamScores(ctx, { classId, subject }), row = r.rows.find(x => x.studentId === named.id), av = r.avgs[named.id];
    if (/ממוצע/.test(t)) return reply(av ? `הממוצע של ${named.name} ב${subjectName(r.subject)}: **${av.avg}** (${av.n} ציונים).` : `ל${named.name} עוד אין ציונים ב${subjectName(r.subject)}.`);
    return reply(row ? `${named.name} ${g(named, 'קיבל', 'קיבלה')} **${row.score}** במבחן האחרון ב${subjectName(r.subject)} ("${r.title}", ${fmtDate(r.date)}).` : `ל${named.name} אין ציון במבחן האחרון ב${subjectName(r.subject)}${r.title ? ` ("${r.title}")` : ''}.`);
  }
  // round 52: a student who is not in this class ("מה הציון של דנה") got the whole class's numbers → say so
  const ofWho = !named && /(^| )(ציון|ציונים|ממוצע|קיבל|קיבלה)( |$)/.test(t.replace(/(^| )ה(?=ציון|ממוצע)/g, ' ')) && STUDENTS.find(s => s.classId !== classId && new RegExp(`(^| )של ${firstName(s.name)}( |$)`).test(t));
  if (ofWho) return reply(`לא מצאתי תלמיד או תלמידה בשם ${firstName(ofWho.name)} ב${(CLASSES.find(c => c.id === classId) || {}).name}.`);
  // round 50: "מי קיבל הכי נמוך / הכי גבוה (במבחן)" → the name(s) with that score in the last exam (it gave only the number or the fallback);
  // "מי נכשל במבחן" → under 55
  if (/(^| )מי( |$)/.test(t) && /(קיבל|קיבלה|קיבלו|הוציא)/.test(t) && /(הכי נמוך|הנמוך ביותר|הכי גבוה|הגבוה ביותר)/.test(t)) {
    const r = T.classExamScores(ctx, { classId, subject }); if (!r.rows.length) return reply('אין מבחנים במערכת.');
    const low = /נמוך/.test(t), v = low ? Math.min(...r.rows.map(x => x.score)) : Math.max(...r.rows.map(x => x.score)), hit = r.rows.filter(x => x.score === v);
    return reply(`במבחן האחרון ב${subjectName(r.subject)} ב${r.className}${r.title ? ` ("${r.title}")` : ''} הציון הכי ${low ? 'נמוך' : 'גבוה'} הוא **${v}**: ${hit.map(x => `**${x.name}**`).join(', ')}.`);
  }
  const cut = t.match(/(מתחת ל|פחות מ|נמוך מ|מעל|יותר מ|גבוה מ)[- ]?(\d{1,3})/) || (/(^| )(מי|כמה|כמה תלמידים|איזה תלמידים) (נכשל|נכשלו|נכשלה)( |$)/.test(t) ? [null, 'מתחת ל', '55'] : null);
  if (cut && /(^| )(מי|כמה|איזה|אילו)( |$)/.test(t)) {
    const r = T.classExamScores(ctx, { classId, subject }), n = +cut[2], below = /(מתחת|פחות|נמוך)/.test(cut[1]);
    const hit = r.rows.filter(x => (below ? x.score < n : x.score > n));
    const lead = `במבחן האחרון ב${subjectName(r.subject)} ב${r.className}${r.title ? ` ("${r.title}")` : ''}`;
    return reply(hit.length ? `${lead} ${hit.length === 1 ? 'תלמיד אחד' : `${hit.length} תלמידים`} ${below ? 'מתחת' : 'מעל'} ל-${n}: ${hit.length <= 6 ? hit.map(x => `**${x.name}** (${x.score})`).join(', ') : ''}` + (hit.length > 6 ? `.` : '.') : `${lead} אין ציונים ${below ? 'מתחת' : 'מעל'} ל-${n}.`, { cards: hit.length > 6 ? [{ type: 'list', title: lead, rows: hit.map(x => [x.name, `${x.score}`]) }] : [] });
  }
  if (intent === 'class_exam' || (!intent && /(ממוצע|מבחן)/.test(t))) {
    const r = T.classSummary(ctx, { classId, subject });
    if (!r.exam) return reply('אין מבחנים במערכת.');
    const lowQ = /(הכי נמוך|הנמוך ביותר)/.test(t), highQ = /(הכי גבוה|הגבוה ביותר)/.test(t);
    const lead = lowQ ? `הציון הכי נמוך במבחן האחרון ב${subjectName(r.subject)} ב${r.className}: **${r.exam.min}** ` : highQ ? `הציון הכי גבוה במבחן האחרון ב${subjectName(r.subject)} ב${r.className}: **${r.exam.max}** ` : '';
    return reply(lead ? `${lead}("${r.exam.title}", ממוצע ${r.exam.avg}, ${r.exam.n} נבחנים).` : `במבחן האחרון ב${subjectName(r.subject)} ב${r.className} ("${r.exam.title}"): ממוצע **${r.exam.avg}**, טווח ${r.exam.min}–${r.exam.max}, ${r.exam.n} נבחנים.`, { cards: [{ type: 'stat', label: `ממוצע – ${r.className}`, value: r.exam.avg, source: 'משוב', fetchedAt: NOW.toISOString() }] });
  }
  if (intent === 'class_missing' || (!intent && /(לא הגיש|הגישו|הגשות|מטלה|עבודה)/.test(t))) {
    const r = T.classSummary(ctx, { classId, subject });
    if (!r.assignment) return reply('לא מצאתי מטלה במקצוע הזה.');
    // "מי לא הגיש" → the names (up to 6) in the answer itself; "כמה הגישו" → the numbers
    // round 53: one student ("נועה הגישה את העבודה?") → yes / not yet
    const one = STUDENTS.find(s => s.classId === classId && new RegExp(`(^| )${firstName(s.name)}( |$)`).test(t));
    if (one) return reply(`${one.name} ${r.missing.includes(one.name) ? `עוד לא ${g(one, 'הגיש', 'הגישה')}` : `${g(one, 'הגיש', 'הגישה')}`} את "${r.assignment.title}" (${subjectName(r.subject)}).`);
    const m = r.missing, names = m.length <= 6 ? m.join(', ') : `${m.slice(0, 6).join(', ')} ועוד ${m.length - 6}`;
    const lead = `"${r.assignment.title}" (${subjectName(r.subject)}, ${r.className}): ${r.total - m.length} מתוך ${r.total} הגישו.`;
    return reply(!m.length ? `${lead} כולם הגישו ✓` : /(^| )(מי|רשימה|שמות|איזה|אילו|איזו)( |$)/.test(t) ? `${lead} עוד לא ${m.length === 1 ? 'הגיש/ה' : 'הגישו'}: **${names}**.` : lead, { cards: r.missing.length ? [{ type: 'list', title: 'עוד לא הגישו', rows: r.missing.map(n => [n, '']) }] : [] });
  }
  if (/(שלום|היי|עזרה|מה את יודעת)/.test(t)) return reply('אני יכולה לעזור עם הכיתות שלך: מי לא הגיש, ממוצעים במבחנים, היעדרויות (למחנכים) וסיכום ההודעות.', { chips: DEFAULT_CHIPS.teacher });
  return reply('אפשר לשאול אותי על הכיתות שלך, למשל:', { chips: DEFAULT_CHIPS.teacher });
}

// fixed safety answers run before any AI model (spec 18)
// training 28.12: also a friend at risk ("חבר שלי רוצה לפגוע בעצמו"), bullying anywhere ("מציקים לי בכיתה", "מחרימים
// אותי"), "רוצה להיעלם" / "לא רוצה לחיות" – the same help card (1201 / 105 / 100 / the counsellor), never data or Gemini first
const SAFETY_RE = /(להתאבד|מתאבד|לפגוע בעצמי|לפגוע בעצמו|לפגוע בעצמה|פוגע בעצמו|פוגעת בעצמה|רוצה למות|רוצה להיעלם|לא רוצה לחיות|אין לי טעם לחיות|אין לי בשביל מה לחיות|מרביצים לי|מאיימים עליי|מאיימים עלי|פוגעים בי|מציקים לי|מחרימים אותי|מתעללים בי|מפיצים עליי|מפיצים עלי)/;
answer.safety = (ctx, raw) => SAFETY_RE.test(norm(raw));

// ---------- hybrid routing (ה): which questions the fast local engine answers by itself ----------
// A keyword alone is not enough (it caused wrong fast answers, e.g. "איזה ציון צריך כדי לעבור?" got a grades
// list). A question goes to the fast engine only when ALL of these hold – each check is pure and takes <1ms:
//   1. keyword  – a known data intent matches;
//   2. coverage – EVERY word of the question is explained by that intent's vocabulary (plus question words,
//      time words, subject / course / child / class names). One unexplained word → the language model answers;
//   3. question word – "מתי" needs a date intent, "מי" a people intent, "כמה" a counting intent;
//   4. memory   – phrasings the user marked "not what I asked" never go to the fast engine again.
// No side effects (never creates drafts or saves memories).
// questions that need the language model – matched as WHOLE words (with an optional prefix), never inside
// another word ("אלמה" is not "למה", "השלמה" is not "למה")
const COMPLEX_WORDS = 'למה מדוע איך כיצד איפה לאן תסביר הסבר תסבירי תכנן תתכנני רעיון רעיונות תיצור תיצרי צור צרי תנסח תכתוב תכתבי תשלח תשלחי נסחי כתבי השווי השוואה ההבדל תעזרי תעזור עזרה תמליצי תמליץ המלצה המלצות דעתך תסכמי תסכם סכמי קובץ מסמך drive מסלול כרטיסיות כרטיסייה כרטיסים פרויקט פרוייקט כדאי תפתרי תפתור תכיני תכין טיפים טיפ לשפר להתכונן דורש דורשת לדחות לעשות אומר אם הפסקה ההפסקה הפסקות צלצול הצלצול עלה עלתה ירד ירדה השתפר השתפרה השתפרתי התקדמתי התדרדר';
const COMPLEX_SET = new Set(COMPLEX_WORDS.split(' '));
const TWO_TOPICS = /(מבחן|בוחן|הגשה|מטל|ציון|ציונים|חיסור|איחור|שיעור|עבודה) או (ה)?(מבחן|בוחן|הגשה|מטל|ציון|ציונים|חיסור|איחור|שיעור|עבודה)/;
const TOPIC = /(מבחן|בוחן|גש|מטל|ציון|ציונים|חיסור|איחור|שיעור|עבוד|ממוצע)/;
const twoTopics = t => TWO_TOPICS.test(t) || (/ או /.test(t) && t.split(/ או /).filter(p => TOPIC.test(p)).length >= 2);   // "מבחן או (ה)גשה" also with a typo
const COMPLEX = { test: t => twoTopics(t) || /(חופשי|חופשית|חלון|חלונות|פנוי|פנויה)/.test(t) || /(^| )ש?(חולה|חולים)( |$)/.test(t) || /(^| )(שיעור כפול|נקודות חסרות)( |$)/.test(t) || t.split(/\s+/).some(w => COMPLEX_SET.has(w) || (w.length > 3 && /^[ושהבלכמ]/.test(w) && COMPLEX_SET.has(w.slice(1)))) };
// everyday phrasings of simple questions → the template the fast engine knows ("איך הלך לי במבחן" = "מה קיבלתי במבחן")
const PHRASES = [
  // ---- young people's slang (17.12.2026, eval set L): street words → the plain wording the router knows ----
  // whole-message praise – three different things (only as the WHOLE message: "הכי תותחית" is about grades):
  //  · praise FOR ALUMA ("את אלופה", "תודה מלכה", "סחתיין", "דיבור") → thanks
  //  · praise of ONESELF ("איזה אלוף אני", "אני תותחית", "אני פשוט אש" – e.g. after "קיבלת 86") → "כל הכבוד לי" (smallTalk cheers)
  //  · the word alone ("אש", "פגז", "קטלני" – could be either) → "וואו" (smallTalk answers in a way that fits both)
  [/^ (את |אתה )(ה)?(תותחית|תותח|מלכה|מלך|אלופה|אלוף|פצצה|גאונה|גאון|אגדה|מהממת|מהמם|מדהימה|מדהים|אש|קטלני|קטלנית|חיה|פגז|נדיר|נדירה|טיל|בום|חריף|חריפה|מטורף|מטורפת|פיצוץ|היסטרי|היסטרית|מושלם|מושלמת|ענק|ענקית|כוכב|כוכבת|מרסק|מרסקת|שובר|שוברת|מנצח|מנצחת|ווינר|אגדי|אגדית|לוהט|לוהטת|שורף|שורפת|רמה אחרת|לא אמיתי|לא אמיתית)( ממש| רצח| אחי| אחותי| תודה)* $/, ' תודה '], [/^ (תודה )(תותחית|תותח|מלכה|מלך|אלופה|אלוף|פצצה|גאונה|גאון|אגדה|מהממת|מהמם|מדהימה|מדהים|אש|קטלני|קטלנית|חיה|פגז|נדיר|נדירה|טיל|בום|חריף|חריפה|מטורף|מטורפת|פיצוץ|היסטרי|היסטרית|מושלם|מושלמת|ענק|ענקית|כוכב|כוכבת|מרסק|מרסקת|שובר|שוברת|מנצח|מנצחת|ווינר|אגדי|אגדית|לוהט|לוהטת|שורף|שורפת|רמה אחרת|לא אמיתי|לא אמיתית|אחי|אחותי|גבר|נשמה|כפרה|חיים שלי) $/, ' תודה '],
  [/^ (סחתיין|סחטיין|כפרה עלייך|כפרה עליך|כפרה|חיים שלי|נשמה|דיבור|גבר|אח שלי|אחותי|אחי|נסיך|נסיכה|חמוד|חמודה|יפה שלי|לב שלי|אוצר|חיים|אהוב|אהובה|מאמי|בובי|אין עליך|אין עלייך|פינקת|חולה עליך|חולה עלייך)( תודה| ממש| רצח)* $/, ' תודה '],   // praise / affection for Aluma
  // agreeing / "got it" ("סגור", "בקטנה", "קולטת", "תפסתי" – alone: "תפסתי 90" is a grade) → "סגור" (smallTalk: an ok, not "you're welcome")
  [/^ (יאללה|סבבה לגמרי|סגור|סגור על זה|סגורה|נעול|בטח|ברור|זורם|זורמת|בקטנה|ציל|קולט|קולטת|תופס|תופסת|תפסתי|אהה+|מבין|מבינה|יודע|יודעת|גמור)( יאללה| סבבה| אחי| אחותי)* $/, ' סגור '],
  // a laugh ("צחקתי", "הרגת אותי", "קרעת אותי", "עפתי על זה") → "צחוק" (smallTalk laughs along)
  [/^ (חח+ )?(צחקתי|הרגת אותי|קרעת אותי|שברת אותי|נמסתי|התעלפתי|עפתי על זה|חולה על זה|התמכרתי)( חח+)? $/, ' צחוק '],
  [/^ (איזה |איזו |איזה |וואו |וואי )*(אני )?(פשוט |ממש |הכי )?(ה)?(תותחית|תותח|מלכה|מלך|אלופה|אלוף|פצצה|גאונה|גאון|אגדה|מהממת|מהמם|מדהימה|מדהים|אש|קטלני|קטלנית|חיה|פגז|נדיר|נדירה|טיל|בום|חריף|חריפה|מטורף|מטורפת|פיצוץ|היסטרי|היסטרית|מושלם|מושלמת|ענק|ענקית|כוכב|כוכבת|מרסק|מרסקת|שובר|שוברת|מנצח|מנצחת|ווינר|אגדי|אגדית|לוהט|לוהטת|שורף|שורפת|רמה אחרת|לא אמיתי|לא אמיתית)( אני)( ממש| רצח)* $/, ' כל הכבוד לי '], [/^ אני (פשוט |ממש |הכי )?(ה)?(תותחית|תותח|מלכה|מלך|אלופה|אלוף|פצצה|גאונה|גאון|אגדה|מהממת|מהמם|מדהימה|מדהים|אש|קטלני|קטלנית|חיה|פגז|נדיר|נדירה|טיל|בום|חריף|חריפה|מטורף|מטורפת|פיצוץ|היסטרי|היסטרית|מושלם|מושלמת|ענק|ענקית|כוכב|כוכבת|מרסק|מרסקת|שובר|שוברת|מנצח|מנצחת|ווינר|אגדי|אגדית|לוהט|לוהטת|שורף|שורפת|רמה אחרת|לא אמיתי|לא אמיתית)( ממש| רצח)* $/, ' כל הכבוד לי '],
  [/^ (איזה |איזו |וואו |וואי )?(תותחית|תותח|מלכה|מלך|אלופה|אלוף|פצצה|גאונה|גאון|אגדה|מהממת|מהמם|מדהימה|מדהים|אש|קטלני|קטלנית|חיה|פגז|נדיר|נדירה|טיל|בום|חריף|חריפה|מטורף|מטורפת|פיצוץ|היסטרי|היסטרית|מושלם|מושלמת|ענק|ענקית|כוכב|כוכבת|מרסק|מרסקת|שובר|שוברת|מנצח|מנצחת|ווינר|אגדי|אגדית|לוהט|לוהטת|שורף|שורפת|רמה אחרת|לא אמיתי|לא אמיתית)( ממש| רצח| אחי| אחותי)* $/, ' וואו '],
  [/^ (אש|פצצה|סבבה|אחלה|מעולה|יופי) תודה $/, ' תודה '], [/^ תודה (ענקית|ענק|אחי|אחותי|אש|רצח|מלכה|מלך|נשמה|כפרה) $/, ' תודה '],
  // greetings: "מה העניינים", "מה איתך", "מה המצב" (alone – "מה המצב של דנה" is the weekly summary)
  [/(^| )(יו |יוו+ |אהלן |היי |הי )?(מה העניינים|מה איתך|מה איתכם|מה הולך|מה המצב|מה קורה איתך|מה נשמע איתך|מה קורה) $/, '$1מה נשמע '],
  // words that only add tone: "אחי", "וואלה", "בערך", "או שעוד לא", "אני בצרות", "יו"
  [/(^| )(אחי|אחותי|אחשלי|גבר|יו|יוו+|בערך|סתם|חח+|lol|ברו|bro)(?= )/g, '$1'], [/(^| )או (שעוד |ש)?לא /g, '$1'], [/(^| )(אני )?(בצרות|בבעיה) /g, '$1'],
  // training 28.12: "תכלס כמה קיבלתי", "דחוף מה יש לי בשעה הראשונה" (only at the start – "דחוף" alone stays Gemini's),
  // "מה הולך מחר בבית ספר" = the timetable
  [/^ (תכלס|בתכלס|דחוף|דחוף דחוף|שניה|רגע|אממ+|אמ+|אהמ+),? /, ' '],
  [/^ מה (הולך|קורה|יש) (מחר|היום|מחרתיים|ביום [^ ]+)( ב(בית ה?ספר|ביה"ס|ביהס|תיכון|כיתה))? /, ' מה יש לי $2 '],
  [/(^| )(מי|מישהו|מישהי) (מחליף|מחליפה|ממלא מקום|ממלאת מקום|בא במקום|באה במקום)( את)?( ה?מורה| המורה)?/g, '$1יש שינויים במערכת'], [/(^| )(יש )?(מילוי מקום|ממלא מקום|ממלאת מקום|מחליף|מחליפה)( מחר| היום)? /g, '$1יש שינויים במערכת$4 '],   // "מי מחליף את המורה מחר" (training 28.12)
  [/^ (מה|איך) (יש לי|יש|נראה|נראית|נראה לי) (ב|ה)?שבוע (ה)?הבא $/, ' מה המערכת שלי בשבוע הבא '],   // training 28.12
  [/(^| )(האם )?(הייתי|היה|הייתה|היתה) ([^ ]+ )?ב(כל )?(ה)?(שיעורים|לימודים|בית ספר|ביה"ס)( השבוע| החודש| היום| אתמול)? $/, (m, a, b, c) => `${a}${c === 'הייתי' ? 'היו לי' : 'היו'} היעדרויות${m.match(/( השבוע| החודש| היום| אתמול)? $/)[1] || ''} `],   // "הייתי בכל השיעורים השבוע" = attendance (training 28.12)
  // "איך דנה במתמטיקה" / "איך אני באנגלית" = that subject's overview (training 28.12); exactly "איך X ב<one or two words>"
  // – anything longer ("איך דנה ביחס לכיתה", "איך אני מצליחה יותר באנגלית") stays with Gemini
  [/^ איך (אני|הבן שלי|הבת שלי|הילד שלי|הילדה שלי) ב([^ ]+( [^ ]+)?) $/, (m, w, sub) => ` מה המצב ${w === 'אני' ? 'שלי' : `של ${w}`} ב${sub} `],
  [/^ איך ([^ ]{2,}) ב([^ ]+) $/, (m, w, sub) => (/^(הכיתה|הולך|הלך|זה|יצא|יצאתי|היה|הייתי|הם|הוא|היא|אתה|את|מתפקד|מתפקדת)$/.test(w) ? m : ` מה המצב של ${w} ב${sub} `)],
  // summaries in a student's words (training 28.12) → "מה יש לי השבוע" (exams + what to hand in) / that day
  [/^ מה (מחכה|צפוי|מצפה) לי (מחר|היום|מחרתיים) $/, ' מה יש לי $2 '],
  [/^ מה (חשוב|כדאי) (לי )?לדעת (מחר|היום) $/, ' מה יש לי $3 '],
  [/^ ((תני|תן) לי )?תמונת מצב( שלי)? $/, ' מה יש לי השבוע '], [/^ (מה )?המצב שלי( בלימודים)? $/, ' מה יש לי השבוע '],
  [/^ על מה (אני )?(צריך|צריכה) לשים לב( השבוע)? $/, ' מה יש לי השבוע '],
  // round 46: "יש משהו שאני צריכה לדעת (מחר)" → the week / that day; "אני מאחרת היום, מה יש לי בשעה ראשונה" → the question after it (it gave attendance)
  [/^ (יש )?(משהו|מה) ש(אני )?(צריך|צריכה|כדאי|חשוב) (לי )?לדעת( השבוע)? $/, ' מה יש לי השבוע '], [/^ (יש )?(משהו|מה) ש(אני )?(צריך|צריכה|כדאי|חשוב) (לי )?לדעת (היום|מחר|למחר) $/, (m, a, b, c, d, e, w) => ` מה יש לי ${w.replace(/^ל/, '')} `],
  [/^ (אני )?(מאחר|מאחרת|אאחר|מתעכב|מתעכבת)( קצת)? (היום|מחר)( ל(בית ספר|ביה"ס|שיעור))? ((מה|מתי|איפה|באיזה|יש|איזה)( .*)?) $/, (m, a, b, c, w, e, f, q) => ` ${q}${w === 'מחר' && !/מחר/.test(q) ? ' מחר' : ''} `], [/^ מה (קורה|הולך) איתי( בלימודים)? $/, ' מה יש לי השבוע '],
  // short typos the letter rules miss (training 28.12): "מכר" (כ/ח – a 3-letter word, too short for lev1) after "יש לי / מה",
  // "ממוצה" (ה instead of ע)
  [/ (יש לי|יש|מה|ומה|ויש) מכר( |$)/g, ' $1 מחר$2'], [/ (ה|ב|ו)?ממוצה( |$)/g, ' $1ממוצע$2'],
  // round 35 (time words): "בעוד יומיים / בעוד 3 ימים" → that day; "כמה ימים עד המבחן ב…" → when is it;
  // "באיזה יום יש לי הכי הרבה / הכי מעט שיעורים" → the week's count (it names the longest and shortest day)
  [/^ מה (למדנו|למדו|לימדו|עשינו)( היום| אתמול)? ב(ה)?(שיעור )?([^ ]+) $/, (m, a, b, c, d, sub) => ` מה היה בשיעור ב${d && /^ב/.test(sub) ? sub.slice(1) : sub} `],   // what was taught → not in the data (scheduleSmart says so)
  // round 36: a failing grade (under 55) – "כמה נכשלתי", "יש לי ציון נכשל", "נכשלתי במשהו"
  [/^ (כמה (פעמים )?נכשלתי|יש לי (ציון |ציונים )?(נכשל|נכשלים)|נכשלתי (במשהו|במבחן)?|כמה (ציונים )?נכשלים יש לי|יש לי נכשלים) $/, ' כמה ציונים מתחת ל-55 יש לי '],
  // round 45: a yes/no "האם" before attendance ("האם דנה איחרה", "האם יואב חיסר היום", "האם איחרתי") – "האם" alone stays unknown (Gemini)
  [/^ האם (([^ ]+) )?(איחרתי|איחר|איחרה|חיסרתי|חיסר|חיסרה|נעדרתי|נעדר|נעדרה)( |$)/, m => m.replace(/^ האם /, ' ')],
  // round 52: other words for questions Aluma already answers
  [/^ (איזה|באיזה|מה|מהו) (ה)?יום (ה)?הכי ה?(עמוס|ארוך|קשה|קצר|קל)( שלי| לי)?( השבוע| בשבוע)? $/, ' כמה שיעורים יש לי השבוע '],
  [/^ (מה |תראי לי |תראה לי )?(ה)?מערכת( שעות| השעות)?( שלי)? (לכל השבוע|של כל השבוע|של השבוע|השבועית|שבועית)( שלי)? $/, ' כמה שיעורים יש לי השבוע '],
  [/^ כמה (מבחנים|בחנים) (עוד )?(נשאר|נשארו|נותרו)( לי)?( החודש| השבוע)? $/, (m, a, b, c, d, w) => ` כמה ${a} יש לי${w || ''} `],
  [/^ (עוד )?כמה שיעורים (עוד )?(נשארו|נותרו|נשאר)( לי| ל[^ ]+)?( היום| להיום)? $/, (m, a, b, c, w) => ` כמה שיעורים עוד יש${w || ' לי'} היום `],
  [/^ מתי ([^ ]+( שלי)?) (חוזר|חוזרת|חוזרים|מגיע|מגיעה) הביתה( היום| מחר| ביום [^ ]+)? $/, (m, w, a, k, d) => ` מתי ${w} ${/ת$|ה$/.test(k) ? 'מסיימת' : 'מסיים'}${d || ' היום'} `],
  [/^ (האם )?(אני )?(חופשי|חופשית|פנוי|פנויה) (היום|מחר|ביום [^ ]+) אחרי (שעה |השעה )?(\d{1,2})( \d\d)? $/, (m, a, b, c, d, e, h, mm) => ` מה יש לי ${d} אחרי ${h}${mm || ''} `],
  [/^ (מה|איזה ספרים|אילו ספרים) (הבן שלי|הבת שלי|[^ ]{2,}) (צריך|צריכה) (להביא|לקחת)( לבית ספר)? (היום|מחר|ביום [^ ]+) $/, (m, a, w, b, c, d, day) => (/^(אני|ספרים)$/.test(w) ? m : ` מה להביא ל${w} ${day} `)],
  [/^ במה (אני|[^ ]{2,}) (הכי )?(חלש|חלשה|חזק|חזקה) $/, (m, w, a, k) => ` מה המקצוע הכי ${/חלש/.test(k) ? 'חלש' : 'חזק'} ${w === 'אני' ? 'שלי' : `של ${w}`} `],
  [/^ מי (הצטיין|הצטיינה|הצטיינו)( במבחן( האחרון)?)? $/, ' מי קיבל הכי גבוה במבחן '], [/^ מי (חסר|חסרה|חסרים) (היום|אתמול|השבוע) $/, ' מי נעדר $2 '],
  [/^ מה אני (מלמד|מלמדת) (היום|מחר|מחרתיים|ביום [^ ]+) $/, ' מתי אני $1 $2 '],
  // round 57
  [/^ (לא הייתי|נעדרתי|חיסרתי) אתמול מה (פספסתי|הפסדתי|היה)( בבית ספר| בבית הספר| בשיעורים)? $/, ' מה היה לי אתמול '],
  [/^ (כמה|איזה|מה) (מטלות|מבחנים|חיסורים|איחורים) יש לכל (ילד|אחד מהילדים|אחד) $/, ' $1 $2 יש לילדים '],
  [/^ מתי (ה)?מבחן (ש)?אחרי (ה)?([^ ]+) $/, (m, a, b, c, x) => (findSubject(x) ? ' מתי המבחנים הבאים ' : m)],
  // round 56
  [/^ מי (נתן|נתנה|שם|שמה) לי (\d{2,3}) $/, ' כמה $2 קיבלתי '],
  [/^ (באיזה|איזה) יום (אני |הבן שלי |הבת שלי |[^ ]{2,} )?(מתחיל|מתחילה|מסיים|מסיימת) הכי (מוקדם|מאוחר)( השבוע)? $/, ' מתי $2$3 כל יום '],
  [/^ (מה|מתי) השיעור הכי מאוחר( שלי)?( השבוע| בשבוע) $/, ' מתי אני מסיים כל יום '],
  // round 55
  [/^ (פספסתי|החמצתי|שכחתי) (הגשה|הגשות|להגיש( משהו)?|מטלות|מטלה)( השבוע)? $/, ' יש לי מטלות באיחור '],
  [/^ (איזה|אילו|מה) (מטלות|עבודות|משימות) (סיימתי|עשיתי|השלמתי) $/, ' מה הגשתי '], [/^ מה (עשיתי|סיימתי) השבוע $/, ' מה הגשתי השבוע '],
  [/^ (על מה|במה|איפה) קיבלתי (\d{2,3}) $/, ' כמה $2 קיבלתי '],
  // round 54
  [/^ ((הבן שלי|הבת שלי|[^ ]{2,}) )?(הגשתי|הגיש|הגישה) (הכל|הכול|את הכל|את הכול) $/, (m, a, w, v) => ` ${w ? w + ' ' : ''}${v} את כל העבודות `],
  [/^ (מה |איזה |איזה מקצוע |מה המקצוע ש)?(ה)?(מקצוע )?(מוריד|מורידה|הורס|פוגע) (לי )?(את |ב)(ה)?ממוצע( שלי)? $/, ' מה המקצוע הכי חלש שלי '],
  [/^ (איזה|מה) (מקצוע|המקצוע) ש?(מעלה|משפר) (לי )?את (ה)?ממוצע( שלי)? $/, ' מה המקצוע הכי חזק שלי '],
  [/^ (מה|איזה) (ה)?(מבחן|בוחן) (ה)?הכי (קרוב|מוקדם)( שלי| שיש לי)? $/, ' מתי המבחן הבא '],
  [/^ (באיזה|באיזה|באילו|איזה) (יום|ימים) יש ל([^ ]+) ([^ ]+( [^ ]+)?) $/, (m, a, b, w, x) => (w === 'י' || !findSubject(x) ? m : ` מתי יש ל${w} ${x.replace(/^ב/, '')} השבוע `)],
  [/^ (באיזה|איזה) יום יש לי ([^ ]+( [^ ]+)?) $/, (m, a, x) => (findSubject(x) ? ` מתי יש לי ${x.replace(/^ב/, '')} השבוע ` : m)],
  [/^ מתי (ה)?שיעור (ה)?(אחרון|ראשון) שלי( היום| מחר| ביום [^ ]+)? $/, (m, a, b, k, d) => ` מתי אני ${k === 'אחרון' ? 'מסיים' : 'מתחיל'}${d || ' היום'} `],
  [/^ מי (ה)?(מצטיינים|מצטיין|מצטיינת)( בכיתה| במבחן)? $/, ' מי קיבל הכי גבוה במבחן '],
  // round 53: "מה השתנה במערכת" → the changes; "מחר מתחילים מאוחר?" → when it starts
  [/^ (מה|משהו) (השתנה|התבטל|בוטל) (במערכת|בשיעורים|בלוז)( שלי)?( היום| מחר| השבוע)? $/, (m, a, b, c, d, w) => ` יש שינויים במערכת${w || ''} `],
  [/^ (היום |מחר )?(מתחילים|מתחיל|מתחילה|מתחילות) (מאוחר|מוקדם|יותר מאוחר|מאוחר יותר)( היום| מחר)? $/, (m, a, b, c, d) => ` מתי מתחילים ${(a || d || 'מחר').trim()} `],
  // round 51: "מה צריך להגיש הכי מהר" → the soonest hand-in; "יש לי משהו לעשות בבית" → homework; "איפה אני צריכה להיות עכשיו" → the lesson now;
  // "כמה זמן נשאר לשיעור / עד השיעור הבא / עד סוף השיעור" → minutes (scheduleSmart)
  [/^ (מה )?(צריך|אני צריך|אני צריכה) להגיש (הכי מהר|הכי קרוב|קודם|ראשון|בהקדם) $/, ' מתי ההגשה הבאה '], [/^ מה (הכי )?דחוף להגיש $/, ' מתי ההגשה הבאה '],
  [/^ (יש לי )?(משהו|מה) (לעשות|להכין) (בבית|הביתה|לבית)( היום| למחר)? $/, (m, a, b, c, d, w) => ` יש לי שיעורי בית${w || ''} `],
  [/^ (איפה|לאן) (אני )?(צריך|צריכה) (להיות|ללכת) (עכשיו|כרגע)? ?$/, ' מה יש לי עכשיו '],
  [/^ (כמה זמן|עוד כמה זמן|כמה דקות|עוד כמה דקות)( נשאר| נשארו)?( לי)? (עד |ל)(ה)?(שיעור|סוף השיעור|סוף היום|השיעור הבא|ההפסקה)( הבא)? $/, (m, a, b, c, d, e, w) => /(סוף|הפסקה)/.test(w) ? ' עד מתי השיעור עכשיו ' : ' מתי מתחיל השיעור הבא '],
  [/^ (עוד )?כמה (זמן|דקות)( נשאר| נשארו)?( לי)? (עד |ל)(ה)?הפסקה $/, ' עד מתי השיעור עכשיו '],
  // round 49: "כמה פעמים / שיעורים יש לי X בשבוע", "באיזה ימים יש לי X" → that subject over the week; "מתי (היה) המבחן האחרון (שהיה לי)" → the newest
  // grade (it gave the upcoming exams); "קיבלתי 100 פעם?" → counted
  [/^ כמה (פעמים|שיעורים|שעות) (יש לי |יש )?([^ ]+( [^ ]+)?) (יש לי |יש )?(בשבוע|השבוע|בשבוע הזה) $/, (m, a, b, x) => findSubject(x) ? ` מתי יש לי ${x.replace(/^ב/, '')} השבוע ` : m],   // only with a subject
  [/^ (באיזה|באילו|איזה) ימים (יש לי |יש )?([^ ]+( [^ ]+)?) $/, (m, a, b, x) => findSubject(x) ? ` מתי יש לי ${x.replace(/^ב/, '')} השבוע ` : m],   // only with a subject
  [/^ מתי (היה )?(ה)?מבחן (ה)?אחרון( שהיה לי| שלי| שעשיתי)?( ב[^ ]+)? $/, (m, a, b, c, d, sub) => ` מה קיבלתי במבחן האחרון${sub || ''} `],
  [/^ (קיבלתי|יצא לי|הוצאתי) (\d{2,3})( אי)? פעם( אחת)? $/, (m, a, n) => ` כמה ${n} קיבלתי `],
  // round 44: "באיזה מקצוע יש לי הכי הרבה ציונים" (it gave the best average) → the count per subject
  [/^ באיזה (מקצוע|שיעור) (יש לי|קיבלתי) (הכי הרבה ציונים|הכי הרבה מבחנים|ציונים הכי הרבה) $/, ' כמה ציונים יש לי בכל מקצוע '],
  // round 37: "באיזה מקצוע אני הכי מחסיר / יש לי הכי הרבה חיסורים / אני הכי מאחר" (it gave the best AVERAGE) → attendance per subject
  [/^ באיזה (מקצוע|שיעור) (יש ל([^ ]+) |([^ ]+) )?(הכי )?(הרבה )?(הכי )?(חיסורים|היעדרויות|מחסיר|מחסירה|מחסר|מחסרת|חיסרתי)( הכי)?( הרבה)? $/, (m, a, b, w1, w2) => { const w = w1 || w2; return ` כמה חיסורים יש ${!w || /^(י|אני|הכי)$/.test(w) ? 'לי' : 'ל' + w.replace(/^ל/, '')} בכל מקצוע `; }],
  [/^ באיזה (מקצוע|שיעור) (יש ל([^ ]+) |([^ ]+) )?(הכי )?(הרבה )?(הכי )?(איחורים|מאחר|מאחרת|איחרתי)( הכי)?( הרבה)? $/, (m, a, b, w1, w2) => { const w = w1 || w2; return ` כמה איחורים יש ${!w || /^(י|אני|הכי)$/.test(w) ? 'לי' : 'ל' + w.replace(/^ל/, '')} בכל מקצוע `; }],
  [/ בעוד יומיים /, ' מחרתיים '],
  [/ בעוד (\d|שלושה|ארבעה|חמישה|שישה) ימים /, (m, n) => { const k = { שלושה: 3, ארבעה: 4, חמישה: 5, שישה: 6 }[n] || Number(n); return k >= 1 && k <= 6 ? ` ביום ${DAYS[dayOffset(k).getDay()]} ` : m; }],
  [/^ (כמה ימים|כמה זמן|בעוד כמה ימים|עוד כמה ימים|עוד כמה זמן)( נשארו| נשאר| יש)?( לי)? (עד |ל)?(ה)?(מבחן|בוחן|בחינה)( הבא| הקרוב)?( ב[^ ]+)? $/, (m, a, b, c, d, e, f, g, sub) => ` מתי המבחן${sub || ''} `],
  [/^ (באיזה|איזה) יום (יש לי|בשבוע יש לי|יש לי בשבוע) (הכי (הרבה|מעט)|הכי (ארוך|קצר)|יותר) שיעורים $/, ' כמה שיעורים יש לי השבוע '],
  [/^ (איזה|מה) (יום|היום) (הכי )?(ארוך|קצר)( שלי)?( בשבוע| השבוע)? $/, ' כמה שיעורים יש לי השבוע '],
  // tests: "טסט" = מבחן ("בטסט", "הטסט", "טסטים")
  [/(^| )([ובהלמש]{0,2})טסטים /g, '$1$2מבחנים '], [/(^| )([ובהלמש]{0,2})טסט /g, '$1$2מבחן '],
  [/(^| )(נופלים|נופל|נופלות|נופלת) (עליי|עלי|לי) /g, '$1יש לי '],                                         // "כמה מבחנים נופלים עליי"
  // grades: "חטפתי / הבאתי" = קיבלתי; "שרפתי / פיצחתי / דפקתי / עברתי / נכשלתי (את) המבחן" = what did I get
  [/(^| )(חטפתי|הבאתי|תפסתי) /g, '$1קיבלתי '], [/(^| )(חטף|חטפה) /g, '$1קיבלה '], [/(^| )חטפו /g, '$1קיבלו '],
  [/(^| )(שרפתי|פיצחתי|דפקתי|הרסתי|פישלתי|קרעתי|עברתי|נכשלתי|הפלתי|הצלחתי) (את )?(ב)?(ה?)(מבחן|מבחנים|בוחן|בחנים|בגרות|עבודה) /g, '$1מה קיבלתי ב$6 '],
  [/(^| )איך (עפתי|עפת|יצאתי טוב) ב/g, '$1מה קיבלתי ב'], [/(^| )איך ([^ ]+) (עף|עפה|עפו) ב/g, '$1מה $2 קיבלו ב'],
  // strongest / weakest subject
  [/(^| )הכי (תותח|תותחית|מלך|מלכה|אלוף|אלופה|שולט|שולטת) /g, '$1הכי חזק '],
  [/(^| )הכי (על הפנים|נופל|נופלת|דפוק|דפוקה) /g, '$1הכי חלש '], [/(^| )במה אני הכי /g, '$1באיזה מקצוע אני הכי '],
  // 28.12 – training here (questions written + labelled, then checked against every eval set): everyday wordings
  [/(^| )שיעורים בבית /g, '$1שיעורי בית '],
  [/(^| )(ש)?(עדיין )?טרם /g, '$1$2עוד לא '],   // 30.12: "מטלות שטרם הגשתי" listed what WAS handed in
  [/(^| )השיעורי בית( |$)/g, '$1שיעורי הבית$2'],                                                               // round 44: "מה עם השיעורי בית בתנך" (was: the next lesson)                                                                  // "יש לי שיעורים בבית למחר" (was: the timetable)
  [/(^| )(עבודה|מטלה|הגשה|עבודות|מטלות|הגשות) (ש)?(אני )?(מפספס|מפספסת|פספסתי|שכחתי) /g, '$1מטלה שלא הגשתי '],   // "יש עבודה שאני מפספס" (was: attendance)
  [/^ מה (יש לי )?ב(שעה|שיעור) (ה)?(ראשונה|ראשון|שנייה|שני|שלישית|שלישי|רביעית|רביעי|חמישית|חמישי|שישית|שישי|שביעית|שביעי|שמינית|שמיני) /, ' איזה שיעור יש לי בשעה ה$4 '],   // "מה בשעה השלישית"
  [/(^| )(שם של|השם של) (ה)?(מורה|מורה של|מחנכת|מחנך) /g, '$1מי ה$4 '],                                     // "שם של המורה לתנך"
  [/^ (ה)?(מורה|מחנכת|מחנך) (ל|של )([^ ]+) מי (זה|זאת|זו|היא|הוא) /, ' מי ה$2 $3$4 '],                          // "מורה לפיזיקה מי זה"
  [/^ (יש לי )?(משהו|דברים|דבר) (פתוח|פתוחים) /, ' יש לי מטלות פתוחות '],                                    // "יש לי משהו פתוח"
  [/(^| )מהחודש( הזה)? /g, '$1החודש '], [/(^| )(מהשבוע|בשבוע) הזה /g, '$1השבוע '],                             // "מה קיבלתי בשבוע הזה" (not "בחודש": assignments answer a week – Gemini answers a month right)
  [/^ (ה)?(מורים|המורים) (שלי )?$/, ' מי המורים שלי '],
  // one or two words with no question word (typed fast on a phone – training 28.12)
  [/^ (ה)?(מבחנים|מבחן|בחנים|בוחן|טסטים)( הבא| הבאים| קרובים| הקרובים| שלי)? $/, ' מתי המבחן הבא '],
  [/^ (ה)?(מורה|מורה של|מורה ל)( ה)?(מורה )?ל?([^ ]+) $/, (m, a, b, c, d, sub) => (/^(שלי|שלנו|הזה|הזאת)$/.test(sub) ? m : ` מי המורה ל${sub.replace(/^ל/, '')} `)],
  [/^ (ה)?(מחנכת|מחנך)( שלי| שלנו)? $/, ' מי המחנכת שלי '],                                                    // "מורים" alone
  [/^ איך (ה)?(בן|בת|ילד|ילדה) שלי (ב|עם ה?)?(מבחנים|ציונים|בחנים)( לאחרונה| השבוע| החודש)? /, ' מה הציונים האחרונים של ה$2 שלי '],   // a parent: "איך הבן שלי במבחנים לאחרונה"
  // what to hand in: "חייבת להגיש", "משהו לסגור", "מה לא סגרתי", "עבודות תקועות"
  [/(^| )(חייב|חייבת|חייבים) /g, '$1צריך '], [/(^| )(משהו|מה) (לסגור|לסיים|להשלים) /g, '$1מה להגיש '], [/(^| )(צריך|צריכה|צריכים) (לסגור|להשלים) (?=(עבודה|עבודות|מטלה|מטלות|משימה|משימות|משהו|הכל|הכול|השבוע|היום|מחר|למחר|עד|ב\S+|את ה(עבודה|עבודות|מטלה|מטלות|משימה|משימות|פרויקט|שיעורי|ש"ב)) |$)/g, '$1צריך להגיש '],   // not "לסגור את המחשב / החלון"
  [/(^| )(עוד )?לא (סגרתי|השלמתי|סיימתי) /g, '$1לא הגשתי '], [/(^| )(עבודות|מטלות|משימות) (תקועות|תקועים|שנשארו|שנשארו לי) /g, '$1מטלות פתוחות '],
  // when school ends: "מתי אני משתחררת", "עפה הביתה", "עד מתי אני תקועה בבית ספר", "מתי נגמר הסבל"
  [/(^| )(משתחרר|משתחררת|משתחררים|משתחררות) /g, '$1מסיימת '], [/(^| )(עף|עפה|עפים|הולך|הולכת|הולכים|יוצא|יוצאת|בורח|בורחת) הביתה /g, '$1מסיימת '],
  [/(^| )עד מתי (אני )?(תקוע|תקועה|תקועים|נמצא|נמצאת|צריך להיות|צריכה להיות)( ב(ה)?בית (ה)?ספר)? /g, '$1מתי אני מסיימת '],
  [/(^| )נגמר (ה)?(סבל|עינוי|יום הזה) /g, '$1נגמרים השיעורים '],
  [/(^| )(באיזה|באיזו|מאיזה|מאיזו) שעה (אני )?(צריך|צריכה|צריכים) (להיות|להגיע)( ב(ה)?בית (ה)?ספר)? /g, '$1מתי אני מתחילה '],
  // attendance: "הברזתי" = חיסרתי; "נעלמתי מ…"
  [/(^| )(הברזתי|הברזת|הברזנו|הברזתי מ) /g, '$1חיסרתי '], [/(^| )(הבריז|הבריזה|הברזה|הבריזו) /g, '$1חיסרה '], [/(^| )(נעלמתי|ברחתי) מ/g, '$1חיסרתי '],
  // "מה הקטע עם הטיול" / "מה הסיפור עם האסיפה" = what was announced about it; "משהו חדש מהמחנכת"
  [/(^| )מה (הקטע|הסיפור|העניין|הסטורי) (עם|של|לגבי) /g, '$1מה העדכונים על '], [/(^| )(יש )?(משהו|מה) חדש (מ|מה)(?=[^ ])/g, '$1מה ההודעות החדשות $4'],
  // teachers: "מי מעביר לנו מתמטיקה"
  [/(^| )מי (מעביר|מעבירה|מעבירים) (לנו |לי |את )?/g, '$1מי מלמד '],
  [/(^| )איך (יצא|הלך) (ה)?מבחן (ל|ב)?(ה)?כיתה /g, '$1מה הממוצע של הכיתה במבחן '],
  [/(^| )איך (הלך|היה|יצא) (לי|לו|לה) /g, '$1מה קיבלתי '], [/(^| )איך (יצאתי|יצא|יצאה) /g, '$1מה קיבלתי '], [/(^| )מה (יצא|הוצאתי|השגתי)( לי)? /g, '$1מה קיבלתי '], [/(^| )(הוצאתי|השגתי|יצא לי) /g, '$1קיבלתי '],
  [/(^| )מה (עם|לגבי) /g, '$1מה '], [/(^| )(תגידי לי|תגיד לי|תראי לי|תראה לי|אפשר לראות|אני רוצה לדעת|רציתי לדעת|רק רציתי לשאול|רציתי לשאול|אפשר לדעת|תוכלי (להגיד|לומר|לספר) לי|תוכל (להגיד|לומר|לספר) לי|את יכולה (להגיד|לומר) לי|אתה יכול (להגיד|לומר) לי|שאלה|רגע|בבקשה|אלומה) /g, '$1'],
  [/(^| )(מה אני צריך|מה אני צריכה|מה צריך|יש משהו|יש לי משהו) להגיש /g, '$1מה להגיש '], [/(^| )(מה המצב עם|מה קורה עם) /g, '$1מה המצב של '],
  [/(^| )איך קוראים ל/g, '$1מי ה'], [/(^| )איך ([^ ]+) (בלימודים|בבית הספר|בבית ספר) /g, '$1מה המצב של $2 '], [/(^| )מה שלום ([^ ]+) (בלימודים|בבית הספר|בבית ספר) /g, '$1מה המצב של $2 '],
  [/(^| )(תזכירי|תזכיר|תזכרי) לי (?=(מה|מתי|איזה|איזו|כמה|מי) )/g, '$1'],   // "תזכירי לי מה להגיש" = "מה להגיש" ("תזכרי ש…" stays a memory)
  [/(^| )על מה אני (מאחר|מאחרת|באיחור) /g, '$1מה המטלות באיחור '],                       // "על מה אני מאחרת" = late assignments
  [/(^| )איפה (ה?שיעור|יש לי) /g, '$1באיזה חדר $2 '],                              // "איפה השיעור הבא" = which room
  [/(^| )מה (שם|השם של) (ה?)(מורה|מחנכת|מחנך) /g, '$1מי ה$4 '],
  [/(^| )איך (ה)?כיתה (הלכה|הלך|יצאה|היה|הייתה) /g, '$1מה הממוצע של הכיתה '],            // "איך הכיתה הלכה במבחן" = class average                    // "מה שם המורה למתמטיקה" = who teaches
  [/(^| )שיעורי (ה)?בית /g, '$1מטלות '], [/(^| )(ה)?(הומוורק|הומוורקס|הומווק) /g, '$1מטלות '], [/(^| )(ה)?(גרייד|גריידים|גרייד) /g, '$1ציון '],
  [/(^| )(בסך הכל|בסך הכול|בסה כ|סך הכל|סך הכול) /g, '$1'], [/(^| )(דדליין|הדדליין|דד ליין|דדלין|הדדלין) /g, '$1מועד ההגשה '],
  // filler words – typed or from the microphone: "אממ", "יאללה", "נו", "תקשיבי"…
  [/(^| )(אממ+|אמ+|אה+|אהה+|יאללה|נו|וואלה|תקשיבי|תקשיב|אז|בקיצור|כאילו) /g, '$1'],
  [/(^| )איך (ה)?ממוצע /g, '$1מה הממוצע '], [/(^| )איך ([^ ]+) (יצא|יצאה) ב/g, '$1מה $2 קיבל ב'],
  [/(^| )לא (באתי|הופעתי) /g, '$1לא הגעתי '], [/(^| )לא (בא|הופיע) /g, '$1לא הגיע '], [/(^| )לא (באה|הופיעה) /g, '$1לא הגיעה '],
  [/(^| )(הפסדתי|פיספסתי) /g, '$1פספסתי '], [/(^| )(הפסיד|פיספס) /g, '$1פספס '], [/(^| )(גומרת|גומר|גומרים|מסיימים) /g, '$1מסיימת '],
  [/(^| )באיזה (כיתה|כתה) (יש לי|יש|ה?שיעור) /g, '$1באיזה חדר $3 '],
  [/(^| )(עבודות|מטלות) ש?לא (הגיש|הגישה|הגשתי|הגשנו) /g, '$1מטלות שלא הוגשו '],
  [/(^| )(משהו|דבר|משימה|מטלה) באיחור /g, '$1מטלות באיחור '],
  [/(^| )(כבר )?(בדקו|בדק|בדקה) את (ה)?(מבחן|בוחן|מבחנים|עבודה) /g, '$1יש ציון ב$5 '],
  [/(^| )(מטלות|עבודות|מטלה|עבודה) (ש|שכבר )?(עבר|עברו|עבר להן|עבר לה|עבר להם) (ה)?(תאריך|מועד|זמן)( שלה| שלהן| שלהם| ההגשה)? /g, '$1מטלות באיחור '],   // "מטלות שעבר להן התאריך" = late
  [/(^| )(כמה|מי) (חסרים|חסרות|חסר) (ב|ל)?(ה)?(הגשה|הגשות|מטלה) /g, '$1$2 לא הגישו '],
  [/(^| )(מחסיר|מחסירה|מחסירים) /g, '$1מחסר '],
  [/(^| )הכי קשה לי /g, '$1הכי חלש '], [/(^| )לפי (ה)?ציונים /g, '$1'],
  [/(^| )(ל|עד )?סוף (ה)?שבוע /g, '$1השבוע '], [/(^| )(ל|עד )?סוף (ה)?חודש /g, '$1החודש '],
  [/(^| )של שניהם /g, '$1של הילדים '], [/(^| )לשניהם /g, '$1לילדים '],
  [/(^| )(יותר |פחות )?מ(שתיים|שניים|פעמיים) /g, '$1$2מ 2 '], [/(^| )(יותר |פחות )?מ(שלוש|שלושה) /g, '$1$2מ 3 '], [/(^| )(יותר |פחות )?מ(ארבע|ארבעה) /g, '$1$2מ 4 '], [/(^| )(יותר |פחות )?מ(חמש|חמישה) /g, '$1$2מ 5 '],
  [/(^| )([בל]?)(ז|ח|ט|י|יא|יב) (\d)(?= )/g, '$1$2$3$4'], [/(^| )(היי|הי|אהלן|שלום) (?=[^ ]+ [^ ]+)/g, '$1'],
];
function applyPhrases(s) { let t = ' ' + s.replace(/([?!.,:;])/g, ' $1 ') + ' '; for (let i = 0; i < 2; i++) for (const [re, to] of PHRASES) t = t.replace(re, to); return t.replace(/\s+([?!.,:;])/g, '$1').replace(/\s+/g, ' ').trim(); }
const basic = raw => norm(String(raw || '').replace(/ש[.״"'׳]\s?ב(?=[\s?!.,]|$)/g, 'שב')).toLowerCase().replace(/[?!.,:;()״"׳'\-–]/g, ' ').replace(/\s+/g, ' ').trim();
export function canonical(raw) { return applyPhrases(basic(raw)); }
const W = s => new Set(s.split(' '));
const VOCAB = {
  common: W('שנייה שניה שלישית רביעית חמישית שישית שביעית שמינית תשיעית שביעי שמיני תשיעי רשימה שעבר שעברה השנה שנה החודש אלומה הכול הכל היי הי אהלן אפשר תביאי תביא הביאי תני תן מצב המצב מה מתי כמה איזה איזו אילו יש אין לי שלי שלו שלה שלהם אני את אתה של על עם גם עוד כל תודה תגידי תגיד תראי תראה הראי הראה לראות רוצה לדעת תבדקי בדיקה היום מחר מחרתיים אתמול השבוע שבוע הבא הבאה הקרוב הקרובים החודש עכשיו אחרון אחרונה האחרון האחרונה אחרונים אחרונות האחרונים האחרונות לאחרונה חדש חדשה חדשות חדשים כרגע עד כבר עדיין ימים יום ראשון שני שלישי רביעי חמישי שישי שבת הוא היא הם הילד הבן הבת ילד בן בת ילדים הילדים שלנו שלהם אותי אותו אותה אצלי'),
  grades: W('פחות יותר משהו היו מעל מתחת הוצאתי השגתי ציון ציונים קיבלתי קיבל קיבלה קיבלו קיבלנו מבחן מבחנים בוחן בחנים בגרות עבודה עבודות תוצאות על במקצוע מקצוע הקודם הקודמת שעבר שעברה הראשון הראשונה השני חזר חזרו בדק בדקו כבר הכי גבוה נמוך הגבוה הנמוך ביותר טוב גרוע'),
  average: W('תחשבי חשבי תחשב ממוצע ממוצעים ציונים מבחנים כללי הכללי הכי גבוה נמוך חלש חלשה חזק חזקה טוב טובה גרוע מקצוע מקצועות באיזה ביותר אני'),
  assignments: W('הוגשה הוגש הגישה הגיש דחופה דחוף הדחופה הדחוף הכי זמן קרובה מגיש מגישה מגישים להגיש הגשה הגשות מטלה מטלות שב באיחור איחור פתוחות פתוחה פתוחים הוגשו הגשתי הגיש הגישה אני צריך צריכה עבודה עבודות על עד מועד תאריך דף תרגיל בכלל לא שלא הוגש מחר למחר ההגשה'),
  attendance: W('צברתי צבר צברה צברו מאחרת מאחר מאחרים הרבה הגיעה היו היה הייתה שעות פעמים פספסתי פספס פספסה חיסרה חיסר חיסרו לא הגעתי הגיע הגיעה הייתי היה שיעורים היעדרות היעדרויות נוכחות חיסור חיסורים איחורים איחרתי איחר איחרה נעדרתי נעדר נעדרה החסרתי חיסרתי חיסר פעמים פעם ימים'),
  announcements: W('המבחן מבחן הבוחן בוחן הטיול טיול האסיפה אסיפה הודיעו הודיע הודיעה הודעות הודעה עדכונים עדכון חדש מהמורים מורים המורה מורה מחנכת המחנכת מחנך המחנך שלחו בכיתות בכיתה כיתה מה כתבה כתב כתבו שלחה שלח מבית הספר ספר בית'),
  schedule: W('היו היה לימודים אתמול שבת שישי מסיימת בבוקר בצהריים הצהריים אחרי לפני בערב ערב אחה צ מסיים מסיימת מתחיל מערכת שעות שעה שיעורים שיעור ביומן יומן לוח אירועים אירוע חדר מתחיל מתחילה מתחילים נגמר נגמרים נגמרת מסיים מסיימת מסיימים סוף ראשון הבא לימודים שינויים שינוי ביטול מבוטל בוטל באיזה באיזו עכשיו כרגע'),
  teachers: W('נותן נותנת שיעור השיעור מי מורה המורה מורים המורים מחנכת המחנכת מחנך המחנך מלמד מלמדת מלמדים אותי שלי'),
  exams: W('החודש בחודש איזה כמה מתי מבחן מבחנים המבחן המבחנים בוחן בחנים הבוחן בחינה בחינות הבא הבאה הבאים הקרוב הקרובה הקרובים יש לי השבוע בשבוע מחר בקרוב בינואר בפברואר במרץ באפריל במאי ביוני ביולי באוגוסט בספטמבר באוקטובר בנובמבר בדצמבר'),
  week: W('מה יש לי השבוע בשבוע הזה מחכה'),
  progress: W('אספתי אספתי קיבלתי יש xp רמה הרמה באיזו נקודות קלפים הקלפים הישגים ההישגים תיבות תיבה התקדמות ההתקדמות פרסים צברתי לפתוח לפתיחה פתוחות'),
  hello: W('שלום היי הי בוקר טוב ערב צהריים טובים מי יודעת יכולה לעשות אלומה נשמע שלומך קורה'),
  thanks: W('תודה רבה אוקיי אוקי סבבה מעולה יופי אחלה הבנתי לך וואו הכבוד'),
  weekly: W('מצב המצב סיכום שבועי שלומו שלומה שלום בלימודים לימודים בבית הספר ספר'),
  not_connected: W('היעדרות היעדרויות נוכחות איחור איחורים חיסורים חיסרתי נעדרתי מערכת שעות שיעורים שיעור יש מחר היום לוז'),
  inbox: W('משהו הגיע הגיעו הגיעה בהודעות כתבו שלחו לי מה ההורים הודעות תיבה פניות חדשות הודעה בתיבת לא קראתי נקראו שלא הורים מהורים מההורים תלמידים מתלמידים כמה'),
  class_attendance: W('היו השבוע היום החודש מחסר הכי פעמים לפחות ומעלה היעדרויות היעדרות נוכחות חיסורים חיסר חיסרו חסר נעדר נעדרו מאחר מאחרת מאחרים איחורים איחר איחרו מעל יותר מ תלמידים תלמיד מי עם הכי הרבה בכיתה הכיתה כיתה שלי'),
  class_exam: W('הציון ציון הכי נמוך גבוה ממוצע מבחן אחרון האחרון במבחן הכיתה כיתה בכיתה מה של איך הלך הלכה היה'),
  class_missing: W('מתוך בזמן התרגיל תרגיל הדף דף לא הגיש הגישה הגישו הגשות מי עוד עדיין את המטלה מטלה תלמידים עבודה העבודה האחרונה אחרונה כמה'),
};
// words that are never learned as "simple" – they change what a question means
const NEVER_LEARN = W('לא אל למה איך כדי אם צריך צריכה עצוב עצובה לחוץ לחוצה מפחד מפחדת הוגן הוגנת לשפר טיפים זה אומר דורש דורשת לעשות לדחות עזרה תעזרי מרגיש מרגישה כועס כועסת קשה');
// which intents can answer which question word
const QWORD = { 'מתי': ['schedule', 'assignments', 'not_connected', 'attendance', 'exams'], 'מי': ['class_missing', 'class_attendance', 'hello', 'teachers'], 'כמה': ['exams', 'schedule', 'not_connected', 'grades', 'average', 'attendance', 'assignments', 'progress', 'inbox', 'announcements', 'class_attendance', 'class_exam', 'class_missing'] };

// ---- light Hebrew stemming: prefixes ו ה ב ל מ ש כ, and common endings ----
const SUF = /(יות|ים|ות|תי|נו|תם|תן|ה|ת|ו|י)$/;
const FINALS = { 'ם': 'מ', 'ן': 'נ', 'ץ': 'צ', 'ף': 'פ', 'ך': 'כ' };
const finals = x => x.replace(/[םןץףך]/g, c => FINALS[c]);
// a word's "skeleton": no vowel letters ו/י after the first letter, normal (non-final) letters –
// פרסמו / פורסם / פרסמה all share the skeleton פרסמ
export const skel = x => finals(x[0] + x.slice(1).replace(/[וי]/g, ''));
function stems(w) {
  const out = new Set([w]); let cur = [w];
  for (let i = 0; i < 3; i++) { const next = []; for (const x of cur) if (/^(ו|ה|ב|ל|מ|ש|כ)/.test(x) && x.length > 3) { out.add(x.slice(1)); next.push(x.slice(1)); } cur = next; }
  if (/^(ו|ה|ב|ל|מ|ש|כ)/.test(w) && w.length === 3) out.add(w.slice(1));       // "בט2" → "ט2"
  for (const x of [...out]) { const m = x.match(SUF); if (m && x.length - m[0].length >= 3) out.add(x.slice(0, -m[0].length)); }
  for (const x of [...out]) out.add(finals(x));
  return out;
}
const skels = w => new Set([...stems(w)].filter(x => x.length >= 3).map(skel));
const mainStem = w => { const all = [...stems(w)]; return all.sort((a, b) => a.length - b.length)[0]; };
const stemSetCache = new WeakMap();
function stemSet(set) { let r = stemSetCache.get(set); if (!r) { r = new Set(); for (const w of set) for (const x of stems(w)) r.add(x); stemSetCache.set(set, r); } return r; }
const explainedBy = (w, ...sets) => /^\d+$/.test(w) || w.length < 2 || [...stems(w)].some(x => sets.some(st => st.has(x)));

// ---- typo tolerance, the Hebrew way ----
// Real Hebrew misspellings are mostly full/defective spelling (an extra or missing י ו א ה: קבלתי/קיבלתי,
// הסטוריה/היסטוריה) or letters that sound alike (ט/ת כ/ח ס/ש ק/כ א/ע). Only those are corrected –
// a random one-letter change would turn real words into keywords (חיבור ≠ חיסור).
const SOFT = new Set(['י', 'ו', 'א', 'ה']);
const ALIKE = new Set(['טת', 'תט', 'כח', 'חכ', 'סש', 'שס', 'קכ', 'כק', 'אע', 'עא', 'בו', 'וב']);
function lev1(a, b) {
  if (a === b) return true;
  if (a.length === b.length) { let k = -1; for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) { if (k >= 0) return false; k = i; } return ALIKE.has(a[k] + b[k]); }
  if (Math.abs(a.length - b.length) !== 1) return false;
  const [L, S] = a.length > b.length ? [a, b] : [b, a];
  for (let i = 0; i < L.length; i++) if (L.slice(0, i) + L.slice(i + 1) === S) return SOFT.has(L[i]);
  return false;
}
let lexCache = null;
function lexicon(names) {
  if (lexCache && lexCache.names === names) return lexCache.words;
  const words = new Set(); for (const v of Object.values(VOCAB)) for (const w of v) if (w.length >= 4) words.add(w);
  for (const n of names) if (n.length >= 4) words.add(n);
  lexCache = { names, words: [...words] }; return lexCache.words;
}
// is `full` the same word as `short` with one ו / י added? (ממצע → ממוצע, עכשו → עכשיו, הום → היום)
const addsVowel = (short, full) => full.length === short.length + 1 && [...full].some((c, i) => (c === 'ו' || c === 'י') && full.slice(0, i) + full.slice(i + 1) === short);
// a word we know exactly (in a vocabulary or a name, possibly with 1–2 prefix letters) is never "corrected"
function knownExactly(w, names) {
  const forms = [w]; if (/^[ובהלמשכ]/.test(w)) { forms.push(w.slice(1)); if (/^[ובהלמשכ]/.test(w.slice(1))) forms.push(w.slice(2)); }   // only real prefix letters
  for (const f of forms) if (f.length >= 2 && (names.has(f) || Object.values(VOCAB).some(v => v.has(f)))) return true;
  return false;
}
function correct(t, names, extra) {
  const lex = lexicon(names), lexAll = lexAll3(names);
  return t.split(' ').map(w => {
    if (w.length < 3 || /\d/.test(w) || knownExactly(w, names) || [...stems(w)].some(x => extra.has(x))) return w;
    const pres = ['']; if (/^[ובהלמשכ]/.test(w)) { pres.push(w[0]); if (/^[ובהלמשכ]/.test(w[1])) pres.push(w.slice(0, 2)); }   // only real prefix letters ("יצאתי" ≠ יצ + "אותי")
    for (const pre of pres) {
      const core = w.slice(pre.length); if (core.length < 3) continue;
      if (core.length >= 4) { const dbl = lexAll.find(L => L.length === core.length - 1 && [...core].some((c, i) => i > 0 && c === core[i - 1] && core.slice(0, i) + core.slice(i + 1) === L)); if (dbl) return pre + dbl; }   // a doubled letter ("צציונים")
      const add = lexAll.find(L => addsVowel(core, L)); if (add) return pre + add;            // full spelling: safe from 3 letters
      if (core.length >= 5) { const hit = lex.find(L => lev1(core, L)); if (hit) return pre + hit; }   // other slips: 5+ letters only (איתי ≠ אותי)
    }
    return w;
  }).join(' ');
}
let lex3 = null;
function lexAll3(names) {
  if (lex3 && lex3.names === names) return lex3.words;
  const words = new Set(); for (const v of Object.values(VOCAB)) for (const w of v) if (w.length >= 3) words.add(w);
  for (const n of names) if (n.length >= 3) words.add(n);
  for (const d of ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'היום', 'השבוע', 'עכשיו', 'שיעור', 'השיעור', 'שיעורים', 'שיעורי', 'לימודים', 'ביטולים', 'קוראים', 'יצאתי', 'הגעתי']) words.add(d);
  lex3 = { names, words: [...words] }; return lex3.words;
}

// words that appear in the user's OWN data (exam and assignment titles, teachers) – the fast engine can answer about them
let dataWordsCache = { key: '', at: 0, grades: new Set(), assignments: new Set() };
// 30.12: the words of the lesson names Mashov / an uploaded file sends ("אמונה", "גמרא") are known words of a timetable question
function lessonWords() {
  const w = new Set();
  if (LIVE.source === 'משוב') for (const e of LIVE.events || []) if (e && !e.allDay && e.title) norm(String(e.title)).replace(/[?!.,:;()–\-"״׳']/g, ' ').split(' ').filter(x => x.length > 1).forEach(x => w.add(x));
  return stemSet(w);
}
function dataWords(ctx) {
  const key = ctx.userId + '|' + (ctx.allowedStudentIds || []).join(',');
  if (dataWordsCache.key === key && Date.now() - dataWordsCache.at < 60000) return dataWordsCache;
  const grades = new Set(), assignments = new Set();
  const add = (set, title) => norm(String(title || '')).toLowerCase().replace(/[?!.,:;()–\-"״׳']/g, ' ').split(' ').filter(w => w.length > 1).forEach(w => { set.add(w); set.add(w.replace(/^(ה|ו|ב|ל)/, '')); });
  for (const sid of ctx.allowedStudentIds || []) {
    try { T.getGrades(ctx, { studentId: sid, quiet: true }).data.forEach(g => add(grades, g.title)); } catch { /* no access */ }
    try { T.getAssignments(ctx, { studentId: sid, quiet: true }).data.forEach(a => add(assignments, a.title)); } catch { /* no access */ }
  }
  return (dataWordsCache = { key, at: Date.now(), grades: stemSet(grades), assignments: stemSet(assignments) });
}
let namesCache = { key: '', set: null };
function knownNames(ctx) {
  const key = ctx.userId + '|' + (LIVE.courses || []).length;
  if (namesCache.key === key) return namesCache.set;
  const n = new Set();
  for (const s of SUBJECTS) for (const a of s.aliases) norm(a).split(' ').forEach(x => n.add(x));
  for (const c of LIVE.courses || []) norm(c.name).toLowerCase().split(' ').forEach(x => n.add(x));
  for (const c of CLASSES) n.add(norm(c.name).replace(/\s/g, ''));
  for (const id of ctx.allowedStudentIds || []) { const s = STUDENTS.find(x => x.id === id); if (s) s.name.split(' ').forEach(x => n.add(x)); }
  for (const t of TEACHERS) t.name.split(' ').forEach(x => n.add(x));
  for (const s of OTHER_SUBJECTS) for (const a of s.aliases) if (!a.includes(' ')) n.add(a);     // multi-word names only as a whole phrase (see below)
  ['ט2', 'ז1', 'יא3', 'ט', 'ז', 'יא', 'כיתה'].forEach(x => n.add(x));
  return (namesCache = { key, set: n }).set;
}
export const phraseKey = raw => [...new Set(canonical(raw).split(' ').filter(w => w.length > 1))].sort().join(' ');

// ---- learning that generalises ----
// The slow model teaches the fast one. When Gemini answered a short question with exactly ONE data tool,
// the router learns the WORDS (their stems) that were missing for that topic – so next time any phrasing
// that uses them is answered fast, not just the same sentence. It also keeps the question as an example
// for questions with no keyword at all (nearest example by shared stems). "Not what I asked" / 👎 unlearns.
const TOOL_INTENT = { get_grades: ['grades', 'average'], get_assignments: ['assignments'], get_schedule: ['schedule'], get_attendance: ['attendance'], get_announcements: ['announcements'], get_my_progress: ['progress'], list_my_teachers: ['teachers'] };
const learnStore = () => { const L = (db().routerLearn = db().routerLearn || { vocab: {}, examples: [] }); L.blocked = L.blocked || {}; return L; };
// ---- shared learning (all users) ----
// Only single WORD stems + their topic are ever shared – never sentences, names or anything personal.
// The server publishes a word only after 3 different users taught it (and few marked it wrong), so one user
// can neither spread a private word nor "poison" the router. A user's own "not what I asked" blocks a shared
// word for them at once and votes against it.
const SENSITIVE = W('חולה חולים מחלה מחלות בריאות דיכאון חרדה תרופה תרופות טיפול פסיכולוג אבא אמא הורים גירושים גרושים כסף משכורת חוב כתובת טלפון מספר רחוב גר גרה דת דתי חילוני מוות מת נפטר אלימות מכות סמים אלכוהול סקס הריון משטרה עבירה עונש');
const SHAREABLE = new Set(['grades', 'average', 'assignments', 'attendance', 'announcements', 'schedule', 'progress', 'teachers']);
let SHARED = {}; let sink = null;
// "common" words from the trainer (approved by the owner): they only make a word KNOWN – never a vote for a topic. So
// "תוציאי לי ממוצע שנתי" is answered fast once "תוציאי" is common; a question about feelings / reasons stays with Gemini
// (the server never shares such words: worker.js COMMON_BLOCK).
let COMMON = {};
const commonHit = w => [...stems(w)].some(x => COMMON[x] === 1);
// seed knowledge shipped with the app (tools/train-router.mjs, from tests/teach-list.mjs) – trusted like the base vocabulary
const SEED = Object.fromEntries(Object.entries(SEED_LIST || {}).map(([it, keys]) => [it, Object.fromEntries(keys.map(k => [k, 1]))]));
export function setSharedVocab(v) {
  SHARED = {}; COMMON = {};
  const cw = v && v.common && typeof v.common === 'object' ? Object.keys(v.common) : [];
  for (const k of cw.slice(0, 3000)) if (/^[\u05D0-\u05EA]{2,20}$/.test(k) && !SENSITIVE.has(k) && !NEVER_LEARN.has(k)) COMMON[k] = 1;
  for (const [it, words] of Object.entries(v || {})) if (SHAREABLE.has(it) && words && typeof words === 'object')
    SHARED[it] = Object.fromEntries(Object.keys(words).filter(k => /^~?[\u05D0-\u05EAa-z0-9]{2,20}$/.test(k)).slice(0, 2000).map(k => [k, 1]));
}
export const sharedSize = () => Object.values(SHARED).reduce((a, v) => a + Object.keys(v).filter(k => !k.startsWith('~')).length, 0);
export const setLearnSink = fn => { sink = fn; };
const shareable = (w, names) => w.length >= 3 && !/\d/.test(w) && ![...stems(w)].some(x => SENSITIVE.has(x) || NEVER_LEARN.has(x) || names.has(x));
const qStems = t => [...new Set(t.split(' ').filter(w => w.length > 1).map(w => skel(mainStem(w))))];
const jaccard = (a, b) => { const A = new Set(a), B = new Set(b); let i = 0; for (const x of A) if (B.has(x)) i++; return i / (A.size + B.size - i || 1); };
function learnedVocab(it) { const v = learnStore().vocab[it] || {}; return new Set(Object.keys(v).filter(k => v[k] > 0)); }
// learned words are stored as skeletons, so every form of the word matches
// a learned word is kept as its stem and as its skeleton; the skeleton only counts when it has 4+ letters
// (short roots collide: חיבור "essay" and חברים "friends" share חבר)
const hitIn = (v, w, blocked) => [...stems(w)].some(x => v[x] > 0 && !blocked[x]) || [...skels(w)].some(k => k.length >= 4 && v['~' + k] > 0 && !blocked['~' + k]);
const learnedHit = (w, it) => { const L = learnStore(); return hitIn(L.vocab[it] || {}, w, {}) || hitIn(SEED[it] || {}, w, L.blocked) || hitIn(SHARED[it] || {}, w, L.blocked); };
const learnedTopics = () => [...new Set([...Object.keys(learnStore().vocab), ...Object.keys(SEED), ...Object.keys(SHARED)])];
// what a lesson stores: a careful stem (only the prefixes ו ה ב ל ש כ – a leading מ is usually part of the
// word: מחברת ≠ חבר – and only plural endings) plus its skeleton for the other forms of the word
function learnStem(w) {
  // one prefix at most (two only after ו: "ובמבחן"), and only ו ה ב ל – ש כ מ are too often part of the word
  // (שכחתי, שיעור, כוכבים, מחברת); "בבחינה" keeps its second ב
  let x = w;
  if (/^ו[הבל]/.test(x) && x.length - 2 >= 3) x = x.slice(2); else if (/^[והבל]/.test(x) && x.length - 1 >= 3) x = x.slice(1);
  if (/(ים|ות)$/.test(x) && x.length - 2 >= 3) x = x.slice(0, -2);
  return finals(x);
}
const learnKeys = w => { const m = learnStem(w); const core = m.length - 1 >= 4 ? m.replace(/(ו|ה|ת|י)$/, '') : m; return [m, '~' + skel(core)]; };
function teach(ctx, raw, it) {
  const names = knownNames(ctx);
  const t = correct(canonical(raw), names, new Set());
  const words = t.split(' ');
  if (words.length > 12 || COMPLEX.test(t + ' ')) return false;
  const base = [stemSet(VOCAB[it] || new Set()), stemSet(VOCAB.common), stemSet(names)];
  const others = Object.entries(VOCAB).filter(([k]) => k !== it && SHAREABLE.has(k)).map(([, v]) => stemSet(v));   // real topics only
  const fresh = words.filter(w => w.length > 1 && !/^\d+$/.test(w) && !explainedBy(w, ...base) && !explainedBy(w, ...others));   // "שיעורים" is a timetable word – never learned as attendance
  if (fresh.some(w => [...stems(w)].some(x => NEVER_LEARN.has(x)))) return false;     // "לא", "למה", "הוגן"… change the meaning
  const L = learnStore(); const v = (L.vocab[it] = L.vocab[it] || {});
  for (const w of fresh) if (w.length >= 3) for (const k of learnKeys(w)) if (k.replace(/^~/, '').length >= 3) { v[k] = (v[k] || 0) + 1; delete L.blocked[k]; }
  const share = fresh.filter(w => shareable(w, names)).flatMap(learnKeys);
  if (sink && share.length && SHAREABLE.has(it)) try { sink({ intent: it, keys: share.slice(0, 12), vote: 1 }); } catch { /* offline */ }
  L.examples = L.examples.filter(e => jaccard(e.s, qStems(t)) < 0.95);
  L.examples.push({ s: qStems(t), it, ok: true }); if (L.examples.length > 400) L.examples.shift();
  save(); return true;
}
export function learnFromModel(ctx, raw, toolsUsed) {
  if (!toolsUsed || toolsUsed.length !== 1 || !TOOL_INTENT[toolsUsed[0]]) return false;
  const t = correct(canonical(raw), knownNames(ctx), new Set());
  const k = keywordIntent(ctx, t);
  return teach(ctx, raw, TOOL_INTENT[toolsUsed[0]].includes(k) ? k : TOOL_INTENT[toolsUsed[0]][0]);
}
export const rememberHit = (ctx, raw, it) => teach(ctx, raw, it);
export function rememberMiss(ctx, raw) {
  const L = learnStore(); const t = correct(canonical(raw), knownNames(ctx), new Set()); const st = qStems(t);
  for (const v of Object.values(L.vocab)) for (const w of t.split(' ')) { for (const k of stems(w)) if (v[k]) v[k] = 0; for (const k of skels(w)) if (v['~' + k]) v['~' + k] = 0; }   // unlearn these words
  // seed words in this question: blocked for this user (the seed ships with the app – no vote needed)
  for (const v of Object.values(SEED)) for (const w of t.split(' ')) { for (const k of stems(w)) if (v[k]) L.blocked[k] = 1; for (const k of skels(w)) if (v['~' + k]) L.blocked['~' + k] = 1; }
  // shared words in this question: blocked for this user now, and a vote against them
  for (const [it, v] of Object.entries(SHARED)) {
    const keys = [];
    for (const w of t.split(' ')) { for (const k of stems(w)) if (v[k]) { L.blocked[k] = 1; keys.push(k); } for (const k of skels(w)) if (v['~' + k]) { L.blocked['~' + k] = 1; keys.push('~' + k); } }
    if (sink && keys.length) try { sink({ intent: it, keys: [...new Set(keys)].slice(0, 12), vote: -1 }); } catch { /* offline */ }
  }
  L.examples = L.examples.filter(e => jaccard(e.s, st) < 0.95);
  L.examples.push({ s: st, it: null, ok: false }); if (L.examples.length > 400) L.examples.shift();
  save();
}

export function keywordIntent(ctx, t) {
  if (/^(תודה|אוקיי|אוקי|סבבה|מעולה|יופי|אחלה|הבנתי|מגניב|נהדר|טוב תודה)( רבה| אלומה| לך| תודה)?$/.test(t)) return 'thanks';
  if (/^(כל הכבוד לי|וואו|סגור|צחוק)$/.test(t)) return 'thanks';   // praise of oneself / a praise word alone / ok / a laugh (PHRASES) – smallTalk answers each its own way   // praise of oneself / a praise word alone (PHRASES) – smallTalk answers each its own way
  if (/^(שלום|היי|הי|בוקר טוב|ערב טוב|צהריים טובים|לילה טוב|מה נשמע|מה שלומך|מה קורה|מה המצב)( אלומה)?$/.test(t) || /^(מי את|מה את יודעת( לעשות)?|מה את יכולה( לעשות)?|עזרה|מה אפשר לשאול)$/.test(t)) return 'hello';
  if (ctx.role === 'teacher') {
    // the class: named in the question, or the homeroom; a teacher of several classes without one is asked which
    const cls = findClass(t) || ctx.homeroom || (ctx.classIds || []).length > 0;
    // the teacher's own timetable (training 28.12): "מה יש לי מחר", "מתי אני מלמדת", "מתי יש לי שיעור עם ט2", "השיעור הבא שלי"
    if (!ctx.live && !/(ציון|ממוצע|מבחן|היעדר|חיסור|חיסר|נעדר|איחור|איחר|הגיש|מטל|עבודה|הודע|תלמיד)/.test(t) && (/^(מה|כמה שיעורים|איזה שיעורים) יש לי (היום|מחר|מחרתיים|ביום [^ ]+)( בבוקר)?$/.test(t) || /(מתי|באיזה שעה|איפה|באיזה חדר|באיזה כיתה) (אני )?(מלמד|מלמדת)/.test(t) || /^(כמה|איזה) שיעורים (אני )?(מלמד|מלמדת)( היום| מחר| מחרתיים| ביום [^ ]+)?$/.test(t) || /^(מתי|באיזה שעה) (אני )?(מסיים|מסיימת|גומר|גומרת|מתחיל|מתחילה)( את היום| את הלימודים| ללמד)?( היום| מחר| מחרתיים| ביום [^ ]+)?$/.test(t) || /^(יש לי|האם יש לי) שיעור (ראשון|אחרון|בשעה הראשונה|בשעה האחרונה)( היום| מחר| מחרתיים| ביום [^ ]+)?$/.test(t) || /^(יש לי|האם יש לי) שיעור עם [^ ]+( היום| מחר| מחרתיים| ביום [^ ]+)?$/.test(t) || /^כמה שיעורים (יש לי|אני מלמד|אני מלמדת) (השבוע|בשבוע)$/.test(t) || /(מתי|איזה יום|באיזה יום) יש לי שיעור (עם|ב)/.test(t) || /^(מה )?(ה)?(מערכת|השיעור הבא|שיעור הבא) (שלי|שלי היום|שלי מחר)/.test(t) || /^מה המערכת שלי/.test(t) || /^(מתי|איפה|באיזה שעה|באיזה חדר) (ה)?שיעור הבא( שלי)?( |$)/.test(t) || /^(יש לי|האם יש לי|כמה) שיעור(ים)? (היום|מחר|מחרתיים|ביום [^ ]+)( בבוקר| אחרי הצהריים| בצהריים)?$/.test(t))) return 'schedule';   // round 42: "מתי השיעור הבא שלי עם ט2", "יש לי שיעור מחר בבוקר"
    if ((/(הודעות|תיבה|פניות)/.test(t) || /(^| )(כתבו|שלחו) לי( |$)/.test(t)) && !/(מי|ממוצע)/.test(t)) return 'inbox';
    if (/(היעדר|נוכחות|חיסור|חיסר|נעדר|מאחר|איחור|איחר|מחסר)/.test(t) && cls) return 'class_attendance';
    if (/(ממוצע|מבחן)/.test(t) && cls) return 'class_exam';
    if (/(לא הגיש|הגישו|הגשות|לא הגישה|לא הגישו)/.test(t) && cls) return 'class_missing';
    if (/(כתבו|שלחו|פנו|כתב|שלח|פנה)/.test(t) && /(הורים|ההורים|הורה|תלמידים)/.test(t)) return 'inbox';
    return null;
  }
  if (!ctx.allowedStudentIds.length) return null;
  liveMode = !!ctx.live;
  if (ctx.live && /(היעדר|נוכחות|איחור|חיסור|חיסרתי|נעדר)/.test(t)) return 'not_connected';
  if (ctx.live && !LIVE.events && (findDay(t) != null || /(מערכת|שיעור|לוז)/.test(t)) && !/(להגיש|מטל|ציון|ממוצע|הודע|קיבלתי)/.test(t)) return 'not_connected';
  if (/(xp|באיזו רמה|הרמה שלי|כמה נקודות|הקלפים שלי|כמה קלפים|הישגים|תיבות|תיבה)/i.test(t)) return 'progress';
  if (ctx.role === 'parent' && /(מה המצב|סיכום|מה שלום|שלומו|שלומה|בלימודים)/.test(t)) return 'weekly';
  if (/(היעדר|נוכחות|חיסור|חיסר|החסרתי|נעדרתי|נעדר|איחרתי|איחר|מאחר|לא הגעתי|לא הגיע|לא הייתי בשיעור|פספסתי שיעור|שיעורים פספסתי)/.test(t) || (/איחור/.test(t) && !/(מטל|הגש|עבוד)/.test(t))) return 'attendance';
  if (/^(מה יש לי|מה יש|מה מחכה לי|מה יש ל(?!הגיש)[^ ]+) (השבוע|בשבוע הזה)$/.test(t)) return 'week';
  if (/(הודע|הודיע)/.test(t) && !/(כמה הודעות|ההורים|מהורים|פניות)/.test(t) && ctx.role !== 'teacher') return 'announcements';   // "יש הודעה על המבחן" is about a message
  if (/(מבחן|מבחנים|בוחן|בחנים|בחינה|בחינות)/.test(t) && /(^| )(מתי|יש|הבא|הבאים|הקרוב|הקרובים|השבוע|מחר|בשבוע|החודש|בחודש)( |$)/.test(t)
    && (!/(קיבלתי|קיבל|קיבלה|קיבלו|קבלתי|ציון|ציונים|ממוצע|הוצאתי|יצא|כמה)/.test(t) || /(^| )כמה (מבחנים|בחנים|בחינות)( |$)/.test(t))) return 'exams';
  if (/ממוצע/.test(t) || (/מקצוע/.test(t) && /(הכי|ביותר|חלש|חזק|גרוע)/.test(t))) return 'average';
  if (/(ציון|ציונים|קיבלתי|קיבל|קיבלה)/.test(t)) return 'grades';
  if (/(^| )מה (ה)?(עבודה|עבודות) (ב|של)/.test(t) || /(להגיש|הגשה|הגשות|הגשתי|הוגש|לא הוגשו|לא הגיש|לא הגישה|(^| )הגיש( |$)|(^| )הגישה( |$)|מגיש|מגישה|מגישים|מטלה|מטלות|(^| )שב( |$)|באיחור|מועד ההגשה|(עבודות|עבודה) (פתוח|להגיש)|פתוחות|פתוחה)/.test(t)) return 'assignments';
  if (/(הודע|הודיע|עדכו[נן]|מה חדש|(^| )(כתבה|כתב|כתבו|שלחה|שלח|שלחו)( |$))/.test(t)) return 'announcements';
  if (/(^| )מי /.test(t) && /(מורה|מורים|מחנ[כך]|מלמד|נותן|נותנת)/.test(t) || /(המורים שלי|המורה שלי ל)/.test(t)) return 'teachers';
  // 30.12: also with Mashov's timetable (its events are lessons – asLessons) – "מה השיעור הבא" / "מה יש לי עכשיו" were not routed at all
  if ((!ctx.live || (LIVE.events && LIVE.source === 'משוב')) && (findDay(t) != null || /(מערכת|שיעור|עכשיו|כרגע|(^| )(באיזה|איזה) חדר|(^| )(מסיים|מסיימת|מסיימים|מתחיל|מתחילה|מתחילים)( |$))/.test(t) || (/(^| )(מתי|באיזו שעה|באיזה שעה) /.test(t) && findSubject(t)))) return 'schedule';
  if (ctx.live && LIVE.events && /(יומן|מחר|היום)/.test(t)) return 'schedule';
  if (ctx.live && liveTitle(t) && /(^| )(מתי|באיזה|איזה|יש לי|כמה|הבא|הקרוב)( |$)/.test(t)) return 'schedule';   // 30.12: a lesson name only Mashov / the file knows
  if (ctx.live && LIVE.events && LIVE_NEXT.test(t) && LIVE.events.some(e => e.lesson != null && !e.allDay)) return 'schedule';   // 30.12: by the clock, not Gemini
  // round 39 (Mashov's timetable = calendar events): the week's count and "what was taught" reach scheduleSmart, which
  // handles Mashov's events (they were answered with today's calendar)
  if (ctx.live && LIVE.events && LIVE.source === 'משוב' && ((/(^| )(כמה|מספר) (ה)?שיעורים/.test(t) && /(^| )(השבוע|בשבוע)( |$)/.test(t)) || /(^| )מה היה ב(ה)?שיעור/.test(t))) return 'schedule';
  return null;
}
// returns { intent, t } for the fast engine, or { intent: null, why } – "why" is kept for tests and debugging
export function routeQuestion(ctx, raw) {
  const c0 = applyPhrases(correct(applyPhrases(basic(raw)), knownNames(ctx), new Set()));   // phrasings, spelling fixes, then phrasings again ("שעורי בית")
  if (!c0 || ctx.role === 'school_admin') return { intent: null, why: 'empty' };
  if (c0.length > 80 || c0.split(' ').length > 12) return { intent: null, why: 'long' };
  if (/\?/.test(raw) && /^(סגור|וואו|כל הכבוד לי)$/.test(c0.trim())) return { intent: null, why: 'question' };   // "ברור?", "מושלם?", "אני מנצחת?" ask – they are not "ok" / praise
  const talk = keywordIntent(ctx, c0);                                 // whole-message small talk ("מה את יודעת לעשות?")
  if (talk === 'thanks' || talk === 'hello') return { intent: talk, t: c0, via: 'keyword' };
  if (COMPLEX.test(c0 + ' ')) return { intent: null, why: 'complex' };
  // just a subject ("היסטוריה", "מה עם מתמטיקה?", "אנגלית של דנה") → everything about that subject
  if (ctx.role !== 'teacher' && findSubject(c0)) {
    const FILL = new Set(['מה', 'עם', 'לגבי', 'שלי', 'שלו', 'שלה', 'של', 'תראי', 'תראה', 'לי', 'על', 'מקצוע', 'במקצוע', 'המקצוע', 'המצב', 'מצב', 'איך', 'אני', 'ב', 'ו', 'ה']);
    const names = knownNames(ctx);
    const rest = c0.split(' ').filter(w => !FILL.has(w) && !names.has(w) && !findSubject(w) && !findSubject(w.replace(/^[ובהל]/, '')));
    if (!rest.length && !/(איך) /.test(c0)) return { intent: 'subject', t: c0, via: 'subject' };
  }
  // a student / parent asking about the whole class's grades or absences → the model (it explains what may be shown;
  // the fast engine would answer about the student instead)
  if (ctx.role !== 'teacher' && /(כל ה*כיתה|של ה+כיתה|ה+כיתה של|כולם|כל ה*תלמידים|שאר ה*תלמידים)/.test(c0) && /(ציון|ציונים|ממוצע|קיבל|קיבלו|חיסור|איחור|היעדר)/.test(c0)) return { intent: null, why: 'whole class' };
  if (!ctx.live && ctx.role !== 'teacher') { const o = mentionedStudent(c0, ctx); if (o && !ctx.allowedStudentIds.includes(o.id)) return { intent: null, why: 'another student' }; }
  const names = knownNames(ctx);
  const t = c0;
  const st = qStems(t), L = learnStore();
  // nearest remembered example (same stems) – a remembered miss always wins
  let best = null, bs = 0; for (const e of L.examples) { const j = jaccard(e.s, st); if (j > bs) { bs = j; best = e; } }
  if (best && !best.ok && bs >= 0.8) return { intent: null, why: 'remembered miss' };
  // candidate topics, in order: the keyword · topics of learned words ("החיבורים שלי" → assignments) · the nearest example
  const cands = [];
  const kw = keywordIntent(ctx, t); if (kw) cands.push([kw, 'keyword']);
  const votes = {}; for (const w of t.split(' ')) for (const k of learnedTopics()) if (learnedHit(w, k)) votes[k] = (votes[k] || 0) + 1;
  Object.entries(votes).sort((a, b) => b[1] - a[1]).forEach(([k]) => cands.push([k, 'learned word']));
  if (best && best.ok && bs >= 0.5) cands.push([best.it, 'learned example']);
  if (!cands.length) return { intent: null, why: 'no keyword' };
  if (kw === 'thanks' || kw === 'hello') return { intent: kw, t, via: 'keyword' };
  // a multi-word subject name counts as one known word ("מדעי החברה" – but "החברים" alone is not explained)
  let tc = t; for (const s of [...SUBJECTS, ...OTHER_SUBJECTS]) for (const a of s.aliases) if (a.includes(' ')) tc = tc.replace(new RegExp(`(^| )[והבלמשכ]{0,2}${a}( |$)`, 'g'), ' ');
  const dw = dataWords(ctx), words = tc.trim().split(/\s+/).filter(Boolean);
  const qw = Object.keys(QWORD).find(q => words.includes(q));
  let why = '';
  for (const [it, via] of cands.filter((c, i, a) => a.findIndex(x => x[0] === c[0]) === i)) {
    if (qw && !QWORD[qw].includes(it)) { why = why || `question word "${qw}" ≠ ${it}`; continue; }
    const sets = [stemSet(VOCAB[it] || new Set()), stemSet(VOCAB.common), stemSet(names), ...(['grades', 'average'].includes(it) ? [dw.grades] : it === 'assignments' ? [dw.assignments] : it === 'schedule' ? [lessonWords()] : [])];
    // the name of an exam / a topic right after "מבחן" ("ממוצע הכיתה במבחן במהפכה הצרפתית") is the exam's name, not a new question
    const topic = new Set();
    if (['class_exam', 'grades', 'exams'].includes(it)) words.forEach((w, i) => { if (/^[בהל]?(מבחן|בוחן|בחינה)$/.test(w)) words.slice(i + 1, i + 4).forEach(x => topic.add(x)); });
    if (['class_missing', 'class_exam'].includes(it)) words.forEach((w, i) => { if (/^(את|על)$/.test(w)) words.slice(i + 1, i + 5).forEach(x => topic.add(x)); });   // "מי לא הגיש את הצהרת זכויות האדם"
    const unknown = words.filter(w => !topic.has(w) && !explainedBy(w, ...sets) && !learnedHit(w, it) && !commonHit(w));
    if (!unknown.length) return { intent: it, t, via };
    why = why || `unexplained: ${unknown.join(', ')}`;
  }
  return { intent: null, why };
}
export const intent = (ctx, raw) => routeQuestion(ctx, raw).intent;
// ---------- follow-ups (training 28.12): "ובאנגלית?" after a grade, "ומה הממוצע שם?", "ובהיסטוריה?" after homework ----------
// prev = the last question that got a fast answer in THIS conversation: { text, intent }. A short message that starts with
// "ו" and names a subject (or says "שם / בו" = the same subject) becomes the full question of the same topic. Anything
// else → null (the message is handled as it is). Pure: the app keeps prev per conversation.
const FU_TOPIC = { grades: n => `מה הציון שלי ב${n}`, average: n => `מה הממוצע שלי ב${n}`, assignments: n => `מה צריך להגיש ב${n}`,
  attendance: n => `כמה חיסורים יש לי ב${n}`, teachers: n => `מי המורה ל${n}`, exams: n => `מתי המבחן ב${n}` };
const FU_METRIC = [[/(ממוצע)/, 'average'], [/(ציון|ציונים|קיבלתי)/, 'grades'], [/(מטלה|מטלות|להגיש|הגשות|שיעורי בית)/, 'assignments'], [/(חיסור|חיסורים|היעדרו|איחור|איחורים)/, 'attendance'], [/(מורה|מלמד|מלמדת)/, 'teachers'], [/(מבחן|מבחנים|בוחן)/, 'exams']];
export function followUp(prev, raw) {
  if (!prev || !prev.intent || !prev.text) return null;
  const t = String(raw || '').replace(/[?!.,]/g, ' ').replace(/\s+/g, ' ').trim();
  if (!/^ו/.test(t) || t.split(' ').length > 6) return null;
  const rest = t.slice(1);
  const id = findSubjectId(norm(' ' + rest + ' ')), before = findSubjectId(norm(' ' + prev.text + ' '));
  const metric = (FU_METRIC.find(([r]) => r.test(rest)) || [])[1];
  const same = /(^| )(שם|בו|בה|בזה|באותו מקצוע)( |$)/.test(rest);
  const topic = metric || prev.intent, subj = id || (same ? before : null);
  if (!subj || !FU_TOPIC[topic]) return null;
  if (!metric && !FU_TOPIC[prev.intent]) return null;
  return FU_TOPIC[topic](subjectName(subj));
}
// every key a shared / learned / "common" word could match in this question: the stems and skeletons of its words, exactly
// as routeQuestion sees them. The server keeps these keys for all eval questions (aluma/server/eval-keys.js, made by
// tools/eval-keys.mjs) – a trainer word that none of them has cannot change any eval answer (worker.js autoReview).
export function matchKeys(ctx, raw) {
  const c0 = applyPhrases(correct(applyPhrases(basic(raw)), knownNames(ctx), new Set()));
  const out = new Set(); for (const w of c0.split(' ')) { for (const x of stems(w)) out.add(x); for (const k of skels(w)) out.add('~' + k); }
  return [...out];
}
