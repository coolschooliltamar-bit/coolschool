// The actions of 31.12 (src/actions.js) – invented data only. The first part runs on the mock; the second sends the real
// client to a pretend Mashov (a fetch written here) and checks the exact addresses and bodies.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MashovClient } from '../src/client.js';
import { AuthManager, loginEither } from '../src/auth.js';
import { MockClient, MOCK_USERS, resetMock } from '../src/mock.js';
import { toLive, changesMap } from '../src/live.js';
import { act, htmlToText, ymd, isAction } from '../src/actions.js';
import { sendJustifications } from '../src/justify.js';
import { forStudent } from '../src/actions.js';

const login = async (user, opts = {}) => { resetMock(); const tried = []; const auth = await loginEither({ mock: true, username: user }, { make: c => { tried.push(c.app); return new AuthManager(c, { client: new MockClient({ username: user, ...opts }) }); } }); return { state: { auth, other: null }, tried }; };
const rejects = (p, re) => assert.rejects(p, e => { assert.match(e.message, re); assert.ok(!e.isAuth, 'never looks like an ended login'); return true; });

test('login: the students\' application first, the staff\'s only after a refusal, once each', async () => {
  assert.deepEqual((await login('1')).tried, ['students']);
  const t = await login(MOCK_USERS.teacher); assert.deepEqual(t.tried, ['students', 'teachers']); assert.equal(t.state.auth.client.session.role, 'teacher');
  let n = 0; const wrong = { ensure: async () => { n++; const { MashovError } = await import('../src/client.js'); throw new MashovError('שגויים', { status: 401 }); } };
  await assert.rejects(loginEither({}, { make: () => wrong }), /שגויים/); assert.equal(n, 2);
  n = 0; await assert.rejects(loginEither({}, { app: 'teachers', make: () => wrong })); assert.equal(n, 1, 'a known role: one try');
  n = 0; await assert.rejects(loginEither({}, { make: () => ({ ensure: async () => { n++; throw new Error('no net'); } }) }), /no net/); assert.equal(n, 1, 'no internet is not a refusal');
});

test('parent: every child with its own data, and who the parent is', async () => {
  const { state } = await login(MOCK_USERS.parent), d = await toLive(state.auth);
  assert.equal(d.account.role, 'parent'); assert.equal(d.account.name, 'גלית לדוגמה');
  assert.deepEqual(d.account.kids.map(k => k.name), ['דנה לדוגמה', 'יואב לדוגמה']);
  assert.equal(d.account.kids[0].cls, 'ט׳2'); assert.equal(d.profile.name, 'דנה לדוגמה');
  assert.equal(d.kids[1].data.grades.length, 1); assert.equal(d.kids[1].data.grades[0].score, 64); assert.ok(d.grades.length > 1);
  assert.notEqual(d.account.sub, d.profile.sub);
  await rejects(act(state, 'requests', { student: 'someone-else' }), /לא מופיע/);
});
test('a student stays exactly as before: no account / kids fields', async () => {
  const { state } = await login('1'), d = await toLive(state.auth);
  assert.equal(d.account, undefined); assert.equal(d.kids, undefined); assert.ok(d.behaviour.some(b => b.name === 'השתתפות פעילה')); assert.ok(d.attendance.every(a => a.status));
});

test('timetable changes: marked, added, cancelled – and nothing when the school does not show them', async () => {
  const { state } = await login('1', { options: { changes: true } }), d = await toLive(state.auth);
  const by = k => d.events.filter(e => e.mchange && e.mchange.kind === k);
  assert.equal(by('sub').length, 1); assert.match(by('sub')[0].mchange.note, /דורית לוין/); assert.equal(by('sub')[0].title, 'מתמטיקה');
  assert.equal(by('cancelled')[0].title, 'אנגלית'); assert.equal(by('extra')[0].title, 'תגבור מדעים');
  assert.equal(changesMap({ isEnabled: false, changes: [{ action: 2 }] }).size, 0);
});

test('message: full text, no HTML, attachments; a file is downloaded', async () => {
  const { state } = await login('1'), m = await act(state, 'message', { id: 'c1' });
  assert.match(m.messages[0].text, /הטיול יוצא ביום ראשון ב-7:30/); assert.match(m.messages[0].text, /מים & כריך/); assert.match(m.messages[0].text, /לפרטים \(https:\/\/example\.org\/tiyul\)/);
  assert.ok(!/[<>]|__evil/.test(m.messages[0].text)); assert.equal(m.messages[0].files[0].name, 'אישור הורים.pdf');
  const f = await act(state, 'file', { message: 'm1', file: 'f1', name: 'אישור הורים.pdf' }); assert.match(atob(f.data), /^%PDF/);
  assert.equal((await act(state, 'message', { id: 'c2' })).noReply, true);
  assert.equal(htmlToText('&lt;b&gt; a<br>b &#1488;'), '<b> a\nb א');
});

test('sending a message: only to Mashov\'s own list, and "ok" only when it is really there', async () => {
  const { state } = await login('1'), r = await act(state, 'recipients');
  assert.deepEqual(r.recipients.map(x => x.name), ['רינה אברהם', 'משה דוד']); assert.equal(r.recipients[0].in, 'מורים');
  const s = await act(state, 'send', { to: [r.recipients[0].key], subject: 'שאלה', body: 'שלום,\nמתי המבחן? <b>' });
  assert.equal(s.ok, true); assert.deepEqual(s.to, ['מורים/רינה אברהם']);
  const back = await act(state, 'message', { id: s.conversation }); assert.equal(back.messages[0].mine, true); assert.equal(back.messages[0].text, 'שלום,\nמתי המבחן? <b>');
  await rejects(act(state, 'send', { to: ['User|User|nobody'], subject: 'x', body: 'y' }), /נמענ|לשלוח/); await rejects(act(state, 'send', { to: [r.recipients[0].key, 'x'], subject: 'x', body: 'y' }), /נמענים/);
  await rejects(act(state, 'send', { to: [r.recipients[0].key], subject: '', body: 'y' }), /נושא/); await rejects(act(state, 'send', { to: [], subject: 'x', body: 'y' }), /למי/);
  const rep = await act(state, 'send', { reply: 'c1', body: 'תודה' }); assert.equal(rep.ok, true); assert.deepEqual(rep.to, ['רינה אברהם']); assert.equal((await act(state, 'message', { id: 'c1' })).messages.length, 2);
  await rejects(act(state, 'send', { reply: 'c2', body: 'תודה' }), /חסם/);
  state.auth.client.sendMail = async () => ({});            // Mashov "answers 200" but nothing was sent
  assert.equal((await act(state, 'send', { to: [r.recipients[0].key], subject: 'א', body: 'ב' })).ok, false);
  await act(state, 'recall', { id: s.id }); await rejects(act(state, 'message', { id: 'nope' }), /404/);
});
test('the school closed outgoing mail: said, and nothing is asked from Mashov', async () => {
  const { state } = await login('1', { options: { outgoingMail: false } });
  assert.equal((await act(state, 'recipients')).allowed, false); await rejects(act(state, 'send', { reply: 'c1', body: 'x' }), /לא פתח/);
});

test('justification requests: status, and a file that is checked to be there', async () => {
  const { state } = await login('1'); let r = await act(state, 'requests');
  assert.deepEqual(r.requests.map(x => x.status), ['approved', 'rejected']); assert.equal(r.requests[0].kind, 'אישור רפואי');
  const out = await act(state, 'request-file', { id: 91, file: { name: 'a/b.pdf', type: 'application/pdf', data: btoa('x') } }); assert.equal(out.ok, true);
  assert.deepEqual((await act(state, 'requests')).requests[1].files, ['a_b.pdf']);
  await rejects(act(state, 'request-file', { id: 777, file: { name: 'a', data: btoa('x') } }), /לא נמצאה/); await rejects(act(state, 'request-file', { id: 91, file: {} }), /קובץ/);
  state.auth.client.uploadJustificationFile = async () => ({}); assert.equal((await act(state, 'request-file', { id: 91, file: { name: 'c', data: btoa('x') } })).ok, false);
});

test('a trip: only a parent, for the chosen child, before the last day', async () => {
  const { state } = await login(MOCK_USERS.parent), kids = state.auth.client.session.kids;
  const l = await act(state, 'activities', { student: kids[1].guid }); assert.deepEqual(l.activities.map(a => [a.title, a.closed]), [['סיור במוזיאון', true], ['טיול שנתי לצפון', false]]);
  await rejects(act(state, 'answer-activity', { student: kids[1].guid, id: 31, answer: 'yes' }), /טלפון/);
  await rejects(act(state, 'answer-activity', { student: kids[1].guid, id: 31, answer: 'health', answers: { 1: '0' } }), /מגבלה/);
  await rejects(act(state, 'answer-activity', { student: kids[1].guid, id: 32, answer: 'yes' }), /עבר/);
  assert.equal((await act(state, 'answer-activity', { student: kids[1].guid, id: 31, answer: 'yes', answers: { 1: '03-0000000' } })).ok, true);
  assert.equal((await act(state, 'activities', { student: kids[1].guid })).activities[1].answer, 'yes');
  assert.equal((await act(state, 'activities', { student: kids[0].guid })).activities[1].answer, null, 'the other child is untouched');
  const st = (await login('1')).state; await rejects(act(st, 'answer-activity', { id: 31, answer: 'yes' }), /רק הורה/);
});

test('teacher: the day with fill-ins, attendance, topic and homework – read again after saving', async () => {
  const { state } = await login(MOCK_USERS.teacher), day = ymd(new Date());
  const d = await toLive(state.auth); assert.equal(d.profile.role, 'teacher'); assert.ok(d.events.some(e => /ספרות ח׳2 – מילוי מקום/.test(e.title))); assert.deepEqual(d.grades, []);
  assert.ok(!JSON.stringify(d).includes('דמיוני'), 'no student names in the data the rest of Aluma sees');
  const t = await act(state, 'teacher-day', { day }); assert.deepEqual(t.lessons.map(l => l.lesson), [1, 2, 3]); assert.equal(t.lessons[1].fillIn, true);
  const q = { groupId: 501, day, lesson: 1 }, l = await act(state, 'lesson', q); assert.equal(l.reported, false); assert.deepEqual(l.kinds.map(k => k.name), ['חיסור', 'איחור', 'השתתפות פעילה']); assert.equal(l.students.length, 3);
  const [a, b] = l.students;
  assert.equal((await act(state, 'save-lesson', { ...q, topic: 'הכנסת', homework: 'עמוד 12', marks: { [a.id]: [1] }, had: l.had })).ok, true);
  const l2 = await act(state, 'lesson', q); assert.equal(l2.reported, true); assert.equal(l2.topic, 'הכנסת'); assert.deepEqual(l2.students[0].events, [1]);
  await rejects(act(state, 'save-lesson', { ...q, topic: 'x', marks: {}, had: l.had }), /השתנה/);
  await rejects(act(state, 'save-lesson', { ...q, day: '2099-01-01', marks: {} }), /עוד לא היה/);
  // what Aluma does not show is kept: a hidden kind of event, a remark, an approved justification
  const c = state.auth.client, raw = { lessonLog: { ...(await c.findLesson(501, day, 1)), files: ['x'], lessonTopicCode: 7 }, achvaEvents: [{ studentGuid: a.id, eventCode: 1, justified: 3 }, { studentGuid: b.id, eventCode: 40, justified: -1 }], achvaRemarks: [{ studentGuid: b.id, remarkText: 'עזר לחבר' }] };
  await c.saveLesson(raw); let sent; const save = c.saveLesson.bind(c); c.saveLesson = x => { sent = x; return save(x); };
  assert.equal((await act(state, 'save-lesson', { ...q, topic: 'הכנסת', homework: 'עמוד 12', marks: { [a.id]: [1], [b.id]: [2] } })).ok, true);
  assert.equal(sent.achvaEvents.find(e => e.studentGuid === a.id).justified, 3); assert.ok(sent.achvaEvents.some(e => e.eventCode === 40)); assert.equal(sent.achvaRemarks[0].remarkText, 'עזר לחבר'); assert.equal(sent.lessonLog.lessonTopicCode, 7); assert.deepEqual(sent.lessonLog.files, ['x']);
  c.saveLesson = async () => ({}); assert.equal((await act(state, 'save-lesson', { ...q, topic: 'אחר', homework: '', marks: {} })).ok, false, '"200" with nothing saved is not a success');
  c.teacherEvents = async () => [{ code: 1, name: 'חיסור', mandatoryGroupId: 1 }, { code: 5, name: 'נוכח', mandatoryGroupId: 1 }];
  await rejects(act(state, 'save-lesson', { ...q, marks: { [a.id]: [5] } }), /דורש לסמן/);
  const st = (await login('1')).state; for (const n of ['teacher-day', 'lesson', 'save-lesson']) await rejects(act(st, n, q), /רק לחשבון מורה/);
});

test('one person, two roles', async () => {
  const { state } = await login(MOCK_USERS.both); state.auth.cfg.username = MOCK_USERS.both;
  assert.deepEqual(await act(state, 'role', { to: 'teacher', look: true }), { ok: true, role: 'student' }); assert.equal(state.auth.client.session.role, 'parent');
  assert.equal((await act(state, 'role', { to: 'teacher' })).role, 'teacher'); assert.equal(state.auth.client.session.role, 'teacher');
  assert.equal((await act(state, 'role', { to: 'student' })).role, 'student'); assert.equal(state.auth.client.session.role, 'parent');
  const p = (await login(MOCK_USERS.parent)).state; assert.deepEqual(await act(p, 'role', { to: 'teacher' }), { ok: false, role: 'student', refused: true }); assert.equal(p.auth.client.session.role, 'parent');
  assert.equal(isAction('constructor'), false); assert.equal(isAction('role'), true);
});

// ---------- the real client against a pretend Mashov ----------
const KID = '11111111-1111-4111-8111-111111111111', KID2 = '22222222-2222-4222-8222-222222222222', ME = '33333333-3333-4333-8333-333333333333';
function pretend(routes) {
  const log = [];
  const f = async (url, init = {}) => {
    const path = url.replace(/^.*\/api/, ''), method = init.method || 'GET', body = typeof init.body === 'string' ? JSON.parse(init.body) : init.body; log.push({ method, path, body, headers: init.headers });
    const r = routes(method, path, body); const status = r && r.__status ? r.__status : 200;
    return new Response(r === undefined || status === 204 ? null : JSON.stringify(r && r.__status ? {} : r), { status: r === undefined ? 200 : status, headers: { 'x-csrf-token': 'T', 'set-cookie': 'MashovAuthToken=z; path=/' } });
  };
  return { log, state: async (cfg = {}) => { const auth = await loginEither({ schoolId: '1', year: '2027', username: 'u', password: 'p' }, { make: c => new AuthManager(c, { client: new MashovClient({ fetchImpl: f }) }), ...cfg }); return { auth, other: null }; } };
}
const parentLogin = { credential: { userId: ME, semel: 1 }, accessToken: { displayName: 'הורה', schoolOptions: { hasParentsOutgoingMail: true }, children: [{ childGuid: KID, privateName: 'א', familyName: 'ב', classCode: 'ט', classNum: 2 }, { childGuid: KID2, privateName: 'ג', familyName: 'ב', classCode: 'ז', classNum: 1 }] } };

test('real client: which application, which child, and a refusal that is not a logout', async () => {
  const m = pretend((method, path, body) => {
    if (path === '/login') return body.appName === 'info.mashov.students' ? parentLogin : { __status: 401 };
    if (path === `/students/${KID2}/justificationrequests?start=2026-08-01&end=2027-07-31` || path.startsWith(`/students/${KID2}/justificationrequests`)) return [];
    if (path === '/mail/recipients') return { __status: 403 };
    return [];
  });
  const state = await m.state(); assert.equal(state.auth.client.session.role, 'parent'); assert.equal(m.log[0].body.appName, 'info.mashov.students'); assert.equal(m.log[0].body.password, 'p');
  await act(state, 'requests', { student: KID2 }); assert.ok(m.log.some(l => l.path.startsWith(`/students/${KID2}/`))); assert.ok(!m.log.some(l => l.path.startsWith(`/students/${KID}/`)));
  await rejects(act(state, 'recipients'), /לא מאפשר/); assert.equal(m.log.filter(l => l.path === '/login').length, 1, 'not logged in again because of a 403');
  await sendJustifications(forStudent(state.auth, KID2), { items: [{ day: '2027-01-03', code: 1, lesson: 2 }], reasonId: 1, remark: 'x' });
  const j = m.log.find(l => l.method === 'PUT'); assert.equal(j.path, `/students/${KID2}/justificationRequests`); assert.equal(j.body.userGuid, KID2);
});
test('real client: a staff login, and the exact order and body of sending a message', async () => {
  let sent = null;
  const m = pretend((method, path, body) => {
    if (path === '/login') return body.appName === 'info.mashov.teachers' ? { credential: { userId: ME, schoolUserType: 1 }, accessToken: { displayName: 'מורה' } } : { __status: 401 };
    if (path === '/mail/recipients') return [{ displayName: 'תלמידים/פלוני', value: KID, valueType: 'User', targetType: 'User' }];
    if (path === '/mail/conversations/draft') return { ...body, messageId: 'M', conversationId: 'C' };
    if (method === 'POST' && path === '/mail/messages/M') { sent = body; return { ...body, sendTime: '2027-01-01T10:00:00' }; }
    if (path === '/mail/messages/M') return { ...sent, sendTime: '2027-01-01T10:00:00' };
    if (path.startsWith('/lessons/find/')) return undefined;
    if (path.startsWith('/groups/')) return [{ studentGuid: KID, privateName: 'א', familyName: 'ב' }];
    return [];
  });
  const state = await m.state(); assert.equal(state.auth.client.session.role, 'teacher'); assert.equal(m.log.filter(l => l.path === '/login').length, 2);
  const r = await act(state, 'send', { to: [`User|User|${KID}`], subject: 'נושא', body: 'גוף' }); assert.equal(r.ok, true);
  assert.deepEqual(m.log.filter(l => l.path.includes('/mail/')).map(l => `${l.method} ${l.path}`), ['GET /mail/recipients', 'PUT /mail/conversations/draft', 'POST /mail/messages/M', 'GET /mail/messages/M']);
  assert.equal(sent.messageId, 'M'); assert.equal(sent.sendOnBehalf, false); assert.ok(!('sendTime' in sent)); assert.equal(sent.recipients[0].value, KID);
  const l = await act(state, 'lesson', { groupId: 5, day: '2027-01-01', lesson: 2 }); assert.equal(l.reported, false, 'an empty answer = not reported yet'); assert.ok(m.log.some(x => x.path === `/lessons/find/5/2027-01-01/2/${ME}`));
});
test('real client: a file goes as one form field called fileUpload; a refused message takes its draft away', async () => {
  let n = 0;
  const m = pretend((method, path, body) => {
    if (path === '/login') return { ...parentLogin, accessToken: { ...parentLogin.accessToken, children: [{ childGuid: ME, privateName: 'א', familyName: 'ב' }] } };
    if (path.includes('/justificationrequests?')) return [{ requestId: 5, startDate: '2027-01-01', requestFilesMetadata: n ? [{ fileId: 1 }] : [] }];
    if (path.endsWith('/files')) { n++; assert.ok(body instanceof FormData); assert.equal(body.get('fileUpload').name, 'אישור.pdf'); return {}; }
    if (path === '/mail/recipients') return [{ displayName: 'מורים/א', value: KID, valueType: 'User', targetType: 'User' }];
    if (path === '/mail/conversations/draft') return { ...body, messageId: 'M' };
    if (path === '/mail/messages/M') return { __status: 400 };
    return [];
  });
  const state = await m.state(); assert.equal(state.auth.client.session.role, 'student', 'a student is their own only child');
  assert.equal((await act(state, 'request-file', { id: 5, file: { name: 'אישור.pdf', type: 'application/pdf', data: btoa('x') } })).ok, true);
  assert.ok(!m.log.find(l => l.path.endsWith('/files')).headers['Content-Type'], 'the form sets its own type');
  await assert.rejects(act(state, 'send', { to: [`User|User|${KID}`], subject: 'א', body: 'ב' }), /400/);
  assert.deepEqual(m.log.at(-1), { ...m.log.at(-1), method: 'PUT', path: '/mail/messages/delete?isHardDelete=true', body: ['M'] });
});
