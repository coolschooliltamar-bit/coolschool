// "חזרתי ממחלה" (js/catchup.js): which sentences ask for it, which days, and what is collected. Run: node aluma/tests/catchup-test.mjs
let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
const mem = {}; globalThis.localStorage = { getItem: k => mem[k] ?? null, setItem: (k, v) => { mem[k] = String(v); }, removeItem: k => { delete mem[k]; } };
const RealDate = Date, FIXED = new RealDate(2026, 11, 30, 10, 0).getTime();   // a Wednesday, 30.12
globalThis.Date = class extends RealDate { constructor(...a) { super(...(a.length ? a : [FIXED])); } static now() { return FIXED; } };
const C = await import('../js/catchup.js');
const { buildContext } = await import('../js/auth.js');
const { LIVE } = await import('../js/google.js');
const noa = buildContext('u-noa'), avi = buildContext('u-avi');

for (const t of ['חזרתי ממחלה', 'הייתי חולה', 'הייתי חולה אתמול', 'אני חולה', 'לא הייתי ביום שני מה פספסתי', 'הייתי חולה, מה פספסתי?', 'מה החסרתי כשהייתי חולה', 'מה אני צריכה להשלים', 'לא הייתי אתמול מה פספסתי'])
  ok(C.isCatchupRequest(noa, t), `asks: "${t}"`);
ok(C.isCatchupRequest(avi, 'דנה הייתה חולה אתמול'), 'a parent: "דנה הייתה חולה אתמול"');
for (const t of ['אני חולה מחר', 'תנסחי למורה שאני חולה היום', 'תבקשי הצדקה על החיסורים בגלל שהייתי חולה', 'דנה הייתה חולה כל היום ב-28.12, יש אישור הורים', 'הייתי אצל רופא אתמול', 'איך מבקשים הצדקה אם הייתי חולה', 'מה קיבלתי במבחן כשהייתי חולה', 'מה החיסורים שלי', 'מה יש לי מחר'])
  ok(!C.isCatchupRequest(noa, t), `not: "${t}"`);
ok(!C.isCatchupRequest(buildContext('u-rina'), 'הייתי חולה'), 'not for a teacher');

const days = t => C.daysFrom(noa, 'u-noa', t);
ok(days('הייתי חולה אתמול').join() === '2026-12-29', 'אתמול');
ok(days('אני חולה').join() === '2026-12-30', '"אני חולה" = today');
ok(days('הייתי חולה ביום שני').join() === '2026-12-28', 'ביום שני');
ok(days('הייתי חולה מראשון עד שלישי').join() === '2026-12-27,2026-12-28,2026-12-29', 'a range');
ok(days('הייתי חולה 28.12').join() === '2026-12-28', 'a date with a dot');
ok(days('הייתי חולה שלושה ימים').join() === '2026-12-27,2026-12-28,2026-12-29', 'three days');
ok(days('הייתי חולה יומיים').join() === '2026-12-28,2026-12-29', 'two days');
ok(days('חזרתי ממחלה').length >= 1, 'no day said: a day is still chosen');

let b = C.build(noa, { studentId: 'u-noa', days: ['2026-12-28', '2026-12-29'] });
ok(b.perDay.length === 2 && b.perDay.every(d => d.lessons.length), 'demo: the lessons of each day');
let threw = false; try { C.build(noa, { studentId: 'u-dana-x', days: ['2026-12-29'] }); b = C.build(noa, { studentId: 'u-other', days: ['2026-12-29'] }); threw = !b.due.length && !b.messages.length && !b.absences.length; } catch { threw = true; }
ok(threw, 'another student: nothing of theirs is collected');

// a Mashov account: a past day has no dated lessons – the weekly timetable is used; homework of that day is listed
const ev = (day, h, title) => ({ title, start: new RealDate(2027, 0, day, h).toISOString(), end: new RealDate(2027, 0, day, h + 1).toISOString(), allDay: false, lesson: h - 7 });
Object.assign(LIVE, { source: 'משוב', events: [ev(4, 8, 'מתמטיקה'), ev(4, 9, 'אנגלית'), ev(11, 8, 'מתמטיקה')], grades: [], assignments: [], announcements: [], attendance: [{ status: 'absent', day: '2026-12-28', date: '2026-12-28', subject: 'אנגלית', justified: false }],
  lessonNotes: [{ day: '2026-12-28', subject: 'מתמטיקה', task: 'עמוד 12' }, { day: '2026-12-21', subject: 'מתמטיקה', task: 'ישן' }] });
const live = { userId: 'g-m', role: 'student', live: true, mashov: true, allowedStudentIds: ['g-m'], user: { name: 'נועה' }, scopes: {} };
ok(C.lessonsOn(live, 'g-m', '2026-12-28').map(l => l.subject).join() === 'מתמטיקה,אנגלית', 'Mashov: a past Monday = the next Monday of the weekly timetable, once');
b = C.build(live, { studentId: 'g-m', days: ['2026-12-28'] }, { alerts: [{ info: { day: '2026-12-28', summary: 'שיעור בוטל' } }, { info: { day: '2026-12-27', summary: 'אחר' } }] });
ok(b.perDay[0].notes.map(n => n.task).join() === 'עמוד 12', 'only the homework written on the missed day');
ok(b.absences.length === 1 && b.updates.join() === 'שיעור בוטל', 'the absence to justify and that day\'s update');
ok(C.daysFrom(live, 'g-m', 'חזרתי ממחלה').join() === '2026-12-28', 'no day said: the unjustified absence\'s day');

console.log(fails ? `${fails} FAILED` : 'ALL PASSED'); process.exit(fails ? 1 : 0);
