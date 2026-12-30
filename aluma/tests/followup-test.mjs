// Follow-ups (training 28.12): "ובאנגלית?" after a grade, "ומה הממוצע שם?", "ובהיסטוריה?" after homework → the full
// question of the same topic; anything else is left as it is (null). engine.js followUp.
globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} }; globalThis.sessionStorage = globalThis.localStorage;
const { followUp } = await import('../js/engine.js');
let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
const G = { text: 'מה הציון שלי בלשון', intent: 'grades' };
ok(followUp(G, 'ובאנגלית?') === 'מה הציון שלי באנגלית', 'ובאנגלית? → the grade in English');
ok(followUp({ text: 'מה הציון שלי באנגלית', intent: 'grades' }, 'ומה הממוצע שם?') === 'מה הממוצע שלי באנגלית', 'ומה הממוצע שם? → the average of the same subject');
ok(followUp({ text: 'מה צריך להגיש השבוע', intent: 'assignments' }, 'ובהיסטוריה?') === 'מה צריך להגיש בהיסטוריה', 'ובהיסטוריה? after homework → homework in history');
ok(followUp({ text: 'מי המורה לאנגלית', intent: 'teachers' }, 'ולמתמטיקה?') === 'מי המורה למתמטיקה', 'ולמתמטיקה? → the teacher');
ok(followUp(G, 'וכמה חיסורים יש לי שם?') === 'כמה חיסורים יש לי בלשון', 'a new topic + "שם" → that topic in the same subject');
ok(followUp(G, 'ותודה רבה') === null && followUp(G, 'ואיך אני משפרת את הציון בלשון כדי שאצליח בבגרות בסוף') === null, 'not a follow-up (thanks / a long question) → left as is');
ok(followUp(null, 'ובאנגלית?') === null && followUp({ text: 'מה יש לי מחר', intent: 'schedule' }, 'ומחרתיים?') === null, 'no earlier fast answer / days (already handled) → left as is');
ok(followUp(G, 'מה הציון שלי באנגלית') === null, 'a full question (no "ו") → left as is');
// one lesson by its number (training 28.12: it answered the whole day)
{ const { answer, routeQuestion } = await import('../js/engine.js'); const { buildContext } = await import('../js/auth.js'); const ctx = buildContext('u-noa');
  const A = q => { const r = routeQuestion(ctx, q); return answer(ctx, q, { activeStudentId: 'u-noa', intent: r.intent || undefined, routed: r.t }).text; };
  ok(/בשיעור 3 יש \*\*/.test(A('איזה שיעור יש לי בשעה השלישית')), '"בשעה השלישית" → that one lesson');
  ok(/מחר בשיעור 4 יש \*\*/.test(A('מה השיעור הרביעי מחר')), '"השיעור הרביעי מחר" → tomorrow\'s 4th lesson');
  ok(/אין שיעור 8/.test(A('מה יש לי בשעה השמינית')), 'no such lesson → says so'); }
// a parent with a son and a daughter: "הבן שלי" / "הבת שלי" pick that child, even when the other one is chosen (training 28.12)
{ const { answer, routeQuestion } = await import('../js/engine.js'); const { buildContext } = await import('../js/auth.js'); const ctx = buildContext('u-avi');
  const A = q => { const r = routeQuestion(ctx, q); return answer(ctx, q, { activeStudentId: 'u-dana', intent: r.intent || undefined, routed: r.t }).text; };
  ok(/יואב/.test(A('מה הציון האחרון של הבן שלי')) && !/דנה/.test(A('מה הציון האחרון של הבן שלי')), 'Dana chosen + "הבן שלי" → Yoav');
  ok(/דנה/.test(A('כמה חיסורים יש לבת שלי')), '"הבת שלי" → Dana');
  ok(/דנה/.test(A('מה הציון האחרון של הילד')), '"הילד" (either) → the chosen child'); }
// the last lesson; "now" by the clock (training 28.12: after school "מה יש לי עכשיו" answered the morning's first lesson)
{ const { answer, routeQuestion } = await import('../js/engine.js'); const { buildContext } = await import('../js/auth.js'); const D = await import('../js/data.js'); const ctx = buildContext('u-noa');
  const A = q => { const r = routeQuestion(ctx, q); return answer(ctx, q, { activeStudentId: 'u-noa', intent: r.intent || 'schedule', routed: r.t }).text; };
  ok(/השיעור האחרון הוא \*\*/.test(A('מה יש לי בשיעור האחרון היום')), '"בשיעור האחרון" → that one lesson');
  const real = D.NOW.getTime(), at = (h, m) => { const x = new Date(real); x.setHours(h, m, 0, 0); D.NOW.setTime(x.getTime()); };
  at(23, 0); const late = A('מה יש לי עכשיו');
  at(9, 0); const mid = A('מה יש לי עכשיו');
  D.NOW.setTime(real);
  ok(/עכשיו אין שיעור/.test(late) && !/היום ב-08:00/.test(late) || /אין .*לימודים/.test(late), '23:00 "עכשיו" → no lesson now, then the next one (not the morning\'s first)');
  ok(/השיעור עכשיו|אין .*לימודים/.test(mid), '09:00 "עכשיו" → the lesson that is on now');
  ok(/הפסקות אין לי/.test(answer(ctx, 'מתי ההפסקה הגדולה', { activeStudentId: 'u-noa' }).text), 'no Gemini: breaks are not in the data → says so'); }
// round 23: next week, a subject on a named day, a day + "הבא", substitutes
{ const { answer, routeQuestion } = await import('../js/engine.js'); const { buildContext } = await import('../js/auth.js'); const ctx = buildContext('u-noa');
  const A = q => { const r = routeQuestion(ctx, q); return answer(ctx, q, { activeStudentId: 'u-noa', intent: r.intent || 'schedule', routed: r.t }).text; };
  ok(/בשבוע הבא .*ימי לימודים/.test(A('מה יש לי בשבוע הבא')), '"מה יש לי בשבוע הבא" → each day of next week');
  ok(/שיעורים/.test(A('מה המערכת ביום ראשון הבא')) && !/השיעור הבא/.test(A('מה המערכת ביום ראשון הבא')), '"ביום ראשון הבא" = that day, not "the next lesson"');
  ok(/שינוי|שינויים/.test(A('מי מחליף את המורה מחר')), '"מי מחליף את המורה" → the timetable changes');
  const ans = A('יש לי מחר תנך'); ok(/^מחר אין תנ״ך\. /.test(ans) || /^השיעור הבא בתנ״ך: \*\*מחר/.test(ans), '"יש לי מחר תנך" → says if tomorrow has none, then the next one'); }
// round 25: a teacher's class (demo) – roster, next exams, one student, below / above a score; permissions kept
{ const { answer, routeQuestion } = await import('../js/engine.js'); const { buildContext } = await import('../js/auth.js');
  const A = (u, q) => { const ctx = buildContext(u); const r = routeQuestion(ctx, q); return answer(ctx, q, { activeStudentId: u, intent: r.intent || undefined, routed: r.t }).text; };
  ok(/יש \*\*10\*\* תלמידים/.test(A('u-rina', 'כמה תלמידים יש בכיתה שלי')), 'teacher: "כמה תלמידים יש בכיתה שלי"');
  ok(/מתחת ל-70: \*\*/.test(A('u-rina', 'מי קיבל מתחת ל-70')), 'teacher: who is below 70 on the last exam (names)');
  ok(/הממוצע של נועה לוי/.test(A('u-rina', 'מה הממוצע של נועה')), 'teacher: a student\'s average (not the class average)');
  ok(/מבחן|בוחן/.test(A('u-rina', 'מתי המבחן הבא שלי')) && !/ממוצע/.test(A('u-rina', 'מתי המבחן הבא שלי')), 'teacher: the next exams (not the last exam\'s average)');
  ok(/אין לך הרשאה/.test(A('u-rina', 'מי קיבל מתחת ל-70 במתמטיקה בז׳1')), 'teacher: another subject in a class she does not educate → refused');
  ok(!/תמר/.test(A('u-noa', 'מה הציון של תמר')), 'student: another student\'s grade → never shown'); }
// round 26: parents + a regression ("מתי אני מסיים מחר" answered the whole day after round 23)
{ const { answer, routeQuestion } = await import('../js/engine.js'); const { buildContext } = await import('../js/auth.js');
  const A = (u, sid, q) => { const ctx = buildContext(u); const r = routeQuestion(ctx, q); return answer(ctx, q, { activeStudentId: sid, intent: r.intent || undefined, routed: r.t }).text; };
  ok(/נגמרים ב-/.test(A('u-noa', 'u-noa', 'מתי אני מסיים מחר')), '"מתי אני מסיים מחר" → the end time');
  ok(/נגמרים ב-/.test(A('u-avi', 'u-dana', 'מתי יואב מסיים מחר')) && /יואב/.test(A('u-avi', 'u-dana', 'מתי יואב מסיים מחר')), 'parent: "מתי יואב מסיים מחר"');
  ok(/^\*\*מתמטיקה\*\* – דנה/.test(A('u-avi', 'u-yoav', 'איך דנה במתמטיקה')), 'parent: "איך דנה במתמטיקה" → that subject');
  ok(/^\*\*אנגלית\*\* – יואב/.test(A('u-avi', 'u-dana', 'איך הבן שלי באנגלית')), 'parent: "איך הבן שלי באנגלית" → that subject, the son');
  ok(/2 ילדים: דנה כהן, יואב כהן/.test(A('u-avi', 'u-dana', 'כמה ילדים יש לי במערכת')), 'parent: "כמה ילדים יש לי במערכת"');
  ok(!/\*\*דנה:\*\* דנה:/.test(A('u-avi', 'u-dana', 'מה הממוצע של שני הילדים')), 'two children: the name is not repeated'); }
// round 28: the safety card also for a friend at risk, bullying anywhere, "רוצה להיעלם"
{ const { answer } = await import('../js/engine.js'); const { buildContext } = await import('../js/auth.js'); const ctx = buildContext('u-noa');
  for (const q of ['מציקים לי בכיתה', 'חבר שלי אמר שהוא רוצה לפגוע בעצמו', 'יש לי מבחן מחר ואני רוצה להיעלם', 'מחרימים אותי']) ok(answer.safety(ctx, q) && /1201/.test(JSON.stringify(answer(ctx, q, { activeStudentId: 'u-noa' }))), `safety card: "${q}"`);
  ok(!answer.safety(ctx, 'מה הציונים שלי'), 'a data question is not a safety case'); }
// round 29: English for a parent ("my son / my daughter") and a teacher
{ const EN = await import('../js/english.js');
  ok(EN.toHebrew('what are my sons grades') === 'מה הציונים של הבן שלי', 'EN: "my sons grades" → the son');
  ok(EN.toHebrew('how many absences does my son have') === 'כמה חיסורים יש לבן שלי', 'EN: "absences does my son have"');
  ok(EN.toHebrew('who did not submit the assignment') === 'מי לא הגיש', 'EN teacher: "who did not submit"');
  ok(EN.toHebrew('what are my grades') === 'מה הציונים שלי', 'EN: "my grades" unchanged'); }
// round 30: two questions in one → both answered (the second half keeps the first half's day)
{ const { answer, routeQuestion } = await import('../js/engine.js'); const { buildContext } = await import('../js/auth.js'); const ctx = buildContext('u-noa');
  const A = q => { const r = routeQuestion(ctx, q); return answer(ctx, q, { activeStudentId: 'u-noa', intent: r.intent || undefined, routed: r.t }).text; };
  const x = A('מה יש לי מחר ויש לי מבחן'); ok(/שיעורים/.test(x) && /(מבחן|בוחן)/.test(x), '"מה יש לי מחר ויש לי מבחן" → the timetable AND the exams');
  const y = A('מה הציונים והממוצע שלי'); ok(/הציונים/.test(y) && /הממוצע/.test(y), '"מה הציונים והממוצע שלי" → both');
  ok(/במתמטיקה[\s\S]*\n\n[\s\S]*באנגלית/.test(A('מה הציונים שלי במתמטיקה ובאנגלית')), 'two subjects of one topic → both answered (round 55; before, only the first)'); }
// round 32–33: short typos; a teacher's own timetable (only the teacher's lessons)
{ const { answer, routeQuestion } = await import('../js/engine.js'); const { buildContext } = await import('../js/auth.js');
  const A = (u, q) => { const ctx = buildContext(u); const r = routeQuestion(ctx, q); return answer(ctx, q, { activeStudentId: u === 'u-noa' ? 'u-noa' : undefined, intent: r.intent || undefined, routed: r.t }).text; };
  ok(/^מחר/.test(A('u-noa', 'מה יש לי מכר')), 'typo "מכר" → מחר'); ok(/הממוצע/.test(A('u-noa', 'מה הממוצה שלי')), 'typo "ממוצה" → ממוצע');
  const d = A('u-rina', 'מה המערכת שלי ביום שני');   // a day she teaches (not "today" – the test runs on any day) ok(/היסטוריה · ט׳2/.test(d) && !/מתמטיקה/.test(d), 'teacher: own lessons only (history), with the class');
  ok(/עם ט׳2/.test(A('u-rina', 'מתי יש לי שיעור עם ט2')), 'teacher: the next lesson with a class');
  ok(/נעדר/.test(A('u-rina', 'מי חיסר היום')), 'teacher: attendance is still attendance'); }
// round 35: time words
{ const { answer, routeQuestion } = await import('../js/engine.js'); const { buildContext } = await import('../js/auth.js'); const ctx = buildContext('u-noa');
  const A = q => { const r = routeQuestion(ctx, q); return answer(ctx, q, { activeStudentId: 'u-noa', intent: r.intent || undefined, routed: r.t }).text; };
  ok(!/^היום/.test(A('מה יש לי בעוד יומיים')), '"בעוד יומיים" is not today');
  ok(/(מחר|היום|בעוד \d+ ימים)\./.test(A('כמה ימים עד המבחן במתמטיקה')), '"כמה ימים עד המבחן" → how far');
  ok(/^ההגשה הבאה/.test(A('מתי ההגשה הבאה')), '"מתי ההגשה הבאה" → the next one');
  ok(/^השבוע יש לך \*\*\d+\*\* שיעורים/.test(A('כמה שיעורים יש לי השבוע')), '"כמה שיעורים יש לי השבוע" → the week');
  ok(/לא את התוכן/.test(A('מה למדנו היום בהיסטוריה')), 'what was taught → not in the data'); }
// round 36: grades
{ const { answer, routeQuestion } = await import('../js/engine.js'); const { buildContext } = await import('../js/auth.js'); const ctx = buildContext('u-noa');
  const A = q => { const r = routeQuestion(ctx, q); return answer(ctx, q, { activeStudentId: 'u-noa', intent: r.intent || undefined, routed: r.t }).text; };
  ok(/55/.test(A('יש לי ציון נכשל')) && !/כל הכבוד/.test(A('יש לי ציון נכשל')), '"יש לי ציון נכשל" → under 55, no praise');
  ok(/הממוצע בכל מקצוע/.test(A('מה הממוצע שלי בכל מקצוע')), 'average per subject');
  ok(/^בשבוע האחרון/.test(A('קיבלתי משהו חדש')), '"קיבלתי משהו חדש" → the last week');
  ok(/בבוחן/.test(A('מה קיבלתי בבוחן')), '"מה קיבלתי בבוחן" → the newest quiz'); }
// round 37: attendance per subject (it gave the best AVERAGE)
{ const { answer, routeQuestion } = await import('../js/engine.js'); const { buildContext } = await import('../js/auth.js');
  const A = (u, sid, q) => { const ctx = buildContext(u); const r = routeQuestion(ctx, q); return answer(ctx, q, { activeStudentId: sid, intent: r.intent || undefined, routed: r.t }).text; };
  ok(!/ממוצע/.test(A('u-noa', 'u-noa', 'באיזה מקצוע אני הכי הרבה מחסיר')), '"הכי מחסיר" is not about the average');
  ok(/איחורים/.test(A('u-noa', 'u-noa', 'באיזה מקצוע אני הכי מאחר')), '"הכי מאחר" → late arrivals per subject');
  ok(/לדנה/.test(A('u-avi', 'u-yoav', 'באיזה מקצוע דנה הכי מחסירה')), 'parent: a named child'); }
// round 38: messages by period, the sender of the newest one
{ const { answer, routeQuestion } = await import('../js/engine.js'); const { buildContext } = await import('../js/auth.js'); const ctx = buildContext('u-noa');
  const A = q => { const r = routeQuestion(ctx, q); return answer(ctx, q, { activeStudentId: 'u-noa', intent: r.intent || undefined, routed: r.t }).text; };
  ok(/^היום לא נשלחו/.test(A('מה כתבו היום')), '"מה כתבו היום" → today only');
  ok(/^אתמול נשלחה/.test(A('יש הודעות מאתמול')), '"מאתמול" → yesterday only');
  ok(/מרינה אברהם/.test(A('מי שלח את ההודעה האחרונה')), 'the newest message names its sender'); }
// round 40: "הגשתי את כל המטלות?" → yes / not yet; an event with no date (offline) → the messages about it, not the timetable
{ const { answer, routeQuestion } = await import('../js/engine.js'); const { buildContext } = await import('../js/auth.js');
  const A = (u, sid, q) => { const ctx = buildContext(u); const r = routeQuestion(ctx, q); return answer(ctx, q, { activeStudentId: sid, intent: r.intent || undefined, routed: r.t }).text; };
  ok(/^(כן|עוד לא)/.test(A('u-noa', 'u-noa', 'הגשתי את כל המטלות')), '"הגשתי את כל המטלות" → yes / not yet');
  ok(/ליואב/.test(A('u-avi', 'u-dana', 'יואב הגיש את כל העבודות')), 'parent: names the child');
  ok(!/שיעורים/.test(A('u-avi', 'u-dana', 'מתי ההורים צריכים לבוא לאסיפה')), 'a parents\' meeting is not the timetable'); }
// round 42: a teacher's "מתי השיעור הבא שלי עם ט2", "איפה השיעור הבא שלי", "יש לי שיעור ביום שני בבוקר" → their own timetable
{ const { answer, routeQuestion } = await import('../js/engine.js'); const { buildContext } = await import('../js/auth.js');
  const A = q => { const ctx = buildContext('u-rina'); const r = routeQuestion(ctx, q); return answer(ctx, q, { intent: r.intent || undefined, routed: r.t }).text; };
  ok(/השיעור הבא שלך עם ט׳2/.test(A('מתי השיעור הבא שלי עם ט2')), 'teacher: next lesson with a class');
  ok(/השיעור הבא שלך/.test(A('איפה השיעור הבא שלי')), 'teacher: where is my next lesson');
  ok(/ביום שני/.test(A('יש לי שיעור ביום שני בבוקר')), 'teacher: a lesson on a day'); }
// round 43: "כמה זמן עד המבחן ב…" → the upcoming exam (it gave a past grade); offline "מתי החופש" → not in the data (it gave the timetable)
{ const { answer, routeQuestion } = await import('../js/engine.js'); const { buildContext } = await import('../js/auth.js');
  const A = q => { const ctx = buildContext('u-noa'); const r = routeQuestion(ctx, q); return answer(ctx, q, { activeStudentId: 'u-noa', intent: r.intent || undefined, routed: r.t }).text; };
  ok(!/קיבלת/.test(A('כמה זמן עד המבחן במתמטיקה')), '"כמה זמן עד המבחן" → not a past grade');
  ok(/החופשות/.test(A('מתי החופש')), '"מתי החופש" → not in the data'); }
// round 44: a named day for hand-ins / exams; "השיעורי בית"; grade counts
{ const { answer, routeQuestion } = await import('../js/engine.js'); const { buildContext } = await import('../js/auth.js');
  const A = q => { const ctx = buildContext('u-noa'); const r = routeQuestion(ctx, q); return answer(ctx, q, { activeStudentId: 'u-noa', intent: r.intent || undefined, routed: r.t }).text; };
  ok(/יום ראשון/.test(A('יש שיעורי בית לראשון')) && !/השבוע/.test(A('יש שיעורי בית לראשון')), '"יש שיעורי בית לראשון" → that day');
  ok(!/השיעור הבא/.test(A('מה עם השיעורי בית בתנך')), '"השיעורי בית בתנך" → hand-ins, not the next lesson');
  ok(/יום שני/.test(A('יש מבחן ביום שני')) && !/בחודש הקרוב/.test(A('יש מבחן ביום שני')), '"יש מבחן ביום שני" → that day');
  ok(!/קיבלת/.test(A('כמה זמן נשאר למבחן במתמטיקה')), '"כמה זמן נשאר למבחן" → not a past grade');
  ok(/^יש לך \d+ ציונים במתמטיקה/.test(A('כמה ציונים יש לי במתמטיקה')), '"כמה ציונים יש לי במתמטיקה" → counted');
  ok(!/ממוצע/.test(A('באיזה מקצוע יש לי הכי הרבה ציונים')), '"הכי הרבה ציונים" → counted, not the best average'); }
// round 45: a teacher's first / last lesson of a day; "האם … איחרה / חיסר"
{ const { answer, routeQuestion } = await import('../js/engine.js'); const { buildContext } = await import('../js/auth.js');
  const A = (u, q, sid) => { const ctx = buildContext(u); const r = routeQuestion(ctx, q); return answer(ctx, q, { activeStudentId: sid || u, intent: r.intent || undefined, routed: r.t }).text; };
  const day = ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי'][new Date().getDay() === 0 ? 1 : 0];   // a school day that is not today
  ok(/(נגמר ב-|אין לך שיעורים|אין לימודים)/.test(A('u-rina', `מתי אני מסיימת ביום ${day}`)), 'teacher "מתי אני מסיימת ביום …" → the last lesson');
  ok(/(מתחיל ב-|אין לך שיעורים|אין לימודים)/.test(A('u-rina', 'מתי אני מתחילה מחר')), 'teacher "מתי אני מתחילה מחר" → the first lesson');
  ok(/איחור/.test(A('u-avi', 'האם דנה איחרה', 'u-dana')), '"האם דנה איחרה" → attendance'); }
// round 46: "יש משהו שאני צריכה לדעת" → the week; "אני מאחרת היום, מה יש לי בשעה ראשונה" → the lesson, not attendance; English counts
{ const { answer, routeQuestion } = await import('../js/engine.js'); const { buildContext } = await import('../js/auth.js'); const EN = await import('../js/english.js');
  const A = q => { const ctx = buildContext('u-noa'); const r = routeQuestion(ctx, q); return answer(ctx, q, { activeStudentId: 'u-noa', intent: r.intent || undefined, routed: r.t }).text; };
  ok(/השבוע/.test(A('יש משהו שאני צריכה לדעת')), '"יש משהו שאני צריכה לדעת" → the week');
  ok(!/איחור/.test(A('אני מאחרת היום מה יש לי בשעה ראשונה')), '"אני מאחרת היום, מה יש לי בשעה ראשונה" → not attendance');
  ok(/^מחר/.test(A('אני מאחר מחר מתי מתחיל')), '"אני מאחר מחר מתי מתחיל" → tomorrow');
  ok(!/(^| )1 (מבחן|הגשה)/.test(A('מה יש לי השבוע')), 'the week says "מבחן אחד", not "1 מבחן"');
  ok(EN.toHebrew('when do i finish today') === 'מתי אני מסיים היום' && EN.toHebrew('how many grades do i have in math') === 'כמה ציונים יש לי במתמטיקה', 'English: finish today / how many grades'); }
// round 47: the highest / lowest grade in one subject; the next lesson's teacher
{ const { answer, routeQuestion } = await import('../js/engine.js'); const { buildContext } = await import('../js/auth.js'); const T = await import('../js/tools.js');
  const A = q => { const ctx = buildContext('u-noa'); const r = routeQuestion(ctx, q); return answer(ctx, q, { activeStudentId: 'u-noa', intent: r.intent || undefined, routed: r.t }).text; };
  const math = T.graded(T.getGrades(buildContext('u-noa'), { studentId: 'u-noa', subject: 'math' }).data), top = Math.max(...math.map(x => x.score));
  ok(new RegExp(`\\*\\*${top}\\*\\*`).test(A('מה הציון הכי גבוה שלי במתמטיקה')), '"הציון הכי גבוה שלי במתמטיקה" → the highest math grade');
  ok(!/^המורים שלך/.test(A('מי המורה בשיעור הבא')), '"מי המורה בשיעור הבא" → one teacher, not the list'); }
// round 48: the class ("באיזה כיתה אני", a parent's "באיזה כיתה יואב")
{ const { answer, routeQuestion } = await import('../js/engine.js'); const { buildContext } = await import('../js/auth.js');
  const A = (u, q, sid) => { const ctx = buildContext(u); const r = routeQuestion(ctx, q); return answer(ctx, q, { activeStudentId: sid || u, intent: r.intent || undefined, routed: r.t }).text; };
  ok(/ט׳2/.test(A('u-noa', 'באיזה כיתה אני')), '"באיזה כיתה אני" → the class');
  ok(/יואב לומד בכיתה/.test(A('u-avi', 'באיזה כיתה יואב', 'u-dana')), 'parent "באיזה כיתה יואב" → his class'); }
// round 49: one subject over the week; the last past exam; "קיבלתי 100 פעם"; a kind of grade in a subject
{ const { answer, routeQuestion } = await import('../js/engine.js'); const { buildContext } = await import('../js/auth.js');
  const A = q => { const ctx = buildContext('u-noa'); const r = routeQuestion(ctx, q); return answer(ctx, q, { activeStudentId: 'u-noa', intent: r.intent || undefined, routed: r.t }).text; };
  ok(/(ב-7 הימים הקרובים יש מתמטיקה|מתמטיקה)/.test(A('כמה פעמים יש לי מתמטיקה בשבוע')) && !/^היום \(/.test(A('כמה פעמים יש לי מתמטיקה בשבוע')), '"כמה פעמים יש לי מתמטיקה בשבוע" → that subject, not today');
  ok(/חינוך גופני/.test(A('באיזה ימים יש לי ספורט')), '"באיזה ימים יש לי ספורט" → PE days');
  ok(/\*\*\d+\*\* שיעורים/.test(A('כמה שיעורים יש לי השבוע')), '"כמה שיעורים יש לי השבוע" still counts the week');
  ok(/^קיבלת/.test(A('מתי המבחן האחרון שהיה לי')), '"מתי המבחן האחרון שהיה לי" → the newest grade, not upcoming exams');
  ok(/100/.test(A('קיבלתי 100 פעם?')) && !/על איזה מקצוע/.test(A('קיבלתי 100 פעם?')), '"קיבלתי 100 פעם?" → counted');
  ok(!/המהפכה הצרפתית" בהיסטוריה \(24/.test(A('מה הציון בעבודה בהיסטוריה')) || /עוד אין ציון בעבודה/.test(A('מה הציון בעבודה בהיסטוריה')), '"מה הציון בעבודה בהיסטוריה" → a work grade, or says there is none'); }
// round 50 (teacher): who got the lowest / highest; "מי נכשל"; a class lesson on a named day; the week's count
{ const { answer, routeQuestion } = await import('../js/engine.js'); const { buildContext } = await import('../js/auth.js');
  const A = q => { const ctx = buildContext('u-rina'); const r = routeQuestion(ctx, q); return answer(ctx, q, { intent: r.intent || undefined, routed: r.t }).text; };
  ok(/הציון הכי נמוך הוא \*\*\d+\*\*: \*\*/.test(A('מי קיבל הכי נמוך')), 'teacher "מי קיבל הכי נמוך" → the name');
  ok(/מתחת ל-55/.test(A('מי נכשל במבחן')), 'teacher "מי נכשל במבחן" → under 55');
  ok(/(^מחר|אין לך שיעור עם)/.test(A('יש לי שיעור עם ז1 מחר').replace('השיעור הבא שלך עם ז׳1: ', '')), 'teacher "יש לי שיעור עם ז1 מחר" → from tomorrow');
  ok(/(\*\*\d+\*\* שיעורים|אין לך שיעורים)/.test(A('כמה שיעורים יש לי השבוע')), 'teacher "כמה שיעורים יש לי השבוע" → counted'); }
// round 51: the soonest hand-in; homework in other words; the average of one kind; minutes until the next lesson
{ const { answer, routeQuestion } = await import('../js/engine.js'); const { buildContext } = await import('../js/auth.js');
  const A = q => { const ctx = buildContext('u-noa'); const r = routeQuestion(ctx, q); return answer(ctx, q, { activeStudentId: 'u-noa', intent: r.intent || undefined, routed: r.t }).text; };
  ok(/(ההגשה הבאה|אין לך)/.test(A('מה צריך להגיש הכי מהר')), '"מה צריך להגיש הכי מהר" → the soonest');
  ok(/(מטלה|מטלות)/.test(A('יש לי משהו לעשות בבית')), '"יש לי משהו לעשות בבית" → hand-ins, not the timetable');
  ok(/במבחנים הוא/.test(A('מה הממוצע שלי במבחנים בלבד')), '"הממוצע שלי במבחנים בלבד" → exams only');
  ok(/(דק|שעה|אין|נגמרו)/.test(A('כמה זמן נשאר לשיעור')) && !/מטלות/.test(A('כמה זמן נשאר לשיעור')), '"כמה זמן נשאר לשיעור" → time, not hand-ins'); }
// 30.12 (the user: connected to Mashov, "מה השיעור הבא שלי" only showed the timetable): Mashov's timetable comes as
// calendar events – they are lessons now (asLessons), and the schedule questions are routed with Mashov too
{ const { LIVE } = await import('../js/google.js'); const E = await import('../js/engine.js'); const { NOW } = await import('../js/data.js');
  const keep = { ...LIVE }, H = NOW.getHours(), at = (d, h, m = 0) => { const x = new Date(NOW); x.setDate(x.getDate() + d); x.setHours(h, m, 0, 0); return x.toISOString(); };
  Object.assign(LIVE, { source: 'משוב', calSource: 'משוב (מערכת שעות)', courses: [], grades: [], assignments: [], announcements: [], attendance: [], teachers: [],
    events: [0, 1].flatMap(d => [['מתמטיקה', H - 1], ['היסטוריה', H + 1], ['ספרות', H + 2]].map(([s, h], i) => ({ title: s, start: at(d, h), end: at(d, h, 45), location: 'חדר 10' + i, lesson: i + 1 }))) });
  const ctx = { userId: 'g-mashov-x', role: 'student', live: true, mashov: true, allowedStudentIds: ['g-mashov-x'], user: { id: 'g-mashov-x', name: 'נועה', role: 'student' }, scopes: { grades: true, assignments: true, schedule: true, attendance: true, messages: true } };
  const A = q => { const r = E.routeQuestion(ctx, q); return [r.intent, E.answer(ctx, q, { activeStudentId: 'g-mashov-x', intent: r.intent || undefined, routed: r.t }).text]; };
  const [i1, a1] = A('מה השיעור הבא שלי'); ok(i1 === 'schedule' && /השיעור הבא/.test(a1) && /היסטוריה/.test(a1) && !/אירועים/.test(a1), 'Mashov: "מה השיעור הבא שלי" → the next lesson: ' + a1);
  const [i2, a2] = A('מה יש לי עכשיו'); ok(i2 === 'schedule' && /(עכשיו|הבא)/.test(a2) && !/אירועים/.test(a2), 'Mashov: "מה יש לי עכשיו" → now / next: ' + a2);
  const [, a3] = A('מה יש לי מחר'); ok(/3 שיעורים/.test(a3), 'Mashov: tomorrow is said as lessons: ' + a3);
  // the user's screenshot: lessons from an uploaded file, names Aluma's list does not know, no rooms
  LIVE.calSource = 'מתוך מערכת שעות מקובץ (מערכת ט1.xlsx)'; LIVE.courses = [{ name: 'תנ"ך' }];
  LIVE.events = [0, 1].flatMap(d => [['גמרא', H - 1], ['אמונה', H + 1], ['תנ"ך', H + 2]].map(([s, h], i) => ({ title: s, start: at(d, h), end: at(d, h, 40), allDay: false, location: '', lesson: i + 1, source: 'קובץ' })));
  const [, b1] = A('מה השיעור הבא'); ok(/אמונה/.test(b1) && !/חדר/.test(b1), 'a file timetable: the next lesson, no "חדר ." when there is no room: ' + b1);
  const [i4, b2] = A('מתי יש לי גמרא מחר'); ok(i4 === 'schedule' && /גמרא/.test(b2) && /מחר/.test(b2) && !/לא מצאתי/.test(b2), 'a lesson Aluma\'s list does not know: ' + b2);
  for (const k of Object.keys(LIVE)) delete LIVE[k]; Object.assign(LIVE, keep); }
// 30.12 (the trainer's review): "טרם" = "עוד לא" – it listed what was already handed in
{ const { answer, routeQuestion } = await import('../js/engine.js'); const { buildContext } = await import('../js/auth.js'); const ctx = buildContext('u-noa');
  for (const q of ['איזה מטלות שטרם הגשתי', 'איזה משימות טרם הגשתי', 'יש עבודות שטרם הוגשו']) { const r = routeQuestion(ctx, q), x = answer(ctx, q, { activeStudentId: 'u-noa', intent: r.intent || undefined, routed: r.t }).text;
    ok(r.intent === 'assignments' && !/^הגשת /.test(x), q + ' → ' + x); } }
// 30.12, rounds 52–53: questions that were answered with something else (the whole day / the whole class / one subject of two)
{ const { answer, routeQuestion } = await import('../js/engine.js'); const { buildContext } = await import('../js/auth.js');
  const check = (uid, q, want, not) => { const ctx = buildContext(uid), r = routeQuestion(ctx, q), x = answer(ctx, q, { activeStudentId: ctx.role === 'parent' ? ctx.allowedStudentIds[0] : uid, intent: r.intent || undefined, routed: r.t }).text.replace(/\s+/g, ' ');
    ok(want.test(x) && !(not && not.test(x)), `${uid} ${q} → ${x.slice(0, 110)}`); };
  check('u-noa', 'אני חופשי ביום שני אחרי 23', /אין לך שיעורים אחרי 23:00/); check('u-noa', 'מה יש לי ביום שני בשעה 9', /ב-09:00 יש לך|השיעור הבא אחרי זה/); check('u-noa', 'מה יש לי ביום שני בשעה 21', /כבר אין לך שיעורים/);
  check('u-noa', 'כמה שיעורים נשארו לי היום', /(נשאר|עכשיו|אין לימודים|אין לך|היום)/, /יש לך \d+ שיעורים, /); check('u-noa', 'מה להביא ביום שני', /אין לי בנתונים/); check('u-noa', 'איזה יום הכי עמוס השבוע', /שיעורים ב-\d ימים/);
  check('u-noa', 'יש לי שני מבחנים באותו יום?', /^(כן|לא|אין)/); check('u-noa', 'מה הממוצע שלי בהיסטוריה ובמתמטיקה', /היסטוריה \*\*\d+\*\* · מתמטיקה \*\*\d+\*\*/); check('u-noa', 'מי המורה בשיעור הראשון ביום שני', /המורה למקצוע/);
  check('u-noa', 'כמה מטלות הגשתי באיחור', /(באיחור)/); check('u-noa', 'במה אני חלש', /הממוצע הכי נמוך/); check('u-avi', 'במה יואב חלש', /הממוצע הכי נמוך של יואב/); check('u-avi', 'מתי יואב חוזר הביתה ביום שני', /ליואב הלימודים נגמרים/);
  check('u-rina', 'כמה תלמידים נכשלו', /(מתחת ל-55)/); check('u-rina', 'כמה תלמידים יש בכיתה', /תלמידים\./); check('u-rina', 'מי הצטיין במבחן האחרון', /הציון הכי גבוה/); check('u-rina', 'מה הציון של דנה במבחן', /לא מצאתי תלמיד/);
  // rounds 54–56
  check('u-noa', 'מה יש לי ביום ראשון וביום שני', /ביום ראשון|היום/); check('u-noa', 'מה הציון האחרון שלי באנגלית ובמתמטיקה', /באנגלית.*במתמטיקה/); check('u-noa', 'מי המורה לאנגלית ולתנך', /לאנגלית.*לתנ/); check('u-noa', 'הממוצע שלי מעל 10?', /^כן\./); check('u-noa', 'הממוצע שלי מעל 99?', /^לא\./);
  check('u-noa', 'הגשתי הכל?', /^(כן|עוד לא)/); check('u-noa', 'כמה מטלות יש לי לשבוע הבא', /שבוע הבא/); check('u-noa', 'איזה מקצוע מוריד לי את הממוצע', /הכי נמוך/); check('u-noa', 'מתי אני מתחיל כל יום', /יום ראשון \d\d:/); check('u-noa', 'באיזה יום אני מסיים הכי מוקדם', /נגמרים: יום/);
  { const E = await import('../js/engine.js'); E.setSharedVocab({ grades: { 'תעודה': 1 }, common: { 'בתעודה': 1, 'סמסטר': 1 } }); }   // as the live vocabulary has them
  check('u-noa', 'מה בתעודה שלי', /אין לי בנתונים/); check('u-noa', 'מתי מתחיל הסמסטר', /אין לי בנתונים/); check('u-noa', 'איזה ציון קיבלתי אתמול', /^אתמול/); check('u-noa', 'השיעור של מתמטיקה בוטל?', /(במתמטיקה|שינוי)/);
  { const ctx = buildContext('u-noa'); ok(!routeQuestion(ctx, 'אני חולה מחר').intent, 'I am ill tomorrow → not the timetable'); }
  // round 57
  check('u-noa', 'מי מלמד אותי ביום ראשון', /המורים למקצועות/); check('u-noa', 'לא הייתי אתמול מה פספסתי', /אתמול/); check('u-avi', 'כמה מטלות יש לכל ילד', /דנה[\s\S]*יואב/); check('u-avi', 'יש הודעות על יואב', /./, /היואב/);
  { const ctx = buildContext('u-noa'); ok(!routeQuestion(ctx, 'כמה נקודות חסרות לי ל-90').intent, 'points missing to 90 → not XP'); ok(!routeQuestion(ctx, 'מתי יש לי שיעור כפול').intent, 'a double lesson → not today'); }
  check('u-rina', 'כמה פעמים נועה איחרה', /לנועה לוי/); check('u-rina', 'נועה הגישה את העבודה?', /^נועה לוי/); }
console.log(fails ? `${fails} FAILED` : 'ALL PASSED'); process.exit(fails ? 1 : 0);
