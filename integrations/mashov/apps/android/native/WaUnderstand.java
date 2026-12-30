package il.aluma.app;

import java.text.Normalizer;
import java.util.ArrayList;
import java.util.Calendar;
import java.util.List;
import java.util.Locale;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * A WhatsApp update understood on the phone, with simple Hebrew rules – no AI, nothing leaves the phone.
 * The SAME rules as aluma/js/wa-understand.js (kept in step; both are checked against
 * integrations/mashov/test/wa-understand.vectors.json). Plain Java – no Android classes – so it can be tested.
 */
public final class WaUnderstand {
    public static final class Lesson {
        public final String subject, day, start, teacher; public final Integer lesson;
        public Lesson(String subject, String day, Integer lesson, String start, String teacher) { this.subject = subject == null ? "" : subject; this.day = day; this.lesson = lesson; this.start = start; this.teacher = teacher == null ? "" : teacher; }
    }
    public static final class Result {
        public String kind, subject, day, room, reason, summary; public Integer lesson; public Boolean relevant; public boolean test;
    }

    static final String[][] SUBJECTS = {
        {"לשון", "לשון|הבעה"}, {"מתמטיקה", "מתמטיקה|מתימטיקה|מתמ'|מתמ|חשבון|גיאומטריה|גאומטריה|אלגברה"}, {"אנגלית", "אנגלית|אנג'"}, {"היסטוריה", "היסטוריה|היסט'"},
        {"תנ\"ך", "תנ\"ך|תנך|תורה"}, {"ספרות", "ספרות"}, {"מדעים", "מדעים|מדע"}, {"פיזיקה", "פיזיקה"}, {"כימיה", "כימיה"},
        {"ביולוגיה", "ביולוגיה|ביו'"}, {"גאוגרפיה", "גאוגרפיה|גיאוגרפיה|גאוגרפיה|גאו'"}, {"אזרחות", "אזרחות"}, {"ערבית", "ערבית"},
        {"צרפתית", "צרפתית"}, {"חינוך גופני", "חינוך גופני|חנ\"ג|חנג|ספורט|התעמלות"}, {"חינוך", "שעת חינוך|חינוך"},
        {"מחשבים", "מחשבים|מדעי המחשב|תקשוב"}, {"אמנות", "אמנות"}, {"מוזיקה", "מוזיקה|מוסיקה"}, {"תרבות", "תרבות"},
    };
    static final String[] DAYS = {"ראשון", "שני", "שלישי", "רביעי", "חמישי", "שישי", "שבת"};
    static final String DAY_LETTERS = "אבגדהו";
    static final String[][] ORD = {{"ראשון", "1"}, {"ראשונה", "1"}, {"שני", "2"}, {"שנייה", "2"}, {"שניה", "2"}, {"שלישי", "3"}, {"שלישית", "3"}, {"רביעי", "4"}, {"רביעית", "4"},
        {"חמישי", "5"}, {"חמישית", "5"}, {"שישי", "6"}, {"שישית", "6"}, {"שביעי", "7"}, {"שביעית", "7"}, {"שמיני", "8"}, {"שמינית", "8"}, {"תשיעי", "9"}, {"תשיעית", "9"}, {"עשירי", "10"}, {"עשירית", "10"}};

    static final Pattern NORMAL = Pattern.compile("(כרגיל|כן מתקיים|כן יתקיים|כן תתקיים|לא מבוטל|לא בוטל|לא מבוטלת|לא בוטלה)");
    static final Pattern SUB = Pattern.compile("(מילוי מקום|מ\"מ|ממלא מקום|ממלאת מקום|מחליף|מחליפה|מורה מחליפ|במקומ(?:ה|ו) (?:תגיע|יגיע|תלמד|ילמד|יהיה|תהיה|תיכנס|ייכנס))");
    static final Pattern CANCEL = Pattern.compile("(מבוטל|מבוטלת|בוטל|בוטלה|ביטול|לא יתקיים|לא תתקיים|לא מתקיים|לא מתקיימת|לא יהיה שיעור|אין (?:היום |מחר )?שיעור(?!י\\s|י$| בית)|לא יהיו שיעורים|לא יתקיימו שיעורים|השיעורים מבוטלים|חולה|לא יגיע|לא תגיע|לא מגיע|לא מגיעה|לא יבוא|לא תבוא|נעדר|נעדרת|לא נמצא|לא נמצאת|לא אגיע|לא אספיק להגיע|לא אוכל להגיע|לא אהיה)");
    static final Pattern EXPLICIT = Pattern.compile("(מבוטל|מבוטלת|בוטל|בוטלה|ביטול|לא יתקיים|לא תתקיים|לא מתקיים|לא מתקיימת|לא יהיה שיעור|אין (?:היום |מחר )?שיעור(?!י\\s|י$| בית)|לא יהיו שיעורים|לא יתקיימו שיעורים|השיעורים מבוטלים)");
    static final Pattern LESSON_ABBR = Pattern.compile("(?:^|\\s)ש\\.? ?\\d");
    static final Pattern ROOM_PREFIX = Pattern.compile("^[\\s(]?[בלה]"), GRADE = Pattern.compile("^[א-ת]{1,2}['\"]?\\d{1,2}$");
    static final Pattern ABSENT = Pattern.compile("(חולה|לא יגיע|לא תגיע|לא מגיע|לא מגיעה|לא יבוא|לא תבוא|נעדר|נעדרת|לא נמצא|לא נמצאת|לא אגיע|לא אספיק להגיע|לא אוכל להגיע|לא אהיה)");
    static final Pattern SELF = Pattern.compile("(תעבדו|תעשו|לעשות|עבודה|לסיים|תלמדו|לעבוד|להיכנס לספרייה|תתחילו|המטלה|בקלאסרום|בקלסרום)");
    static final Pattern PAST_ABSENT = Pattern.compile("(?:מי )?ש(?:היה|הייתה|היתה|היו) (?:חולה|חולים|חסר|חסרה|חסרים)");   // "מי שהיה חולה אתמול" is not about today's teacher
    static final Pattern EARLY = Pattern.compile("(יציאה מוקדמת|משתחררים|משחררים|מסיימים מוקדם|הולכים הביתה|יוצאים (?:היום |מחר )?מוקדם|יסתיים|תסתיים|מסתיים|מסתיימת|יסתיימו|מסתיימים|נגמרים|ייגמרו|לומדים רק עד|לומדים עד|יוצאים ב-?\\d(?![^ ]* ?ל(?:טיול|סיור)))");
    static final Pattern TIME = Pattern.compile("(נדחה|נדחית|נדחתה|נדחו|הוקדם|הוקדמה|יוזז|הוזז|הוזזה|עובר לשעה|עוברת לשעה|יתחיל ב|תתחיל ב|מתחיל ב|מתחילה ב|במקום שיעור|באיחור|מאחר|מאחרת|זז|זזה|עובר ליום|עוברת ליום|נשארים עד|(?:יתחיל|תתחיל|מתחיל|מתחילה|מתחילים|יתחילו)(?: היום| מחר)? (?:ב|בשעה))");
    static final Pattern MOVE = Pattern.compile("(עובר|עוברים|עוברת|עבר|עברה|עברו|יתקיים|תתקיים|מתקיים|מתקיימת|נמצאים|נהיה|יהיה|תהיה|לא ב|נפגשים|ניפגש|נפגש|שיהיו|יהיו|המחזור|השכבה|מתחילים|לומדים|נלמד)");
    static final Pattern ROOM2 = Pattern.compile("(?:עובר|עוברת|עוברים|עבר|עברה|עברו|לומדים|נלמד) (?:ל|ב)((?:כיתה|חדר) [^\\s.,!?]+(?: [^\\s.,!?]+){0,2})");
    static final Pattern ROOM = Pattern.compile("(?:^|[\\s(])(?:ב|ל|ה)?(חדר|כיתה|כתה)\\s+(\\d{1,4}[א-ת]?|[א-ת]{1,2}['\"]?\\d{1,2}|[א-ת]['\"])(?=\\s|$|[.,!?)])");
    static final Pattern PLACE = Pattern.compile("(?:^|\\s)(?:(?:ב|ל)(מעבדה|אולם|ספרייה|ספריה|מגרש|חצר|מקלט|אודיטוריום|בית המדרש|בית מדרש|מרכז היזמות|מרכז יזמות|זום|חדר מחשבים|חדר אומנות|חדר מוזיקה|חדר מוסיקה)|ב(ישיבה|חוץ))(?=\\s|$|[.,!])");
    static final Pattern TEST = Pattern.compile("(מבחן|בוחן)");
    static final Pattern OFF = Pattern.compile("(אין לימודים|לא לומדים|יום חופשי)");
    static final Pattern REMOTE = Pattern.compile("((?:ה|ל|ב)?למידה מרחוק|(?:ה)?לימודים מרחוק|(?:הלימודים|כל השיעורים|כל הלימודים|כל היום|בית הספר)[^.!?\\n]{0,30}(?:מרחוק|בזום|בטימס|במיט|מקוונ|אונליין))");   // the whole day online
    static final Pattern PLATFORM = Pattern.compile("(זום|טימס|מיט|Zoom|Teams|Meet)", Pattern.CASE_INSENSITIVE);
    static final Pattern NONE = Pattern.compile("(?:^|\\s)אין\\s");
    static final Pattern EVENT = Pattern.compile("(אסיפת הורים|יום הורים|ערב הורים|מפגש הורים|מפגשי הורים|לפגוש אתכם|להיפגש איתי|להפגש איתי|להיפגש עמי|שיחה טלפונית|שיחות טלפוניות|שיחת טלפון|טיול|סיור|לענות להודעות|לענות לטלפונים|לא זמינה|לא זמין|מסיבה|למסיבה)");
    static final Pattern LESSON_WORD = Pattern.compile("(שיעור(?!י בית| בית)|מבחן|בוחן|לימודים)");
    static final Pattern ANY_SUBJECT;
    static { StringBuilder b = new StringBuilder("("); for (int i = 0; i < SUBJECTS.length; i++) { if (i > 0) b.append('|'); b.append(SUBJECTS[i][1].replace("\"", "\"?")); } ANY_SUBJECT = Pattern.compile(b.append(')').toString()); }
    static final Pattern DAY_NAMED = Pattern.compile("(?:ב|ל)?יום\\s+(ראשון|שני|שלישי|רביעי|חמישי|שישי|[אבגדהו]['\"]?)(?=\\s|$|[.,!?])");
    static final Pattern LESSON_NUM = Pattern.compile("שיעור(?:ים)?\\s*(?:מס'?\\s*)?(\\d{1,2})(?!\\d|:)");
    static final Pattern HOUR_NUM = Pattern.compile("(?:^|\\s)(?:השעה|שעה)\\s+(\\d{1,2})(?![\\d:])");   // "בשעה 9" is a clock time
    static final Pattern LESSON_ORD = Pattern.compile("(?:שיעור|השיעור|שעה|השעה)\\s+(?:ה)?(ראשונה|ראשון|שנייה|שניה|שני|שלישית|שלישי|רביעית|רביעי|חמישית|חמישי|שישית|שישי|שביעית|שביעי|שמינית|שמיני|תשיעית|תשיעי|עשירית|עשירי)(?=\\s|$|[.,!?])");

    static String clean(String s) {
        if (s == null) return "";
        String t = Normalizer.normalize(s, Normalizer.Form.NFC).replaceAll("[\\u200e\\u200f\\u202a-\\u202e]", "")
            .replaceAll("[״“”]", "\"").replaceAll("[׳’‘`]", "'");
        return t.replaceAll("\\s+", " ").trim();
    }
    static String plain(String s) { return clean(s).replaceAll("[\"']", ""); }
    static String ymd(Calendar c) { return String.format(Locale.ROOT, "%04d-%02d-%02d", c.get(Calendar.YEAR), c.get(Calendar.MONTH) + 1, c.get(Calendar.DAY_OF_MONTH)); }
    static Calendar plusDays(Calendar now, int d) { Calendar c = (Calendar) now.clone(); c.add(Calendar.DAY_OF_MONTH, d); return c; }
    static int jsDay(Calendar c) { return c.get(Calendar.DAY_OF_WEEK) - 1; }            // 0 = Sunday, as in JavaScript
    static final Pattern DATE = Pattern.compile("(?:^|\\s)(?:ב|ל|בתאריך\\s*|תאריך\\s*)-?(\\d{1,2})[./](\\d{1,2})(?:[./](?:\\d{2}|\\d{4}))?(?![\\d:.])");
    static int nextSchool(Calendar now) { int d = 1; while (jsDay(plusDays(now, d)) == 5 || jsDay(plusDays(now, d)) == 6) d++; return d; }
    static long midnight(int y, int m0, int d) { Calendar c = Calendar.getInstance(); c.clear(); c.set(y, m0, d); return c.getTimeInMillis(); }
    static boolean find(Pattern p, String t) { return p.matcher(t).find(); }

    /** the day offset; returns the text with the day words taken out ("יום שני" is not "שיעור שני") */
    static String findDay(String t, Calendar now, int[] off, boolean[] guessed) {
        if (t.contains("מחרתיים")) { off[0] = 2; return t.replace("מחרתיים", " "); }
        if (Pattern.compile("(^|\\s|ל|ו)מחר").matcher(t).find()) { off[0] = 1; return t.replace("מחר", " "); }
        Matcher dm = DATE.matcher(t);   // "ב-20.12", "22/12": a date – this year, or next year if it already passed
        if (dm.find()) {
            int dd = Integer.parseInt(dm.group(1)), mm = Integer.parseInt(dm.group(2));
            if (dd >= 1 && dd <= 31 && mm >= 1 && mm <= 12) {
                long base = midnight(now.get(Calendar.YEAR), now.get(Calendar.MONTH), now.get(Calendar.DAY_OF_MONTH));
                long o = Math.round((midnight(now.get(Calendar.YEAR), mm - 1, dd) - base) / 864e5);
                if (o < -60) o = Math.round((midnight(now.get(Calendar.YEAR) + 1, mm - 1, dd) - base) / 864e5);
                if (o >= 0 && o <= 60) { off[0] = (int) o; return t.replace(dm.group(0), " "); }
            }
        }
        Matcher m = DAY_NAMED.matcher(t);
        if (m.find()) {
            int wd = -1; for (int i = 0; i < DAYS.length; i++) if (DAYS[i].equals(m.group(1))) wd = i;
            if (wd < 0) wd = DAY_LETTERS.indexOf(m.group(1).charAt(0));
            off[0] = ((wd - jsDay(now)) % 7 + 7) % 7;
            return t.replace(m.group(0), " ");
        }
        if (Pattern.compile("(היום|עכשיו|כעת|הבוקר)").matcher(t).find()) { off[0] = 0; return t; }
        off[0] = (now.get(Calendar.HOUR_OF_DAY) >= 15 || jsDay(now) == 5 || jsDay(now) == 6) ? nextSchool(now) : 0; guessed[0] = true; return t;   // evening or weekend: the next school day
    }
    static Integer findLesson(String t) {
        Matcher m = LESSON_NUM.matcher(t); if (!m.find()) { m = HOUR_NUM.matcher(t); if (!m.find()) m = null; }
        if (m != null) { int n = Integer.parseInt(m.group(1)); return n >= 0 && n <= 12 ? n : null; }
        m = LESSON_ORD.matcher(t);
        if (m.find()) for (String[] o : ORD) if (o[0].equals(m.group(1))) return Integer.parseInt(o[1]);
        return null;
    }
    static String lastName(String n) { String[] w = plain(n).split(" "); for (int i = w.length - 1; i >= 0; i--) if (w[i].length() >= 2) return w[i]; return ""; }
    // surnames that are also everyday words (a greeting at the start of a message) count only with the full name
    static final java.util.List<String> COMMON = java.util.Arrays.asList("שלום", "ברוך", "חיים", "שמש", "זהב", "שושן", "דוד", "טובה", "יפה", "אמת");
    /** a teacher's signature at the end of a message ("…תמנע, המורה לאנגלית.") → the subject she teaches */
    static final Pattern SIGN = Pattern.compile("(?:^|[\\s,–-])המורה (?:ל|של\\s*)([^\\s,.!?]+(?: [^\\s,.!?]+)?)[\\s.!]*$");
    static String signatureSubject(String t) { Matcher m = SIGN.matcher(clean(t)); return m.find() ? wordSubject("המורה ל" + m.group(1)) : null; }
    static String wordSubject(String t) {
        t = clean(t);
        for (String[] s : SUBJECTS) {
            String alt = s[1].replace("\"", "\"?");
            if (Pattern.compile("(?:^|[\\s(])(?:ה|ל|ב|ו|של |המורה ל|המורה של )?(?:" + alt + ")(?=\\s|$|[.,!?):;])").matcher(t).find()) return s[0];
        }
        return null;
    }
    /** [name, from] */
    static String[] findSubject(String t, List<Lesson> lessons) {
        String p = plain(t);
        for (Lesson l : lessons) for (String name : l.teacher.split(",")) {
            String ln = lastName(name);
            if (COMMON.contains(ln) && !p.contains(plain(name))) continue;
            if (ln.length() >= 3 && Pattern.compile("(^|\\s|ה|ל|ש)" + Pattern.quote(ln) + "(\\s|$|[.,!?])").matcher(p).find()) return new String[]{l.subject, "teacher"};
        }
        String ws = wordSubject(t); if (ws != null) return new String[]{ws, "word"};   // "המורה לפיזיקה חולה… במקומה המורה רונית": the subject written beats a first name
        for (Lesson l : lessons) {                                    // "המורה דנה…", "דנה חולה היום": the first name, only about the teacher
            String fn = plain(l.teacher.split(",")[0]).split(" ")[0];
            if (fn.length() >= 3 && !COMMON.contains(fn) && Pattern.compile("(?:המורה " + Pattern.quote(fn) + "(?:\\s|$|[.,!?])|(?:^|\\s)" + Pattern.quote(fn) + " (?:חולה|לא מגיע|לא תגיע|לא יגיע|נעדר|בהשתלמות|במילואים))").matcher(p).find()) return new String[]{l.subject, "teacher"};
        }
        for (Lesson l : lessons) {
            String w = plain(l.subject).split(" ")[0];
            if (w.length() >= 3 && Pattern.compile("(^|\\s|ה|ל|ב)" + Pattern.quote(w) + "(\\s|$|[.,!?])").matcher(p).find()) return new String[]{l.subject, "timetable"};
        }
        return null;
    }
    static boolean sameSubject(String a, String b) {
        String x = plain(a), y = plain(b);
        return !x.isEmpty() && !y.isEmpty() && (x.contains(y) || y.contains(x) || x.split(" ")[0].equals(y.split(" ")[0]));
    }
    static String whenWord(int off, Calendar now) { return off == 0 ? "היום" : off == 1 ? "מחר" : "ביום " + DAYS[jsDay(plusDays(now, off))]; }
    static String shortText(String s) { String c = clean(s); return c.length() > 90 ? c.substring(0, 88) + "…" : c; }

    public static Result understand(String text, List<Lesson> lessons, Calendar now) { return understand(text, lessons, now, ""); }
    static final Pattern MOVED_TO = Pattern.compile("(נדח|זז|עובר|עוברת|הוזז|יוזז)[^.,!?]*\\s(?:ליום|למחר)"), STARTS = Pattern.compile("(מתחיל|יתחיל)");
    static final Pattern TM = Pattern.compile("שיעור(?:ים)? של\\s*(\\d{1,2}:\\d{2})");
    static final Pattern HHMM = Pattern.compile("(\\d{1,2}:\\d{2})");
    static final Pattern AT_HOUR = Pattern.compile("בשעה (\\d{1,2})(?![\\d:])");
    static final Pattern ASK = Pattern.compile("(?:\\?\\s*$|(?:מישהו|מי יודע|האם|מה עם)[^?]*\\?)"), OTHERS = Pattern.compile("(?:מי ש|(?:הבן|הבת|הילד|הילדה|האח|האחות) שלי )(?:חולה|חולים|לא מגיע|לא מגיעה|לא יגיע|לא תגיע)"), RIDE = Pattern.compile("(הסעה|ההסעה|אוטובוס|האוטובוס|רכבת|אאחר|נדחה לי(?!ום)|נדחתה לי(?!ום))"),
        LESSONISH = Pattern.compile("(שיעור|המורה|מבחן|בוחן)"), DAYISH = Pattern.compile("(שיעור|לימודים|היום|מחר|יום\\s)");
    static final Pattern LIST = Pattern.compile("(?:^|\\s)(\\d{1,2})[.)]\\s"), TODAY_TOMORROW = Pattern.compile("(היום|מחר)"), HAS_DAY = Pattern.compile("(היום|מחר|יום\\s)");
    public static Result understand(String text, List<Lesson> lessons, Calendar now, String group) {
        String t = clean(text); if (t.isEmpty() || t.length() > 600) return null;
        // "עדכונים להיום: 1. מתמטיקה בוטל 2. אנגלית בחדר 15" – each item on its own, one alert with all of them
        Matcher lm = LIST.matcher(t); List<int[]> at = new ArrayList<>(); boolean seq = true;
        while (lm.find()) { if (Integer.parseInt(lm.group(1)) != at.size() + 1) seq = false; at.add(new int[]{lm.start(), lm.end()}); }
        if (at.size() >= 2 && seq) {
            Matcher dm = TODAY_TOMORROW.matcher(t.substring(0, at.get(0)[0])); String dw = dm.find() ? dm.group(1) : "";
            List<Result> rs = new ArrayList<>();
            for (int i = 0; i < at.size(); i++) {
                String p = t.substring(at.get(i)[1], i + 1 < at.size() ? at.get(i + 1)[0] : t.length()).trim();
                Result r = understandOne(!dw.isEmpty() && !find(HAS_DAY, p) ? p + " " + dw : p, lessons, now, group);
                if (r != null) rs.add(r);
            }
            if (rs.size() >= 2) { StringBuilder sb = new StringBuilder(); for (Result r : rs) { if (sb.length() > 0) sb.append(" · "); sb.append(r.summary); } rs.get(0).summary = sb.toString(); return rs.get(0); }
            if (rs.size() == 1) return rs.get(0);
        }
        return understandOne(text, lessons, now, group);
    }
    static Result understandOne(String text, List<Lesson> lessons, Calendar now, String group) {
        String t = clean(text); if (t.isEmpty() || t.length() > 600) return null;
        if (find(ASK, t)) return null;                                                      // a question is not an announcement
        String tk = OTHERS.matcher(PAST_ABSENT.matcher(t).replaceAll(" ")).replaceAll(" ");   // "מי שחולה…", "הבן שלי חולה": not the teacher
        String kind = find(NORMAL, t) ? "normal" : find(REMOTE, t) && !find(ANY_SUBJECT, t) ? "remote" : find(SUB, t) ? "sub" : find(OFF, t) ? "off" : find(CANCEL, tk) ? "cancel" : find(EARLY, t) ? "early" : find(TIME, t) ? "time" : null;
        if (kind == null && find(NONE, t) && find(ANY_SUBJECT, t)) kind = "cancel";
        if (("cancel".equals(kind) || "sub".equals(kind) || "time".equals(kind)) && find(EVENT, t) && !find(LESSON_WORD, t)) return null;   // about a parents' meeting, not a lesson
        if ("time".equals(kind) && find(RIDE, t) && !find(LESSONISH, t)) return null;   // a late bus / a student who'll be late
        if ("cancel".equals(kind) && find(ABSENT, tk) && find(SELF, t)) kind = "self";          // the teacher is away but gave work
        Matcher rm = ROOM.matcher(t), pl = PLACE.matcher(t), r2 = ROOM2.matcher(t);
        String room = null;
        boolean rmOk = rm.find() && !(!ROOM_PREFIX.matcher(rm.group(0)).find() && GRADE.matcher(rm.group(2)).find());   // "כיתה ט2 נפגשים…" names the class
        if (rmOk) room = ("חדר".equals(rm.group(1)) ? "חדר" : "כיתה") + " " + rm.group(2);
        else if (pl.find()) room = (pl.group(1) != null ? pl.group(1) : pl.group(2)).replace("ספריה", "ספרייה");
        else if (r2.find()) room = r2.group(1);
        if ((kind == null || "time".equals(kind)) && room != null && (find(MOVE, t) || t.contains("שיעור") || find(ANY_SUBJECT, t) || find(LESSON_ABBR, t))) kind = "room";
        if ("cancel".equals(kind) && room != null && !find(EXPLICIT, tk) && find(ABSENT, tk)) kind = "room";   // the teacher is away, the class is elsewhere
        if (kind == null) return null;
        int[] off = new int[1]; boolean[] guessed = new boolean[1];
        String rest = findDay(t, now, off, guessed);
        boolean week = t.contains("שבוע הבא") && !find(Pattern.compile("(מחר|יום\\s)"), t); if (week) { int w = (7 - jsDay(now)) % 7; off[0] = w == 0 ? 7 : w; }   // "שבוע הבא אני בחופש"
        String day = ymd(plusDays(now, off[0]));
        List<Lesson> dayLessons = new ArrayList<>(); for (Lesson l : lessons) if (day.equals(l.day)) dayLessons.add(l);
        dayLessons.sort((a, b) -> (a.lesson == null ? 99 : a.lesson) - (b.lesson == null ? 99 : b.lesson));
        Integer lessonNo = findLesson(rest);
        String[] s = findSubject(rest, lessons);
        if (s == null && group != null && !group.isEmpty()) { String gs = wordSubject(group); if (gs != null) s = new String[]{gs, "group"}; }
        Matcher tmm = TM.matcher(rest); String tm = tmm.find() ? tmm.group(1) : null;
        String subject = s != null ? s[0] : null;
        List<Lesson> match = new ArrayList<>();
        if (subject != null) for (Lesson l : dayLessons) if (sameSubject(l.subject, subject)) match.add(l);
        if (subject == null && tm != null) { String tp = tm.length() == 4 ? "0" + tm : tm; for (Lesson l : dayLessons) if (tp.equals(l.start)) { subject = l.subject; match.add(l); break; } }
        if (subject == null && lessonNo != null) for (Lesson l : dayLessons) if (l.lesson != null && l.lesson.intValue() == lessonNo) { subject = l.subject; match.add(l); break; }
        if (lessonNo != null && match.size() > 1) { List<Lesson> m2 = new ArrayList<>(); for (Lesson l : match) if (l.lesson != null && l.lesson.intValue() == lessonNo) m2.add(l); match = m2; }
        if (!match.isEmpty() && s != null && !"word".equals(s[1])) subject = match.get(0).subject;
        if (!match.isEmpty() && s != null && "word".equals(s[1]) && plain(match.get(0).subject).length() <= 20) subject = match.get(0).subject;
        Boolean relevant;
        if (lessons.isEmpty()) relevant = null;
        else if ("early".equals(kind) || "off".equals(kind) || "remote".equals(kind)) { boolean any = false; for (Lesson l : lessons) if (day.equals(l.day)) any = true; relevant = any ? Boolean.TRUE : null; }
        else relevant = !match.isEmpty() ? Boolean.TRUE : subject != null ? Boolean.FALSE : null;
        boolean test = find(TEST, t);
        String what = subject != null ? (test ? "המבחן ב" : "שיעור ") + subject : lessonNo != null ? "שיעור " + lessonNo : tm != null ? "השיעור של " + tm : test ? "המבחן" : null;
        Matcher hmm = HHMM.matcher(t), ahm = AT_HOUR.matcher(t);
        String hm = hmm.find() ? hmm.group(1) : ahm.find() ? ahm.group(1) + ":00" : null;
        if ("normal".equals(kind) && what == null) return null;
        if ("cancel".equals(kind) && what == null && !find(ABSENT, tk) && !find(DAYISH, t)) return null;   // a bare "מבוטל!" says nothing
        String when = week ? "בשבוע הבא" : whenWord(off[0], now);
        String at = "";
        if (!match.isEmpty()) {
            StringBuilder nums = new StringBuilder(); for (Lesson l : match) if (l.lesson != null) { if (nums.length() > 0) nums.append(" ו-"); nums.append(l.lesson); }
            at = " (שיעור " + (nums.length() > 0 ? nums : "?") + (match.get(0).start != null && !match.get(0).start.isEmpty() ? ", " + match.get(0).start : "") + ")";
        }
        String reason = t.contains("חולה") ? "המורה חולה" : find(Pattern.compile("לא (תגיע|תבוא|מגיעה|נמצאת)"), t) ? "המורה לא מגיעה"
            : find(Pattern.compile("לא (יגיע|יבוא|מגיע|נמצא)"), t) ? "המורה לא מגיע" : find(Pattern.compile("(נעדר|נעדרת)"), t) ? "המורה נעדר/ת"
            : find(Pattern.compile("לא (אגיע|אספיק להגיע|אוכל להגיע)"), t) ? "המורה לא מגיע/ה" : "";
        String summary;
        if ("off".equals(kind)) summary = when + " אין לימודים";
        else if ("remote".equals(kind)) { Matcher pm = PLATFORM.matcher(t); String pf = null; if (pm.find()) { String g = pm.group(1).toLowerCase(); pf = "zoom".equals(g) ? "זום" : "teams".equals(g) ? "טימס" : "meet".equals(g) ? "מיט" : pm.group(1); } summary = when + " הלימודים מרחוק" + (pf != null ? " (ב" + pf + ")" : ""); }
        else if ("early".equals(kind)) summary = when + " יציאה מוקדמת" + (hm != null ? " – ב-" + hm : lessonNo != null ? " – אחרי שיעור " + lessonNo : "");
        else if ("self".equals(kind)) summary = (what != null ? what : "השיעור") + " " + when + at + " בלי המורה – עבודה עצמית";
        else if ("room".equals(kind) && what == null) summary = "שינוי מקום " + when + ": " + room + (hm != null ? ", " + hm : "");
        else if (what == null && "time".equals(kind) && hm != null && t.contains("לימודים") && find(STARTS, t)) summary = when + " הלימודים מתחילים ב-" + hm;
        else if (what == null && "sub".equals(kind)) summary = when + " יש מילוי מקום" + (reason.isEmpty() ? "" : " (" + reason + ")");
        else if (what == null) summary = "עדכון " + when + ": " + shortText(t);
        else if ("cancel".equals(kind) && !find(EXPLICIT, tk) && !find(NONE, t)) summary = what + " " + when + at + " – " + (reason.isEmpty() ? "המורה לא מגיע/ה" : reason) + ", כנראה אין שיעור";   // only "the teacher is ill": not proven cancelled
        else if ("cancel".equals(kind)) summary = what + " " + when + at + " התבטל" + (reason.isEmpty() ? "" : " – " + reason);
        else if ("sub".equals(kind)) summary = what + " " + when + at + " מתקיים עם מילוי מקום" + (reason.isEmpty() ? "" : " (" + reason + ")");
        else if ("room".equals(kind)) summary = what + " " + when + at + " עובר ל" + room;
        else if ("normal".equals(kind)) summary = what + " " + when + at + " מתקיים כרגיל";
        else if (find(MOVED_TO, t)) summary = what + " עובר " + (off[0] == 0 ? "להיום" : off[0] == 1 ? "למחר" : "ליום " + DAYS[jsDay(plusDays(now, off[0]))]);   // the day written is the NEW day
        else if (hm != null) summary = what + " " + when + at + " – שינוי בשעה: " + hm;
        else summary = what + " " + when + at + " – שינוי בזמן";
        Result r = new Result();
        r.kind = kind; r.subject = subject; r.day = day; r.room = room; r.reason = reason; r.summary = summary; r.relevant = relevant; r.test = test;
        r.lesson = !match.isEmpty() ? match.get(0).lesson : lessonNo;
        return r;
    }

    // ---------- homework written in a group (the same scoring as homework() in wa-understand.js) ----------
    public static final class Homework { public String subject, due, pages, exercises; public int score; }
    static final Pattern HW_STRONG = Pattern.compile("(שיעורי בית|שיעורי-בית|ש\"ב|ש\\.ב\\.?|שיעורים ל|להכין|להגיש|הגשה|להביא|שיביא|תביאו|יביאו|מביאים|תעשו|תעבדו|לסיים|תסיימו|תכינו|תקראו|תעברו על|להעתיק|שישלח|תשלחו לי|הגיש|שיעור בית|צילום של הפתרונות|לשלוח לי צילום|לקרוא|לסכם|לפתור|לענות על|לשנן|לחזור על|ללמוד ל(?:מבחן|בוחן)|חוברת|דף עבודה|דפי עבודה|דף העבודה|דפי העבודה|[Hh]omework|HW|[Ww]orkbook|[Ee]xercises?|[Ee]x\\.|[Pp]ages?|משימה|מטלה|תרגיל|תרגילים|עמוד|עמודים|עמ'|שאלה|שאלות|סעיף|סעיפים|פרק|פרקים|בספר|[בל]מחברת|חיבור|עבודה ב|מצגת|העבודות|לעבודות|את העבודה|לשלוח לי|תשלחו|הסיכום|סיכום)");
    static final Pattern HW_WEAK = Pattern.compile("(לעשות|למחר|מחר|הערב|שבועיים|לשיעור הבא|עד יום|עד ה-?\\d|ליום|לשבוע הבא|בבית|להשלים|השלמה|לתרגל|תרגול|אוצר מילים|מילים|קלאסרום|קלסרום)");
    static final Pattern HW_NUM = Pattern.compile("(?:^|[^\\d])(\\d{2,4})(?!\\d)");
    static final Pattern PAGES = Pattern.compile("(?:עמ(?:וד|ודים|')?|[Pp]ages?|[Pp]\\.)\\s*(\\d{1,4}(?:\\s*[-–]\\s*\\d{1,4})?(?:\\s*(?:,|ו-?)\\s*\\d{1,4}(?:\\s*[-–]\\s*\\d{1,4})?)*)");
    static final Pattern EXERCISES = Pattern.compile("(תרגיל(?:ים)?|שאל(?:ה|ות)|סעיפ(?:ים)?|סעיף|מטל(?:ה|ות)|משימ(?:ה|ות))\\s*(?:מס'?\\s*)?(\\d{1,3}(?:\\s*[-–]\\s*\\d{1,3})?(?:\\s*(?:,|ו-?)\\s*\\d{1,3}(?:\\s*[-–]\\s*\\d{1,3})?)*)");
    static final Pattern DUE_DAY = Pattern.compile("(?:עד\\s+|ל|ב)יום\\s+(ראשון|שני|שלישי|רביעי|חמישי|שישי|[אבגדהו]['\"׳״]?)(?=\\s|$|[.,!?])");
    static String nums(String s) { return s.replaceAll("\\s+", "").replace('–', '-').replaceAll("(?:,|ו-?)(?=\\d)", ", "); }   // "60,61 ו-62" → "60, 61, 62"
    static int count(Pattern p, String t) { Matcher m = p.matcher(t); int n = 0; while (m.find()) n++; return n; }
    public static Homework homework(String text, List<Lesson> lessons) { return homework(text, lessons, ""); }
    static final Pattern DUE_TOMORROW = Pattern.compile("(?:^|\\s|ו)מחר(?!תיים)");
    static final Pattern DUE_HOUR = Pattern.compile("עד (?:ה)?שעה (\\d{1,2}:\\d{2})");
    static final Pattern HW_QUESTION = Pattern.compile("(מישהו|מי יכול|באיזה|האם)[^?]*\\?");   // "באיזה עמוד עצרנו?" asks, it does not give homework
    public static Homework homework(String text, List<Lesson> lessons, String group) {
        String t = clean(text); if (t.isEmpty() || t.length() > 1500 || find(HW_QUESTION, t)) return null;
        int strong = count(HW_STRONG, t), weak = count(HW_WEAK, t);
        String n = t.replaceAll("\\d{1,2}[:.]\\d{2}", " ").replaceAll("\\d{1,2}[./]\\d{1,2}(?:[./]\\d{2,4})?", " ");
        int score = strong * 2 + weak + (count(HW_NUM, n) > 0 ? 1 : 0);
        if (score < 3) return null;
        Homework h = new Homework(); h.score = score;
        StringBuilder pg = new StringBuilder(); Matcher p = PAGES.matcher(t);
        while (p.find()) { if (pg.length() > 0) pg.append(", "); pg.append(nums(p.group(1))); }
        if (pg.length() > 0) h.pages = pg.toString();
        StringBuilder ex = new StringBuilder(); Matcher e = EXERCISES.matcher(t);
        while (e.find()) { if (ex.length() > 0) ex.append(", "); ex.append(e.group(1)).append(' ').append(nums(e.group(2))); }
        if (ex.length() > 0) h.exercises = ex.toString();
        String[] s = findSubject(t, lessons); if (s != null) h.subject = s[0]; else if (group != null && !group.isEmpty()) h.subject = wordSubject(group);
        if (t.contains("למחר") || t.contains("עד מחר")) h.due = "מחר";
        else { Matcher m = DUE_DAY.matcher(t); if (m.find()) { String d = m.group(1); int i = -1; for (int k = 0; k < DAYS.length; k++) if (DAYS[k].equals(d)) i = k; h.due = "יום " + (i >= 0 ? d : DAYS[DAY_LETTERS.indexOf(d.charAt(0))]); } }
        if (h.due == null && find(DUE_TOMORROW, t)) h.due = "מחר";
        if (h.due == null && (t.contains("הערב") || t.contains("בערב"))) h.due = "הערב";
        if (h.due == null && t.contains("לשבוע הבא")) h.due = "שבוע הבא";
        if (h.due == null && t.contains("לשיעור הבא")) h.due = "השיעור הבא";
        if (h.due == null && t.contains("שבועיים")) h.due = "בעוד שבועיים";
        if (h.due == null) { Matcher m = DUE_HOUR.matcher(t); if (m.find()) h.due = "היום עד " + m.group(1); }
        return h;
    }
}
