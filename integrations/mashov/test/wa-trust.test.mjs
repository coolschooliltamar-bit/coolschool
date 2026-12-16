// Trusted senders: the same person only by whole words – "חיה" on the list must not let "אחיה" in (a real bug, 16.12)
import { test } from 'node:test';
import assert from 'node:assert/strict';
globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
const { sameName } = await import('../../../aluma/js/whatsapp-live.js');
test('trusted senders match by whole words, not parts of a name', () => {
  for (const [a, b] of [['אחיה', 'חיה'], ['אחיה', 'אח'], ['timna', 'tim'], ['דני', 'דניאל'], ['', 'x']]) assert.equal(sameName(a, b), false, `${a} ≠ ${b}`);
  for (const [a, b] of [['מירב צבירי', 'מירב'], ['timna', 'timna'], ['אחיה', 'אחיה'], ['מירב צבירי', 'צבירי מירב']]) assert.equal(sameName(a, b), true, `${a} = ${b}`);
});
