// The Java copy of the WhatsApp rules (alerts while the app is closed) must understand exactly what the JS does.
// Skipped when there is no JDK.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync } from 'node:fs';
import { execFileSync, spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { understand } from '../../../aluma/js/wa-understand.js';
const here = new URL('.', import.meta.url).pathname;
const V = JSON.parse(readFileSync(join(here, 'wa-understand.vectors.json'), 'utf8'));
const EXTRA = ['המורה לאנגלית חולה', 'שיעור 4 עובר לכיתה ט3', 'מחר שיעור שלישי בוטל', 'ביום ה׳ אין חינוך גופני', 'השיעור של רונית כהן מבוטל מחר',
  'יש מילוי מקום בהיסטוריה', 'מחרתיים יציאה מוקדמת', 'הבוחן בלשון הוקדם', 'שיעור תנ״ך בספרייה היום', 'בדיקה 1 2 3', 'אין לימודים מחר', 'השיעור החמישי מתקיים כרגיל'];
const hasJava = spawnSync('javac', ['-version']).status === 0;
test('Java rules = JS rules', { skip: !hasJava && 'no JDK' }, () => {
  const dir = mkdtempSync(join(tmpdir(), 'wau-'));
  execFileSync('javac', ['-encoding', 'UTF-8', '-d', dir, join(here, '../apps/android/native/WaUnderstand.java'), join(here, 'WaUnderstandCheck.java')]);
  const cases = [...V.cases.map(c => [c.now || V.now, c.text]), ...EXTRA.map(t => [V.now, t]), ...EXTRA.map(t => ['2026-12-16T18:30:00', t])];
  const input = [...V.lessons.map(l => ['L', l.subject, l.day, l.lesson ?? '', l.start || '', l.teacher || ''].join('\t')), ...cases.map(([n, t]) => ['C', n, t].join('\t'))].join('\n') + '\n';
  const out = execFileSync('java', ['-cp', dir, 'WaUnderstandCheck'], { input, encoding: 'utf8' }).trim().split('\n');
  cases.forEach(([n, t], i) => {
    const r = understand(t, { lessons: V.lessons, now: new Date(n) });
    const js = r === null ? 'null' : [r.kind, r.subject, r.day, r.relevant, r.lesson ?? null, r.summary].map(x => x === undefined ? 'null' : String(x)).join('\t');
    assert.equal(out[i], js, `${n} ${t}`);
  });
});
