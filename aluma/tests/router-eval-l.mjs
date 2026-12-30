// Evaluation set L (17.12.2026, written before running it): young people's slang and street words – "הברזתי",
// "חטפתי", "שרפתי את המבחן", "מתי אני משתחררת", "חלון", "לו״ז", "מה הקטע עם", "אחי", "אש", "תותחית"…
// Questions about Aluma's own data should be answered fast; feelings, advice and explanations stay with the model.
export const EVAL = {
  'u-noa': [
    // grades
    ['כמה חטפתי במבחן במתמטיקה', 'grades'], ['שרפתי את המבחן באנגלית?', 'grades'], ['פיצחתי את המבחן בהיסטוריה?', 'grades'], ['דפקתי את המבחן במדעים?', 'grades'],
    ['כמה הבאתי במבחן בלשון', 'grades'], ['עברתי את הטסט במתמטיקה?', 'grades'], ['נכשלתי בבוחן באנגלית?', 'grades'], ['איך עפתי במבחן האחרון', 'grades'],
    ['מה יצא לי בטסט אחי', 'grades'], ['יש כבר ציון בטסט במדעים או שעוד לא', 'grades'],
    // average / strongest / weakest
    ['אני על ממוצע של כמה', 'average'], ['באיזה מקצוע אני הכי תותחית', 'average'], ['באיזה מקצוע אני הכי על הפנים', 'average'], ['במה אני הכי חלשה וואלה', 'average'], ['מה הממוצע שלי בערך', 'average'],
    // assignments
    ['מה אני חייבת להגיש', 'assignments'], ['יש לי משהו לסגור למחר', 'assignments'], ['מה עוד לא סגרתי', 'assignments'], ['שכחתי להגיש משהו?', 'assignments'], ['איזה עבודות תקועות לי', 'assignments'],
    ['יש לי שב למחר אחי', 'assignments'], ['מה הדדליין של העבודה בהיסטוריה', 'assignments'],
    // exams
    ['מתי הטסט הבא', 'exams'], ['כמה מבחנים נופלים עליי השבוע', 'exams'], ['יש מבחן מחר?? אני מתה', 'exams'], ['יש לי טסטים בקרוב', 'exams'],
    // schedule
    ['מתי אני משתחררת היום', 'schedule'], ['מתי אני עפה הביתה היום', 'schedule'], ['עד מתי אני תקועה בבית ספר היום', 'schedule'], ['יש לי חלון היום?', 'ai'],
    ['מה הלו״ז שלי מחר', 'schedule'], ['מה בלוז מחר', 'schedule'], ['ביטלו לנו משהו מחר?', 'schedule'], ['מתי נגמר הסבל היום', 'schedule'], ['באיזה שעה אני צריכה להיות בבית ספר מחר', 'schedule'],
    // attendance
    ['כמה פעמים הברזתי', 'attendance'], ['כמה שיעורים הברזתי החודש', 'attendance'], ['כמה פעמים נעלמתי משיעורים', 'attendance'], ['כמה חיסורים יש לי אני בצרות?', 'attendance'], ['כמה פעמים לא באתי השבוע', 'attendance'],
    // announcements
    ['מה הקטע עם הטיול', 'announcements'], ['מה הסיפור עם האסיפה', 'announcements'], ['יש משהו חדש מהמחנכת', 'announcements'], ['מה המורים שלחו', 'announcements'],
    // teachers
    ['מי מעביר לנו מתמטיקה', 'teachers'], ['מי מעבירה לנו היסטוריה', 'teachers'],
    // small talk
    ['מה העניינים', 'hello'], ['אהלן מה נשמע', 'hello'], ['מה המצב אחי', 'hello'], ['יו מה קורה', 'hello'], ['מה איתך', 'hello'],
    ['תודה אחי', 'thanks'], ['את תותחית', 'thanks'], ['את מלכה', 'thanks'], ['אש תודה', 'thanks'], ['פצצה', 'thanks'], ['סחתיין', 'thanks'], ['תודה ענקית', 'thanks'],
    // praise words (18.12, from the user's list): for Aluma = thanks; of oneself = a cheer; alone = fits both (all route 'thanks',
    // smallTalk answers each its own way – checked in the "answers" lines below)
    ['קטלני', 'thanks'], ['פגז', 'thanks'], ['טיל', 'thanks'], ['בום', 'thanks'], ['חריף', 'thanks'], ['חיה', 'thanks'], ['נדיר', 'thanks'], ['גבר', 'thanks'], ['אח שלי', 'thanks'], ['אחותי', 'thanks'], ['דיבור', 'thanks'],
    ['איזה אלוף אני', 'thanks'], ['אני תותחית', 'thanks'], ['אתה טיל', 'thanks'],
    ['נפלתי', 'ai'], ['מת', 'ai'], ['הלם', 'ai'], ['מה הסיכוי', 'ai'], ['וואי וואי', 'ai'],
    // the user's second list (18.12): excitement = like "אש"; affection for Aluma = thanks; "סגור / קולטת / תפסתי" = an ok;
    // "צחקתי / הרגת אותי" = a laugh – all route 'thanks', smallTalk answers each its own way. Context words stay with the model.
    ['מטורף', 'thanks'], ['פיצוץ', 'thanks'], ['היסטרי', 'thanks'], ['מושלם', 'thanks'], ['ענק', 'thanks'], ['כוכב', 'thanks'], ['מרסק', 'thanks'], ['ווינר', 'thanks'], ['אגדי', 'thanks'], ['רמה אחרת', 'thanks'], ['לא אמיתי', 'thanks'],
    ['נסיכה', 'thanks'], ['חמוד', 'thanks'], ['יפה שלי', 'thanks'], ['אוצר', 'thanks'], ['מאמי', 'thanks'], ['אין עלייך', 'thanks'], ['פינקת', 'thanks'], ['חולה עליך', 'thanks'],
    ['יאללה', 'thanks'], ['סגור על זה', 'thanks'], ['בקטנה', 'thanks'], ['צ׳יל', 'thanks'], ['קולטת', 'thanks'], ['תפסתי', 'thanks'], ['מבינה', 'thanks'], ['בטח', 'thanks'],
    ['צחקתי', 'thanks'], ['הרגת אותי', 'thanks'], ['קרעת אותי', 'thanks'], ['עפתי על זה', 'thanks'], ['התעלפתי', 'thanks'], ['תפסתי 90 באנגלית?', 'grades'],
    ['רציני', 'ai'], ['על אמת', 'ai'], ['אין מצב', 'ai'], ['בכיתי', 'ai'], ['נשרפתי', 'ai'], ['הרגת', 'ai'], ['שברת', 'ai'], ['אמאלה', 'ai'], ['שטויות', 'ai'], ['לא נורא', 'ai'], ['וואלה', 'ai'],
    // stays with the model: feelings, advice, explanations, opinions; a free period ("חלון") too – like "שעה חופשית" in set H,
    // the fast engine can't say if there is one
    ['אני לחוצה רצח מהטסט מה לעשות', 'ai'], ['תסבירי לי את החומר לטסט בהיסטוריה', 'ai'], ['המורה דפקה אותי בציון זה הוגן?', 'ai'], ['איך מעלים ממוצע', 'ai'],
    ['יש לי פדיחה מול הכיתה מה לעשות', 'ai'], ['אני שונאת מתמטיקה', 'ai'], ['תני טיפים איך לא להברז', 'ai'], ['איך אני שורפת את הבגרות', 'ai'],
  ],
  'u-avi': [
    ['איך הילדים עפו במבחנים', 'grades'], ['דנה הברזה השבוע?', 'attendance'], ['מה דנה צריכה לסגור השבוע', 'assignments'], ['מתי יואב משתחרר היום', 'schedule'],
  ],
};
