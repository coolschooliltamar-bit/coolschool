// Unit tests – invented data only, no network, no credentials.   npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { ShahafClient, ShahafError } from '../src/client.js';
import { AuthManager, configFromEnv, findClass, SESSION_TTL_MS } from '../src/auth.js';
import { MockClient, rawWeek } from '../src/mock.js';
import { parseWeek, hebrewDate } from '../src/parse.js';
import { getDailySchedule, getScheduleChanges, getUpcomingExams, getSchoolEvents } from '../src/shahaf.js';
import { anthropicTools, openaiTools, geminiTools, runTool, toolNames } from '../src/tools.js';
import { createApp } from '../src/server.js';
import { toLive } from '../src/live.js';
import { ilDay, ilMoment, sunday, addDays } from '../src/time.js';

const NOW = new Date('2026-11-23T09:00:00+02:00');                 // a Monday in Israel
const mockAuth = (opts = {}) => {
  const a = new AuthManager({ mock: true, cls: "ט'2" }, { client: new MockClient({ now: () => NOW, ...opts }) });
  return a;
};

// ---------- time ----------
test('time: Israel day, Sunday week start, and summer/winter offsets', () => {
  assert.equal(ilDay(new Date('2026-11-22T23:30:00Z')), '2026-11-23');   // already Monday in Israel
  assert.equal(sunday('2026-11-26'), '2026-11-22');
  assert.equal(sunday('2026-11-22'), '2026-11-22');
  assert.equal(ilMoment('2026-11-22', '08:30'), '2026-11-22T06:30:00.000Z');   // winter: +02:00
  assert.equal(ilMoment('2026-07-12', '08:30'), '2026-07-12T05:30:00.000Z');   // summer: +03:00
});

// ---------- parser (the same cases as the reference, ha-shahaf tests/test_model.py) ----------
const txt = (t, style = '') => ({ t, s: { s: style } });
function refPayload(week) {
  return { views: [
    { t: 'מערכת', tb: { l: { date: addDays(week, 7).replace(/-/g, '') }, r: { date: addDays(week, -7).replace(/-/g, '') } },
      d: [{ k: week.slice(5).replace('-', ''), r: [
        { h: [txt('1'), txt('08:30'), txt('09:15')], i: [txt('Math', ':7::::bold::::0:0'), txt('Teacher A'), txt('English', ':7::::bold::::0:0'), txt('Teacher B')] },
        { h: [txt('2'), txt('09:15'), txt('10:00')], i: [] },
      ] }] },
    { t: 'שינויים', d: [{ r: [
      { h: [txt('יום א, 22 נובמבר')], i: null },
      { h: [txt('שעור 1')], i: [txt('מורה מחליפ/ה: Teacher C')] },
      { h: [txt('מעודכן לתאריך 22/11/2026 שעה 06:45')], i: null },
    ] }] },
    { t: 'מבחנים', d: [{ r: [{ h: [txt('אין מבחנים')], i: null }] }] },
    { t: 'אירועים', d: [{ r: [{ h: [txt('יום ה'), txt('26'), txt('נובמבר')], i: [txt('מבחן במתמטיקה'), txt('שעורים 1 - 2')] }] }] },
  ], props: [] };
}

test('parser: parallel groups, notes, empty period, dated changes and events', () => {
  const w = parseWeek(refPayload('2026-11-22'), '2026-11-22');
  const slot = w.days[0].lessons[0];
  assert.deepEqual(slot.subjects, ['Math', 'English']);
  assert.equal(slot.subject, 'Math / English');
  assert.deepEqual(slot.info, ['Teacher A', 'Teacher B']);
  assert.equal(slot.start, '08:30'); assert.equal(slot.end, '09:15');
  assert.equal(w.days[0].lessons.length, 1);                      // the empty period is not a lesson
  assert.equal(w.changes[0].date, '2026-11-22'); assert.equal(w.changes[0].lesson, 1);
  assert.equal(w.events[0].date, '2026-11-26');
  assert.deepEqual(w.exams, []);
  assert.equal(w.updatedAt, '2026-11-22 06:45');
});

test('parser: December/January years, and a wrong or missing week is refused', () => {
  assert.equal(hebrewDate('יום ה 1 ינואר', '2025-12-28'), '2026-01-01');
  assert.equal(hebrewDate('יום ה 31 דצמבר', '2027-01-03'), '2026-12-31');
  assert.equal(hebrewDate('31 פברואר', '2026-02-01'), null);
  assert.throws(() => parseWeek({ views: [] }, '2026-11-22'), ShahafError);
  assert.throws(() => parseWeek(refPayload('2026-11-22'), '2026-11-29'), /שבוע אחר/);
});

test('parser: a missing bell time is not invented; an empty published day is valid', () => {
  const p = refPayload('2026-11-22'); p.views[0].d[0].r[0].h = [txt('1')];
  const s = parseWeek(p, '2026-11-22').days[0].lessons[0];
  assert.equal(s.start, null); assert.equal(s.end, null);
  const q = refPayload('2026-11-22'); q.views[0].d[0].r = [];
  assert.deepEqual(parseWeek(q, '2026-11-22').days, [{ date: '2026-11-22', weekday: 0, lessons: [] }]);
});

// ---------- the four functions ----------
test('daily schedule: the dated lessons of that day, with its changes', async () => {
  const r = await getDailySchedule(mockAuth(), { date: '2026-11-23', now: NOW });
  assert.equal(r.day, 'שני'); assert.equal(r.class, "ט'2"); assert.equal(r.count, 5);
  assert.deepEqual(r.lessons[0], { lesson: 1, start: '08:00', end: '08:45', subject: 'אנגלית', info: 'שירן מזרחי · חדר 111' });
  assert.equal(r.changes.length, 2); assert.match(r.changes[0].text, /מבוטל/);
  const sat = await getDailySchedule(mockAuth(), { date: '2026-11-28', now: NOW });
  assert.equal(sat.count, 0); assert.match(sat.note, /שבת/);
  const far = await getDailySchedule(mockAuth(), { date: '2027-02-01', now: NOW });   // not published yet
  assert.equal(far.count, 0); assert.match(far.note, /עוד לא פרסם/);
});

test('changes / exams / events: the next N days, no repeats across weeks', async () => {
  const c = await getScheduleChanges(mockAuth(), { days: 7, now: NOW });
  assert.ok(c.changes.every(x => x.date >= '2026-11-23' && x.date <= '2026-11-30'));
  assert.equal(c.count, 5);                                        // Mon+Wed this week, Mon next week
  const e = await getUpcomingExams(mockAuth(), { days: 30, now: NOW });
  const keys = e.exams.map(x => x.date + x.text);
  assert.equal(new Set(keys).size, keys.length);
  assert.ok(e.exams.every(x => x.date >= '2026-11-23'));
  const ev = await getSchoolEvents(mockAuth(), { days: 14, now: NOW });
  assert.equal(ev.count, 2); assert.equal(ev.notices.length, 1);
});

test('no class chosen: a clear error before any request to Shahaf', async () => {
  const client = new MockClient({ now: () => NOW });
  const auth = new AuthManager({ mock: true }, { client });
  await assert.rejects(getScheduleChanges(auth, { now: NOW }), e => e.status === 409);
  assert.equal(client.calls, 0);
});

test('class: found by id or by name, quote marks ignored', () => {
  const list = [{ id: 501, name: "ט'1" }, { id: 502, name: 'ט׳2' }];
  assert.equal(findClass(list, '501').id, 501);
  assert.equal(findClass(list, "ט'2").id, 502);
  assert.equal(findClass(list, 'ט 2').id, 502);
  assert.equal(findClass(list, 'י1'), null);
});

// ---------- auth ----------
test('config: missing or bad env vars give a clear error, mock needs none', () => {
  assert.throws(() => configFromEnv({}), /SHAHAF_SCHOOL_ID/);
  assert.throws(() => configFromEnv({ SHAHAF_SCHOOL_ID: 'abc', SHAHAF_USERNAME: 'u', SHAHAF_PASSWORD: 'p' }), /סמל מוסד/);
  assert.throws(() => configFromEnv({ SHAHAF_SCHOOL_ID: '1', SHAHAF_USERNAME: 'u', SHAHAF_PASSWORD: 'p', SHAHAF_CAMPUS: 'x' }), /שלוחה/);
  assert.equal(configFromEnv({ SHAHAF_MOCK: '1' }).mock, true);
});

test('auth: an expired session logs in again and retries once', async () => {
  const auth = mockAuth();
  await auth.ensure();
  auth.client.failNext = 1;
  const r = await getDailySchedule(auth, { date: '2026-11-23', now: NOW });
  assert.equal(r.count, 5); assert.equal(auth.logins, 2);
});

test('auth: an old session is renewed; parallel calls share one login', async () => {
  let t = 0; const auth = new AuthManager({ mock: true, cls: '502' }, { client: new MockClient({ now: () => NOW }), now: () => t });
  await auth.ensure(); t += SESSION_TTL_MS + 1; await auth.ensure();
  assert.equal(auth.logins, 2);
  const b = mockAuth();
  await Promise.all([getScheduleChanges(b, { now: NOW }), getUpcomingExams(b, { now: NOW }), getSchoolEvents(b, { now: NOW })]);
  assert.equal(b.logins, 1);
});

// ---------- the real client, against a fake Shahaf behind fetch ----------
function fakeShahaf({ expireOnce = false } = {}) {
  const calls = []; let expired = !expireOnce, tokenN = 0;
  const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'Content-Type': 'application/json' } });
  const fn = async (url, init = {}) => {
    const u = new URL(url); calls.push({ url: u, init });
    const q = Object.fromEntries(u.searchParams), p = u.pathname.replace(/^\/api\//, '');
    if (p === 'user/authstudent/') return q.pwd === 'right' ? json({ Token: `TOKEN-${++tokenN}`, Student: { Name: 'x', IdNumber: '123456789' } }) : json({ Status: 'failed', Error: 'INVALID_USER' });
    if (!q.token || !q.token.startsWith('TOKEN-')) return json({ Status: 'failed', Error: 'NO_TOKEN' });
    if (!expired && p.startsWith('view/')) { expired = true; return json({ Status: 'failed', Error: 'INVALID_TOKEN' }); }
    if (p === 'school/student/') return json([{ semel: 123456, code: 2, name: 'בית ספר בדיקה' }, { semel: 999, code: 1, name: 'אחר' }]);
    if (p === 'student/123456/2/classes/') return json({ Classes: [{ Id: 77, Name: "ח'3" }] });
    if (p === 'view/123456/2/appdata/') {
      if (q.clsid !== '77') return json({ Status: 'failed', Error: 'NO_DATA' });
      const d = `${q.date.slice(0, 4)}-${q.date.slice(4, 6)}-${q.date.slice(6)}`;
      return json(rawWeek(d, NOW));
    }
    return json({}, 404);
  };
  return { fn, calls };
}

test('client: login sends the student login, keeps only the token, finds the campus by the school code', async () => {
  const { fn, calls } = fakeShahaf();
  const c = new ShahafClient({ fetchImpl: fn });
  const r = await c.login({ schoolId: '123456', username: 'stu', password: 'right' });
  assert.deepEqual(r, { schoolName: 'בית ספר בדיקה', campus: 2, campuses: 1 });
  assert.equal(calls[0].url.pathname, '/api/user/authstudent/');
  assert.equal(calls[0].init.redirect, 'manual');
  assert.ok(!JSON.stringify(c.session).includes('123456789'));     // the student's ID number is not kept
  assert.deepEqual(await c.classes(), [{ id: 77, name: "ח'3" }]);
  const w = await c.week(77, '2026-11-23');
  assert.ok(Array.isArray(w.views));
  assert.equal(calls.at(-1).url.searchParams.get('date'), '20261123');
});

test('client: errors never carry the password, the token or the address', async () => {
  const { fn } = fakeShahaf();
  const c = new ShahafClient({ fetchImpl: fn });
  await assert.rejects(c.login({ schoolId: '123456', username: 'stu', password: 'WRONG-SECRET' }), e => {
    assert.ok(e instanceof ShahafError); assert.ok(e.isAuth);
    assert.ok(!JSON.stringify({ m: e.message, s: e.stack, ep: e.endpoint }).includes('WRONG-SECRET'));
    return true;
  });
  const boom = new ShahafClient({ fetchImpl: async url => { throw new TypeError(`fetch failed for ${url}`); } });
  await assert.rejects(boom.login({ schoolId: '1', username: 'u', password: 'P4SS' }), e => !e.message.includes('P4SS') && /אין חיבור/.test(e.message));
  await c.login({ schoolId: '123456', username: 'stu', password: 'right' });
  await assert.rejects(c.week(1, '2026-11-23'), e => e.noData && !e.message.includes('TOKEN'));
});

test('client: a wrong school code is refused at login', async () => {
  const { fn } = fakeShahaf();
  await assert.rejects(new ShahafClient({ fetchImpl: fn }).login({ schoolId: '555', username: 'u', password: 'right' }), /סמל המוסד לא נמצא/);
});

test('auth + real client: an expired token logs in again and the call succeeds', async () => {
  const { fn, calls } = fakeShahaf({ expireOnce: true });
  const auth = new AuthManager({ schoolId: '123456', username: 'stu', password: 'right', cls: "ח'3" }, { client: new ShahafClient({ fetchImpl: fn }) });
  const r = await getDailySchedule(auth, { date: '2026-11-23', now: NOW });
  assert.equal(r.class, "ח'3"); assert.equal(r.count, 5);
  assert.equal(auth.logins, 2);
  assert.equal(calls.filter(c => c.url.pathname.endsWith('authstudent/')).length, 2);
});

// ---------- tools ----------
test('tools: three formats with the same four names, input checked', async () => {
  assert.deepEqual(toolNames, ['get_daily_schedule', 'get_schedule_changes', 'get_upcoming_exams', 'get_school_events']);
  for (const list of [anthropicTools, openaiTools, geminiTools]) assert.equal(list.length, 4);
  assert.equal(geminiTools[1].parameters.properties.days.type, 'INTEGER');
  await assert.rejects(runTool(mockAuth(), 'nope'), /לא מוכר/);
  await assert.rejects(runTool(mockAuth(), 'get_schedule_changes', { days: 500 }), /בין/);
  await assert.rejects(runTool(mockAuth(), 'get_daily_schedule', { date: '23/11/2026' }), /YYYY-MM-DD/);
  await assert.rejects(runTool(mockAuth(), 'get_daily_schedule', { who: 1 }), /פרמטר לא מוכר/);
  const r = await runTool(mockAuth(), 'get_daily_schedule', { date: '2026-11-23' });
  assert.equal(r.date, '2026-11-23');
});

// ---------- Aluma's live shape ----------
test('live: lessons, exams and events as dated events; changes as announcements', async () => {
  const d = await toLive(mockAuth(), { now: NOW, days: 14 });
  assert.deepEqual(d.errors, []);
  assert.ok(d.courses.some(c => c.name === 'מתמטיקה'));
  const first = d.events.find(e => e.title === 'אנגלית' && e.start.startsWith('2026-11-23'));
  assert.equal(first.start, '2026-11-23T06:00:00.000Z');          // 08:00 in Israel (winter)
  assert.ok(d.events.some(e => e.kind === 'exam'));
  assert.ok(d.announcements.some(a => a.subject === 'שינוי במערכת' && a.external));
  assert.deepEqual(d.grades, []); assert.equal(d.attendance, null);
  assert.equal(d.profile.name, "כיתה ט'2");
});

// ---------- the local server ----------
async function serve(state, opts) {
  const server = createApp(state, opts).listen(0, '127.0.0.1');
  await new Promise(r => server.once('listening', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  return { base, close: () => new Promise(r => server.close(r)) };
}

test('server: only this computer, login → class → data, and the tools API', async () => {
  const s = await serve({ auth: null }, { mock: true });
  try {
    // a request whose Host is another name (DNS rebinding) – fetch cannot set Host, so a raw request
    const badStatus = await new Promise((ok, no) => http.get(`${s.base}/api/status`, { headers: { Host: 'evil.example' } }, r => { r.resume(); ok(r.statusCode); }).on('error', no));
    assert.equal(badStatus, 403);
    const csrf = await fetch(`${s.base}/api/shahaf/logout`, { method: 'POST', headers: { Origin: 'https://evil.example' } });
    assert.equal(csrf.status, 403);
    assert.equal((await fetch(`${s.base}/api/changes`)).status, 401);
    const post = (p, b) => fetch(s.base + p, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) });
    const login = await (await post('/api/shahaf/login', { schoolId: '111111', username: 'x', password: 'y' })).json();
    assert.equal(login.ok, true); assert.equal(login.classes.length, 3);
    assert.equal((await fetch(`${s.base}/api/changes`)).status, 409);   // no class yet
    assert.equal((await (await post('/api/shahaf/class', { cls: '502' })).json()).class.name, "ט'2");
    const sch = await (await fetch(`${s.base}/api/schedule?date=${ilDay()}`)).json();
    assert.equal(sch.class, "ט'2");
    assert.equal((await fetch(`${s.base}/api/exams?days=999`)).status, 400);
    const tools = await (await fetch(`${s.base}/api/tools?format=gemini`)).json();
    assert.equal(tools.length, 4);
    const ran = await (await post('/api/tools/get_school_events', { input: { days: 7 } })).json();
    assert.equal(ran.days, 7);
    const page = await fetch(`${s.base}/bridge/`);
    assert.equal(page.status, 200); assert.match(await page.text(), /בדיקת שחף/);
  } finally { await s.close(); }
});

// 21.12, the first real try: "שחף דחה את הבקשה" – Shahaf answered with a code the reference does not list
test('client: any refusal of the login itself = wrong details (Aluma then asks for the Shahaf ones); other refusals name the step and code', async () => {
  const json = o => new Response(JSON.stringify(o), { status: 200, headers: { 'Content-Type': 'application/json' } });
  const login = new ShahafClient({ fetchImpl: async () => json({ Status: 'failed', Error: 'USER_BLOCKED' }) });
  await assert.rejects(login.login({ schoolId: '1', username: 'u', password: 'SECRET1' }), e => e.isAuth && /USER_BLOCKED/.test(e.message) && !/SECRET1/.test(e.message));
  const noCode = new ShahafClient({ fetchImpl: async () => json({ Status: 'failed' }) });
  await assert.rejects(noCode.login({ schoolId: '1', username: 'u', password: 'p' }), e => e.isAuth);
  let n = 0;
  const later = new ShahafClient({ fetchImpl: async u => (n++ === 0 ? json({ Token: 'T' }) : json({ Status: 'failed', Error: 'NO_LICENSE' })) });
  await assert.rejects(later.login({ schoolId: '1', username: 'u', password: 'p' }), e => !e.isAuth && /רשימת בתי הספר/.test(e.message) && /NO_LICENSE/.test(e.message));
});

// 21.12 review – the same kind of bug as the first real try: an answer shaped a little differently than the reference
test('school code: leading zeros, one school under another code, and a clear "check the school code" otherwise', async () => {
  const json = o => new Response(JSON.stringify(o), { status: 200, headers: { 'Content-Type': 'application/json' } });
  const make = list => new ShahafClient({ fetchImpl: async u => (String(u).includes('authstudent') ? json({ Token: 'T' }) : json(list)) });
  const a = make([{ semel: '0123456', code: 3, name: 'א' }]);
  assert.equal((await a.login({ schoolId: '123456', username: 'u', password: 'p' })).campus, 3);
  assert.equal(a.session.schoolId, '0123456');                          // the next addresses use Shahaf's own spelling
  const b = make({ Schools: [{ semel: 999, code: 1, name: 'בית ספר' }] });   // a list inside an object, another code
  assert.equal((await b.login({ schoolId: '123456', username: 'u', password: 'p' })).campus, 1);
  const c = make([{ semel: 1, code: 1, name: 'x' }, { semel: 2, code: 2, name: 'y' }]);
  await assert.rejects(c.login({ schoolId: '3', username: 'u', password: 'p' }), e => e.missing && e.missing[0] === 'schoolId');
});

test('parser: "שיעור 1", times in one cell, dates like 26/11, footers and unknown sections are skipped', () => {
  const p = refPayload('2026-11-22');
  p.views[0].d[0].r[0].h = [txt('שיעור 1'), txt('08:30-09:15')];
  p.views[0].d.push({ k: 'footer', r: [{ h: [txt('הערות')], i: [txt('משהו')] }] });
  p.views[1].d[0].r[0].h = [txt('יום ב 23/11')];
  const w = parseWeek(p, '2026-11-22');
  assert.equal(w.days[0].lessons[0].lesson, 1);
  assert.equal(w.days[0].lessons[0].start, '08:30'); assert.equal(w.days[0].lessons[0].end, '09:15');
  assert.equal(w.changes[0].date, '2026-11-23');
  assert.equal(hebrewDate('26.11.2026', '2026-11-01'), '2026-11-26');
  assert.equal(hebrewDate('בשעה 10:30', '2026-11-01'), null);        // a time is not a date
});

test('parser: rows that do not read as lessons are an error, never "no lessons"', () => {
  const p = refPayload('2026-11-22');
  p.views[0].d[0].r = [{ h: [txt('ראשון')], i: [txt('מתמטיקה')] }];
  assert.throws(() => parseWeek(p, '2026-11-22'), /לא במבנה המוכר/);
});

test('weeks: a later week that fails is left out; the first week\'s error still counts', async () => {
  const auth = mockAuth();
  const orig = auth.client.week.bind(auth.client);
  auth.client.week = async (id, day) => { if (day > '2026-11-28') throw new ShahafError('שחף החזיר שבוע אחר מזה שביקשנו'); return orig(id, day); };
  const r = await getScheduleChanges(auth, { days: 14, now: NOW });
  assert.ok(r.count > 0);
  auth.client.week = async () => { throw new ShahafError('תקלה'); };
  await assert.rejects(getScheduleChanges(auth, { days: 14, now: NOW }), /תקלה/);
});

test('class names written differently are the same class', () => {
  const list = [{ id: 1, name: 'ט-2' }, { id: 2, name: 'כיתה י1' }, { id: 3, name: 'יא/3' }];
  assert.equal(findClass(list, 'ט׳2').id, 1);
  assert.equal(findClass(list, "י'1").id, 2);
  assert.equal(findClass(list, 'י״א 3').id, 3);
});
