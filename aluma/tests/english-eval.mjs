// English questions without Gemini (english.js → the fast engine). Written before running it.
// Each English question must become Hebrew the fast engine answers with the expected topic, or be left to the
// "without AI I understand only short English questions" message (null). Usage: node aluma/tests/english-eval.mjs
globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} }; globalThis.sessionStorage = globalThis.localStorage;
const { routeQuestion, answer } = await import('../js/engine.js');
const { buildContext } = await import('../js/auth.js');
const EN = await import('../js/english.js');
const SET = {
  'u-noa': [
    ['What are my grades?', 'grades'], ['my grades in math', 'grades'], ['what did I get in history', 'grades'], ['show me my latest grade in English', 'grades'],
    ['what is my average', 'average'], ['my GPA in science', 'average'],
    ['how many absences do I have', 'attendance'], ['was I late this week', 'attendance'], ['how many times did I miss class this month', 'attendance'],
    ['what homework is due tomorrow', 'assignments'], ['any assignments due this week?', 'assignments'], ['what do I need to submit', 'assignments'],
    ['when is my next test', 'exams'], ['do I have an exam next week', 'exams'], ['when is the next math quiz', 'exams'],
    ['what is my schedule tomorrow', 'schedule'], ['what classes do I have on Sunday', 'schedule'], ['what do I have today', 'schedule'],
    ['who is my math teacher', 'teachers'], ['who teaches English', 'teachers'],
    ['any new messages?', 'announcements'], ['hi', 'hello'], ['thanks!', 'thanks'],
    // round 41
    ['whats my next class', 'schedule'], ['do i have school tomorrow', 'schedule'], ['what did i get on my last test', 'grades'],
    ['is anything overdue', 'assignments'], ['how am i doing in english', 'subject'], ['any new grades', 'grades'],
    ['can you explain photosynthesis', null], ['write my essay for me', null], ['why did my grade drop', null],
  ],
  'u-avi': [['what are Dana\'s grades', 'grades'], ['how many absences does Yoav have', 'attendance'], ['what is due tomorrow', 'assignments']],
};
let n = 0, ok = 0;
for (const [uid, rows] of Object.entries(SET)) {
  const ctx = buildContext(uid);
  for (const [q, want] of rows) {
    n++;
    const he = EN.isEnglish(q) ? EN.toHebrew(q) : null;
    if (want === null) { const good = !he || !routeQuestion(ctx, he).intent; if (good) ok++; console.log(`${good ? 'ok  ' : 'FAIL'} ${q} → ${he || '(not understood → message)'}`); continue; }
    const r = he ? routeQuestion(ctx, he) : {};
    let good = r.intent === want, a = '';
    if (good) { a = answer(ctx, he, { activeStudentId: ctx.allowedStudentIds[0], intent: r.intent, routed: r.t }).text.replace(/\s+/g, ' '); if (/לא בטוחה שהבנתי|^אפשר לשאול אותי על/.test(a)) good = false; }
    if (good) ok++;
    console.log(`${good ? 'ok  ' : 'FAIL'} ${q} → ${he || '—'} → ${r.intent || r.why || '—'}${a ? ' | ' + a.slice(0, 70) : ''}`);
  }
}
console.log(`${ok}/${n} English questions handled without AI`); process.exit(ok === n ? 0 : 1);
