// Shahaf from the Mashov login (src/shahaf-link.js) – invented data only, no network, no credentials.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../src/server.js';
import { classOf } from '../src/client.js';
import { classGuess, details, connect, mergeLive, siteFrom, offer } from '../src/shahaf-link.js';
import { AuthManager } from '../src/auth.js';
import { MockClient } from '../src/mock.js';

test('class from Mashov: found in the login answer (student or parent), else null', () => {
  assert.deepEqual(classOf({ classCode: 'ט', classNum: 2 }), { code: 'ט', num: '2' });
  assert.deepEqual(classOf({}, { accessToken: { children: [{ childGuid: 'x', classCode: 'י', classNum: '11' }] } }), { code: 'י', num: '11' });
  assert.equal(classOf({ classCode: 'ט' }, null, {}), null);
  assert.equal(classGuess({ code: 'ט', num: '2' }), 'ט׳2');
});

test('details: Mashov gives school code, username and password; an outside login (Mashov\'s page) lacks the password', () => {
  const formLogin = { auth: { cfg: { schoolId: '123456', username: '123456789', password: 'p' }, client: { session: { cls: { code: 'ח', num: '3' } } } } };
  assert.deepEqual(details(formLogin), { have: { schoolId: '123456', username: '123456789', password: true, cls: 'ח׳3' }, missing: [] });
  const outside = { auth: { cfg: { external: true }, client: { session: { tz: '123456789' } } } };
  assert.deepEqual(details(outside).missing, ['schoolId', 'password']);
  assert.equal(details(outside).have.username, '123456789');
});

test('connect: refuses before Mashov, asks for what is missing', async () => {
  await assert.rejects(connect({}, {}), e => e.status === 401);
  const auth = new AuthManager({ external: true }, { client: new MockClient() });
  await auth.client.login(); auth.loginAt = Date.now(); auth.logins = 1;
  // the school is known from Mashov's login answer (31.12) – asked for only when it was not there
  await assert.rejects(connect({ auth }, { mode: 'login' }), e => e.status === 400 && e.missing.includes('password') && !e.missing.includes('schoolId'));
  auth.client.session.semel = null;
  await assert.rejects(connect({ auth }, { mode: 'login' }), e => e.status === 400 && e.missing.includes('password') && e.missing.includes('schoolId'));
  // the site way: an address that is not a Shahaf site is refused before anything is fetched
  await assert.rejects(connect({ auth }, { site: 'https://evil.example.com' }), e => e.missing && e.missing[0] === 'site');
});

test('merge: Shahaf failing leaves Mashov\'s data as it was, with the reason', async () => {
  const d = { events: [{ title: 'מתמטיקה', start: '2026-11-23T06:00:00.000Z' }], announcements: [], courses: [], errors: [], calSource: 'משוב (מערכת שעות)' };
  const broken = { cls: { id: 1, name: 'x' }, client: { session: null }, run: async () => { throw new Error('אין חיבור לשחף'); }, cfg: {} };
  const r = await mergeLive(d, { shahaf: broken });
  assert.equal(r.events.length, 1); assert.equal(r.calSource, 'משוב (מערכת שעות)');
  assert.ok(r.errors.some(e => /שחף/.test(e)));
});

async function serve(state, opts) {
  const server = createApp(state, opts).listen(0, '127.0.0.1');
  await new Promise(r => server.once('listening', r));
  return { base: `http://127.0.0.1:${server.address().port}`, close: () => new Promise(r => server.close(r)) };
}

process.env.MASHOV_MOCK_SHAHAF = '1';   // the invented school with a Shahaf site, for the server test below
test('server (mock): Mashov login → offer → connect with the same details → Shahaf in the live data → logout drops it', async () => {
  const state = { auth: null };
  const s = await serve(state, { mock: true, geminiProxy: 'http://127.0.0.1:9' });
  const post = (p, b) => fetch(s.base + p, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b || {}) });
  try {
    assert.equal((await (await fetch(`${s.base}/api/mashov/shahaf/offer`)).json()).can, false);   // not before Mashov
    assert.equal((await post('/api/mashov/login', { username: 'a', password: 'b' })).status, 200);
    const o = await (await fetch(`${s.base}/api/mashov/shahaf/offer`)).json();
    assert.equal(o.can, true); assert.equal(o.connected, false); assert.equal(o.site, 'https://demo.shahaf.site');
    assert.deepEqual(o.missing, []); assert.equal(o.classGuess, 'ט׳2');
    const before = await (await fetch(`${s.base}/api/mashov/live`)).json();
    assert.equal(before.shahaf, undefined);
    const c = await (await post('/api/mashov/shahaf/connect')).json();          // nothing typed: all from Mashov
    assert.equal(c.ok, true); assert.equal(c.class.name, "ט'2"); assert.equal(c.needClass, undefined);
    const live = await (await fetch(`${s.base}/api/mashov/live`)).json();
    assert.equal(live.calSource, 'שחף (מערכת שעות)');
    assert.equal(live.shahaf.class.name, "ט'2");
    assert.ok(live.events.length && live.events.filter(e => !e.allDay).every(e => e.source === 'שחף'));   // Mashov's weekly plan replaced
    assert.ok(live.events.some(e => e.kind === 'exam'));
    assert.ok(live.announcements.some(a => a.subject === 'שינוי במערכת'));
    assert.ok(live.grades.length > 0);                                         // Mashov's grades are still there
    assert.equal((await (await fetch(`${s.base}/api/mashov/shahaf/offer`)).json()).connected, true);
    // another class, chosen by hand
    assert.equal((await (await post('/api/mashov/shahaf/class', { cls: "ט'3" })).json()).class.id, 503);
    await post('/api/mashov/logout');
    assert.equal(state.shahaf, null);
  } finally { await s.close(); }
});

test('merge: only the days Shahaf sent replace Mashov\'s weekly plan (a week Shahaf has not published keeps Mashov\'s lessons)', async () => {
  const { AuthManager: ShahafAuth } = await import('../../shahaf/src/auth.js');
  const { MockClient: ShahafMock } = await import('../../shahaf/src/mock.js');
  const now = new Date('2026-11-23T09:00:00+02:00');
  const sh = new ShahafAuth({ mock: true, cls: "ט'2" }, { client: new ShahafMock({ now: () => now, weeksPublished: 1 }) });   // this week only
  const mashovLesson = day => ({ title: 'מתמטיקה', start: `${day}T08:00:00.000Z`, end: `${day}T08:45:00.000Z`, allDay: false, location: '', lesson: 1 });
  const d = { events: [mashovLesson('2026-11-24'), mashovLesson('2026-12-01')], announcements: [], courses: [], errors: [], calSource: 'משוב (מערכת שעות)' };
  const r = await mergeLive(d, { shahaf: sh }, { now });
  assert.ok(!r.events.some(e => !e.source && e.start.startsWith('2026-11-24')), 'this week: Shahaf\'s lessons, not Mashov\'s');
  assert.ok(r.events.some(e => !e.source && e.start.startsWith('2026-12-01')), 'next week (not in Shahaf yet): Mashov\'s lesson stays');
  assert.equal(r.calSource, 'שחף ומשוב (מערכת שעות)');
});

// 22.12, the user: "take the address by itself"
test('site from Mashov: any shape of the answer, and a failed request is asked again (not remembered as "no site")', async () => {
  assert.equal(siteFrom('https://dugma.shahaf.site/'), 'https://dugma.shahaf.site');
  assert.equal(siteFrom('"dugma.shahaf.site"'), 'https://dugma.shahaf.site');
  assert.equal(siteFrom('dugma'), 'https://dugma.shahaf.site');
  assert.equal(siteFrom({ coolSite: { url: 'https://dugma.shahaf.site/?x=1' } }), 'https://dugma.shahaf.site');
  assert.equal(siteFrom(''), '');                              // Mashov: the school has no Shahaf
  assert.equal(siteFrom('https://evil.example.com'), null);
  const auth = new AuthManager({ mock: true }, { client: new MockClient() });
  await auth.ensure();
  let n = 0;
  auth.client.coolSite = async () => { if (n++ === 0) throw new Error('no network'); return 'dugma'; };
  const state = { auth };
  assert.equal((await offer(state)).siteUrl, null);           // the first request failed…
  assert.equal((await offer(state)).siteUrl, 'https://dugma.shahaf.site');   // …and it is asked again
  assert.equal(n, 2);
  await offer(state); assert.equal(n, 2);                      // an answer is remembered
});
