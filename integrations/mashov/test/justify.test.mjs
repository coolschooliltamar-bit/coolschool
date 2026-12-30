// Sending justification requests to Mashov (src/justify.js) – against the mock client, no network.
// The request shape is the one Mashov's own site sends (from its network log).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AuthManager } from '../src/auth.js';
import { sendJustifications, cancelJustification, approvalTypes } from '../src/justify.js';
import { toLive } from '../src/live.js';

const fresh = async () => { const a = new AuthManager({ mock: true }); await a.ensure(); return a; };

test('the kinds of approval come from Mashov: no "ללא הערות"/"לא מוצדק", no hidden ones, no "הרחקה"', async () => {
  const live = await toLive(await fresh());
  assert.deepEqual(live.justifyReasons, [{ id: 1, name: 'אישור רפואי' }, { id: 2, name: 'אישור מחנך' }, { id: 3, name: 'אישור הורים' }]);
  assert.deepEqual(approvalTypes(null), []);
});

test('justified only from 1 up: -1 ("ללא הערות") and 0 ("לא מוצדק") still wait for a justification', async () => {
  const live = await toLive(await fresh());
  const open = live.attendance.filter(a => !a.justified);
  assert.deepEqual(open.map(a => a.status), ['absent', 'late', 'absent']);   // the -50 days one is "לא מוצדק" (0)
  assert.equal(live.attendance.filter(a => a.justified).length, 1);
  const a = open[0]; assert.match(a.day, /^\d{4}-\d{2}-\d{2}$/); assert.equal(a.code, 1); assert.equal(a.lesson, 3);
});

test('exactly the fields of Mashov\'s site, one request per absence, received = Mashov saved the same', async () => {
  const auth = await fresh();
  const out = await sendJustifications(auth, { reasonId: 2, remark: 'הייתי בתחרות',
    items: [{ day: '2026-11-30', code: 1, lesson: 4 }, { day: '2026-11-30', code: 1, lesson: 4 }, { day: '2026-11-30', code: 1, lesson: 5 }] });
  assert.equal(out.results.length, 2);
  assert.ok(out.results.every(r => r.ok && r.id));
  const sent = auth.client.data.justificationRequests[0];
  assert.deepEqual({ eventCode: sent.eventCode, requestedJustification: sent.requestedJustification, startDate: sent.startDate, endDate: sent.endDate,
    startLesson: sent.startLesson, endLesson: sent.endLesson, requestComment: sent.requestComment, requestStatus: sent.requestStatus },
  { eventCode: 1, requestedJustification: 2, startDate: '2026-11-30T00:00:00', endDate: '2026-11-30T00:00:00', startLesson: 4, endLesson: 4, requestComment: 'הייתי בתחרות', requestStatus: 0 });
  await cancelJustification(auth, { id: out.results[0].id });
  assert.equal(auth.client.data.justificationRequests.length, 1);
});

test('the body the real client sends has every field of the site, and the user\'s id', async () => {
  const { MashovClient } = await import('../src/client.js');
  let seen = null;
  const c = new MashovClient({ fetchImpl: async (url, init) => { seen = { url, init }; return new Response(JSON.stringify({ requestId: 7 }), { status: 200 }); } });
  c.useSession({ userId: '04e6b772-1dc1-41dc-bd63-eb78edd2779d', csrf: 'c', cookie: 'k=v' });
  await c.requestJustification({ eventCode: 1, requestedJustification: 2, startDate: '2026-11-30T00:00:00', endDate: '2026-11-30T00:00:00', startLesson: 4, endLesson: 4, requestComment: 'x' });
  assert.match(seen.url, /\/students\/04e6b772-1dc1-41dc-bd63-eb78edd2779d\/justificationRequests$/);
  assert.equal(seen.init.method, 'PUT');
  assert.deepEqual(Object.keys(JSON.parse(seen.init.body)).sort(), ['endDate', 'endLesson', 'eventCode', 'requestComment', 'requestFiles', 'requestStatus', 'requestedJustification', 'startDate', 'startLesson', 'userGuid']);
});

test('a 200 that did not save the request is not "received" – and nothing more is sent', async () => {
  const auth = await fresh();
  auth.client.requestJustification = async body => ({ requestId: 9, startDate: body.startDate });   // saved, but empty (what happened on 15.12)
  const out = await sendJustifications(auth, { reasonId: 2, remark: 'x', items: [{ day: '2026-11-30', code: 1, lesson: 4 }, { day: '2026-11-30', code: 1, lesson: 5 }] });
  assert.equal(out.results[0].ok, false); assert.equal(out.results[0].id, 9);
  assert.ok(out.results[1].skipped);
});

test('no kind of approval / no reason / bad input: refused before anything is sent', async () => {
  const auth = await fresh();
  await assert.rejects(sendJustifications(auth, { reasonId: null, remark: 'x', items: [{ day: '2026-11-30', code: 1 }] }), /סוג אישור/);
  await assert.rejects(sendJustifications(auth, { reasonId: 0, remark: 'x', items: [{ day: '2026-11-30', code: 1 }] }), /סוג אישור/);
  await assert.rejects(sendJustifications(auth, { reasonId: 2, remark: ' ', items: [{ day: '2026-11-30', code: 1 }] }), /הסיבה/);
  await assert.rejects(sendJustifications(auth, { reasonId: 2, remark: 'x', items: [{ day: 'yesterday', code: 1 }] }), /לא נבחרו/);
  await assert.rejects(cancelJustification(auth, {}), /חסר/);
  assert.equal(auth.client.data.justificationRequests.length, 0);
});
