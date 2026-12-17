// Trusted senders: the same person only by whole words – "חיה" on the list must not let "אחיה" in (a real bug, 16.12)
import { test } from 'node:test';
import assert from 'node:assert/strict';
globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
const { sameName } = await import('../../../aluma/js/whatsapp-live.js');
test('trusted senders match by whole words, not parts of a name', () => {
  for (const [a, b] of [['אחיה', 'חיה'], ['אחיה', 'אח'], ['timna', 'tim'], ['דני', 'דניאל'], ['', 'x']]) assert.equal(sameName(a, b), false, `${a} ≠ ${b}`);
  for (const [a, b] of [['מירב צבירי', 'מירב'], ['timna', 'timna'], ['אחיה', 'אחיה'], ['מירב צבירי', 'צבירי מירב']]) assert.equal(sameName(a, b), true, `${a} = ${b}`);
});

// invisible direction marks WhatsApp puts around an English group name on a Hebrew phone ("⁨9th grade Group A⁩") made
// the group's trusted list not found → everyone counted as trusted (a real bug, 16.12)
test('a group name with invisible marks is the same group – its trusted list applies', async () => {
  const store = { 'aluma-wa-trust|g-1': JSON.stringify({ '9th grade group a': ['~ Timna'] }) };   // (per account)
  globalThis.localStorage = { getItem: k => store[k] ?? null, setItem: (k, v) => { store[k] = v; }, removeItem() {} };
  const { trusted, chosen } = await import('../../../aluma/js/whatsapp-live.js');
  chosen({ userId: 'g-1', whatsapp: {} });
  for (const g of ['9th grade Group A', '\u20689th grade Group A\u2069', '\u200e9th grade Group A']) {
    assert.equal(trusted({ group: g, from: '~אחיה' }), false, JSON.stringify(g));
    assert.equal(trusted({ group: g, from: '\u2068~ Timna\u2069' }), true, JSON.stringify(g));
  }
});
