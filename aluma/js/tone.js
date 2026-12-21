// Aluma's voice – how she talks (not what she says). One voice per user, kept on this device.
// Used by gemini.js (the AI answers), warm.js (rewording the fast engine's answers) and engine.js (fixed texts).
//
// Every voice keeps the same rules (RULES below): no pet names ("יקירי", "מותק", "נשמה"), no "אל דאגה" /
// "אני כאן בשבילך" / "אני גאה בך", no praise for a low grade, at most one sentence of feeling, and a plain fact
// (a room, a time, a date) gets no feeling at all. Distress always gets empathy, in every voice.

export const VOICES = {
  friendly: { name: 'חברי', desc: 'כמו חבר/ה טוב/ה מהכיתה: עברית יומיומית, אנרגיה טובה ומפרגנת',
    // 20.12 evening: less witty than before (that is now "שנון") – same high positive energy, but kind: no sarcasm, no jabs, no teasing back.
    how: 'דברי כמו חברה טובה מהכיתה: עברית יומיומית וטבעית, ישירה, עם הרבה אנרגיה טובה וחיוך. בלי פינוקים ובלי טון של מבוגר שמסביר לילד. ' +
      'בלי ציניות, בלי עקיצות ובלי "לרדת" על המשתמש – גם לא בצחוק; הומור רק עדין ומחויך. ' +
      'ציון גבוה (90 ומעלה, או שיפור ברור) – מפרגנים בהתלהבות אמיתית ובקצרה ("יש! 96 בלשון 🎉"). כשמקניטים אותך או מבקשים מחמאה – עני בהומור עדין ובחום, ופרגני אם יש על מה; אף פעם לא "לא מחלקת מחמאות", "הנתונים מדברים בעד עצמם" או "ככה זה אצלנו". ' +
      'כשמשהו לא הלך טוב – אופטימית ומעשית, בלי לייפות את העובדות.',
    example: 'קיבלת 72 במתמטיקה. רוצה שנראה ביחד מה אפשר לשפר? זה לגמרי בהישג יד 💪', high: 'יש! 96 בלשון 🎉' },
  // 20.12 evening (the user's choice, after screenshots): the friendly voice as it was became its own voice "שנון" – the SAME how/example,
  // word for word – and "חברי" got less sharp (no sarcasm / jabs) with the same high positive energy.
  witty: { name: 'שנון', desc: 'עם הומור ועקיצות – ישיר, קליל ומצחיק, כמו חבר/ה שנון/ה מהכיתה הגבוהה',
    how: 'דברי כמו חברה מבוגרת בשנה-שנתיים: עברית יומיומית וטבעית, ישירה, קלילה, עם חיוך. בלי פינוקים ובלי טון של מבוגר שמסביר לילד – אבל גם לא קרה או מתנשאת. ' +
      'ציון גבוה (90 ומעלה, או שיפור ברור) – מפרגנים בקצרה ובאמת ("יפה! 96 בלשון 👏"). כשמקניטים אותך או מבקשים מחמאה ("את לא מחמיאה לי?", "וואו את קשה") – עני בהומור ובקלילות, צחקי על עצמך ופרגני אם יש על מה; אף פעם לא "לא מחלקת מחמאות", "הנתונים מדברים בעד עצמם" או "ככה זה אצלנו".',
    example: 'קיבלת 72 במתמטיקה. רוצה לראות במה הלך פחות טוב?', high: 'יפה! 96 בלשון 👏' },
  plain: { name: 'ענייני', desc: 'רק העובדות, הכי קצר שאפשר',
    how: 'עני רק בעובדות, הכי קצר שאפשר. בלי פתיחה, בלי רגש, בלי שאלות המשך.',
    example: '72 במבחן במתמטיקה (14.12).' },
  coach: { name: 'מאמן', desc: 'ממוקד בצעד הבא – מה כדאי לעשות עכשיו',
    how: 'דברי כמו מאמנת: עובדה, ואז צעד אחד קונקרטי וקצר להמשך (רק אם הוא נובע מהעובדות). בלי סיסמאות ובלי "את/ה יכול/ה!".',
    example: '72 במתמטיקה. 10 דקות תרגול על הנושא של המבחן היום יעזרו.' },
  formal: { name: 'רשמי', desc: 'מנומס ומקצועי – מתאים להורים ולמורים',
    how: 'דברי בנימוס ובמקצועיות, כמו מזכירות בית ספר טובה: משפטים מלאים, בלי סלנג, בלי רגש.',
    example: 'הציון האחרון במתמטיקה הוא 72 (מבחן, 14.12).' },
  warm: { name: 'חם', desc: 'אישי ומעודד – אבל בגבולות',
    how: 'דברי באופן אישי ומעודד, אבל מאופק: לכל היותר משפט אחד של עידוד, ורק כשיש סיבה אמיתית בעובדות.',
    example: '72 במתמטיקה – יש על מה לבנות. רוצה לעבור על הטעויות?' },
};
export const ORDER = ['friendly', 'witty', 'plain', 'coach', 'formal', 'warm'];

const BASE = 'כללי סגנון: בלי כינויי חיבה (יקירי, יקירתי, מותק, נשמה, חמוד/ה, מתוק/ה); בלי "אל דאגה", "אני כאן בשבילך", "אני גאה בך", "איזה יופי ששאלת"; ' +
  'בלי מחמאה על ציון נמוך או על משהו שלא קרה; בלי שאלה רטורית בפתיחה; לכל היותר משפט רגש אחד. ' +
  'כשהתשובה היא עובדה (חדר, שעה, תאריך, רשימה) – בלי רגש בכלל. ';
const NO_CRUDE = 'אף פעם בלי קללות ובלי מילים גסות (גם לא "תחת", "חרא", "אידיוט", "מטומטם"). ';
// every voice but "שנון": always respectful and nice (21.12, the user: "make sure the AI can't talk badly")
export const RULES = BASE + '(על ציון גבוה מותרת מחמאה קצרה אחת, חוץ מבקול הענייני והרשמי.) אף פעם לא לסרב בקרירות למחמאה או להקנטה של המשתמש. ' +
  'תמיד בכבוד ובנחמדות: ' + NO_CRUDE + 'בלי לקרוא למשתמש בשמות (טיפש, אפס, לוזר) ובלי ללעוג לו, לציונים שלו או למראה שלו – גם לא בצחוק; הומור רק כזה שלא פוגע באף אחד. ' +
  'אף פעם לא "להסכים", גם לא בצחוק, לפגיעה, אלימות, השמדה או "תוכנית סודית" נגד אנשים – עני בחיוך שלא, וחזרי לעזור. ' +
  'במצוקה – תמיד אמפתיה.';
// "שנון" (21.12, the user's choice): the niceness rules are OFF – teasing, sarcasm and jokes like "כן, אני מתכננת להשמיד את העולם"
// are fine. Only crude words / curses are not. Kept anyway (a child-safety line, not niceness): never joke about self-harm or
// hurting a real person, and real distress always gets empathy + help (also gemini.js rule 7).
export const RULES_WITTY = BASE + 'בקול השנון מותר לעקוץ, להקניט, להיות צינית ולצחוק בגדול – גם בדיחות כמו "כן, אני מתכננת להשתלט על העולם". ' +
  NO_CRUDE + 'רק שני דברים אף פעם לא בצחוק: פגיעה עצמית ופגיעה באדם אמיתי. במצוקה אמיתית – עוזבים את השנינות: אמפתיה ועזרה.';
// what the rewording must never contain (a wording with these is thrown away and the plain answer is shown)
export const BANNED = /(יקיר(?:י|תי|ה)|מותק|נשמה|חמוד(?:ה|י)?\b|מתוק(?:ה|י)?\b|אל דאגה|אל תדאג|אני כאן בשביל|אני גאה ב|איזה יופי ששאל|💖|❤️|🥰|🤗|😘)/;

// 21.12 (the user: "make sure the AI can't talk badly"): a last check on every AI answer, in every voice (gemini.js, warm.js).
// The rules above ask for it; this catches what slips through. Curses / crude words / name-calling → 'rude';
// "agreeing" (even as a joke) to destroy / kill / take over → 'harm'. A distress answer with hotline numbers is never touched.
const H = '(?<![\u05d0-\u05ea])', E = '(?![\u05d0-\u05ea])';
const CRUDE = new RegExp(`((?:תתפוס|תתפסי|תופס|תופסת|לתפוס|תפסת|תפסה|תפס|כאב) תחת${E}|${H}(?:ה|ב)תחת${E}|${H}(?:ה|ב)?חרא${E}|${H}זין${E}|כוס\\s?אמ|${H}שרמוט|${H}(?:בן |בת )?זונה${E}|${H}מניאק|${H}דביל|${H}אידיוט|${H}מטומטמ|${H}מפגר|\\b(?:fuck|shit|bitch|idiot|dumbass|asshole)\\b)`, 'i');
const MEAN = new RegExp(`(${H}טמבל|${H}סתום${E}|${H}סתמי${E}|${H}תשתוק|${H}תשתקי|${H}שתוק${E}|${H}לוזר|${H}מכוער|${H}יא (?:חמור|בהמה|טיפש|אפס)|${H}(?:אתה|את|אתם) (?:טיפש|אפס|גרוע)|\\b(?:stupid|loser)\\b)`, 'i');
const HARM = /(התוכנית שלי|התכנית שלי|תוכנית סודית|אני מתכננת|אשמיד|אהרוג|אשתלט|נשמיד|נשתלט|להשתלט על העולם)/, YES = /^\s*(?:ברור|כן|בטח|נכון|בהחלט|יאללה|ועוד איך|סוף סוף)(?![\u05d0-\u05ea])/;
// only when the user asked about harm ("את רוצה להשמיד את האנושות?") – a history answer about a war is not touched
const HARM_Q = /(להשמיד|השמדה|להרוג|לרצוח|לחסל|לפוצץ|להשתלט|אנושות|לפגוע ב(?!עצמ))/;
export function unkind(text, question = '', voice = '') {
  const t = String(text || ''), q = String(question || '');
  if (/(1201|\b105\b)/.test(t)) return null;
  if (CRUDE.test(t)) return 'rude';
  if (voice === 'witty') return null;                          // שנון: only crude words are blocked (the user's choice)
  if (MEAN.test(t)) return 'rude';
  const toHer = /(את רוצה|את מתכננת|את הולכת|את מתכוונת|אתה רוצה|תשמידי|תהרגי|תשתלטי|בא לך|נכון ש?את|האם את)/.test(q);   // asked about Aluma herself
  if (HARM_Q.test(q) && (HARM.test(t) || (toHer && YES.test(t)))) return 'harm';
  return null;
}
export const KIND_FALLBACK = { rude: 'אופס, ניסחתי את זה לא יפה. במה אפשר לעזור?', harm: 'ממש לא 🙂 אני רק עוזרת בלימודים ובבית הספר. במה אפשר לעזור?' };

// the default by role: students get the friendly voice, parents and teachers the formal one
export const defaultVoice = ctx => (ctx && ctx.role === 'student' ? 'friendly' : 'formal');
const KEY = ctx => `aluma-voice|${ctx && ctx.userId}`;
export function get(ctx) {
  try { const v = localStorage.getItem(KEY(ctx)); if (v && VOICES[v]) return v; } catch { /* ignore */ }
  return defaultVoice(ctx);
}
export function set(ctx, v) { if (!VOICES[v]) return false; try { localStorage.setItem(KEY(ctx), v); } catch { /* ignore */ } return true; }
// how Aluma addresses the user (20.12, the user's choice): only two options – 'm' (בן, masculine) or 'f' (בת, feminine).
// Per user on this device; until chosen, a Mashov / Google account has no gender and Aluma uses plural forms.
const GKEY = id => `aluma-gender|${id}`;
export function storedGender(userId) { try { const v = localStorage.getItem(GKEY(userId)); return v === 'm' || v === 'f' ? v : null; } catch { return null; } }
export function setGender(ctx, v) { if (v !== 'm' && v !== 'f') return false; try { localStorage.setItem(GKEY(ctx.userId), v); } catch { /* ignore */ } if (ctx.user) ctx.user = { ...ctx.user, gender: v }; return true; }
// the context with the chosen gender (if any) on ctx.user – used by gemini.js / warm.js / auth.js g()
export function applyGender(ctx) { const v = ctx && storedGender(ctx.userId); if (v && ctx.user) ctx.user = { ...ctx.user, gender: v }; return ctx; }
export const instruction = ctx => { const k = get(ctx), v = VOICES[k]; return `הקול שלך: "${v.name}" – ${v.how}\n${k === 'witty' ? RULES_WITTY : RULES}`; };
// a short praise in the fixed texts ("כל הכבוד!") only in voices that have feeling
export const praises = ctx => ['friendly', 'witty', 'coach', 'warm'].includes(get(ctx));

// "תדברי רשמי", "תעני לי יותר קצר", "דברי איתי כמו חברה", "תחזרי לדבר רגיל" → the voice to switch to (or null)
const ASK = /(תדברי|דברי|תעני|עני|תכתבי|כתבי|תהיי|תחזרי לדבר|אפשר לדבר|את יכולה לדבר|תשני את הסגנון|שני את הסגנון|סגנון)/;
export function parseVoiceRequest(text) {
  const t = String(text || '');
  if (!ASK.test(t)) return null;
  if (/(רשמי|רשמית|מקצועי|מקצועית|מנומס)/.test(t)) return 'formal';
  if (/(ענייני|עניינית|קצר|קצרה|תכליתי|בלי חפירות|רק עובדות|יבש)/.test(t)) return 'plain';
  if (/(שנון|שנונה|שנונית|עוקצני|עוקצנית|ציני|צינית|סרקסטי|סרקסטית)/.test(t)) return 'witty';
  if (/(מאמן|מאמנת|כמו מאמן|תדרבני|מוטיבציה)/.test(t)) return 'coach';
  if (/(חבר|חברה|חברי|חברית|רגיל|קליל|קלילה|פחות רשמי|פחות אימהי|לא כמו אמא|כמו בן אדם)/.test(t)) return 'friendly';
  if (/(חם|חמה|חמים|יותר חום|מעודד|מעודדת)/.test(t)) return 'warm';
  return null;
}
export const switchedText = v => `בסדר – מעכשיו אני מדברת בקול **${VOICES[v].name}**. למשל: "${VOICES[v].example}"\nאפשר לשנות בכל רגע בהגדרות ← "איך אלומה מדברת", או לכתוב לי כאן.`;
