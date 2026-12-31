// "חזרתי ממחלה": everything that was missed on the days the user was sick, in one card – the lessons, the homework
// written in them, what has to be handed in, tests, updates and messages – and the next steps: a justification request,
// a note to the homeroom teacher, asking a classmate and asking for more time.
// Everything is built on the device from the same permission-checked tools as the answers. Nothing goes to an AI, and
// nothing is sent without the existing "אישור" steps. The card in the chat history keeps only the student and the days.
import { NOW, subjectName } from './data.js';
import * as T from './tools.js';
import { db } from './store.js';
import { LIVE } from './google.js';
import { datesIn, dayOf, keyOf } from './justify.js';

const DAYS = ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת'];
const DAY_RE = '(ראשון|שני|שלישי|רביעי|חמישי|שישי)';
const TEST_RE = /מבחן|בוחן|בחינה|מבדק|\b(test|exam|quiz)\b/i;
export const ymd = d => { d = new Date(d); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const at = day => { const [y, m, d] = day.split('-').map(Number); return new Date(y, m - 1, d, 12); };
const shift = n => { const d = at(ymd(NOW)); d.setDate(d.getDate() + n); return ymd(d); };
const offsetOf = day => Math.round((at(day) - at(ymd(NOW))) / 864e5);
export const shortDay = day => { const d = at(day); return `${DAYS[d.getDay()]} ${d.getDate()}.${d.getMonth() + 1}`; };
export const daysText = days => {
  const names = days.map(d => `יום ${shortDay(d)}`);
  return names.length < 3 ? names.join(' ו') : `${names.length} ימים (${shortDay(days[0])} – ${shortDay(days[days.length - 1])})`;
};
const safe = (fn, or) => { try { return fn(); } catch { return or; } };

// "הייתי חולה אתמול", "חזרתי ממחלה", "לא הייתי ביום שני מה פספסתי", "דנה הייתה חולה"
// Not: a request to justify or to write to someone (their own flows), a sickness still to come, a general question.
export function isCatchupRequest(ctx, text) {
  if (!ctx || !['student', 'parent'].includes(ctx.role)) return false;
  const t = String(text || '').replace(/[?!,"׳״]/g, ' ').replace(/\.(?!\d)/g, ' ').replace(/\s+/g, ' ').trim();
  if (!t || t.length > 90) return false;
  if (/(הצדק|להצדיק|תצדיק|מצדיק|אישור|רופא|בדיקה|תנסח|תכתוב|תכתבי|תשלח|תשלחי|נסחי|כתבי|להודיע|תודיע|למורה|למחנכ|מחר|ציון|קיבלתי)/.test(t)) return false;
  if (/^(איך|כמה|האם|למה|מותר)( |$)/.test(t) || /(^| )אם( |$)/.test(t)) return false;
  if (/חזרתי (מ(ה)?מחלה|אחרי (ה)?מחלה|אחרי שהייתי חול)/.test(t)) return true;
  if (/(הייתי|היה|הייתה|היו|כשהייתי|שהייתי) (חולה|חולים)/.test(t)) return true;
  if (/(פספסתי|החסרתי|הפסדתי|להשלים|פספס|פספסה)/.test(t) && /(חולה|מחלה|לא הייתי|לא היה|לא הייתה|נעדר|לא הגעתי)/.test(t)) return true;
  if (/^(מה )?(אני )?(צריך|צריכה) להשלים$/.test(t)) return true;
  return /^אני חולה( היום)?$/.test(t);
}

// ---------- the timetable of one day (also a day that passed) ----------
export function lessonsOn(ctx, sid, day) {
  if (!ctx.live) {
    const r = safe(() => T.getSchedule(ctx, { studentId: sid, dayOffsetN: offsetOf(day) }), { data: [] });
    return (r.data || []).filter(l => !(l.change && l.change.kind === 'cancelled')).map(l => ({ start: l.start, subject: subjectName(l.subject) }));
  }
  const all = (LIVE.events || []).filter(e => !e.allDay && !e.kind);
  let evs = all.filter(e => ymd(e.start) === day);
  // Mashov keeps a weekly timetable, and only the days from today on are dated: a day that passed = the same weekday
  if (!evs.length && LIVE.source === 'משוב' && offsetOf(day) < 0) {
    const same = all.filter(e => new Date(e.start).getDay() === at(day).getDay()).sort((a, b) => new Date(a.start) - new Date(b.start));
    evs = same.length ? same.filter(e => ymd(e.start) === ymd(same[0].start)) : [];
  }
  const seen = new Set();
  return evs.sort((a, b) => new Date(a.start) - new Date(b.start)).map(e => ({ start: new Date(e.start).toTimeString().slice(0, 5), subject: e.title || e.summary || '' }))
    .filter(l => { const k = `${l.start}|${l.subject}`; return l.subject && !seen.has(k) && seen.add(k); });
}
// a day with school: it has lessons; with no timetable at all – Sunday to Thursday
function isSchoolDay(ctx, sid, day) {
  const wd = at(day).getDay(); if (wd === 6) return false;
  if (lessonsOn(ctx, sid, day).length) return true;
  return wd !== 5 && !(ctx.live ? (LIVE.events || []).length : true);
}
// the last n school days up to (and including) `until`
function schoolDays(ctx, sid, n, until = shift(0)) {
  const out = [];
  for (let k = offsetOf(until), i = 0; out.length < n && i < 21; k--, i++) if (isSchoolDay(ctx, sid, shift(k))) out.unshift(shift(k));
  return out;
}
export const recentDays = (ctx, sid) => schoolDays(ctx, sid, 7);
const lastDow = name => { const want = DAYS.indexOf(name); for (let n = 0; n < 7; n++) if (at(shift(-n)).getDay() === want) return shift(-n); return shift(0); };
const between = (ctx, sid, from, to) => { const out = []; for (let k = offsetOf(from); k <= offsetOf(to); k++) if (isSchoolDay(ctx, sid, shift(k))) out.push(shift(k)); return out; };

// which days: the ones said; else the unjustified absences of the last days; else the last school day
export function daysFrom(ctx, sid, text) {
  const t = String(text || '').replace(/[?!,]/g, ' ').replace(/\s+/g, ' ');
  const range = t.match(new RegExp(`(?:^| )מ-?(?:יום )?${DAY_RE} (?:ו)?עד (?:יום )?${DAY_RE}`));
  if (range) { const to = lastDow(range[2]); let from = lastDow(range[1]); if (from > to) from = shift(offsetOf(from) - 7); const r = between(ctx, sid, from, to); if (r.length) return r; }
  const since = t.match(new RegExp(`(?:^| )(?:מאז |מ-?)(?:יום )?${DAY_RE}( |$)`));
  if (since) { const r = between(ctx, sid, lastDow(since[1]), shift(-1)); if (r.length) return r; }
  if (/(כל השבוע|כל שבוע)/.test(t)) { const r = between(ctx, sid, shift(-at(shift(0)).getDay()), shift(0)); if (r.length) return r; }
  const num = t.match(/(?:^| )(יומיים|שלושה ימים|ארבעה ימים|חמישה ימים|([2-9]) ימים)( |$)/);
  if (num) return schoolDays(ctx, sid, num[2] ? +num[2] : { 'יומיים': 2, 'שלושה ימים': 3, 'ארבעה ימים': 4, 'חמישה ימים': 5 }[num[1]], shift(-1));
  const said = [...datesIn(t)].filter(d => offsetOf(d) <= 0 && offsetOf(d) > -60).sort();
  if (said.length) return said;
  if (/^ ?אני חולה/.test(t)) return [shift(0)];
  const att = safe(() => T.getAttendance(ctx, { studentId: sid, days: 0 }), { data: [] });
  const absent = [...new Set((att.data || []).filter(a => a.status === 'absent' && !a.justified).map(dayOf))].filter(d => offsetOf(d) <= 0 && offsetOf(d) >= -7).sort();
  return absent.length ? absent.slice(-5) : schoolDays(ctx, sid, 1, shift(-1));
}

// ---------- what was missed on those days ----------
// alerts: the WhatsApp / Shahaf updates of this account (they stay on the device)
export function build(ctx, { studentId: sid, days }, { alerts = [] } = {}) {
  const set = new Set(days), first = days[0], last = days[days.length - 1];
  const notes = ctx.live ? (LIVE.lessonNotes || []).filter(n => set.has(n.day)) : [];
  const perDay = days.map(day => ({ day, lessons: lessonsOn(ctx, sid, day), notes: notes.filter(n => n.day === day) }));
  const all = (safe(() => T.getAssignments(ctx, { studentId: sid }), { data: [] }).data || []).filter(a => a.due && a.status !== 'submitted');
  const open = all.filter(a => { const d = ymd(a.due); return d >= first && offsetOf(d) <= 7; })
    // homework already listed under its lesson is not repeated as a hand-in
    .filter(a => !notes.some(n => n.subject === a.subject && n.task === a.title));
  const isTest = a => TEST_RE.test(a.title || '');
  const events = ctx.live ? (LIVE.events || []).filter(e => TEST_RE.test(e.title || e.summary || '') && set.has(ymd(e.start))).map(e => ({ subject: '', title: e.title || e.summary, date: e.start })) : [];
  const missedTests = [...all.filter(a => isTest(a) && set.has(ymd(a.due))).map(a => ({ subject: a.subject, title: a.title, date: a.due })), ...events];
  const upcoming = (safe(() => T.getUpcomingTests(ctx, { studentId: sid, days: 7 }), { data: [] }).data || []).filter(x => !set.has(ymd(x.date)));
  const due = open.filter(a => !(isTest(a) && set.has(ymd(a.due))));
  const updates = alerts.filter(u => u.info && set.has(u.info.day)).map(u => u.info.summary);
  const messages = (safe(() => T.getAnnouncements(ctx, { studentId: sid }), { data: [] }).data || [])
    .filter(m => m.date && ymd(m.date) >= first && offsetOf(ymd(m.date)) <= 0 && offsetOf(ymd(m.date)) <= offsetOf(last) + 3)
    .map(m => ({ from: m.teacherName || '', subject: m.subject && m.subject !== 'משוב' ? m.subject : String(m.body || '').slice(0, 90), date: m.date }));
  const sent = db().justify || {};
  const absences = (safe(() => T.getAttendance(ctx, { studentId: sid, days: 0 }), { data: [] }).data || [])
    .filter(a => a.status === 'absent' && set.has(dayOf(a)) && !a.justified && !sent[keyOf(sid, a)]);
  return { perDay, due, missedTests, upcoming, updates, messages, absences };
}

// ---------- texts (the user reads and edits them before anything is sent or copied) ----------
export const teacherText = (ctx, { teacher, days, child }) => {
  const parent = ctx.role === 'parent', sign = parent ? ctx.user.name : String(ctx.user.name || '').split(' ')[0];
  return [teacher ? `שלום ${teacher},` : 'שלום,',
    parent ? `${child} היה/הייתה חולה ב${daysText(days)} והחסיר/ה את השיעורים. נשמח לדעת אם יש משהו להשלים.`
      : `הייתי חולה ב${daysText(days)} והחסרתי את השיעורים. אשמח לדעת אם יש משהו שצריך להשלים.`,
    'תודה,', sign].join('\n');
};
export const friendText = days => `היי, הייתי חולה ב${daysText(days)}. אפשר לשלוח לי מה עשיתם ומה נשאר להשלים? תודה!`;
// the justification flow reads the days and the reason from a sentence
export const justifySentence = days => `להצדיק חיסור ${days.map(d => { const x = at(d); return `${x.getDate()}.${x.getMonth() + 1}`; }).join(' ')} הייתי חולה`;

export function summary(ctx, sid, days, name = '') {
  const b = build(ctx, { studentId: sid, days });
  const lessons = b.perDay.reduce((n, d) => n + d.lessons.length, 0), notes = b.perDay.reduce((n, d) => n + d.notes.length, 0);
  const parts = [lessons ? (lessons === 1 ? 'שיעור אחד' : `${lessons} שיעורים`) : '', notes ? `${notes} רישומי שיעורי בית` : '',
    b.due.length ? (b.due.length === 1 ? 'הגשה אחת פתוחה' : `${b.due.length} הגשות פתוחות`) : '',
    b.missedTests.length ? (b.missedTests.length === 1 ? 'מבחן שהיה באותם ימים' : `${b.missedTests.length} מבחנים שהיו באותם ימים`) : ''].filter(Boolean);
  return `${name ? `ריכזתי מה ${name} החסיר/ה` : 'רפואה שלמה. ריכזתי מה פספסת'} ב${daysText(days)}${parts.length ? `: ${parts.join(', ')}` : ''}.`;
}

export function catchupAnswer(ctx, text, sid, childName = '') {
  if (ctx.role === 'parent' && !sid) return { text: 'כדי לראות מה הוחסר צריך קודם לקשר ילד בעזרת קוד מבית הספר (בהגדרות).', cards: [], chips: [] };
  sid = sid || ctx.userId;
  const days = daysFrom(ctx, sid, text);
  if (!days.length) return { text: 'לא מצאתי יום לימודים להשלים. באיזה יום לא היית?', cards: [], chips: ['הייתי חולה אתמול'] };
  return { text: summary(ctx, sid, days, ctx.role === 'parent' ? childName : ''), cards: [{ type: 'catchup', studentId: sid, days }], chips: [] };
}
