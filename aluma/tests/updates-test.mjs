// Automatic updates: what counts as new. Run: node aluma/tests/updates-test.mjs
const { changes, sinceVisit } = await import('../js/updates.js');
let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
const T0 = '2026-12-20T08:00:00.000Z', T1 = '2026-12-20T08:05:00.000Z', OLD = '2026-11-01T08:00:00Z', NEW = '2026-12-20T08:03:00Z';
const course = (id, o = {}) => ({ id, name: `כיתה ${id}`, role: 'student', workLoaded: true, annLoaded: true, link: 'https://classroom.google.com/c/1', ...o });
const work = (id, o = {}) => ({ id, courseId: '1', subject: 'היסטוריה', title: `עבודה ${id}`, due: '2026-12-25T20:00:00.000Z', created: OLD, link: 'https://classroom.google.com/a', ...o });
const grade = (id, score, o = {}) => ({ id, courseId: '1', subject: 'היסטוריה', title: `עבודה ${id}`, score, max: 100, date: OLD, gradedAt: OLD, ...o });
const ann = (id, o = {}) => ({ id, courseId: '1', subject: 'היסטוריה', body: 'שלום', date: OLD, created: OLD, ...o });
const ev = (id, start, o = {}) => ({ id, title: 'טיול', start, created: OLD, own: false, series: null, ...o });
const data = (o = {}) => ({ courses: [course('1')], assignments: [work('a')], grades: [grade('a', 80)], announcements: [ann('n')], events: null, fetchedAt: T0, ...o });
const diff = (a, b) => changes(data(a), data({ fetchedAt: T1, ...b })).map(x => x.text);
const one = (r, re, m) => ok(r.length === 1 && re.test(r[0]), `${m}${r.length === 1 && re.test(r[0]) ? '' : ' – ' + JSON.stringify(r)}`);
const none = (r, m) => ok(r.length === 0, `${m}${r.length ? ' – ' + JSON.stringify(r) : ''}`);

none(diff({}, {}), 'nothing changed → no updates');
one(diff({}, { assignments: [work('a'), work('b')] }), /^מטלה חדשה/, 'a new assignment (also one written long ago and posted now)');
one(diff({}, { grades: [grade('a', 80), grade('b', 91)] }), /^ציון חדש.*91 מתוך 100/, 'a new grade');
one(diff({}, { grades: [grade('a', 85)] }), /^ציון עודכן.*85/, 'a grade that changed');
one(diff({}, { assignments: [work('a', { due: '2026-12-28T20:00:00.000Z' })] }), /^מועד ההגשה השתנה/, 'a due date that moved');
one(diff({}, { announcements: [ann('n'), ann('m', { date: NEW, created: NEW })] }), /^הודעה חדשה/, 'a new announcement');
none(diff({}, { announcements: [ann('older')] }), 'an old announcement that came back into the last 10 is not new');
one(diff({}, { courses: [course('1'), course('2')], assignments: [work('a'), work('x', { courseId: '2' }), work('y', { courseId: '2' })] }), /^נוספת לכיתה חדשה/, 'joining a class is one update, not one for each old assignment');
none(diff({ courses: [course('1', { role: 'teacher' })] }, { courses: [course('1', { role: 'teacher' })], assignments: [work('a'), work('b')] }), 'a class the user teaches: their own assignment is not news');
none(diff({ courses: [course('1', { workLoaded: false })], assignments: [], grades: [] }, {}), 'work that failed to load the first time is not all "new" later');

const E = (list, o) => ({ events: list, ...o }), D1 = '2026-12-22T10:00:00Z', D2 = '2026-12-22T12:00:00Z', W1 = '2026-12-29T10:00:00Z', W2 = '2026-12-29T12:00:00Z';
one(diff(E([]), E([ev('1', D1, { created: NEW })])), /^אירוע חדש/, 'a new calendar event');
none(diff(E([]), E([ev('1', W1)])), 'an old event that enters the two-week window is not new');
none(diff(E([]), E([ev('1', D1, { created: NEW, own: true })])), 'an event the user added is not news');
one(diff(E([ev('1', D1)]), E([ev('1', D2)])), /^אירוע הוזז/, 'an event that moved');
none(diff(E([ev('1', '2026-12-22T10:00:00Z')]), E([ev('1', '2026-12-22T12:00:00+02:00')])), 'the same time written another way did not move');
one(diff(E([ev('1', D1)]), E([])), /^אירוע ירד/, 'an event that was removed');
none(diff(E([ev('1', '2026-12-20T08:02:00Z')]), E([])), 'an event that already started is not "removed"');
one(diff(E([ev('s1', D1, { series: 's' }), ev('s2', W1, { series: 's' })]), E([ev('s1b', D2, { series: 's' }), ev('s2b', W2, { series: 's' })])), /^אירוע הוזז/, 'a weekly series that moved is one update');
none(diff(E(null), E([ev('1', D1)])), 'connecting the calendar does not announce everything in it');

const back = sinceVisit(data({ assignments: [work('a'), work('b', { created: NEW })], grades: [grade('a', 80), grade('b', 91, { gradedAt: NEW })] }), T0);
ok(back.length === 2, 'next visit: only what was created or graded since the last time');
ok(back.every(x => !/91/.test(x.popup)) && back.some(x => /91/.test(x.text)), 'the browser notification does not show the grade, the panel does');
ok(sinceVisit(data({ assignments: [work('b', { created: NEW, link: 'javascript:alert(1)' })] }), T0)[0].link === null, 'only https links');
console.log(fails ? `${fails} FAILED` : 'ALL PASSED'); process.exit(fails ? 1 : 0);
