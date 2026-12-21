// Shahaf's app data (the "views" of one week) → plain dated data.
// A port of parse_week in NirBY/ha-shahaf (MIT, custom_components/shahaf/model.py), with the same rules:
// dates come only from what Shahaf returned (no lesson is repeated into days it did not send), and a lesson's time
// is used only when Shahaf printed one.
//
// The raw shape, per view: { t: title, tb: { l: { date }, r: { date } }, d: [ { k: 'MMDD', r: [ { h: [...], i: [...] } ] } ] }
//   h = the row's heading cells, i = its content cells; each cell is { t: text, s: { s: 'style;fields:…', textStyle } }
import { ShahafError } from './client.js';
import { addDays, sunday, weekday } from './time.js';

const MONTHS = { 'ינואר': 1, 'פברואר': 2, 'מרץ': 3, 'מרס': 3, 'אפריל': 4, 'מאי': 5, 'יוני': 6, 'יולי': 7, 'אוגוסט': 8, 'ספטמבר': 9, 'אוקטובר': 10, 'נובמבר': 11, 'דצמבר': 12 };
const pad = n => String(n).padStart(2, '0');

export function textParts(cells) {
  if (cells == null) return [];
  if (typeof cells === 'string') cells = [{ t: cells }];
  if (!Array.isArray(cells)) throw new ShahafError('מבנה טקסט לא מוכר משחף');
  return cells.filter(c => c && typeof c === 'object' && c.t != null).map(c => String(c.t).replace(/\u00a0/g, ' ').trim()).filter(Boolean);
}

const valid = (y, m, d) => { const t = new Date(Date.UTC(y, m - 1, d)); return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d; };
// a day and month with no year: the year that puts it closest to the reference day
function nearby(month, day, ref) {
  const y0 = Number(ref.slice(0, 4)), at = Date.parse(ref + 'T00:00:00Z');
  const c = [y0 - 1, y0, y0 + 1].filter(y => valid(y, month, day)).map(y => `${y}-${pad(month)}-${pad(day)}`);
  if (!c.length) return null;
  return c.sort((a, b) => Math.abs(Date.parse(a + 'T00:00:00Z') - at) - Math.abs(Date.parse(b + 'T00:00:00Z') - at))[0];
}
// "יום ה 26 נובמבר" / "26 נובמבר 2026" / "26/11" / "26.11.2026" → 'YYYY-MM-DD' (or null)
export function hebrewDate(text, ref) {
  const n = /(?:^|[^\d:])(\d{1,2})[./](\d{1,2})(?:[./](\d{2}|\d{4}))?(?![\d:])/.exec(text);
  if (n) {
    const day = Number(n[1]), month = Number(n[2]), y = n[3] ? Number(n[3].length === 2 ? '20' + n[3] : n[3]) : null;
    if (month >= 1 && month <= 12) {
      if (y) return valid(y, month, day) ? `${y}-${pad(month)}-${pad(day)}` : null;
      const d = nearby(month, day, ref); if (d) return d;
    }
  }
  for (const [name, month] of Object.entries(MONTHS)) {
    const m = new RegExp(`(\\d{1,2})\\s+${name}(?:\\s+(\\d{4}))?`).exec(text);
    if (!m) continue;
    const day = Number(m[1]);
    if (m[2]) return valid(Number(m[2]), month, day) ? `${m[2]}-${pad(month)}-${pad(day)}` : null;
    return nearby(month, day, ref);
  }
  return null;
}

const ymd = s => (/^\d{8}$/.test(String(s || '')) ? `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}` : null);

// the Sunday the week starts on: the navigation buttons carry the year (left = next week, right = previous – RTL)
function weekStart(view, requested) {
  const tb = view.tb || {}, starts = [];
  for (const [dir, shift] of [['l', -7], ['r', 7]]) {
    const v = tb[dir] && tb[dir].date;
    if (!v) continue;
    const d = ymd(v);
    if (!d) throw new ShahafError('ניווט לא תקין במערכת השעות של שחף');
    starts.push(addDays(d, shift));
  }
  if (starts.some(s => s !== starts[0])) throw new ShahafError('תאריכים לא עקביים במערכת השעות של שחף');
  const want = sunday(requested), start = starts[0] || want;
  if (start !== want) throw new ShahafError('שחף החזיר שבוע אחר מזה שביקשנו');
  return start;
}

const isBold = c => { const s = (c && c.s) || {}; return s.textStyle === 'bold' || String(s.s || '').split(':')[5] === 'bold'; };

function slot(row, day) {
  const info = textParts(row.i);
  if (!info.length) return null;                                   // an empty period is not a lesson
  const head = textParts(row.h);
  // the lesson number: "1", "1." or "שיעור 1" (a row with no number is a footer, not a lesson)
  const num = head.length ? /^(?:שי?עור\s*)?(\d{1,2})\b/.exec(head[0]) : null;
  if (!num) return null;
  // the times: separate cells ("08:00", "08:45") or one cell ("08:00-08:45")
  const clocks = (head.slice(1).join(' ') + ' ' + head[0].slice(num[0].length)).match(/\b\d{1,2}:\d{2}\b/g)?.map(v => v.padStart(5, '0')) || [];
  const [start, end] = clocks.length >= 2 && clocks[1] > clocks[0] ? clocks : [null, null];
  const subjects = [];
  for (const c of row.i || []) { const v = String((c && c.t) ?? '').trim(); if (v && isBold(c) && !subjects.includes(v)) subjects.push(v); }
  return {
    lesson: Number(num[1]), start, end,
    subject: subjects.join(' / ') || info[0],
    subjects,
    info: info.filter(v => !subjects.includes(v)),                  // teachers, room and notes, as Shahaf printed them
    date: day,
  };
}

const CATEGORIES = { 'שינויים': 'changes', 'מבחנים': 'exams', 'אירועים': 'events' };

// one week's payload → { weekStart, days: [{ date, lessons }], changes, exams, events, notices, updatedAt }
export function parseWeek(payload, requested) {
  const views = payload && payload.views;
  if (!Array.isArray(views)) throw new ShahafError('חסרים נתונים בתשובה של שחף');
  const tt = views.find(v => v && v.t === 'מערכת');
  if (!tt || !Array.isArray(tt.d) || !tt.d.length) throw new ShahafError('שחף לא החזיר מערכת שעות לשבוע הזה', { code: 'NO_DATA', status: 404 });
  const start = weekStart(tt, requested);
  const byKey = Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map(i => { const d = addDays(start, i); return [d.slice(5).replace('-', ''), d]; }));
  const days = [];
  for (const sec of tt.d) {
    const day = byKey[sec && sec.k];
    if (!day || !Array.isArray(sec.r)) continue;                   // not a day of this week (a footer…): skipped, not fatal
    days.push({ date: day, weekday: weekday(day), lessons: sec.r.map(r => slot(r, day)).filter(Boolean).sort((a, b) => a.lesson - b.lesson) });
  }
  // not one section was a day of this week: an unknown format – an error, never "no lessons this week"
  if (!days.length) throw new ShahafError('מבנה לא מוכר במערכת השעות של שחף');
  // rows with text but not one of them read as a lesson: the rows look different from what we know – an error, so
  // Aluma never says "no lessons" about a full day
  const filled = tt.d.reduce((n, sec) => n + ((sec && Array.isArray(sec.r)) ? sec.r.filter(r => textParts(r && r.i).length).length : 0), 0);
  if (filled > 0 && !days.some(d => d.lessons.length)) throw new ShahafError('השורות במערכת השעות של שחף לא במבנה המוכר');
  const out = { weekStart: start, days: days.sort((a, b) => a.date.localeCompare(b.date)), changes: [], exams: [], events: [], notices: [], updatedAt: null };
  for (const view of views) {
    if (view === tt || !view) continue;
    const cat = CATEGORIES[view.t] || 'notices';
    let ctx = null;
    for (const sec of view.d || []) for (const row of (sec && sec.r) || []) {
      const head = textParts(row.h), info = textParts(row.i), heading = head.join(' ');
      const up = /מעודכן לתאריך (\d{2})\/(\d{2})\/(\d{4}) שעה (\d{2}:\d{2})/.exec(heading);
      if (up) { out.updatedAt = `${up[3]}-${up[2]}-${up[1]} ${up[4]}`; continue; }
      const d = hebrewDate(heading, start);
      if (d) ctx = d;
      if (!info.length) continue;
      const lesson = /שי?עור\s*(\d+)/.exec(heading);
      out[cat].push({ date: ctx, heading, ...(lesson ? { lesson: Number(lesson[1]) } : {}), text: info.join('\n'), ...(cat === 'notices' ? { view: String(view.t || '') } : {}) });
    }
  }
  return out;
}
