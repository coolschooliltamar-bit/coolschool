// Unit tests – invented data only, no network, no credentials.   npm test
import { test } from 'node:test';
import http from 'node:http';
import assert from 'node:assert/strict';
import { MashovClient, MashovError } from '../src/client.js';
import { AuthManager, configFromEnv, SESSION_TTL_MS } from '../src/auth.js';
import { MockClient } from '../src/mock.js';
import { getRecentGrades, getHomework, getRecentMessages, getDailySchedule } from '../src/mashov.js';
import { anthropicTools, openaiTools, geminiTools, runTool } from '../src/tools.js';
import { createApp } from '../src/server.js';

const mockAuth = (opts) => new AuthManager({ mock: true }, { client: new MockClient(opts) });

test('config: missing or bad env vars give a clear error, mock needs none', () => {
  assert.throws(() => configFromEnv({}), /MASHOV_SCHOOL_ID/);
  assert.throws(() => configFromEnv({ MASHOV_SCHOOL_ID: 'abc', MASHOV_YEAR: '2027', MASHOV_USERNAME: 'u', MASHOV_PASSWORD: 'p' }), /סמל מוסד/);
  assert.equal(configFromEnv({ MASHOV_MOCK: '1' }).mock, true);
});

test('grades: last N days only, newest first, small objects', async () => {
  const r = await getRecentGrades(mockAuth(), { days: 14 });
  assert.equal(r.count, 3);                                   // the 40-day-old grade is left out
  assert.deepEqual(Object.keys(r.grades[0]).sort(), ['date', 'grade', 'subject', 'teacher', 'title', 'type']);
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

test('server: localhost only, routes return the tools\' JSON', async () => {
  const srv = createApp(mockAuth()).listen(0, '127.0.0.1'); await new Promise(r => srv.once('listening', r));
  const base = `http://127.0.0.1:${srv.address().port}`;
  try {
    assert.equal((await (await fetch(base + '/api/status')).json()).mode, 'mock');
    assert.ok((await (await fetch(base + '/api/grades?days=14')).json()).count > 0);
    const r = await fetch(base + '/api/tools/get_recent_messages', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ input: { limit: 1 } }) });
    assert.equal((await r.json()).count, 1);
    assert.equal((await fetch(base + '/api/homework?days=0')).status, 400);
    const port = srv.address().port;   // fetch cannot change Host, so a raw request (like a DNS-rebinding page would send)
    const evil = await new Promise((res, rej) => http.get({ host: '127.0.0.1', port, path: '/api/status', headers: { Host: 'evil.example' } }, r => { r.resume(); res(r.statusCode); }).on('error', rej));
    assert.equal(evil, 403);
    assert.match(await (await fetch(base + '/')).text(), /בדיקת משוב/);
  } finally { srv.close(); }
});
