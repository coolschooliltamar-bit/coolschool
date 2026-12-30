// Understanding a WhatsApp update – on the device, with simple Hebrew rules (no AI: WhatsApp messages never leave
// the phone). "המורה ללשון חולה היא לא תגיע היום" → { kind: 'cancel', subject: 'לשון', day: today, lesson 3 from the
// timetable, summary: "שיעור לשון היום (שיעור 3, 10:15) התבטל – המורה חולה" }.
// The SAME rules live in Java (integrations/mashov/apps/android/native/WaUnderstand.java) for alerts while the app is
// closed; both are checked against integrations/mashov/test/wa-understand.vectors.json.
// lessons: [{ subject, day: 'YYYY-MM-DD', lesson, start: 'HH:MM', room, teacher }] – the next days' timetable.

export const SUBJECTS = [
  ['לשון', 'לשון|הבעה'], ['מתמטיקה', 'מתמטיקה|מתימטיקה|מתמ\'|מתמ|חשבון|גיאומטריה|גאומטריה|אלגברה'], ['אנגלית', 'אנגלית|אנג\''], ['היסטוריה', 'היסטוריה|היסט\''],
  ['תנ"ך', 'תנ"ך|תנך|תורה'], ['ספרות', 'ספרות'], ['מדעים', 'מדעים|מדע'], ['פיזיקה', 'פיזיקה'], ['כימיה', 'כימיה'],
  ['ביולוגיה', 'ביולוגיה|ביו\''], ['גאוגרפיה', 'גאוגרפיה|גיאוגרפיה|גאוגרפיה|גאו\''], ['אזרחות', 'אזרחות'], ['ערבית', 'ערבית'],
  ['צרפתית', 'צרפתית'], ['חינוך גופני', 'חינוך גופני|חנ"ג|חנג|ספורט|התעמלות'], ['חינוך', 'שעת חינוך|חינוך'],
  ['מחשבים', 'מחשבים|מדעי המחשב|תקשוב'], ['אמנות', 'אמנות'], ['מוזיקה', 'מוזיקה|מוסיקה'], ['תרבות', 'תרבות'],
];
const DAYS = ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת'];
const DAY_LETTERS = ['א', 'ב', 'ג', 'ד', 'ה', 'ו'];
const ORD = { 'ראשון': 1, 'ראשונה': 1, 'שני': 2, 'שנייה': 2, 'שניה': 2, 'שלישי': 3, 'שלישית': 3, 'רביעי': 4, 'רביעית': 4, 'חמישי': 5, 'חמישית': 5,
  'שישי': 6, 'שישית': 6, 'שביעי': 7, 'שביעית': 7, 'שמיני': 8, 'שמינית': 8, 'תשיעי': 9, 'תשיעית': 9, 'עשירי': 10, 'עשירית': 10 };

const R = {
  normal: /(כרגיל|כן מתקיים|כן יתקיים|כן תתקיים|לא מבוטל|לא בוטל|לא מבוטלת|לא בוטלה)/,
  sub: /(מילוי מקום|מ"מ|ממלא מקום|ממלאת מקום|מחליף|מחליפה|מורה מחליפ|במקומ(?:ה|ו) (?:תגיע|יגיע|תלמד|ילמד|יהיה|תהיה|תיכנס|ייכנס))/,
  cancel: /(מבוטל|מבוטלת|בוטל|בוטלה|ביטול|לא יתקיים|לא תתקיים|לא מתקיים|לא מתקיימת|לא יהיה שיעור|אין (?:היום |מחר )?שיעור(?!י\s|י$| בית)|לא יהיו שיעורים|לא יתקיימו שיעורים|השיעורים מבוטלים|חולה|לא יגיע|לא תגיע|לא מגיע|לא מגיעה|לא יבוא|לא תבוא|נעדר|נעדרת|לא נמצא|לא נמצאת|לא אגיע|לא אספיק להגיע|לא אוכל להגיע|לא אהיה)/,
  explicit: /(מבוטל|מבוטלת|בוטל|בוטלה|ביטול|לא יתקיים|לא תתקיים|לא מתקיים|לא מתקיימת|לא יהיה שיעור|אין (?:היום |מחר )?שיעור(?!י\s|י$| בית)|לא יהיו שיעורים|לא יתקיימו שיעורים|השיעורים מבוטלים)/,
  absent: /(חולה|לא יגיע|לא תגיע|לא מגיע|לא מגיעה|לא יבוא|לא תבוא|נעדר|נעדרת|לא נמצא|לא נמצאת|לא אגיע|לא אספיק להגיע|לא אוכל להגיע|לא אהיה)/,
  self: /(תעבדו|תעשו|לעשות|עבודה|לסיים|תלמדו|לעבוד|להיכנס לספרייה|תתחילו|המטלה|בקלאסרום|בקלסרום)/,
  pastAbsent: /(?:מי )?ש(?:היה|הייתה|היתה|היו) (?:חולה|חולים|חסר|חסרה|חסרים)/g,   // "מי שהיה חולה אתמול" is not about today's teacher
  early: /(יציאה מוקדמת|משתחררים|משחררים|מסיימים מוקדם|הולכים הביתה|יוצאים (?:היום |מחר )?מוקדם|יסתיים|תסתיים|מסתיים|מסתיימת|יסתיימו|מסתיימים|נגמרים|ייגמרו|לומדים רק עד|לומדים עד|יוצאים ב-?\d(?![^ ]* ?ל(?:טיול|סיור)))/,
  time: /(נדחה|נדחית|נדחתה|נדחו|הוקדם|הוקדמה|יוזז|הוזז|הוזזה|עובר לשעה|עוברת לשעה|יתחיל ב|תתחיל ב|מתחיל ב|מתחילה ב|במקום שיעור|באיחור|מאחר|מאחרת|זז|זזה|עובר ליום|עוברת ליום|נשארים עד|(?:יתחיל|תתחיל|מתחיל|מתחילה|מתחילים|יתחילו)(?: היום| מחר)? (?:ב|בשעה))/,
  move: /(עובר|עוברים|עוברת|עבר|עברה|עברו|יתקיים|תתקיים|מתקיים|מתקיימת|נמצאים|נהיה|יהיה|תהיה|לא ב|נפגשים|ניפגש|נפגש|שיהיו|יהיו|המחזור|השכבה|מתחילים|לומדים|נלמד)/,
  room2: /(?:עובר|עוברת|עוברים|עבר|עברה|עברו|לומדים|נלמד) (?:ל|ב)((?:כיתה|חדר) [^\s.,!?]+(?: [^\s.,!?]+){0,2})/,
  room: /(?:^|[\s(])(?:ב|ל|ה)?(חדר|כיתה|כתה)\s+(\d{1,4}[א-ת]?|[א-ת]{1,2}['"]?\d{1,2}|[א-ת]['"])(?=\s|$|[.,!?)])/,
  place: /(?:^|\s)(?:(?:ב|ל)(מעבדה|אולם|ספרייה|ספריה|מגרש|חצר|מקלט|אודיטוריום|בית המדרש|בית מדרש|מרכז היזמות|מרכז יזמות|זום|חדר מחשבים|חדר אומנות|חדר מוזיקה|חדר מוסיקה)|ב(ישיבה|חוץ))(?=\s|$|[.,!])/,
  test: /(מבחן|בוחן)/,
  off: /(אין לימודים|לא לומדים|יום חופשי)/,
  remote: /((?:ה|ל|ב)?למידה מרחוק|(?:ה)?לימודים מרחוק|(?:הלימודים|כל השיעורים|כל הלימודים|כל היום|בית הספר)[^.!?\n]{0,30}(?:מרחוק|בזום|בטימס|במיט|מקוונ|אונליין))/,   // the whole day online: "בגלל המצב הלימודים מחר מרחוק"
  none: /(?:^|\s)אין\s/,
  event: /(אסיפת הורים|יום הורים|ערב הורים|מפגש הורים|מפגשי הורים|לפגוש אתכם|להיפגש איתי|להפגש איתי|להיפגש עמי|שיחה טלפונית|שיחות טלפוניות|שיחת טלפון|טיול|סיור|לענות להודעות|לענות לטלפונים|לא זמינה|לא זמין|מסיבה|למסיבה)/,
  lessonWord: /(שיעור(?!י בית| בית)|מבחן|בוחן|לימודים)/,
};
const ANY_SUBJECT = new RegExp(`(${SUBJECTS.map(s => s[1].replace(/"/g, '"?')).join('|')})`);
const pad = n => String(n).padStart(2, '0');
export const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const clean = s => String(s || '').normalize('NFC').replace(/[‎‏‪-‮]/g, '').replace(/[״“”]/g, '"').replace(/[׳’‘`]/g, "'").replace(/\s+/g, ' ').trim();
const plain = s => clean(s).replace(/["']/g, '');
const nextSchool = now => { let d = 1; while ([5, 6].includes(new Date(now.getTime() + d * 864e5).getDay())) d++; return d; };

const DATE = /(?:^|\s)(?:ב|ל|בתאריך\s*|תאריך\s*)-?(\d{1,2})[./](\d{1,2})(?:[./](?:\d{2}|\d{4}))?(?![\d:.])/;
// the day the message talks about, and the text with the day words taken out (so "יום שני" is not "שיעור שני")
function findDay(t, now) {
  if (/מחרתיים/.test(t)) return { off: 2, rest: t.replace(/מחרתיים/g, ' ') };
  if (/(^|\s|ל|ו)מחר/.test(t)) return { off: 1, rest: t.replace(/מחר/g, ' ') };
  const dm = t.match(DATE);   // "ב-20.12", "22/12": a date – this year, or next year if it already passed
  if (dm && +dm[1] >= 1 && +dm[1] <= 31 && +dm[2] >= 1 && +dm[2] <= 12) {
    const base = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    let d = new Date(now.getFullYear(), +dm[2] - 1, +dm[1]); if ((d - base) / 864e5 < -60) d = new Date(now.getFullYear() + 1, +dm[2] - 1, +dm[1]);
    const off = Math.round((d - base) / 864e5); if (off >= 0 && off <= 60) return { off, rest: t.replace(dm[0], ' ') };
  }
  const m = t.match(/(?:ב|ל)?יום\s+(ראשון|שני|שלישי|רביעי|חמישי|שישי|[אבגדהו]['"]?)(?=\s|$|[.,!?])/);
  if (m) {
    let wd = DAYS.indexOf(m[1]); if (wd < 0) wd = DAY_LETTERS.indexOf(m[1][0]);
    const off = (wd - now.getDay() + 7) % 7;
    return { off, rest: t.replace(m[0], ' ') };
  }
  if (/(היום|עכשיו|כעת|הבוקר)/.test(t)) return { off: 0, rest: t };
  return { off: (now.getHours() >= 15 || [5, 6].includes(now.getDay())) ? nextSchool(now) : 0, rest: t, guessed: true };   // evening or weekend: the next school day
}
function findLesson(t) {
  let m = t.match(/שיעור(?:ים)?\s*(?:מס'?\s*)?(\d{1,2})(?!\d|:)/) || t.match(/(?:^|\s)(?:השעה|שעה)\s+(\d{1,2})(?![\d:])/);
  if (m) { const n = Number(m[1]); return n >= 0 && n <= 12 ? n : null; }
  m = t.match(/(?:שיעור|השיעור|שעה|השעה)\s+(?:ה)?(ראשונה|ראשון|שנייה|שניה|שני|שלישית|שלישי|רביעית|רביעי|חמישית|חמישי|שישית|שישי|שביעית|שביעי|שמינית|שמיני|תשיעית|תשיעי|עשירית|עשירי)(?=\s|$|[.,!?])/);
  return m ? ORD[m[1]] : null;
}
const lastName = n => { const w = plain(n).split(' ').filter(x => x.length >= 2); return w.length ? w[w.length - 1] : ''; };
// surnames that are also everyday words (a greeting at the start of a message) count only with the full name
const COMMON = ['שלום', 'ברוך', 'חיים', 'שמש', 'זהב', 'שושן', 'דוד', 'טובה', 'יפה', 'אמת'];
// a teacher's signature at the end of a message ("…תמנע, המורה לאנגלית.") → the subject she teaches – so her later
// "השיעור בוטל" (no subject written, a group named "9th grade Group A") is about her lesson
const SIGN = /(?:^|[\s,–-])המורה (?:ל|של\s*)([^\s,.!?]+(?: [^\s,.!?]+)?)[\s.!]*$/;
export function signatureSubject(t) { const m = clean(t).match(SIGN); return m ? wordSubject(`המורה ל${m[1]}`) : null; }
export function wordSubject(t) {
  t = clean(t);
  for (const [name, alt] of SUBJECTS) if (new RegExp(`(?:^|[\\s(])(?:ה|ל|ב|ו|של |המורה ל|המורה של )?(?:${alt.replace(/"/g, '"?')})(?=\\s|$|[.,!?):;])`).test(t)) return name;
  return null;
}
function findSubject(t, lessons) {
  const p = plain(t);
  for (const l of lessons) {                                     // a teacher named in the message → their subject
    for (const name of String(l.teacher || '').split(',')) { const ln = lastName(name); if (COMMON.includes(ln) && !p.includes(plain(name))) continue; if (ln.length >= 3 && new RegExp(`(^|\\s|ה|ל|ש)${ln}(\\s|$|[.,!?])`).test(p)) return { name: l.subject, from: 'teacher' }; }
  }
  const w = wordSubject(t); if (w) return { name: w, from: 'word' };   // "המורה לפיזיקה חולה… במקומה המורה רונית": the subject written beats a first name
  for (const l of lessons) {                                     // "המורה דנה…", "דנה חולה היום": the first name, only about the teacher
    const fn = plain(String(l.teacher || '').split(',')[0]).split(' ')[0];
    if (fn.length >= 3 && !COMMON.includes(fn) && new RegExp(`(?:המורה ${fn}(?:\\s|$|[.,!?])|(?:^|\\s)${fn} (?:חולה|לא מגיע|לא תגיע|לא יגיע|נעדר|בהשתלמות|במילואים))`).test(p)) return { name: l.subject, from: 'teacher' };
  }
  for (const l of lessons) {                                     // a timetable subject written as is
    const w = plain(l.subject).split(' ')[0]; if (w && w.length >= 3 && new RegExp(`(^|\\s|ה|ל|ב)${w}(\\s|$|[.,!?])`).test(p)) return { name: l.subject, from: 'timetable' };
  }
  return null;
}
export const sameSubject = (a, b) => { const x = plain(a), y = plain(b); return !!x && !!y && (x.includes(y) || y.includes(x) || x.split(' ')[0] === y.split(' ')[0]); };
const whenWord = (off, now) => off === 0 ? 'היום' : off === 1 ? 'מחר' : `ביום ${DAYS[new Date(now.getTime() + off * 864e5).getDay()]}`;
const short = s => { const c = clean(s); return c.length > 90 ? c.slice(0, 88) + '…' : c; };

const MOVED_TO = /(נדח|זז|עובר|עוברת|הוזז|יוזז)[^.,!?]*\s(?:ליום|למחר)/;
const LIST = /(?:^|\s)(\d{1,2})[.)]\s/g;
export function understand(text, { lessons = [], now = new Date(), group = '', item = false } = {}) {
  const t = clean(text); if (!t || t.length > 600) return null;
  if (!item) {   // "עדכונים להיום: 1. מתמטיקה בוטל 2. אנגלית בחדר 15" – each item on its own, one alert with all of them
    const m = [...t.matchAll(LIST)];
    if (m.length >= 2 && m.every((x, i) => Number(x[1]) === i + 1)) {
      const dw = (t.slice(0, m[0].index).match(/(היום|מחר)/) || [])[1] || '';
      const rs = m.map((x, i) => t.slice(x.index + x[0].length, i + 1 < m.length ? m[i + 1].index : t.length).trim())
        .map(p => understand(dw && !/(היום|מחר|יום\s)/.test(p) ? `${p} ${dw}` : p, { lessons, now, group, item: true })).filter(Boolean);
      if (rs.length >= 2) return { ...rs[0], summary: rs.map(r => r.summary).join(' · ') };
      if (rs.length === 1) return rs[0];
    }
  }
  if (/(?:\?\s*$|(?:מישהו|מי יודע|האם|מה עם)[^?]*\?)/.test(t)) return null;                                                     // a question ("מישהו יודע אם מחר מבוטל?") is not an announcement
  const tk = t.replace(R.pastAbsent, ' ').replace(/(?:מי ש|(?:הבן|הבת|הילד|הילדה|האח|האחות) שלי )(?:חולה|חולים|לא מגיע|לא מגיעה|לא יגיע|לא תגיע)/g, ' ');   // "מי שחולה…", "הבן שלי חולה": not the teacher
  let kind = R.normal.test(t) ? 'normal' : R.remote.test(t) && !ANY_SUBJECT.test(t) ? 'remote' : R.sub.test(t) ? 'sub' : R.off.test(t) ? 'off' : R.cancel.test(tk) ? 'cancel' : R.early.test(t) ? 'early' : R.time.test(t) ? 'time' : null;
  if (!kind && R.none.test(t) && ANY_SUBJECT.test(t)) kind = 'cancel';                 // "אין חינוך גופני מחר"
  if ((kind === 'cancel' || kind === 'sub' || kind === 'time') && R.event.test(t) && !R.lessonWord.test(t)) return null;   // "I'm ill, I can't meet you tomorrow" at the parents' evening is not about a lesson
  if (kind === 'time' && /(הסעה|ההסעה|אוטובוס|האוטובוס|רכבת|אאחר|נדחה לי(?!ום)|נדחתה לי(?!ום))/.test(t) && !/(שיעור|המורה|מבחן|בוחן)/.test(t)) return null;   // a late bus / a student who'll be late
  if (kind === 'cancel' && R.absent.test(tk) && R.self.test(t)) kind = 'self';            // the teacher is away but gave work: the lesson is on, without the teacher
  let rm = t.match(R.room); if (rm && !/^[\s(]?[בלה]/.test(rm[0]) && /^[א-ת]{1,2}['"]?\d{1,2}$/.test(rm[2])) rm = null;   // "כיתה ט2 נפגשים…" names the class, not a room
  const pl = t.match(R.place), r2 = t.match(R.room2);
  const room = rm ? `${rm[1] === 'חדר' ? 'חדר' : 'כיתה'} ${rm[2]}` : pl ? (pl[1] || pl[2]).replace('ספריה', 'ספרייה') : r2 ? r2[1] : null;
  if ((!kind || kind === 'time') && room && (R.move.test(t) || /שיעור/.test(t) || ANY_SUBJECT.test(t) || /(?:^|\s)ש\.? ?\d/.test(t))) kind = 'room';
  if (kind === 'cancel' && room && !R.explicit.test(tk) && R.absent.test(tk)) kind = 'room';   // "the teacher isn't coming, you're in the library": the lesson moves
  if (!kind) return null;
  let { off, rest, guessed } = findDay(t, now);
  const week = /שבוע הבא/.test(t) && !/(מחר|יום\s)/.test(t); if (week) off = (7 - now.getDay()) % 7 || 7;   // "שבוע הבא אני בחופש"
  const day = ymd(new Date(now.getTime() + off * 864e5));
  const dayLessons = lessons.filter(l => l.day === day).sort((a, b) => (a.lesson ?? 99) - (b.lesson ?? 99));
  let lessonNo = findLesson(rest);
  let s = findSubject(rest, lessons);
  const gs = !s && group ? wordSubject(group) : null; if (gs) s = { name: gs, from: 'group' };   // the group's name says the subject
  const tm = (rest.match(/שיעור(?:ים)? של\s*(\d{1,2}:\d{2})/) || [])[1] || null;               // the lesson named by its time
  let subject = s ? s.name : null;
  let match = subject ? dayLessons.filter(l => sameSubject(l.subject, subject)) : [];
  if (!subject && tm) { const l = dayLessons.find(x => x.start === tm.padStart(5, '0')); if (l) { subject = l.subject; match = [l]; } }
  if (!subject && lessonNo != null) { const l = dayLessons.find(x => Number(x.lesson) === lessonNo); if (l) { subject = l.subject; match = [l]; } }
  if (lessonNo != null && match.length > 1) match = match.filter(l => Number(l.lesson) === lessonNo);
  if (match.length && s && s.from !== 'word') subject = match[0].subject;
  if (match.length && s && s.from === 'word' && plain(match[0].subject).length <= 20) subject = match[0].subject;
  const relevant = !lessons.length ? null : kind === 'early' || kind === 'off' || kind === 'remote' ? lessons.some(l => l.day === day) || null : match.length > 0 ? true : subject ? false : null;
  const test = R.test.test(t);
  const what = subject ? `${test ? 'המבחן ב' : 'שיעור '}${subject}` : lessonNo != null ? `שיעור ${lessonNo}` : tm ? `השיעור של ${tm}` : test ? 'המבחן' : null;
  const hm = (t.match(/(\d{1,2}:\d{2})/) || [])[1] || ((t.match(/בשעה (\d{1,2})(?![\d:])/) || [])[1] ? `${t.match(/בשעה (\d{1,2})(?![\d:])/)[1]}:00` : null);
  if (kind === 'normal' && !what) return null;
  if (kind === 'cancel' && !what && !R.absent.test(tk) && !/(שיעור|לימודים|היום|מחר|יום\s)/.test(t)) return null;   // a bare "מבוטל! 😂" says nothing                                          // "הסעה כרגיל": nothing changed, nothing to say
  const when = week ? 'בשבוע הבא' : whenWord(off, now);
  const at = match.length ? ` (שיעור ${match.map(l => l.lesson).filter(x => x != null).join(' ו-') || '?'}${match[0].start ? `, ${match[0].start}` : ''})` : '';
  const reason = /חולה/.test(t) ? 'המורה חולה' : /לא (תגיע|תבוא|מגיעה|נמצאת)/.test(t) ? 'המורה לא מגיעה' : /לא (יגיע|יבוא|מגיע|נמצא)/.test(t) ? 'המורה לא מגיע' : /(נעדר|נעדרת)/.test(t) ? 'המורה נעדר/ת' : /לא (אגיע|אספיק להגיע|אוכל להגיע)/.test(t) ? 'המורה לא מגיע/ה' : '';
  let summary;
  if (kind === 'off') summary = `${when} אין לימודים`;
  else if (kind === 'remote') { const pm = t.match(/(זום|טימס|מיט|Zoom|Teams|Meet)/i); summary = `${when} הלימודים מרחוק${pm ? ` (ב${{ zoom: 'זום', teams: 'טימס', meet: 'מיט' }[pm[1].toLowerCase()] || pm[1]})` : ''}`; }
  else if (kind === 'early') summary = `${when} יציאה מוקדמת${hm ? ` – ב-${hm}` : lessonNo != null ? ` – אחרי שיעור ${lessonNo}` : ''}`;
  else if (kind === 'self') summary = `${what || 'השיעור'} ${when}${at} בלי המורה – עבודה עצמית`;
  else if (kind === 'room' && !what) summary = `שינוי מקום ${when}: ${room}${hm ? `, ${hm}` : ''}`;
  else if (!what && kind === 'time' && hm && /לימודים/.test(t) && /(מתחיל|יתחיל)/.test(t)) summary = `${when} הלימודים מתחילים ב-${hm}`;
  else if (!what && kind === 'sub') summary = `${when} יש מילוי מקום${reason ? ` (${reason})` : ''}`;
  else if (!what) summary = `עדכון ${when}: ${short(t)}`;
  else if (kind === 'cancel' && !R.explicit.test(tk) && !R.none.test(t)) summary = `${what} ${when}${at} – ${reason || 'המורה לא מגיע/ה'}, כנראה אין שיעור`;   // only "the teacher is ill": not proven cancelled
  else if (kind === 'cancel') summary = `${what} ${when}${at} התבטל${reason ? ` – ${reason}` : ''}`;
  else if (kind === 'sub') summary = `${what} ${when}${at} מתקיים עם מילוי מקום${reason ? ` (${reason})` : ''}`;
  else if (kind === 'room') summary = `${what} ${when}${at} עובר ל${room}`;
  else if (kind === 'normal') summary = `${what} ${when}${at} מתקיים כרגיל`;
  else if (MOVED_TO.test(t)) summary = `${what} עובר ${off === 0 ? 'להיום' : off === 1 ? 'למחר' : `ליום ${DAYS[new Date(now.getTime() + off * 864e5).getDay()]}`}`;   // "נדחה ליום ראשון": the day written is the NEW day
  else if (hm) summary = `${what} ${when}${at} – שינוי בשעה: ${hm}`;
  else summary = `${what} ${when}${at} – שינוי בזמן`;
  return { kind, subject, day, dayOffset: off, dayGuessed: !!guessed, lesson: match[0] ? match[0].lesson : lessonNo, start: match[0] ? match[0].start || null : null, room, reason, test, relevant, summary };
}

// ---------- homework written in a group: "לשיעור הבא לפתור עמ' 154 תרגילים 3–7" ----------
// A score from key words: strong ones (שיעורי בית, להגיש, עמודים, תרגילים…) count 2, weak ones (לעשות, למחר, a page-like
// number…) count 1; 3 and up is homework. Also picks out the pages / exercises, the subject and when it is due.
const HW_STRONG = /(שיעורי בית|שיעורי-בית|ש"ב|ש\.ב\.?|שיעורים ל|להכין|להגיש|הגשה|להביא|שיביא|תביאו|יביאו|מביאים|תעשו|תעבדו|לסיים|תסיימו|תכינו|תקראו|תעברו על|להעתיק|שישלח|תשלחו לי|הגיש|שיעור בית|צילום של הפתרונות|לשלוח לי צילום|לקרוא|לסכם|לפתור|לענות על|לשנן|לחזור על|ללמוד ל(?:מבחן|בוחן)|חוברת|דף עבודה|דפי עבודה|דף העבודה|דפי העבודה|[Hh]omework|HW|[Ww]orkbook|[Ee]xercises?|[Ee]x\.|[Pp]ages?|משימה|מטלה|תרגיל|תרגילים|עמוד|עמודים|עמ'|שאלה|שאלות|סעיף|סעיפים|פרק|פרקים|בספר|[בל]מחברת|חיבור|עבודה ב|מצגת|העבודות|לעבודות|את העבודה|לשלוח לי|תשלחו|הסיכום|סיכום)/g;
const HW_WEAK = /(לעשות|למחר|מחר|הערב|שבועיים|לשיעור הבא|עד יום|עד ה-?\d|ליום|לשבוע הבא|בבית|להשלים|השלמה|לתרגל|תרגול|אוצר מילים|מילים|קלאסרום|קלסרום)/g;
const PAGES = /(?:עמ(?:וד|ודים|')?|[Pp]ages?|[Pp]\.)\s*(\d{1,4}(?:\s*[-–]\s*\d{1,4})?(?:\s*(?:,|ו-?)\s*\d{1,4}(?:\s*[-–]\s*\d{1,4})?)*)/;
const EXERCISES = /(תרגיל(?:ים)?|שאל(?:ה|ות)|סעיפ(?:ים)?|סעיף|מטל(?:ה|ות)|משימ(?:ה|ות))\s*(?:מס'?\s*)?(\d{1,3}(?:\s*[-–]\s*\d{1,3})?(?:\s*(?:,|ו-?)\s*\d{1,3}(?:\s*[-–]\s*\d{1,3})?)*)/;
const HW_QUESTION = /(מישהו|מי יכול|באיזה|האם)[^?]*\?/;   // "באיזה עמוד עצרנו?" asks, it does not give homework
export function homework(text, { lessons = [], group = '' } = {}) {
  const t = clean(text); if (!t || t.length > 1500 || HW_QUESTION.test(t)) return null;
  const strong = (t.match(HW_STRONG) || []).length, weak = (t.match(HW_WEAK) || []).length;
  // a number that looks like a page / exercise: 2–4 digits, not a time (10:30), a date (16.12) or a phone number
  const nums = (t.replace(/\d{1,2}[:.]\d{2}/g, ' ').replace(/\d{1,2}[./]\d{1,2}(?:[./]\d{2,4})?/g, ' ').match(/(?:^|[^\d])(\d{2,4})(?!\d)/g) || []).length;
  const score = strong * 2 + weak + (nums ? 1 : 0);
  if (score < 3) return null;
  const all = re => [...t.matchAll(new RegExp(re.source, 'g'))];
  const numList = s => s.replace(/\s+/g, '').replace(/–/g, '-').replace(/(?:,|ו-?)(?=\d)/g, ', ');   // "60,61 ו-62" → "60, 61, 62"
  const p = all(PAGES).map(m => numList(m[1])), e = all(EXERCISES).map(m => `${m[1]} ${numList(m[2])}`);
  const s = findSubject(t, lessons) || (group && wordSubject(group) ? { name: wordSubject(group) } : null);
  let due = null;
  if (/למחר|עד מחר/.test(t)) due = 'מחר';
  else { const m = t.match(/(?:עד\s+|ל|ב)יום\s+(ראשון|שני|שלישי|רביעי|חמישי|שישי|[אבגדהו]['"׳״]?)(?=\s|$|[.,!?])/); if (m) due = `יום ${DAYS.includes(m[1]) ? m[1] : DAYS[DAY_LETTERS.indexOf(m[1][0])]}`; }
  if (!due && /(?:^|\s|ו)מחר(?!תיים)/.test(t)) due = 'מחר';
  if (!due && /(הערב|בערב)/.test(t)) due = 'הערב';
  if (!due && /לשבוע הבא/.test(t)) due = 'שבוע הבא';
  if (!due && /לשיעור הבא/.test(t)) due = 'השיעור הבא';
  if (!due && /שבועיים/.test(t)) due = 'בעוד שבועיים';
  if (!due) { const m = t.match(/עד (?:ה)?שעה (\d{1,2}:\d{2})/); if (m) due = `היום עד ${m[1]}`; }
  return { subject: s ? s.name : null, due, pages: p.length ? p.join(', ') : null, exercises: e.length ? e.join(', ') : null, score };
}
