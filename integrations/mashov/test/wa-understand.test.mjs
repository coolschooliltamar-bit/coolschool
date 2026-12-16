// WhatsApp updates understood on the device (no AI). The same vectors are checked against the Java copy.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { understand } from '../../../aluma/js/wa-understand.js';
const V = JSON.parse(readFileSync(new URL('./wa-understand.vectors.json', import.meta.url), 'utf8'));
for (const c of V.cases) test(`understand: ${c.text}`, () => {
  const r = understand(c.text, { lessons: V.lessons, now: new Date(c.now || V.now) });
  if (c.kind === null) return assert.equal(r, null);
  assert.ok(r, 'understood'); assert.equal(r.kind, c.kind);
  for (const k of ['subject', 'day', 'relevant', 'summary']) if (k in c) assert.equal(r[k], c[k], k);
});
