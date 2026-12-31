// Mashov data → the shape of Aluma's live data (aluma/js/google.js LIVE), so every screen of Aluma works with it:
// courses, grades, assignments (homework), announcements (messages) and events (the weekly timetable as dated lessons).
import { normalizeGrade, normalizeHomework, normalizeMessage, normalizeLesson } from './mashov.js';
import { approvalTypes } from './justify.js';

const DAY = 864e5;
const TYPE = t => (/מבחן|בחינה|exam/i.test(t || '') ? 'exam' : /בוחן|quiz/i.test(t || '') ? 'quiz' : 'assignment');
const at = (date, hhmm) => { if (!hhmm) return null; const [h, m] = String(hhmm).split(':').map(Number); const d = new Date(date); d.setHours(h || 0, m || 0, 0, 0); return d.toISOString(); };

export async function toLive(auth, { now = new Date(), days = 14 } = {}) {
  const errors = [];
  const safe = (name, fn) => auth.run(fn).catch(e => { errors.push(`${name}: ${e.message}`); return []; });
  const [grades, homework, timetable, bells, convs, behave, types] = await Promise.all([
    safe('ציונים', c => c.grades()), safe('שיעורי בית', c => c.homework()), safe('מערכת שעות', c => c.timetable()),
    auth.run(c => c.bells()).catch(() => []), safe('הודעות', c => c.conversations(20)), safe('נוכחות', c => c.behave()),
    auth.run(c => (c.justificationTypes ? c.justificationTypes() : [])).catch(() => []),   // the school's kinds of approval
  ]);
  const fetchedAt = now.toISOString(), list = v => (Array.isArray(v) ? v : []);

  const g = list(grades).map(normalizeGrade).filter(x => x.subject && x.date).map((x, i) => ({
    id: `mg-${i}`, subject: x.subject, type: TYPE(x.type || x.title), title: x.title || x.type || 'ציון',
    ...(x.missing ? { missing: true } : {}),   // 0 in Mashov = missing grade (src/mashov.js)
    score: x.missing ? null : typeof x.grade === 'number' ? x.grade : Number.isFinite(Number(x.grade)) && x.grade !== null && x.grade !== '' ? Number(x.grade) : x.grade,
    max: 100, date: new Date(x.date).toISOString(), teacher: x.teacher, source: 'משוב', fetchedAt }));

  // homework from today on (Mashov has no "submitted" state for homework, so past homework is left out)
  const today = new Date(now); today.setHours(0, 0, 0, 0);
  const a = list(homework).map(normalizeHomework).filter(h => h.task && h.date && new Date(h.date) >= today && new Date(h.date) - today < 60 * DAY).map((h, i) => ({
    id: `mh-${i}`, subject: h.subject, title: h.task.length > 90 ? h.task.slice(0, 89) + '…' : h.task, due: at(h.date, '08:00') || new Date(h.date).toISOString(),
    link: null, courseRole: 'student', status: 'open', late: false, source: 'משוב', fetchedAt }));

  const ann = list(convs).map(normalizeMessage).map((m, i) => ({ id: `mm-${m.id || i}`, subject: 'משוב', teacherName: m.from || 'משוב', date: m.date, body: m.subject || '', unread: m.unread, external: true }));

  // the weekly plan → dated lessons for the next days (Mashov day 1 = Sunday)
  const events = [];
  for (let k = 0; k < days; k++) {
    const d = new Date(today.getTime() + k * DAY);
    for (const t of list(timetable).filter(t => Number((t.timeTable || t).day) === d.getDay() + 1)) {
      const l = normalizeLesson(t, list(bells));
      if (!l.subject) continue;
      events.push({ title: l.subject, start: at(d, l.start) || d.toISOString(), end: at(d, l.end), allDay: !l.start, location: l.room ? `חדר ${l.room}` : '', lesson: l.lesson, teacher: l.teacher });
    }
  }
  events.sort((p, q) => p.start.localeCompare(q.start));

  // attendance: Mashov's lesson events → absent / late (other events, like praise, are left out)
  const kind = n => (/חיסור|היעדר|נעדר/.test(n || '') ? 'absent' : /איחור|אחר/.test(n || '') ? 'late' : null);
  // justified? Mashov writes the kind of approval in justificationId (its list: -1 "ללא הערות", 0 "לא מוצדק", 1 and up –
  // the real approvals), and "justified" is a number too (-1 when not justified). So only 1 and up is justified.
  const justified = b => {
    const j = b.justificationId;
    if (j !== undefined && j !== null && j !== '' && Number.isFinite(Number(j))) return Number(j) > 0;
    if (typeof b.isJustified === 'boolean') return b.isJustified;
    return b.justified === true || Number(b.justified) > 0;
  };
  // day: Mashov's own (local) date of the lesson; code: the kind of event in Mashov – both needed to send a justification
  const attendance = list(behave).map(b => ({ date: b.lessonDate || b.timestamp, day: /^\d{4}-\d{2}-\d{2}/.test(String(b.lessonDate || b.timestamp || '')) ? String(b.lessonDate || b.timestamp).slice(0, 10) : null,
    code: b.achvaCode ?? b.eventCode ?? null, subject: b.subject || b.subjectName || '', status: kind(b.achvaName || b.eventName),
    justified: justified(b), lesson: b.lesson ?? null, source: 'משוב', fetchedAt }))
    .filter(a => a.status && a.date && !isNaN(new Date(a.date))).map(a => ({ ...a, date: new Date(a.date).toISOString() })).sort((p, q) => q.date.localeCompare(p.date));

  // the school's kinds of approval (Mashov's own list); if it could not be read – the ones seen on justified events
  const reasons = approvalTypes(types);
  if (!reasons.length) for (const b of list(behave)) {
    const id = Number(b.justificationId), name = String(b.justification || b.justificationName || '').trim();
    if (Number.isFinite(id) && id > 0 && name && !/הרחקה/.test(name) && !reasons.some(r => r.id === id)) reasons.push({ id, name });
  }

  // what was written in the lessons of the last weeks and today ("חזרתי ממחלה"): by Mashov's own (local) date of the lesson
  const lessonNotes = list(homework).map(h => {
    const raw = String(h.lessonDate || ''), h2 = normalizeHomework(h);
    return { day: /^\d{4}-\d{2}-\d{2}/.test(raw) ? raw.slice(0, 10) : h2.date, lesson: h2.lesson ?? null, subject: h2.subject, task: h2.task && h2.task.length > 90 ? h2.task.slice(0, 89) + '…' : h2.task };
  }).filter(n => n.day && n.subject && n.task && today - new Date(n.day) < 45 * DAY && new Date(n.day) - today < DAY);

  const subjects = [...new Set([...g.map(x => x.subject), ...a.map(x => x.subject), ...events.map(x => x.title)].filter(Boolean))];
  const s = auth.client.session || {};
  // school (סמל מוסד) and class: for the class timetables (aluma/js/timetable-file.js); teacher / userType: who may upload one
  const cls = s.cls && s.cls.code && s.cls.num ? `${s.cls.code}׳${s.cls.num}` : null;
  return { profile: { sub: `mashov-${String(s.userId || 'user').slice(0, 12)}`, name: s.name || 'תלמיד/ה במשוב', email: '',
      school: s.semel || (auth.cfg && auth.cfg.schoolId ? String(auth.cfg.schoolId) : null), cls, teacher: !!s.teacher, userType: s.userType ?? null, schoolUserType: s.schoolUserType ?? null },
    courses: subjects.map((name, i) => ({ id: `ms-${i}`, name, section: '', link: null, role: 'student' })),
    grades: g, assignments: a, lessonNotes, announcements: ann, events, attendance, justifyReasons: reasons, errors, fetchedAt };
}
