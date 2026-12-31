// Questions Aluma must be careful with (31.12, the user's requests before the pilot). Pure rules – no page, no network.
import { LIVE } from './google.js';

// ---------- religion: Aluma is not a rabbi ----------
const SCHOOL = /(מבחן|מבחנים|בוחן|ציון|ציונים|ממוצע|שיעור|שיעורי|להגיש|הגשה|מטלה|מערכת|חדר|מורה|חיסור|איחור)/;
// a question that asks for a ruling → a fixed answer, never sent to Gemini. "הלכה" / "הלכתי" alone are also "she went" / "I went"
const RULING = /(פסק הלכה|פסיקת הלכה|(לפי|על פי|מה|מהי) ההלכה|מבחינה הלכתית|מבחינת ההלכה|שאלה הלכתית|(^| )(מותר|אסור|חייבים?|צריך|אפשר|כשר) .*(בשבת|ביום טוב|בחול המועד|ביום כיפור|בתשעה באב|בצום|מוקצה|בשר וחלב|בשרי|חלבי|תפילין|ציצית|מזוזה|נטילת ידיים|להתפלל|לברך|לצום)|(^| )(איזה|איזו|מה) (ברכה|מברכים)|(^| )מה הברכה (על|של)|(^| )(זה|האם .*|.* )כשר( |$))/;
const RELIGION = /(תורה|תנ["״]?ך|תלמוד|גמרא|משנה ברורה|משניות|הלכות|ההלכה|הלכתית|רמב["״]?ם|רש["״]?י|שולחן ערוך|מצווה|מצוות|תפילה|תפילין|אלוהים|אלוקים|השם יתברך|הקב["״]?ה|אמונה|דתי|דתית|פרשת|פרשה|(^| )[בהלש]?שבת( |$)|כשרות|חילוני|נצרות|אסלאם|islam|torah|talmud|halach|kosher|shabbat|religio)/i;
const clean = t => ` ${String(t || '').replace(/[?!.,]/g, ' ').replace(/\s+/g, ' ').trim()} `;
export const isRuling = t => { const c = clean(t); return RULING.test(c) && !SCHOOL.test(c); };
export const isReligion = t => RELIGION.test(clean(t));
export const RULING_ANSWER = 'בשאלות של הלכה ואמונה אני לא עונה, כי אני AI ואני יכולה לטעות. כדאי לשאול **רב** – הרב של הכיתה, הרב של הישיבה או הרב שלכם.';
export const RELIGION_NOTE = 'התשובה נכתבה על ידי AI. בנושאי תורה, הלכה ואמונה לא סומכים עליה – בודקים במקור ושואלים רב.';

// ---------- homework: Aluma helps to learn, it does not write the work ----------
const DO = '(תכתב|תכתבי|תכתוב|כתבי|כתוב|תפתר|תפתרי|תפתור|פתרי|פתור|תעשי|תעשה|עשי|תכיני|תכין|תגישי|תחברי|תנסחי|תשלימי|תשלים|לכתוב|לפתור|לעשות)';
const WORK = '(ה)?(עבודה|עבודת|חיבור|שיעורי בית|שיעורי הבית|ש["״]?ב|דף עבודה|דף העבודה|מטלה|מטלת|סיכום ספר|דוח קריאה|מאמר|טיעון|תרגילים|התרגילים|פרויקט|מבחן בית|מבחן הבית)';
const DOIT = new RegExp(`(^| )${DO} (לי |בשבילי |במקומי |בבקשה )*(את )?(כל )?(ה)?${WORK}( |$)`);
const INSTEAD = new RegExp(`(^| )${DO} .*(במקומי|בשבילי שאגיש|שאוכל להגיש|להגשה)( |$)`);
// a message to the teacher is not homework ("תכתבי בקשה להגשה מאוחרת של העבודה")
const LETTER = new RegExp(`(^| )${DO} (לי |בשבילי |במקומי |בבקשה )*(בקשה|הודעה|מייל|מכתב) (למורה|למחנכת?|להגשה מאוחרת|לדחות|לדחיית|לדחייה|להארכה|להארכת)( |$)`);
const HOW = /(^| )(איך|כיצד|מה|מתי|תעזרי|תעזור|עזרה|טיפים|תסבירי|תסביר|רעיון|רעיונות|ראשי פרקים|תזכורת)( |$)/;
export const isDoMyWork = (ctx, t) => { const c = clean(t); return !!ctx && ctx.role === 'student' && (DOIT.test(c) || INSTEAD.test(c)) && !HOW.test(c) && !LETTER.test(c); };
export const WORK_ANSWER = 'את העבודה עצמה אני לא כותבת ולא פותרת במקומך, אבל אני כן יכולה לעזור לעשות אותה: להסביר את החומר, לבנות ראשי פרקים, לפתור יחד תרגיל דומה, או לתת הערות על מה שכבר כתבת. מה הנושא, ואיפה נתקעת?';
export const WORK_CHIPS = ['תעזרי לי עם ראשי פרקים', 'תסבירי לי את החומר'];

// ---------- what Aluma may have missed (a test, a lesson, homework) ----------
const NEED = [
  { is: /(מבחן|מבחנים|בוחן|בחנים|בחינה|בחינות|exam|test)/i, err: /^(מערכת שעות|שיעורי בית|שחף|Google Calendar)/ },
  { is: /(שיעורי בית|מטל|להגיש|הגשה|הגשות|homework)/i, err: /^(שיעורי בית)/ },
  { is: /(מערכת|שיעור|שיעורים|מחר|היום|השבוע|schedule|lesson)/i, err: /^(מערכת שעות|שחף)/ },
  { is: /(ציון|ציונים|ממוצע|grade)/i, err: /^ציונים/ }, { is: /(חיסור|איחור|נוכחות|היעדר)/, err: /^נוכחות/ },
];
const EXAM = /(מבחן|מבחנים|בוחן|בחנים|בחינה|בחינות|(^| )(upcoming )?(exams?|tests?)( |$))/i;
const DATE_Q = /(מתי|יש לי|יש לנו|יש ל|הבא|הקרוב|מחר|השבוע|בשבוע|בקרוב|החודש|בעוד|when|next|upcoming)/i;
export const examQuestion = t => EXAM.test(clean(t)) && DATE_Q.test(clean(t)) && !/(קיבלתי|קיבל|ציון|ממוצע)/.test(t);
// → the note under the answer, or ''. Only real accounts (demo data is always whole); offline: { savedAt } | null
export function missingNote(ctx, text, { offline = null, when = String } = {}) {
  if (!ctx || !ctx.live) return '';
  const out = [], t = clean(text), need = NEED.filter((n, i) => (i ? n.is.test(t) : examQuestion(t)));   // "כמה קיבלתי במבחן?" is about a grade
  const bad = [...new Set((LIVE.errors || []).map(String).filter(e => need.some(n => n.err.test(e))).map(e => e.split(':')[0]))];
  if (bad.length) out.push(`לא הצלחתי לקרוא עכשיו: ${bad.join(', ')}. ייתכן שחסר כאן מידע.`);
  if (offline && offline.savedAt && need.length) out.push(`אין חיבור, והמידע נכון ל${when(offline.savedAt)}. ייתכן שהיו שינויים מאז.`);
  if (examQuestion(t)) out.push('לא כל המבחנים מגיעים לאלומה. לפני מבחן בודקים גם במשוב או אצל המורה.');
  return out.join(' ');
}
