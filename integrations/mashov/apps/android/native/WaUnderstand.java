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
        {"לשון", "לשון|הבעה"}, {"מתמטיקה", "מתמטיקה|מתימטיקה|מתמ|חשבון"}, {"אנגלית", "אנגלית"}, {"היסטוריה", "היסטוריה"},
        {"תנ\"ך", "תנ\"ך|תנך|תורה"}, {"ספרות", "ספרות"}, {"מדעים", "מדעים|מדע"}, {"פיזיקה", "פיזיקה"}, {"כימיה", "כימיה"},
        {"ביולוגיה", "ביולוגיה"}, {"גאוגרפיה", "גאוגרפיה|גיאוגרפיה|גאוגרפיה"}, {"אזרחות", "אזרחות"}, {"ערבית", "ערבית"},
        {"צרפתית", "צרפתית"}, {"חינוך גופני", "חינוך גופני|חנ\"ג|חנג|ספורט|התעמלות"}, {"חינוך", "שעת חינוך|חינוך"},
        {"מחשבים", "מחשבים|מדעי המחשב|תקשוב"}, {"אמנות", "אמנות"}, {"מוזיקה", "מוזיקה|מוסיקה"}, {"תרבות", "תרבות"},
    };
    static final String[] DAYS = {"ראשון", "שני", "שלישי", "רביעי", "חמישי", "שישי", "שבת"};
    static final String DAY_LETTERS = "אבגדהו";
    static final String[][] ORD = {{"ראשון", "1"}, {"ראשונה", "1"}, {"שני", "2"}, {"שנייה", "2"}, {"שניה", "2"}, {"שלישי", "3"}, {"שלישית", "3"}, {"רביעי", "4"}, {"רביעית", "4"},
        {"חמישי", "5"}, {"חמישית", "5"}, {"שישי", "6"}, {"שישית", "6"}, {"שביעי", "7"}, {"שביעית", "7"}, {"שמיני", "8"}, {"שמינית", "8"}, {"תשיעי", "9"}, {"תשיעית", "9"}, {"עשירי", "10"}, {"עשירית", "10"}};

    static final Pattern NORMAL = Pattern.compile("(כרגיל|כן מתקיים|כן יתקיים|כן תתקיים|לא מבוטל|לא בוטל|לא מבוטלת|לא בוטלה)");
    static final Pattern SUB = Pattern.compile("(מילוי מקום|ממלא מקום|ממלאת מקום|מחליף|מחליפה|מורה מחליפ)");
    static final Pattern CANCEL = Pattern.compile("(מבוטל|מבוטלת|בוטל|בוטלה|ביטול|לא יתקיים|לא תתקיים|לא מתקיים|לא מתקיימת|לא יהיה שיעור|אין שיעור|חולה|לא יגיע|לא תגיע|לא מגיע|לא מגיעה|לא יבוא|לא תבוא|נעדר|נעדרת)");
    static final Pattern EARLY = Pattern.compile("(יציאה מוקדמת|משתחררים|משחררים|מסיימים מוקדם|הולכים הביתה)");
    static final Pattern TIME = Pattern.compile("(נדחה|נדחית|הוקדם|הוקדמה|יוזז|הוזז|הוזזה|עובר לשעה|עוברת לשעה|יתחיל ב|תתחיל ב|מתחיל ב|מתחילה ב|במקום שיעור)");
    static final Pattern MOVE = Pattern.compile("(עובר|עוברים|עוברת|יתקיים|תתקיים|מתקיים|מתקיימת|נמצאים|נהיה|יהיה|תהיה|לא ב)");
    static final Pattern ROOM = Pattern.compile("(?:^|[\\s(])(?:ב|ל)?(חדר|כיתה)\\s+([0-9א-ת][0-9א-ת\"'\\-]{0,6})");
    static final Pattern PLACE = Pattern.compile("(?:^|\\s)(?:ב|ל)(מעבדה|אולם|ספרייה|ספריה|מגרש|חצר|מקלט|אודיטוריום)(?:\\s|$|[.,!])");
    static final Pattern TEST = Pattern.compile("(מבחן|בוחן)");
    static final Pattern OFF = Pattern.compile("(אין לימודים|לא לומדים|יום חופשי)");
    static final Pattern NONE = Pattern.compile("(?:^|\\s)אין\\s");
    static final Pattern ANY_SUBJECT;
    static { StringBuilder b = new StringBuilder("("); for (int i = 0; i < SUBJECTS.length; i++) { if (i > 0) b.append('|'); b.append(SUBJECTS[i][1].replace("\"", "\"?")); } ANY_SUBJECT = Pattern.compile(b.append(')').toString()); }
    static final Pattern DAY_NAMED = Pattern.compile("(?:ב|ל)?יום\\s+(ראשון|שני|שלישי|רביעי|חמישי|שישי|[אבגדהו]['\"]?)(?=\\s|$|[.,!?])");
    static final Pattern LESSON_NUM = Pattern.compile("שיעור(?:ים)?\\s*(?:מס'?\\s*)?(\\d{1,2})(?!\\d|:)");
    static final Pattern HOUR_NUM = Pattern.compile("(?:בשעה|השעה|שעה)\\s+(\\d{1,2})(?![\\d:])");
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
    static int nextSchool(Calendar now) { int d = 1; while (jsDay(plusDays(now, d)) == 5 || jsDay(plusDays(now, d)) == 6) d++; return d; }
    static boolean find(Pattern p, String t) { return p.matcher(t).find(); }

    /** the day offset; returns the text with the day words taken out ("יום שני" is not "שיעור שני") */
    static String findDay(String t, Calendar now, int[] off, boolean[] guessed) {
        if (t.contains("מחרתיים")) { off[0] = 2; return t.replace("מחרתיים", " "); }
        if (Pattern.compile("(^|\\s|ל|ו)מחר").matcher(t).find()) { off[0] = 1; return t.replace("מחר", " "); }
        Matcher m = DAY_NAMED.matcher(t);
        if (m.find()) {
            int wd = -1; for (int i = 0; i < DAYS.length; i++) if (DAYS[i].equals(m.group(1))) wd = i;
            if (wd < 0) wd = DAY_LETTERS.indexOf(m.group(1).charAt(0));
            off[0] = ((wd - jsDay(now)) % 7 + 7) % 7;
            return t.replace(m.group(0), " ");
        }
        if (Pattern.compile("(היום|עכשיו|כעת|הבוקר)").matcher(t).find()) { off[0] = 0; return t; }
        off[0] = now.get(Calendar.HOUR_OF_DAY) >= 15 ? nextSchool(now) : 0; guessed[0] = true; return t;
    }
    static Integer findLesson(String t) {
        Matcher m = LESSON_NUM.matcher(t); if (!m.find()) { m = HOUR_NUM.matcher(t); if (!m.find()) m = null; }
        if (m != null) { int n = Integer.parseInt(m.group(1)); return n >= 0 && n <= 12 ? n : null; }
        m = LESSON_ORD.matcher(t);
        if (m.find()) for (String[] o : ORD) if (o[0].equals(m.group(1))) return Integer.parseInt(o[1]);
        return null;
    }
    static String lastName(String n) { String[] w = plain(n).split(" "); for (int i = w.length - 1; i >= 0; i--) if (w[i].length() >= 2) return w[i]; return ""; }
    /** [name, from] */
    static String[] findSubject(String t, List<Lesson> lessons) {
        String p = plain(t);
        for (Lesson l : lessons) for (String name : l.teacher.split(",")) {
            String ln = lastName(name);
            if (ln.length() >= 3 && Pattern.compile("(^|\\s|ה|ל|ש)" + Pattern.quote(ln) + "(\\s|$|[.,!?])").matcher(p).find()) return new String[]{l.subject, "teacher"};
        }
        for (String[] s : SUBJECTS) {
            String alt = s[1].replace("\"", "\"?");
            if (Pattern.compile("(?:^|[\\s(])(?:ה|ל|ב|ו|של |המורה ל|המורה של )?(?:" + alt + ")(?=\\s|$|[.,!?):;])").matcher(t).find()) return new String[]{s[0], "word"};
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

    public static Result understand(String text, List<Lesson> lessons, Calendar now) {
        String t = clean(text); if (t.isEmpty() || t.length() > 600) return null;
        String kind = find(NORMAL, t) ? "normal" : find(SUB, t) ? "sub" : find(OFF, t) ? "off" : find(CANCEL, t) ? "cancel" : find(EARLY, t) ? "early" : find(TIME, t) ? "time" : null;
        if (kind == null && find(NONE, t) && find(ANY_SUBJECT, t)) kind = "cancel";
        Matcher rm = ROOM.matcher(t), pl = PLACE.matcher(t);
        String room = null;
        if (rm.find()) room = ("כיתה".equals(rm.group(1)) ? "כיתה" : "חדר") + " " + rm.group(2).replaceAll("[.,!?]+$", "");
        else if (pl.find()) room = pl.group(1).replace("ספריה", "ספרייה");
        if ((kind == null || "time".equals(kind)) && room != null && (find(MOVE, t) || t.contains("שיעור"))) kind = "room";
        if (kind == null) return null;
        int[] off = new int[1]; boolean[] guessed = new boolean[1];
        String rest = findDay(t, now, off, guessed);
        String day = ymd(plusDays(now, off[0]));
        List<Lesson> dayLessons = new ArrayList<>(); for (Lesson l : lessons) if (day.equals(l.day)) dayLessons.add(l);
        dayLessons.sort((a, b) -> (a.lesson == null ? 99 : a.lesson) - (b.lesson == null ? 99 : b.lesson));
        Integer lessonNo = findLesson(rest);
        String[] s = findSubject(rest, lessons);
        String subject = s != null ? s[0] : null;
        List<Lesson> match = new ArrayList<>();
        if (subject != null) for (Lesson l : dayLessons) if (sameSubject(l.subject, subject)) match.add(l);
        if (subject == null && lessonNo != null) for (Lesson l : dayLessons) if (l.lesson != null && l.lesson.intValue() == lessonNo) { subject = l.subject; match.add(l); break; }
        if (lessonNo != null && match.size() > 1) { List<Lesson> m2 = new ArrayList<>(); for (Lesson l : match) if (l.lesson != null && l.lesson.intValue() == lessonNo) m2.add(l); match = m2; }
        if (!match.isEmpty() && s != null && !"word".equals(s[1])) subject = match.get(0).subject;
        if (!match.isEmpty() && s != null && "word".equals(s[1]) && plain(match.get(0).subject).length() <= 20) subject = match.get(0).subject;
        Boolean relevant;
        if (lessons.isEmpty()) relevant = null;
        else if ("early".equals(kind) || "off".equals(kind)) { boolean any = false; for (Lesson l : lessons) if (day.equals(l.day)) any = true; relevant = any ? Boolean.TRUE : null; }
        else relevant = !match.isEmpty() ? Boolean.TRUE : subject != null ? Boolean.FALSE : null;
        boolean test = find(TEST, t);
        String what = subject != null ? (test ? "המבחן ב" : "שיעור ") + subject : lessonNo != null ? "שיעור " + lessonNo : test ? "המבחן" : null;
        String when = whenWord(off[0], now);
        String at = "";
        if (!match.isEmpty()) {
            StringBuilder nums = new StringBuilder(); for (Lesson l : match) if (l.lesson != null) { if (nums.length() > 0) nums.append(" ו-"); nums.append(l.lesson); }
            at = " (שיעור " + (nums.length() > 0 ? nums : "?") + (match.get(0).start != null && !match.get(0).start.isEmpty() ? ", " + match.get(0).start : "") + ")";
        }
        String reason = t.contains("חולה") ? "המורה חולה" : find(Pattern.compile("לא (תגיע|תבוא|מגיעה)"), t) ? "המורה לא מגיעה"
            : find(Pattern.compile("לא (יגיע|יבוא|מגיע)"), t) ? "המורה לא מגיע" : find(Pattern.compile("(נעדר|נעדרת)"), t) ? "המורה נעדר/ת" : "";
        String summary;
        if ("off".equals(kind)) summary = when + " אין לימודים";
        else if ("early".equals(kind)) summary = when + " יציאה מוקדמת: " + shortText(t);
        else if (what == null) summary = "עדכון " + when + ": " + shortText(t);
        else if ("cancel".equals(kind)) summary = what + " " + when + at + " התבטל" + (reason.isEmpty() ? "" : " – " + reason);
        else if ("sub".equals(kind)) summary = what + " " + when + at + " מתקיים עם מילוי מקום" + (reason.isEmpty() ? "" : " (" + reason + ")");
        else if ("room".equals(kind)) summary = what + " " + when + at + " עובר ל" + room;
        else if ("normal".equals(kind)) summary = what + " " + when + at + " מתקיים כרגיל";
        else summary = what + " – שינוי בזמן: " + shortText(t);
        Result r = new Result();
        r.kind = kind; r.subject = subject; r.day = day; r.room = room; r.reason = reason; r.summary = summary; r.relevant = relevant; r.test = test;
        r.lesson = !match.isEmpty() ? match.get(0).lesson : lessonNo;
        return r;
    }

    // ---------- homework written in a group (the same scoring as homework() in wa-understand.js) ----------
    public static final class Homework { public String subject, due, pages, exercises; public int score; }
    static final Pattern HW_STRONG = Pattern.compile("(שיעורי בית|שיעורי-בית|ש\"ב|ש\\.ב\\.?|שיעורים ל|להכין|להגיש|הגשה|להביא|לקרוא|לסכם|לפתור|לענות על|לשנן|לחזור על|ללמוד ל(?:מבחן|בוחן)|חוברת|דף עבודה|דפי עבודה|משימה|מטלה|תרגיל|תרגילים|עמוד|עמודים|עמ'|שאלה|שאלות|סעיף|סעיפים|פרק|פרקים|בספר|במחברת|חיבור|עבודה ב|מצגת)");
    static final Pattern HW_WEAK = Pattern.compile("(לעשות|למחר|לשיעור הבא|עד יום|עד ה-?\\d|ליום|לשבוע הבא|בבית|להשלים|השלמה|לתרגל|תרגול|אוצר מילים|מילים)");
    static final Pattern HW_NUM = Pattern.compile("(?:^|[^\\d])(\\d{2,4})(?!\\d)");
    static final Pattern PAGES = Pattern.compile("עמ(?:וד|ודים|')?\\s*(\\d{1,4}(?:\\s*[-–]\\s*\\d{1,4})?(?:\\s*(?:,|ו-?)\\s*\\d{1,4}(?:\\s*[-–]\\s*\\d{1,4})?)*)");
    static final Pattern EXERCISES = Pattern.compile("(תרגיל(?:ים)?|שאל(?:ה|ות)|סעיפ(?:ים)?|סעיף)\\s*(?:מס'?\\s*)?(\\d{1,3}(?:\\s*[-–]\\s*\\d{1,3})?(?:\\s*(?:,|ו-?)\\s*\\d{1,3}(?:\\s*[-–]\\s*\\d{1,3})?)*)");
    static final Pattern DUE_DAY = Pattern.compile("(?:עד\\s+|ל|ב)יום\\s+(ראשון|שני|שלישי|רביעי|חמישי|שישי|[אבגדהו]['\"׳״]?)(?=\\s|$|[.,!?])");
    static int count(Pattern p, String t) { Matcher m = p.matcher(t); int n = 0; while (m.find()) n++; return n; }
    public static Homework homework(String text, List<Lesson> lessons) {
        String t = clean(text); if (t.isEmpty() || t.length() > 1500) return null;
        int strong = count(HW_STRONG, t), weak = count(HW_WEAK, t);
        String n = t.replaceAll("\\d{1,2}[:.]\\d{2}", " ").replaceAll("\\d{1,2}[./]\\d{1,2}(?:[./]\\d{2,4})?", " ");
        int score = strong * 2 + weak + (count(HW_NUM, n) > 0 ? 1 : 0);
        if (score < 3) return null;
        Homework h = new Homework(); h.score = score;
        Matcher p = PAGES.matcher(t); if (p.find()) h.pages = p.group(1).replaceAll("\\s+", "");
        Matcher e = EXERCISES.matcher(t); if (e.find()) h.exercises = e.group(1) + " " + e.group(2).replaceAll("\\s+", "");
        String[] s = findSubject(t, lessons); if (s != null) h.subject = s[0];
        if (t.contains("למחר") || t.contains("עד מחר")) h.due = "מחר";
        else { Matcher m = DUE_DAY.matcher(t); if (m.find()) { String d = m.group(1); int i = -1; for (int k = 0; k < DAYS.length; k++) if (DAYS[k].equals(d)) i = k; h.due = "יום " + (i >= 0 ? d : DAYS[DAY_LETTERS.indexOf(d.charAt(0))]); } }
        if (h.due == null && t.contains("לשבוע הבא")) h.due = "שבוע הבא";
        if (h.due == null && t.contains("לשיעור הבא")) h.due = "השיעור הבא";
        return h;
    }
}
