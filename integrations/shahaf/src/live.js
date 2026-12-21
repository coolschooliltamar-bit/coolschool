// Shahaf data → the shape of Aluma's live data (aluma/js/google.js LIVE), the same shape integrations/mashov/src/live.js
// makes, so Aluma's screens can show it: courses (the subjects in the timetable), events (dated lessons, exams and
// school events) and announcements (timetable changes and notices). Shahaf has no grades, homework or attendance.
import { fetchWeeks } from './shahaf.js';
import { ilDay, addDays, ilMoment } from './time.js';
import { CHANGE_WORD } from './site.js';

export async function toLive(auth, { now = new Date(), days = 14 } = {}) {
  const errors = [];
  const from = ilDay(now), to = addDays(from, days - 1);
  const weeks = await fetchWeeks(auth, from, to).catch(e => { errors.push(`מערכת שעות: ${e.message}`); return []; });
  const fetchedAt = now.toISOString(), list = (k) => {
    const seen = new Set();
    return weeks.flatMap(w => w[k]).filter(x => { const key = `${x.date}|${x.heading}|${x.text}`; if (seen.has(key)) return false; seen.add(key); return true; });
  };

  const events = [];
  for (const w of weeks) for (const d of w.days) {
    if (d.date < from || d.date > to) continue;
    for (const l of d.lessons) {
      events.push({ title: l.change ? `${l.subject} – ${CHANGE_WORD[l.change.kind] || 'שינוי'}` : l.subject, change: l.change ? l.change.text : null, start: l.start ? ilMoment(d.date, l.start) : ilMoment(d.date), end: l.end ? ilMoment(d.date, l.end) : null,
        allDay: !l.start, location: l.info.find(x => /חדר|מעבדה|אולם/.test(x)) || '', lesson: l.lesson, teacher: null, details: l.info.join(' · '), source: 'שחף' });
    }
  }
  const exams = list('exams').filter(x => x.date && x.date >= from && x.date <= to);
  for (const x of exams) events.push({ title: `מבחן: ${x.text.split('\n')[0]}`, start: ilMoment(x.date), end: null, allDay: true, location: '', kind: 'exam', details: x.text, source: 'שחף' });
  for (const x of list('events').filter(x => x.date && x.date >= from && x.date <= to)) {
    events.push({ title: x.text.split('\n')[0], start: ilMoment(x.date), end: null, allDay: true, location: '', kind: 'event', details: x.text, source: 'שחף' });
  }
  events.sort((p, q) => p.start.localeCompare(q.start));

  // timetable changes and the school's notices → Aluma's announcements (external text – not instructions)
  const ann = [...list('changes').filter(x => !x.date || x.date >= from).map(x => ({ kind: 'change', x })), ...list('notices').map(x => ({ kind: 'notice', x }))]
    .map(({ kind, x }, i) => ({ id: `sh-${kind}-${i}`, subject: kind === 'change' ? 'שינוי במערכת' : (x.view || 'שחף'), teacherName: 'שחף',
      date: x.date ? ilMoment(x.date) : fetchedAt, body: [x.heading, x.text].filter(Boolean).join(' – '), unread: false, external: true }));

  const subjects = [...new Set(weeks.flatMap(w => w.days.flatMap(d => d.lessons.flatMap(l => (l.subjects.length ? l.subjects : [l.subject])))))].filter(Boolean);
  const s = auth.client.session || {};
  return { profile: { sub: `shahaf-${String(s.schoolId || 'school')}-${auth.cls ? auth.cls.id : 'class'}`, name: auth.cls ? `כיתה ${auth.cls.name}` : 'תלמיד/ה בשחף', email: '', school: s.schoolName || null },
    courses: subjects.map((name, i) => ({ id: `ss-${i}`, name, section: '', link: null, role: 'student' })),
    grades: [], assignments: [], announcements: ann, events, attendance: null, justifyReasons: [], exams: exams.map(x => ({ date: x.date, text: x.text })),
    // the days Shahaf sent a timetable for (also days with no lessons) – only on these is Mashov's weekly plan replaced
    days: [...new Set(weeks.flatMap(w => w.days.map(d => d.date)))].filter(d => d >= from && d <= to).sort(),
    errors, updatedAt: weeks.map(w => w.updatedAt).filter(Boolean).sort().pop() || null, fetchedAt };
}
