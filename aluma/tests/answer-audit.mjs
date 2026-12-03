// Answer audit: every question that the fast engine answers in the evaluation sets A–G is checked for answers that
// are routed right but say the wrong thing. Usage: node aluma/tests/answer-audit.mjs [--all]
globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} }; globalThis.sessionStorage = globalThis.localStorage;
const { routeQuestion, answer } = await import('../js/engine.js');
const { buildContext } = await import('../js/auth.js');
const { SUBJECTS } = await import('../js/data.js');
const all = process.argv.includes('--all');
const sets = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j', 'k'];
const subjIn = q => SUBJECTS.find(s => s.aliases.some(a => q.replace(/[״"׳']/g, '').includes(a.replace(/[״"׳']/g, ''))));
const RULES = [
  ['end time asked, start time given', (q, a) => /(מסיימ|גומר|נגמר|עד מתי)/.test(q) && /מתחילים/.test(a)],
  ['start time asked, end time given', (q, a) => /(מתחיל|באיזה שעה .*(מתחיל|מתחילה))/.test(q) && !/(מסיימ|נגמר)/.test(q) && /נגמרים/.test(a)],
  ['a subject was named, still asks which', (q, a) => subjIn(q) && /על איזה מקצוע/.test(a)],
  ['"1" with a plural', (q, a) => /(^| )(\*\*)?1(\*\*)? (הודעות|מטלות|ציונים|היעדרויות|איחורים|מבחנים)/.test(a)],
  ['"what comes after X" answered with X itself', (q, a) => /(^| )אחרי /.test(q) && subjIn(q) && !/אחרי/.test(a)],
  ['absences in a subject, subject ignored', (q, a) => /(חיסור|היעדר|איחור)/.test(q) && subjIn(q) && !/(שלמה|דנה|יואב)/.test(q) && !subjIn(a.split(':')[0])],
  ['several children asked, one answered', (q, a) => /(ילדים|שניהם|שני הילדים)/.test(q) && !(/דנה/.test(a) && /יואב/.test(a))],
  ['empty answer', (q, a) => a.trim().length < 3],
  ['generic menu', (q, a) => /^אפשר לשאול אותי על|לא בטוחה שהבנתי/.test(a)],
  ['asked about lateness, answered absences only', (q, a) => /(איחור|איחרתי|מאחר)/.test(q) && !/(חיסור|היעדר)/.test(q) && /היעדרויות/.test(a) && !/איחור/.test(a)],
];
let n = 0, bad = 0;
for (const x of sets) {
  const { EVAL } = await import(`./router-eval-${x}.mjs`);
  for (const [uid, rows] of Object.entries(EVAL)) {
    const ctx = buildContext(uid);
    for (const [q, want] of rows) {
      if (want === 'ai') continue;
      const r = routeQuestion(ctx, q); if (r.intent !== want) continue;
      const a = answer(ctx, q, { activeStudentId: ctx.allowedStudentIds[0], intent: r.intent, routed: r.t }).text.replace(/\s+/g, ' ');
      n++; const hit = RULES.filter(([, f]) => f(q, a)).map(([m]) => m);
      if (hit.length) { bad++; console.log(`BAD  [${x}] ${uid} ${q}  →  ${a.slice(0, 110)}   (${hit.join('; ')})`); }
      else if (all) console.log(`ok   [${x}] ${uid} ${q}  →  ${a.slice(0, 110)}`);
    }
  }
}
console.log(`${n - bad}/${n} answers pass the audit`); process.exit(bad ? 1 : 0);
