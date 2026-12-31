// Unit tests – invented data only, no network, no credentials.   npm test
import { test } from 'node:test';
import http from 'node:http';
import assert from 'node:assert/strict';
import { MashovClient, MashovError } from '../src/client.js';
import { AuthManager, configFromEnv, SESSION_TTL_MS } from '../src/auth.js';
import { MockClient } from '../src/mock.js';
import { getRecentGrades, getHomework, getRecentMessages, getDailySchedule } from '../src/mashov.js';
import { anthropicTools, openaiTools, geminiTools, runTool } from '../src/tools.js';
import { createApp, alumaMashovPage, adoptSession } from '../src/server.js';
import { whoOf } from '../src/client.js';
import { details } from '../src/shahaf-link.js';
import { toLive } from '../src/live.js';

const mockAuth = (opts) => new AuthManager({ mock: true }, { client: new MockClient(opts) });

test('config: missing or bad env vars give a clear error, mock needs none', () => {
  assert.throws(() => configFromEnv({}), /MASHOV_SCHOOL_ID/);
  assert.throws(() => configFromEnv({ MASHOV_SCHOOL_ID: 'abc', MASHOV_YEAR: '2027', MASHOV_USERNAME: 'u', MASHOV_PASSWORD: 'p' }), /סמל מוסד/);
  assert.equal(configFromEnv({ MASHOV_MOCK: '1' }).mock, true);
});

test('grades: last N days only, newest first, small objects', async () => {
  const r = await getRecentGrades(mockAuth(), { days: 14 });
  assert.equal(r.count, 4);                                   // the 40-day-old grade is left out
  const miss = r.grades.find(g => g.title === 'עבודה – כתיבה'); assert.equal(miss.grade, null); assert.equal(miss.missing, true);   // 0 = missing
  assert.deepEqual(Object.keys(r.grades.find(g => !g.missing)).sort(), ['date', 'grade', 'subject', 'teacher', 'title', 'type']);
  assert.ok(r.grades[0].date >= r.grades[1].date);
  assert.equal(r.grades.find(g => g.subject === 'היסטוריה').grade, 'טוב מאוד');   // a range grade when there is no number
});

test('homework: next N days, HTML stripped', async () => {
  const r = await getHomework(mockAuth(), { days: 7 });
  assert.equal(r.count, 2);
  assert.equal(r.homework[0].task, 'דף עבודה 7 – שאלות 1–5');
});

test('messages: limit and unread count', async () => {
  const r = await getRecentMessages(mockAuth(), { limit: 2 });
  assert.equal(r.count, 2); assert.equal(r.unread, 1);
  assert.equal(r.messages[0].from, 'רינה אברהם');
});

test('schedule: the right weekday, with bell times', async () => {
  const sunday = new Date('2026-11-29T10:00:00');            // a Sunday → Mashov day 1
  const r = await getDailySchedule(mockAuth(), { date: sunday });
  assert.equal(r.day, 'ראשון'); assert.equal(r.count, 3);
  assert.deepEqual(r.lessons[0], { lesson: 1, start: '08:00', end: '08:45', subject: 'מתמטיקה', teacher: 'משה דוד', room: '110' });
  const sat = await getDailySchedule(mockAuth(), { date: new Date('2026-12-05T10:00:00') });
  assert.equal(sat.count, 0); assert.ok(sat.note);
});

test('auth: an expired session logs in again and retries once', async () => {
  const auth = mockAuth({ failNext: 1 });
  const r = await getRecentGrades(auth);
  assert.ok(r.count > 0);
  assert.equal(auth.logins, 2);
});

test('auth: an old session is renewed before use', async () => {
  let t = 0; const auth = new AuthManager({ mock: true }, { client: new MockClient(), now: () => t });
  await auth.ensure(); t += SESSION_TTL_MS + 1; await auth.ensure();
  assert.equal(auth.logins, 2);
});

test('auth: parallel calls share one login', async () => {
  const auth = mockAuth();
  await Promise.all([getRecentGrades(auth), getHomework(auth), getRecentMessages(auth)]);
  assert.equal(auth.logins, 1);
});

// a fake Mashov server behind fetch: checks the real client's login, cookies and re-login
function fakeFetch() {
  const calls = []; let expire = false;
  const fn = async (url, init = {}) => {
    calls.push({ url, init });
    const h = new Headers();
    if (url.endsWith('/login')) {
      const body = JSON.parse(init.body);
      if (body.password !== 'right') return new Response('{}', { status: 401 });
      h.set('x-csrf-token', 'CSRF1'); h.append('set-cookie', 'MashovAuthToken=SECRET-TOKEN; Path=/'); h.append('set-cookie', 'uniquId=U1; Path=/');
      return new Response(JSON.stringify({ credential: { userId: 'stu-1' } }), { status: 200, headers: h });
    }
    if (expire) { expire = false; return new Response('{}', { status: 401 }); }
    if (!String(init.headers?.Cookie).includes('MashovAuthToken=SECRET-TOKEN')) return new Response('{}', { status: 401 });
    return new Response('[]', { status: 200 });
  };
  return { fn, calls, expireNext: () => { expire = true; } };
}

test('client: login sends the school, year and app fields; cookies go on later calls; token is never logged', async () => {
  const f = fakeFetch(); const logs = [];
  const orig = { log: console.log, error: console.error, warn: console.warn };
  console.log = console.error = console.warn = (...a) => logs.push(a.join(' '));
  try {
    const auth = new AuthManager({ schoolId: '123456', year: '2027', username: 'u', password: 'right' }, { client: new MashovClient({ fetchImpl: f.fn }) });
    await getRecentGrades(auth);
    const login = JSON.parse(f.calls[0].init.body);
    assert.equal(login.semel, 123456); assert.equal(login.year, 2027); assert.equal(login.appName, 'info.mashov.students');
    assert.match(f.calls[1].url, /\/students\/stu-1\/grades$/);
    assert.equal(f.calls[1].init.headers['X-Csrf-Token'], 'CSRF1');
    f.expireNext(); await getHomework(auth);                 // 401 → login again → retry
    assert.equal(auth.logins, 2);
  } finally { Object.assign(console, orig); }
  assert.ok(!logs.join('\n').includes('SECRET-TOKEN'), 'the auth token must never be printed');
});

test('client: wrong password → a clear error without the password', async () => {
  const auth = new AuthManager({ schoolId: '1', year: '2027', username: 'u', password: 'wrong-pass' }, { client: new MashovClient({ fetchImpl: fakeFetch().fn }) });
  await assert.rejects(() => getRecentGrades(auth), e => e instanceof MashovError && e.status === 401 && !e.message.includes('wrong-pass'));
});

test('tools: the same four tools in every format, inputs validated', async () => {
  for (const list of [anthropicTools, openaiTools.map(t => t.function), geminiTools]) assert.deepEqual(list.map(t => t.name), ['get_recent_grades', 'get_homework', 'get_recent_messages', 'get_daily_schedule']);
  assert.equal(anthropicTools[0].input_schema.type, 'object'); assert.equal(geminiTools[0].parameters.type, 'OBJECT');
  await assert.rejects(() => runTool(mockAuth(), 'get_homework', { days: 999 }), /בין 1 ל-60/);
  await assert.rejects(() => runTool(mockAuth(), 'delete_everything'), /לא מוכר/);
  assert.equal((await runTool(mockAuth(), 'get_daily_schedule', { date: '2026-11-29' })).day, 'ראשון');
});

const raw = (port, path, headers = {}, method = 'GET') => new Promise((res, rej) => {
  const r = http.request({ host: '127.0.0.1', port, path, method, headers }, x => { let b = ''; x.on('data', c => (b += c)); x.on('end', () => res({ status: x.statusCode, body: b })); });
  r.on('error', rej); r.end();
});
async function serve(state, opts) {
  const srv = createApp(state, opts).listen(0, '127.0.0.1'); await new Promise(r => srv.once('listening', r));
  return { srv, port: srv.address().port, base: `http://127.0.0.1:${srv.address().port}` };
}
const post = (base, path, body) => fetch(base + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

test('server: bridge routes, localhost only, other sites refused', async () => {
  const { srv, port, base } = await serve({ auth: mockAuth() }, { mock: true });
  try {
    assert.equal((await (await fetch(base + '/api/status')).json()).mode, 'mock');
    assert.ok((await (await fetch(base + '/api/grades?days=14')).json()).count > 0);
    assert.equal((await (await post(base, '/api/tools/get_recent_messages', { input: { limit: 1 } })).json()).count, 1);
    assert.equal((await fetch(base + '/api/homework?days=0')).status, 400);
    assert.equal((await raw(port, '/api/status', { Host: 'evil.example' })).status, 403);                     // DNS rebinding
    assert.equal((await raw(port, '/api/mashov/logout', { Origin: 'https://evil.example' }, 'POST')).status, 403);   // another site
    assert.match(await (await fetch(base + '/bridge/')).text(), /בדיקת משוב/);
  } finally { srv.close(); }
});

test('aluma-mashov: the same Aluma page with the Mashov switches, files from /aluma/', async () => {
  const html = alumaMashovPage();
  assert.match(html, /<base href="\/aluma\/">/); assert.match(html, /רצה רק על המחשב הזה/); assert.match(html, /ALUMA_MASHOV = true/); assert.match(html, /ALUMA_NO_GOOGLE = true/);
  const { srv, base } = await serve({ auth: null }, { mock: true });
  try {
    assert.match(await (await fetch(base + '/aluma-mashov/')).text(), /ALUMA_MASHOV/);
    assert.equal((await fetch(base + '/aluma/js/mashov-live.js')).status, 200);
    assert.equal((await fetch(base + '/')).url, base + '/aluma-mashov/');
  } finally { srv.close(); }
});

test('login from the page: wrong details → clear error; then live data in Aluma\'s shape; logout clears', async () => {
  const state = { auth: null };
  const { srv, base } = await serve(state, { mock: false });
  try {
    assert.equal((await (await fetch(base + '/api/mashov/status')).json()).loggedIn, false);
    assert.equal((await fetch(base + '/api/mashov/live')).status, 401);
    const bad = await post(base, '/api/mashov/login', { schoolId: 'abc', year: '2027', username: 'u', password: 'p' });
    assert.equal(bad.status, 400); assert.match((await bad.json()).error, /סמל מוסד/);
    assert.equal(state.auth, null);
  } finally { srv.close(); }
  const m = await serve({ auth: null }, { mock: true });
  try {
    const ok = await (await post(m.base, '/api/mashov/login', { schoolId: '1', year: '2027', username: 'x', password: 'y' })).json();
    assert.equal(ok.ok, true); assert.match(ok.name, /נועה/);
    const live = await (await fetch(m.base + '/api/mashov/live')).json();
    assert.ok(live.grades.length && live.assignments.length && live.announcements.length && live.events.length);
    assert.match(live.profile.sub, /^mashov-/);
    await post(m.base, '/api/mashov/logout', {});
    assert.equal((await (await fetch(m.base + '/api/mashov/status')).json()).loggedIn, false);
  } finally { m.srv.close(); }
});

test('live mapping: grades with numbers, homework from today on, lessons as dated events', async () => {
  const now = new Date('2026-11-29T07:00:00');   // a Sunday morning
  const live = await toLive(mockAuth(), { now, days: 7 });
  const math = live.grades.find(g => g.subject === 'מתמטיקה' && g.score === 78);
  assert.ok(math); assert.equal(math.type, 'exam'); assert.equal(math.source, 'משוב');
  assert.ok(live.assignments.every(a => new Date(a.due) >= new Date('2026-11-29T00:00:00')));
  const sun = live.events.filter(e => new Date(e.start).toDateString() === now.toDateString());
  assert.equal(sun.length, 3); assert.equal(new Date(sun[0].start).getHours(), 8); assert.equal(sun[0].location, 'חדר 110');
  assert.equal(live.events.filter(e => new Date(e.start).getDay() === 6).length, 0);   // no lessons on Saturday
  assert.ok(live.courses.some(c => c.name === 'אנגלית'));
  const miss = live.grades.find(g => g.title === 'עבודה – כתיבה'); assert.equal(miss.missing, true); assert.equal(miss.score, null);
  assert.deepEqual(live.errors, []);
});

test('attendance: absences and lateness from Mashov lesson events (praise left out)', async () => {
  const live = await toLive(mockAuth(), { now: new Date() });
  assert.deepEqual(live.attendance.map(a => a.status), ['absent', 'late', 'absent', 'absent']);
  assert.equal(live.attendance[0].subject, 'היסטוריה');
});

test('gemini: only the two Gemini calls are forwarded, with the allowed origin; nothing else', async () => {
  const seen = [];
  const up = http.createServer((req, res) => { let b = ''; req.on('data', c => (b += c)); req.on('end', () => { seen.push({ m: req.method, u: req.url, o: req.headers.origin, b }); res.setHeader('Content-Type', 'application/json'); res.end('{"ok":1}'); }); });
  await new Promise(r => up.listen(0, '127.0.0.1', r));
  const { srv, base } = await serve({ auth: null }, { mock: true, geminiProxy: `http://127.0.0.1:${up.address().port}` });
  try {
    assert.equal((await fetch(base + '/gemini/v1beta/models')).status, 200);
    const big = JSON.stringify({ contents: [{ parts: [{ text: 'x'.repeat(50000) }] }] });   // bigger than the 10kb JSON limit
    assert.equal((await fetch(base + '/gemini/v1beta/models/gemini-2.5-flash:generateContent', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: big })).status, 200);
    assert.equal((await fetch(base + '/gemini/db/convs')).status, 404);
    assert.equal((await fetch(base + '/gemini/v1beta/models/x:delete', { method: 'POST', body: '{}' })).status, 404);
    assert.deepEqual(seen.map(x => x.u), ['/v1beta/models', '/v1beta/models/gemini-2.5-flash:generateContent']);
    assert.ok(seen.every(x => x.o === 'http://localhost:8765')); assert.equal(seen[1].b.length, big.length);
  } finally { srv.close(); up.close(); }
});

test('schools: the public list, cleaned and sorted; the client maps semel → id', async () => {
  const { srv, base } = await serve({ auth: null }, { mock: true });
  try {
    const r = await (await fetch(base + '/api/mashov/schools')).json();
    assert.ok(r.schools.length >= 3 && r.schools.every(s => s.id && s.name && Array.isArray(s.years)));
  } finally { srv.close(); }
  const fetchImpl = async url => (url.endsWith('/schools') ? new Response(JSON.stringify([{ semel: 123456, name: ' תיכון א ', years: [2026, 2027] }, { semel: null, name: 'x' }]), { status: 200 }) : new Response('{}', { status: 404 }));
  assert.deepEqual(await new MashovClient({ fetchImpl }).schools(), [{ id: 123456, name: 'תיכון א', years: [2026, 2027] }]);
});

test('a session from Mashov\'s own login page: used as is, no password; when it ends → a clear "log in again"', async () => {
  const f = fakeFetch();
  const state = { auth: null };
  const auth = adoptSession(state, { userId: 'stu-1', csrf: 'CSRF1', cookie: 'MashovAuthToken=SECRET-TOKEN; uniquId=U1', name: 'נועה' });
  auth.client.fetch = f.fn;
  assert.equal(auth.loggedIn, true);
  await getRecentGrades(auth);
  assert.match(f.calls[0].url, /\/students\/stu-1\/grades$/); assert.equal(f.calls[0].init.headers['X-Csrf-Token'], 'CSRF1');
  assert.ok(!f.calls.some(c => c.url.endsWith('/login')), 'no password login');
  f.expireNext();
  await assert.rejects(() => getHomework(auth), e => e instanceof MashovError && e.status === 401 && /התחברו שוב/.test(e.message));
  assert.throws(() => new MashovClient().useSession({ userId: 'x' }), /לא הושלמה/);
});

test('SMS / Ministry login: the name, class, school and kind of user come from Mashov\'s login answer, as with a password', async () => {
  const A = '11111111-2222-3333-4444-555555555555', P = '99999999-2222-3333-4444-555555555555';
  const login = { credential: { userId: A, semel: 123456, userType: 4 }, accessToken: { displayName: 'דנה בדיקה', children: [{ childGuid: A, childName: 'דנה בדיקה', classCode: 'ט', classNum: 2 }] } };
  const state = { auth: null }, auth = adoptSession(state, { userId: A, csrf: 'c', cookie: 'k=v', tz: '000000018', login });
  auth.client.fetch = async () => new Response('[]', { status: 200 });
  const p = (await toLive(auth)).profile;
  assert.equal(p.name, 'דנה בדיקה'); assert.equal(p.noName, false); assert.equal(p.cls, 'ט׳2'); assert.equal(p.school, '123456'); assert.equal(p.teacher, false);
  const d = details(state); assert.equal(d.have.schoolId, '123456'); assert.equal(d.have.cls, 'ט׳2'); assert.equal(d.have.username, '000000018'); assert.deepEqual(d.missing, ['password']);
  // the same account through a password: the same person, so the same Aluma user
  const c = new MashovClient({ fetchImpl: async () => new Response(JSON.stringify(login), { status: 200, headers: { 'x-csrf-token': 'c' } }) });
  await c.login({ schoolId: 123456, year: 2027, username: 'u', password: 'p' });
  for (const k of ['userId', 'name', 'cls', 'semel', 'teacher', 'student', 'userType', 'children']) assert.deepEqual(c.session[k], auth.client.session[k], k);
  // a parent: the child, not the parent's own id; the second child when that is the one open
  const two = { credential: { userId: P }, accessToken: { displayName: 'הורה בדיקה', children: [{ childGuid: A, childName: 'דנה בדיקה' }, { childGuid: '22222222-2222-3333-4444-555555555555', childName: 'יואב בדיקה' }] } };
  assert.equal(whoOf(two, { userId: P }).userId, A); assert.equal(whoOf(two, { userId: '22222222-2222-3333-4444-555555555555' }).name, 'יואב בדיקה');
  assert.equal(whoOf({ credential: { userId: P, userType: 'teacher', privateName: 'רינה', familyName: 'בדיקה' } }, { userId: P }).teacher, true);
  // nothing was seen (a login kept from an older version): no invented name
  const old = adoptSession(state, { userId: A, csrf: 'c', cookie: 'k=v' }); old.client.fetch = auth.client.fetch;
  const q = (await toLive(old)).profile; assert.equal(q.noName, true); assert.equal(q.cls, null); assert.ok(!/תלמיד/.test(q.name));
});

test('client: fetch is called on its own (a browser\'s fetch throws "Illegal invocation" when called as a method)', async () => {
  function strictFetch() { if (this !== undefined && this !== globalThis) throw new TypeError('Illegal invocation'); return Promise.resolve(new Response('[]', { status: 200 })); }
  const c = new MashovClient({ fetchImpl: strictFetch });
  c.useSession({ userId: 'u', csrf: 'c', cookie: 'k=v' });
  assert.deepEqual(await c.grades(), []);
});
