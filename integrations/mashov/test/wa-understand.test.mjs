// WhatsApp updates understood on the device (no AI). The same vectors are checked against the Java copy.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { understand } from '../../../aluma/js/wa-understand.js';
const V = JSON.parse(readFileSync(new URL('./wa-understand.vectors.json', import.meta.url), 'utf8'));
for (const c of V.cases) test(`understand: ${c.text}`, () => {
  const r = understand(c.text, { lessons: V.lessons, now: new Date(c.now || V.now), group: c.group || '' });
  if (c.kind === null) return assert.equal(r, null);
  assert.ok(r, 'understood'); assert.equal(r.kind, c.kind);
  for (const k of ['subject', 'day', 'relevant', 'summary']) if (k in c) assert.equal(r[k], c[k], k);
});
import { homework } from '../../../aluma/js/wa-understand.js';
const HW = [
  ['שיעורי בית לשיעור הבא: עמודים 154-156 תרגילים 3, 5', { pages: '154-156', due: 'השיעור הבא' }],
  ['שיעורי בית במתמטיקה: עמודים 154-155 תרגילים 3-6 למחר', { subject: 'מתמטיקה', pages: '154-155', exercises: 'תרגילים 3-6', due: 'מחר' }],
  ["במתמטיקה להכין עמ' 27 שאלות 1-4 למחר", { subject: 'מתמטיקה', pages: '27', due: 'מחר' }],
  ['לקרוא את פרק 3 בספר עד יום שני', { due: 'יום שני' }],
  ['באנגלית להגיש את העבודה עד יום ה׳', { subject: 'אנגלית', due: 'יום חמישי' }],
  ['ש"ב: דף עבודה 12', {}],
  ['מחר בשעה 10:30 אסיפת הורים', null],
  ['המורה ללשון חולה היום', null],
  ['מישהו יודע מה היה בשיעור?', null],
  ['כל הכבוד לכולם 👏', null],
];
for (const [t, want] of HW) test(`homework: ${t}`, () => {
  const r = homework(t, { lessons: V.lessons, now: new Date(V.now) });
  if (want === null) return assert.equal(r, null);
  assert.ok(r, 'homework'); for (const k of Object.keys(want)) assert.equal(r[k], want[k], k);
});
// real teacher messages (names and phone numbers removed): what counts as homework, and what was understood
for (const c of V.homework || []) test(`homework (real): ${c.text.slice(0, 50)}`, () => {
  const r = homework(c.text, { lessons: V.lessons, group: c.group || '' });
  if (c.want === null) return assert.equal(r, null);
  assert.ok(r, 'homework'); for (const k of Object.keys(c.want)) assert.equal(r[k], c.want[k], k);
});
// labelled sample messages: homework or not, and which change (if any)
for (const c of V.labels || []) test(`label: ${c.text.slice(0, 50)}`, () => {
  const u = understand(c.text, { lessons: V.lessons, now: new Date(V.now) }), h = homework(c.text, { lessons: V.lessons });
  if (c.homework !== '*') assert.equal(!!h, c.homework === 1, 'homework');
  if (c.change !== '*') assert.equal(u ? u.kind : null, c.change, 'change');
});

// a teacher's signature at the END of a message tells what she teaches; a teacher named inside the text does not
import { signatureSubject } from '../../../aluma/js/wa-understand.js';
test('signature: the subject the sender teaches', () => {
  assert.equal(signatureSubject('הורים יקרים, לצערי אני חולה ולא אוכל להגיע לפגוש אתכם מחר.\nתמנע, המורה לאנגלית.'), 'אנגלית');
  assert.equal(signatureSubject('בברכה, רינה המורה של היסטוריה'), 'היסטוריה');
  assert.equal(signatureSubject('המורה למתמטיקה חולה היום'), null);
  assert.equal(signatureSubject('השיעור בוטל'), null);
});
