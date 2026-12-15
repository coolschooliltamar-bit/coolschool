// Sending justification requests to Mashov (src/justify.js) – against the mock client, no network.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AuthManager } from '../src/auth.js';
import { sendJustifications, cancelJustification } from '../src/justify.js';
import { toLive } from '../src/live.js';

const fresh = async () => { const a = new AuthManager({ mock: true }); await a.ensure(); return a; };

test('the school reasons are learned from events Mashov already justified', async () => {
  const live = await toLive(await fresh());
  assert.deepEqual(live.justifyReasons.map(r => r.name), ['מחלה', 'בדיקה רפואית']);
  const a = live.attendance.find(x => x.status === 'absent' && !x.justified);
  assert.match(a.day, /^\d{4}-\d{2}-\d{2}$/); assert.equal(a.code, 1);
});

test('justified: -1 in Mashov means NOT justified (it used to read as "true" and hide every absence)', async () => {
  const live = await toLive(await fresh());
  const open = live.attendance.filter(a => !a.justified).map(a => a.status);
  assert.deepEqual(open, ['absent', 'late']);
  assert.equal(live.attendance.filter(a => a.justified).length, 2);
});

test('one request per day and kind, each checked in Mashov, and cancel works', async () => {
  const auth = await fresh();
  const out = await sendJustifications(auth, { reasonId: 3, remark: 'סיבה: מחלה. יש אישור רפואי.',
    items: [{ day: '2026-12-01', code: 1 }, { day: '2026-12-01', code: 1 }, { day: '2026-12-02', code: 2 }] });
  assert.equal(out.results.length, 2);
  assert.ok(out.results.every(r => r.ok && r.verified === true && r.id));
  const sent = auth.client.data.justificationRequests;
  assert.equal(sent.length, 2);
  assert.deepEqual({ ...sent[0], justificationRequestId: 0 }, { startDate: '2026-12-01T00:00:00', endDate: '2026-12-01T00:00:00', remark: 'סיבה: מחלה. יש אישור רפואי.', status: 0, achvaCode: 1, justificationId: 3, studentGuid: 'mock-student', justificationRequestId: 0 });
  await cancelJustification(auth, { id: out.results[0].id });
  assert.equal(auth.client.data.justificationRequests.length, 1);
});

test('if Mashov refuses the first request, the rest are not sent', async () => {
  const auth = await fresh();
  const out = await sendJustifications(auth, { reasonId: null, remark: 'x', items: [{ day: '2026-12-01', code: 1 }, { day: '2026-12-02', code: 1 }] });
  assert.equal(out.results.length, 2);
  assert.ok(out.results.every(r => !r.ok));
  assert.ok(out.results[1].skipped);
  assert.equal(auth.client.data.justificationRequests.length, 0);
});

test('bad input is refused before anything is sent', async () => {
  const auth = await fresh();
  await assert.rejects(sendJustifications(auth, { reasonId: 3, items: [{ day: 'yesterday' }] }), /לא נבחרו/);
  await assert.rejects(cancelJustification(auth, {}), /חסר/);
});
