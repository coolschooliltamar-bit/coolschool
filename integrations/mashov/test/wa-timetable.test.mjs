// The timetable marks: a cancel with no lesson number marks EVERY lesson of that subject that day (two English
// lessons 11:05 and 11:50 – only the first was marked, 17.12); a written lesson number marks only that one.
import { test } from 'node:test';
import assert from 'node:assert/strict';
globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
const W = await import('../../../aluma/js/whatsapp-live.js');
const { LIVE } = await import('../../../aluma/js/google.js');
const { understand } = await import('../../../aluma/js/wa-understand.js');
test('a cancel marks all the lessons of the subject that day, unless one lesson is named', () => {
  const ev = [['גמרא', 1, '08:40'], ["אנגלית א'", 4, '11:05'], ["אנגלית א'", 5, '11:50'], ["מתמטיקה א'", 7, '14:05']].map(([title, lesson, st]) => ({ title, lesson, start: `2026-12-17T${st}:00` }));
  LIVE.events = ev; const lessons = W.lessons(), now = new Date('2026-12-17T08:00:00');
  const marks = t => { LIVE.waAlerts = [{ group: '9th grade Group A', from: '~Timna', text: t, at: now.toISOString(), info: understand(t, { lessons, now, group: '9th grade Group A אנגלית' }) }]; return ev.map(e => !!W.changeFor(e)); };
  assert.deepEqual(marks('אין שיעורים היום'), [false, true, true, false]);
  assert.deepEqual(marks('היום אין שיעור'), [false, true, true, false]);
  assert.deepEqual(marks('שיעור 5 היום בוטל'), [false, false, true, false]);
});
