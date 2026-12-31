// Mashov data → the shape of Aluma's live data (aluma/js/google.js LIVE), so every screen of Aluma works with it:
// courses, grades, assignments (homework), announcements (messages) and events (the weekly timetable as dated lessons).
import { normalizeGrade, normalizeHomework, normalizeMessage, normalizeLesson } from './mashov.js';
import { approvalTypes } from './justify.js';

const DAY = 864e5;
const changeOf = ch => ({ kind: ch.kind, note: `${WORD[ch.kind]}${ch.kind === 'sub' && ch.teacher ? `: ${ch.teacher}` : ''}`, from: 'שינוי מערכת במשוב' });
const TYPE = t => (/מבחן|בחינה|exam/i.test(t || '') ? 'exam' : /בוחן|quiz/i.test(t || '') ? 'quiz' : 'assignment');
const at = (date, hhmm) => { if (!hhmm) return null; const [h, m] = String(hhmm).split(':').map(Number); const d = new Date(date); d.setHours(h || 0, m || 0, 0, 0); return d.toISOString(); };

const pad = n => String(n).padStart(2, '0'), ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const MOVE = { 0: 'sub', 1: 'sub', 2: 'cancelled', 3: 'moved', 4: 'extra', 5: 'extra', 8: 'online' };   // Mashov's own numbers of changes
const WORD = { sub: 'מילוי מקום', cancelled: 'בוטל', moved: 'הוזז לכאן', extra: 'שיעור נוסף', online: 'שיעור מקוון' };
// Mashov's timetable changes (only when the school shows them: isEnabled) → by "group_day_lesson", as Mashov's own page does
export function changesMap(raw) {
  const m = new Map(); if (!raw || !raw.isEnabled) return m;
  const key = x => `${x.groupId}_${String(x.lessonDate).slice(0, 10)}_${x.lesson}`;
  for (const c of Array.isArray(raw.changes) ? raw.changes : []) { const kind = MOVE[Number(c.action)]; if (kind) m.set(key(c), { kind, group: c.groupName || '', teacher: c.teacherName || null, day: String(c.lessonDate).slice(0, 10), lesson: Number(c.lesson) }); }
  for (const c of Array.isArray(raw.cancellations) ? raw.cancellations : []) { const k = key(c), old = m.get(k); if (!old || old.kind === 'online') m.set(k, { ...(old || { group: '', teacher: null, day: String(c.lessonDate).slice(0, 10), lesson: Number(c.lesson) }), kind: 'cancelled' }); }
  return m;
}

// a parent: every child's data (one after the other, the same login) + who the parent is; a teacher: their own lessons (31.12)
export async function toLive(auth, opts = {}) {
  await auth.ensure();
  const s = auth.client.session || {};
  if (s.role === 'teacher') return teacherLive(auth, opts);
  if (s.role !== 'parent') return studentLive(auth, opts);
  const kids = [];
  for (const k of s.kids) kids.push({ id: `mashov-${String(k.guid).slice(0, 12)}`, guid: k.guid, name: k.name, cls: k.cls && k.cls.code && k.cls.num ? `${k.cls.code}׳${k.cls.num}` : null, data: await studentLive(auth.kid(k.guid), opts) });
  const { data, ...first } = kids[0];
  return { ...data, account: { sub: `mashov-${String(s.ownId).slice(0, 12)}`, name: s.ownName || 'הורה במשוב', email: '', role: 'parent', school: data.profile.school, kids: kids.map(({ data: _, ...k }) => k) },
    kids: [{ ...first, data: null }, ...kids.slice(1)] };             // the first child's data is the answer itself
}

async function teacherLive(auth, { now = new Date(), days = 14 } = {}) {
  const errors = [], list = v => (Array.isArray(v) ? v : []), today = new Date(now); today.setHours(0, 0, 0, 0);
  const safe = (name, fn) => auth.run(fn, { soft: true }).catch(e => { if (e.status === 401) throw e; errors.push(`${name}: ${e.message}`); return []; });
  const [plan, extra, bells, convs] = await Promise.all([safe('מערכת שעות', c => c.teacherTimetable()), safe('מילוי מקום', c => c.teacherFillIns()), safe('שעות', c => c.bells()), safe('הודעות', c => c.conversations(20))]);
  const events = [], bell = n => list(bells).find(b => Number(b.lessonNumber ?? b.lesson) === n) || {};
  const add = (d, n, g, room, fill) => { const b = bell(n), title = String(g.groupName || g.subjectName || '').trim(); if (title && n) events.push({ title: fill ? `${title} – מילוי מקום` : title, start: at(d, b.startTime) || d.toISOString(), end: at(d, b.endTime), allDay: !b.startTime, location: room ? `חדר ${room}` : '', lesson: n, teacher: null }); };
  for (let k = 0; k < days; k++) {
    const d = new Date(today); d.setDate(d.getDate() + k);
    for (const t of list(plan)) if (Number((t.timeTable || {}).day) === d.getDay() + 1) add(d, Number(t.timeTable.lesson), t.groupDetails || {}, t.timeTable.roomNum, false);
    for (const t of list(extra)) if (String((t.tempTimeTable || {}).lessonDate || '').slice(0, 10) === ymd(d)) add(d, Number(t.tempTimeTable.lesson), (t.groupDetails || {}).group || t.groupDetails || {}, t.tempTimeTable.roomNum, true);
  }
  events.sort((p, q) => p.start.localeCompare(q.start));
  const s = auth.client.session, names = [...new Set(events.map(e => e.title.replace(/ – מילוי מקום$/, '')))], profile = { sub: `mashov-t${String(s.ownId).slice(0, 11)}`, name: s.name || 'מורה במשוב', email: '', role: 'teacher', school: s.semel || (auth.cfg.schoolId ? String(auth.cfg.schoolId) : null), cls: null, teacher: true, userType: s.userType ?? null, schoolUserType: s.schoolUserType ?? null };
  return { profile, account: profile, courses: names.map((name, i) => ({ id: `ms-${i}`, name, section: '', link: null, role: 'teacher' })), grades: [], assignments: [],
    announcements: list(convs).map(normalizeMessage).map((m, i) => ({ id: `mm-${m.id || i}`, conv: m.id || null, subject: 'משוב', teacherName: m.from || 'משוב', date: m.date, body: m.subject || '', unread: m.unread, attachments: m.attachments, external: true })),
    events, attendance: null, behaviour: null, justifyReasons: [], errors, fetchedAt: now.toISOString() };
}

async function studentLive(auth, { now = new Date(), days = 14 } = {}) {
  const errors = [];
  const safe = (name, fn) => auth.run(fn).catch(e => { errors.push(`${name}: ${e.message}`); return []; });
  const until = new Date(now); until.setDate(until.getDate() + days);
  const [changes, grades, homework, timetable, bells, convs, behave, types] = await Promise.all([
    auth.run(c => (c.timetableChanges ? c.timetableChanges(ymd(new Date(now)), ymd(until)) : null), { soft: true }).catch(e => { if (![403, 404].includes(e.status)) errors.push(`שינויי מערכת: ${e.message}`); return null; }),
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

  const ann = list(convs).map(normalizeMessage).map((m, i) => ({ id: `mm-${m.id || i}`, conv: m.id || null, attachments: m.attachments, subject: 'משוב', teacherName: m.from || 'משוב', date: m.date, body: m.subject || '', unread: m.unread, external: true }));

  // the weekly plan → dated lessons for the next days (Mashov day 1 = Sunday)
  const events = [], moved = changesMap(changes);
  for (let k = 0; k < days; k++) {
    const d = new Date(today); d.setDate(d.getDate() + k);
    for (const t of list(timetable).filter(t => Number((t.timeTable || t).day) === d.getDay() + 1)) {
      const l = normalizeLesson(t, list(bells));
      if (!l.subject) continue;
      const key = `${(t.timeTable || t).groupId ?? (t.groupDetails || {}).groupId}_${ymd(d)}_${l.lesson}`, ch = moved.get(key); if (ch) moved.delete(key);
      events.push({ title: l.subject, start: at(d, l.start) || d.toISOString(), end: at(d, l.end), allDay: !l.start, location: l.room ? `חדר ${l.room}` : '', lesson: l.lesson, teacher: l.teacher, ...(ch ? { mchange: changeOf(ch) } : {}) });
    }
  }
  // what is not in the weekly plan: a lesson moved to this hour, an added lesson, a fill-in for another group
  for (const ch of moved.values()) {
    const d = new Date(`${ch.day}T00:00:00`); if (isNaN(d) || d < today || !ch.group || ch.kind === 'cancelled') continue;
    const b = list(bells).find(x => Number(x.lessonNumber ?? x.lesson) === ch.lesson) || {};
    events.push({ title: ch.group, start: at(d, b.startTime) || d.toISOString(), end: at(d, b.endTime), allDay: !b.startTime, location: '', lesson: ch.lesson, teacher: ch.teacher, madded: true, mchange: changeOf(ch) });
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
  // every lesson event – also praise, a disturbance, missing equipment… (31.12; before, only absences and lateness were kept)
  const behaviour = list(behave).map(b => ({ date: b.lessonDate || b.timestamp, name: String(b.achvaName || b.eventName || '').trim(), subject: b.subject || b.subjectName || '', lesson: b.lesson ?? null, by: b.reporter || b.teacherName || null,
    remark: String(b.remark || '').trim(), justified: justified(b), justification: Number(b.justificationId) > 0 ? String(b.justification || '') : '' }))
    .filter(b => b.name && b.date && !isNaN(new Date(b.date))).map(b => ({ ...b, date: new Date(b.date).toISOString() })).sort((p, q) => q.date.localeCompare(p.date));
  const reasons = approvalTypes(types);
  if (!reasons.length) for (const b of list(behave)) {
    const id = Number(b.justificationId), name = String(b.justification || b.justificationName || '').trim();
    if (Number.isFinite(id) && id > 0 && name && !/הרחקה/.test(name) && !reasons.some(r => r.id === id)) reasons.push({ id, name });
  }

  const subjects = [...new Set([...g.map(x => x.subject), ...a.map(x => x.subject), ...events.map(x => x.title)].filter(Boolean))];
  const s = auth.client.session || {};
  // school (סמל מוסד) and class: for the class timetables (aluma/js/timetable-file.js); teacher / userType: who may upload one
  const cls = s.cls && s.cls.code && s.cls.num ? `${s.cls.code}׳${s.cls.num}` : null;
  return { profile: { sub: `mashov-${String(s.userId || 'user').slice(0, 12)}`, name: s.name || 'חשבון משוב', noName: !s.name, email: '',
      school: s.semel || (auth.cfg && auth.cfg.schoolId ? String(auth.cfg.schoolId) : null), cls, teacher: !!s.teacher, userType: s.userType ?? null, schoolUserType: s.schoolUserType ?? null },
    courses: subjects.map((name, i) => ({ id: `ms-${i}`, name, section: '', link: null, role: 'student' })),
    grades: g, assignments: a, announcements: ann, events, attendance, behaviour, justifyReasons: reasons, errors, fetchedAt };
}
