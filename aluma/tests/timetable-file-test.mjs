// A weekly timetable from an uploaded Excel / CSV file (aluma/js/timetable-file.js) – files made here, no network.
// node aluma/tests/timetable-file-test.mjs
import { deflateRawSync } from 'node:zlib';
import { xlsxRows, csvRows, parseTimetable, dayOf, toEvents, applyTo, save, remove } from '../js/timetable-file.js';

let fails = 0;
const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
globalThis.localStorage = { m: {}, getItem(k) { return this.m[k] ?? null; }, setItem(k, v) { this.m[k] = String(v); }, removeItem(k) { delete this.m[k]; } };

// a minimal .xlsx the way Excel writes it: a zip (deflated) with the shared strings and the first sheet
function zip(files) {
  const enc = new TextEncoder(), parts = [], central = []; let off = 0;
  for (const [name, text] of Object.entries(files)) {
    const raw = enc.encode(text), data = deflateRawSync(raw), n = enc.encode(name);
    const h = Buffer.alloc(30); h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE(8, 8); h.writeUInt32LE(data.length, 18); h.writeUInt32LE(raw.length, 22); h.writeUInt16LE(n.length, 26);
    parts.push(h, n, data);
    const c = Buffer.alloc(46); c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(8, 10); c.writeUInt32LE(data.length, 20); c.writeUInt32LE(raw.length, 24); c.writeUInt16LE(n.length, 28); c.writeUInt32LE(off, 42);
    central.push(c, n); off += 30 + n.length + data.length;
  }
  const cd = Buffer.concat(central), e = Buffer.alloc(22);
  e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(Object.keys(files).length, 8); e.writeUInt16LE(Object.keys(files).length, 10); e.writeUInt32LE(cd.length, 12); e.writeUInt32LE(off, 16);
  return Buffer.concat([...parts, cd, e]);
}
function xlsx(rows) {
  const strings = [], idx = s => { let i = strings.indexOf(s); if (i < 0) { i = strings.length; strings.push(s); } return i; };
  const col = i => String.fromCharCode(65 + i);
  const sheet = rows.map((r, ri) => `<row r="${ri + 1}">${r.map((v, ci) => v === '' ? '' : typeof v === 'number'
    ? `<c r="${col(ci)}${ri + 1}"><v>${v}</v></c>` : `<c r="${col(ci)}${ri + 1}" t="s"><v>${idx(v)}</v></c>`).join('')}</row>`).join('');
  const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
  return zip({
    '[Content_Types].xml': '<Types/>',
    'xl/sharedStrings.xml': `<sst>${strings.map(s => `<si><t xml:space="preserve">${esc(s)}</t></si>`).join('')}</sst>`,
    'xl/worksheets/sheet1.xml': `<worksheet><sheetData>${sheet}</sheetData></worksheet>`,
  });
}

ok(dayOf('יום ראשון') === 0 && dayOf("ב'") === 1 && dayOf('ה׳') === 4 && dayOf('Friday') === 5 && dayOf('מתמטיקה') === -1, 'day names: יום ראשון / ב\' / ה׳ / Friday');

// 1. the common layout: days across the top, periods (with times) down the side, subject + teacher in a cell
const grid = [
  ['מערכת שעות ט׳2', '', '', '', '', ''],
  ['שיעור', 'ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי'],
  ['1 08:00-08:45', 'מתמטיקה\nמשה דוד', 'אנגלית', 'היסטוריה', '', 'תנ"ך'],
  ['הפסקה', '', '', '', '', ''],
  ['2 08:50-09:35', 'אנגלית\nשירן\nחדר 111', 'מתמטיקה', '', 'מדעים', 'ספרות'],
  ['3', 'ספורט', '', 'מתמטיקה', '', ''],
];
const rows = await xlsxRows(xlsx(grid));
ok(rows[2][1] === 'מתמטיקה\nמשה דוד', 'xlsx: shared strings with line breaks are read');
const plan = parseTimetable(rows);
ok(plan.lessons.length === 10, `10 lessons (got ${plan.lessons.length}); the "הפסקה" row is skipped`);
const sun1 = plan.lessons.find(l => l.day === 0 && l.lesson === 1);
ok(sun1.subject === 'מתמטיקה' && sun1.info === 'משה דוד' && sun1.start === '08:00' && sun1.end === '08:45', 'subject, teacher and times');
ok(plan.lessons.find(l => l.day === 0 && l.lesson === 2).info === 'שירן · חדר 111', 'teacher and room on the next lines');
ok(plan.lessons.find(l => l.day === 0 && l.lesson === 3).start === null, 'a period with no time in the file has none (Mashov\'s is used)');
ok(plan.days.join() === '0,1,2,3,4', 'days ראשון–חמישי');

// 2. turned: days down the side, periods across the top; time cells as Excel times (a fraction of a day)
const turned = await xlsxRows(xlsx([['', 'שיעור 1', 'שיעור 2'], ['א׳', 'לשון', 'חשבון'], ['ב׳', 'חשבון', ''], ['ג׳', 'אנגלית', 'מדעים']]));
const p2 = parseTimetable(turned);
ok(p2.lessons.length === 5 && p2.lessons.find(l => l.day === 1 && l.lesson === 1).subject === 'חשבון', 'days down the side work too');
const timeCell = await xlsxRows(xlsx([['שעה', 'ראשון', 'שני', 'שלישי'], [0.3333333, 'א', 'ב', 'ג']]));
ok(timeCell[1][0] === '08:00', 'an Excel time cell (0.333…) reads as 08:00');

// 3. CSV, with quoted cells holding commas and line breaks
const csv = 'שיעור,ראשון,שני,שלישי\r\n1,"מתמטיקה, הקבצה א","אנגלית\nשירן",היסטוריה\r\n2,ספורט,,מדעים\r\n';
const p3 = parseTimetable(csvRows(csv));
ok(p3.lessons.length === 5 && p3.lessons[0].subject === 'מתמטיקה, הקבצה א' && p3.lessons.find(l => l.day === 1).info === 'שירן', 'CSV with quotes, commas and line breaks');

// 4. clear errors
let err = ''; try { parseTimetable([['a', 'b'], ['c', 'd']]); } catch (e) { err = e.message; }
ok(/ימי השבוע/.test(err), 'no days → a clear message');

// 5. → dated lessons; a period with no time gets Mashov's time; the file replaces Mashov's fixed lessons
const now = new Date(2026, 11, 20, 9, 0);             // a Sunday (local time)
const mashovLesson = (day, lesson, h) => ({ title: 'X', start: new Date(2026, 11, day, h, 0).toISOString(), end: new Date(2026, 11, day, h, 45).toISOString(), allDay: false, lesson });
const ev = toEvents(plan, { now, days: 7, mashovEvents: [mashovLesson(20, 3, 10)] });
const sport = ev.find(e => e.title === 'ספורט');
ok(sport && new Date(sport.start).getHours() === 10 && !sport.allDay, 'period 3 has no time in the file → Mashov\'s 10:00');
ok(ev.filter(e => new Date(e.start).getDay() === 0).length === 3, 'Sunday: 3 lessons from the file');
const d = { profile: { sub: 'mashov-x' }, calSource: 'משוב (מערכת שעות)', events: [mashovLesson(21, 1, 8), { title: 'מבחן', start: new Date(2026, 11, 22).toISOString(), allDay: true, kind: 'exam' }] };
ok(applyTo(d) === d, 'no file saved → Mashov\'s data unchanged');
save('mashov-x', plan);
const withFile = applyTo(d);
ok(withFile.calSource.startsWith('מערכת שעות מקובץ') && !withFile.events.some(e => e.title === 'X') && withFile.events.some(e => e.kind === 'exam'), 'with a file: its lessons instead of Mashov\'s, other events kept');
ok(applyTo({ ...d, calSource: 'שחף (מערכת שעות)' }).calSource === 'שחף (מערכת שעות)', 'Shahaf connected → Shahaf stays first');
remove('mashov-x');
ok(applyTo(d) === d, 'deleted → Mashov again');

console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
process.exit(fails ? 1 : 0);
