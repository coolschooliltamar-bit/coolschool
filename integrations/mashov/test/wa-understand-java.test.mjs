// The Java copy of the WhatsApp rules (alerts while the app is closed) must understand exactly what the JS does.
// Skipped when there is no JDK.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync } from 'node:fs';
import { execFileSync, spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { understand, homework } from '../../../aluma/js/wa-understand.js';
const here = new URL('.', import.meta.url).pathname;
const V = JSON.parse(readFileSync(join(here, 'wa-understand.vectors.json'), 'utf8'));
const EXTRA = ['המורה לאנגלית חולה', 'שיעור 4 עובר לכיתה ט3', 'מחר שיעור שלישי בוטל', 'ביום ה׳ אין חינוך גופני', 'השיעור של רונית כהן מבוטל מחר',
  'יש מילוי מקום בהיסטוריה', 'מחרתיים יציאה מוקדמת', 'הבוחן בלשון הוקדם', 'שיעור תנ״ך בספרייה היום', 'בדיקה 1 2 3', 'אין לימודים מחר', 'השיעור החמישי מתקיים כרגיל'];
const HW = ['שיעורי בית במתמטיקה: עמודים 154-155 תרגילים 3-6 למחר', "להכין עמ' 27 שאלות 1-4", 'לקרוא את פרק 3 בספר עד יום שני', 'באנגלית להגיש את העבודה עד יום ה׳', 'ש"ב: דף עבודה 12',
  'לשבוע הבא לסכם פרק 2 במחברת', 'מחר בשעה 10:30 אסיפת הורים', 'המורה ללשון חולה היום', 'מישהו יודע מה היה בשיעור?', 'בתנ"ך ללמוד למבחן עמודים 12, 15-18 ו-20', 'לפתור שאלות 4 ו-5 לשיעור הבא'];
const hasJava = spawnSync('javac', ['-version']).status === 0;
test('Java rules = JS rules', { skip: !hasJava && 'no JDK' }, () => {
  const dir = mkdtempSync(join(tmpdir(), 'wau-'));
  execFileSync('javac', ['-encoding', 'UTF-8', '-d', dir, join(here, '../apps/android/native/WaUnderstand.java'), join(here, 'WaUnderstandCheck.java')]);
  const flat = t => t.replace(/\s+/g, ' ');   // one message per line
  const cases = [...V.cases.map(c => [c.now || V.now, flat(c.text), c.group || '']), ...(V.labels || []).map(c => [V.now, flat(c.text), '']), ...EXTRA.map(t => [V.now, t, '']), ...EXTRA.map(t => ['2026-12-16T18:30:00', t, ''])];
  const hw = [...HW.map(t => [t, '']), ...(V.homework || []).map(c => [flat(c.text), c.group || '']), ...(V.labels || []).map(c => [flat(c.text), ''])];
  const input = [...V.lessons.map(l => ['L', l.subject, l.day, l.lesson ?? '', l.start || '', l.teacher || ''].join('\t')), ...cases.map(([n, t, g]) => ['C', n, t, g].join('\t')), ...hw.map(([t, g]) => ['H', t, g].join('\t'))].join('\n') + '\n';
  const out = execFileSync('java', ['-cp', dir, 'WaUnderstandCheck'], { input, encoding: 'utf8' }).trim().split('\n');
  cases.forEach(([n, t, g], i) => {
    const r = understand(t, { lessons: V.lessons, now: new Date(n), group: g });
    const js = r === null ? 'null' : [r.kind, r.subject, r.day, r.relevant, r.lesson ?? null, r.summary].map(x => x === undefined ? 'null' : String(x)).join('\t');
    assert.equal(out[i], js, `${n} ${t}`);
  });
  hw.forEach(([t, g], i) => {
    const r = homework(t, { lessons: V.lessons, group: g });
    const js = r === null ? 'null' : [r.subject, r.due, r.pages, r.exercises, r.score].map(x => x == null ? 'null' : String(x)).join('\t');
    assert.equal(out[cases.length + i], js, `homework: ${t}`);
  });
});
