// 31.12: the phone app runs the same actions without the local server (aluma/js/mashov-direct.js) – invented accounts
import { test } from 'node:test'; import assert from 'node:assert/strict';
globalThis.ALUMA_DIRECT_MOCK = true;
const { call } = await import('../../../aluma/js/mashov-direct.js');
const login = username => call('login', { schoolId: '123456', year: '2027', username, password: 'x' });
test('phone mode: student, parent, teacher and both', async () => {
  assert.equal((await login('1')).role, 'student'); assert.equal((await call('act/requests', {})).requests.length, 2); assert.equal((await call('live')).account, undefined);
  await login('222222226'); const d = await call('live'); assert.equal(d.account.kids.length, 2);
  assert.equal((await call('act/activities', { student: d.account.kids[1].guid })).canAnswer, true);
  assert.equal((await login('333333334')).role, 'teacher'); assert.equal((await call('live')).profile.role, 'teacher'); assert.ok((await call('act/teacher-day', {})).lessons.length);
  await login('444444442'); assert.equal((await call('act/role', { to: 'teacher' })).role, 'teacher'); assert.equal((await call('live')).profile.role, 'teacher');
  await call('logout'); await assert.rejects(call('act/requests', {}));
});
