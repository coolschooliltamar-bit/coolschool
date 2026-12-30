// The school's Shahaf site, read with no login (src/site.js) – made-up pages in the real sites' structure, no network.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SiteClient, siteTimetable, siteList, siteMessages, shahafSiteOf, normalizeShahafUrl } from '../src/site.js';
import { AuthManager } from '../src/auth.js';
import { getDailySchedule, getScheduleChanges, getUpcomingExams } from '../src/shahaf.js';
import { toLive } from '../src/live.js';
import { addDays } from '../src/time.js';

const NOW = new Date('2026-11-23T09:00:00+02:00');           // Monday; the week starts on Sunday 22.11
const dm = d => `${d.slice(8)}.${d.slice(5, 7)}`;
// a week of the class's timetable, as tab=changestable shows it
function week(sun) {
  const days = [0, 1, 2, 3, 4, 5].map(i => addDays(sun, i));
  const head = days.map((d, i) => `<td class="CTitle" data-day="${i}">יום ${'ראשון שני שלישי רביעי חמישי שישי'.split(' ')[i]} ${dm(d)}</td>`).join('');
  const cell = (i, n) => {
    if (i === 1 && n === 1) return '<div class="TTChange TableFreeChange">ביטול אנגלית, מורה ב</div>';                         // cancelled, no lesson block
    if (i === 1 && n === 2) return '<div class="TTLesson"><b>מתמטיקה</b><br/>מורה א</div><div class="TTChange TableFillChange">מילוי מקום: מורה ג</div>';
    if (i === 2 && n === 1) return '<div class="TTLesson"><b>היסטוריה</b>&nbsp;&nbsp;(ט2)מורה ד</div><div class="TTLesson"><b>היסטוריה</b><br/>מורה ה</div>';   // two groups
    if (i === 5) return '';
    return `<div class="TTLesson"><b>${['תנ"ך', 'מדעים', 'ספרות'][n % 3]}</b><br/>מורה ${n}</div>`;
  };
  const rows = [1, 2, 3].map(n => `<tr><td class="CName"><b>${n}<br/><span class="hour-time">${String(7 + n).padStart(2, "0")}:00</span><br/><span class="hour-time">${String(7 + n).padStart(2, "0")}:45</span></b></td>${days.map((d, i) => `<td class="TTCell" data-day="${i}">${cell(i, n)}</td>`).join('')}</tr>`).join('');
  return `<html><head><title>תיכון הדגמה - שחף</title></head><body><table class="TTTable"><tr><td></td>${head}</tr>${rows}</table><div class="UpdateDate">מעודכן ל: 23.11.2026, שעה: 06:45</div></body></html>`;
}
const FRONT = '<html><head><title>תיכון הדגמה - שחף</title></head><body><select name="cls"><option value="36">ט2</option><option value="7">ט1</option></select></body></html>';
const LISTS = {
  changes: '<ul><li class="ChangesInfo">23.11.2026, שיעור 1, מורה ב, ביטול שעור</li><li class="ChangesInfo">30.11.2026, שיעור 3, מורה ג, מילוי מקום</li></ul>',
  exams: '<ul><li class="ChangesInfo">25.11.2026, <b>מבחן במתמטיקה</b> משיעור 2 עד שיעור 3 לכיתות: ט1</li><li class="ChangesInfo">25.11.2026, <b>מבחן במתמטיקה</b> לכיתות: ט2</li></ul>',
  events: '<div class="EmptyList">אין אירועים</div>',
  messages: '<div class="MsgCell">ביום חמישי הלימודים מסתיימים ב-12:30</div>',
};
// a fake site: the "week" offset is counted from `zero` (on a weekend a real site counts from next week)
function fakeSite({ zero = '2026-11-22', closed = false } = {}) {
  const calls = [];
  const fn = async url => {
    const u = new URL(url); calls.push(u);
    if (closed) return new Response('<form action="/Account/SignIn"><input type="password"></form> הזדהות', { status: 200 });
    const tab = u.searchParams.get('tab'), off = Number(u.searchParams.get('week') || 0);
    const html = !tab ? FRONT : tab === 'changestable' ? week(addDays(zero, off * 7)) : LISTS[tab];
    return new Response(html, { status: 200, headers: { 'Content-Type': 'text/html' } });
  };
  return { fn, calls };
}
const siteAuth = opts => { const f = fakeSite(opts); return { auth: new AuthManager({ site: 'https://demo.shahaf.site', cls: 'ט׳2' }, { client: new SiteClient({ site: 'demo.shahaf.site', fetchImpl: f.fn, now: () => NOW }) }), calls: f.calls }; };

test('address: only https://<school>.shahaf.site, also from a pasted link', () => {
  assert.equal(shahafSiteOf('https://Dugma.shahaf.site/?cls=36&tab=changes'), 'https://dugma.shahaf.site');
  assert.equal(shahafSiteOf('\u200fdugma.shahaf.site\u200f'), 'https://dugma.shahaf.site');
  for (const bad of ['https://shahaf.site.evil.com', 'https://a.b.shahaf.site', 'www.shahaf.site', 'https://x.shahaf.site:8080', 'https://u:p@x.shahaf.site']) assert.equal(shahafSiteOf(bad), null, bad);
  assert.equal(normalizeShahafUrl('x.shahaf.site'), 'https://x.shahaf.site');
});

test('timetable: times, two groups in one period, a cancelled cell keeps its subject, a substitute', () => {
  const w = siteTimetable(week('2026-11-22'), '2026-11-22');
  assert.equal(w.weekStart, '2026-11-22'); assert.equal(w.updatedAt, '2026-11-23 06:45');
  const mon = w.days.find(d => d.date === '2026-11-23').lessons;
  const cancelled = mon.find(l => l.lesson === 1);
  assert.equal(cancelled.subject, 'אנגלית'); assert.equal(cancelled.change.kind, 'cancelled');
  assert.equal(mon.find(l => l.lesson === 2).change.kind, 'substitution');
  assert.deepEqual(w.days.find(d => d.date === '2026-11-24').lessons.filter(l => l.lesson === 1).map(l => `${l.subject} / ${l.info[0]}`).sort(),
    ['היסטוריה (ט2) / מורה ד', 'היסטוריה / מורה ה']);
  assert.equal(mon.find(l => l.lesson === 3).start, '10:00');
});

test('lists: changes with their lesson, one exam for its groups, empty events, messages', () => {
  const ch = siteList(LISTS.changes, '2026-11-23', 'changes');
  assert.deepEqual(ch.map(c => [c.date, c.lesson, c.kind]), [['2026-11-23', 1, 'cancelled'], ['2026-11-30', 3, 'substitution']]);
  const ex = siteList(LISTS.exams, '2026-11-23', 'exams');
  assert.equal(ex.length, 1); assert.equal(ex[0].heading, 'מבחן במתמטיקה'); assert.equal(ex[0].text.split('\n').length, 3);
  assert.deepEqual(siteList(LISTS.events, '2026-11-23', 'events'), []);
  assert.equal(siteMessages(LISTS.messages, '2026-11-23').length, 1);
});

test('no login: the class from Mashov is found on the site, and the four functions work', async () => {
  const { auth, calls } = siteAuth();
  const day = await getDailySchedule(auth, { date: '2026-11-23', now: NOW });
  assert.equal(day.class, 'ט2'); assert.equal(day.count, 3);
  assert.equal(day.lessons[0].change, 'ביטול אנגלית, מורה ב');
  assert.equal((await getScheduleChanges(auth, { days: 7, now: NOW })).count, 2);
  assert.equal((await getUpcomingExams(auth, { days: 30, now: NOW })).count, 1);
  assert.ok(calls.every(u => u.hostname === 'demo.shahaf.site' && !u.searchParams.has('pwd')));   // only the school's site, no password anywhere
  const live = await toLive(auth, { now: NOW, days: 7 });
  assert.ok(live.events.some(e => e.title === 'אנגלית – בוטל'));
});

test('a weekend: the site counts its weeks from next week – Aluma asks again and gets the right one', async () => {
  const { auth, calls } = siteAuth({ zero: '2026-11-29' });   // "week=0" already shows next week
  const day = await getDailySchedule(auth, { date: '2026-11-23', now: NOW });
  assert.equal(day.count, 3);
  assert.ok(calls.some(u => u.searchParams.get('week') === '-1'));
});

test('a closed site (it asks for the Ministry login) says so – no wrong "no lessons"', async () => {
  const { auth } = siteAuth({ closed: true });
  await assert.rejects(auth.ensure(), /דורש התחברות/);
});
