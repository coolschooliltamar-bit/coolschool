// Aluma's voice – how she talks (not what she says). One voice per user, kept on this device.
// Used by gemini.js (the AI answers), warm.js (rewording the fast engine's answers) and engine.js (fixed texts).
//
// Every voice keeps the same rules (RULES below): no pet names ("יקירי", "מותק", "נשמה"), no "אל דאגה" /
// "אני כאן בשבילך" / "אני גאה בך", no praise for a low grade, at most one sentence of feeling, and a plain fact
// (a room, a time, a date) gets no feeling at all. Distress always gets empathy, in every voice.

export const VOICES = {
  friendly: { name: 'חברי', desc: 'כמו חבר/ה מהכיתה הגבוהה: עברית יומיומית, ישירה, בלי פינוקים',
    // 20.12 (the user's screenshot): "לא מחלקת מחמאות. הנתונים מדברים בעד עצמם" on a 96 and "ככה זה אצלנו" on "וואו את קשה" –
    // "ישירה, בלי פינוקים" was read as "never be nice". A friend is direct AND warm: a real praise on a high grade, humour on teasing.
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
export const ORDER = ['friendly', 'plain', 'coach', 'formal', 'warm'];

export const RULES = 'כללי סגנון (בכל קול): בלי כינויי חיבה (יקירי, יקירתי, מותק, נשמה, חמוד/ה, מתוק/ה); בלי "אל דאגה", "אני כאן בשבילך", "אני גאה בך", "איזה יופי ששאלת"; ' +
  'בלי מחמאה על ציון נמוך או על משהו שלא קרה (על ציון גבוה מותרת מחמאה קצרה אחת, חוץ מבקול הענייני והרשמי); בלי שאלה רטורית בפתיחה; לכל היותר משפט רגש אחד; ' +
  'אף פעם לא לסרב בקרירות למחמאה או להקנטה של המשתמש. ' +
  'כשהתשובה היא עובדה (חדר, שעה, תאריך, רשימה) – בלי רגש בכלל. במצוקה – תמיד אמפתיה, בכל קול.';
// what the rewording must never contain (a wording with these is thrown away and the plain answer is shown)
export const BANNED = /(יקיר(?:י|תי|ה)|מותק|נשמה|חמוד(?:ה|י)?\b|מתוק(?:ה|י)?\b|אל דאגה|אל תדאג|אני כאן בשביל|אני גאה ב|איזה יופי ששאל|💖|❤️|🥰|🤗|😘)/;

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
export const instruction = ctx => { const v = VOICES[get(ctx)]; return `הקול שלך: "${v.name}" – ${v.how}\n${RULES}`; };
// a short praise in the fixed texts ("כל הכבוד!") only in voices that have feeling
export const praises = ctx => ['friendly', 'coach', 'warm'].includes(get(ctx));

// "תדברי רשמי", "תעני לי יותר קצר", "דברי איתי כמו חברה", "תחזרי לדבר רגיל" → the voice to switch to (or null)
const ASK = /(תדברי|דברי|תעני|עני|תכתבי|כתבי|תהיי|תחזרי לדבר|אפשר לדבר|את יכולה לדבר|תשני את הסגנון|שני את הסגנון|סגנון)/;
export function parseVoiceRequest(text) {
  const t = String(text || '');
  if (!ASK.test(t)) return null;
  if (/(רשמי|רשמית|מקצועי|מקצועית|מנומס)/.test(t)) return 'formal';
  if (/(ענייני|עניינית|קצר|קצרה|תכליתי|בלי חפירות|רק עובדות|יבש)/.test(t)) return 'plain';
  if (/(מאמן|מאמנת|כמו מאמן|תדרבני|מוטיבציה)/.test(t)) return 'coach';
  if (/(חבר|חברה|חברי|חברית|רגיל|קליל|קלילה|פחות רשמי|פחות אימהי|לא כמו אמא|כמו בן אדם)/.test(t)) return 'friendly';
  if (/(חם|חמה|חמים|יותר חום|מעודד|מעודדת)/.test(t)) return 'warm';
  return null;
}
export const switchedText = v => `בסדר – מעכשיו אני מדברת בקול **${VOICES[v].name}**. למשל: "${VOICES[v].example}"\nאפשר לשנות בכל רגע בהגדרות ← "איך אלומה מדברת", או לכתוב לי כאן.`;
