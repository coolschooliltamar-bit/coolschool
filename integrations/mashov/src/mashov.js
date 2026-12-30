// The four AI-ready functions. Each returns small, flat JSON: only what an agent needs to answer,
// so it costs few tokens. Field names of Mashov's raw data are read defensively (several spellings),
// because the API is unofficial – check them once with: node test-mashov-pilot.mjs --shape
const DAY = 864e5;
const pick = (o, ...keys) => { for (const k of keys) { const v = k.split('.').reduce((x, p) => (x == null ? x : x[p]), o); if (v != null && v !== '') return v; } return null; };
const isoDay = d => { const x = new Date(d); return isNaN(x) ? null : x.toISOString().slice(0, 10); };
const stripHtml = s => String(s ?? '').replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/[ \t]+/g, ' ').trim();
const clip = (s, n) => (s && s.length > n ? s.slice(0, n - 1) + '…' : s);
const DAYS_HE = ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת'];

export function normalizeGrade(g) {
  const value = pick(g, 'grade');
  const missing = value === 0 || value === '0';   // 0 = missing grade (not handed in / not checked yet)
  return {
    subject: pick(g, 'subjectName', 'groupName'),
    title: pick(g, 'gradingEvent', 'gradeType'),
    type: pick(g, 'gradeType'),
    grade: missing ? null : value != null ? value : pick(g, 'rangeGrade'),
    ...(missing ? { missing: true } : {}),
    date: isoDay(pick(g, 'eventDate', 'timestamp')),
    teacher: pick(g, 'teacherName'),
  };
}
export function normalizeHomework(h) {
  return { subject: pick(h, 'subjectName', 'groupName'), date: isoDay(pick(h, 'lessonDate')), lesson: pick(h, 'lesson'), task: clip(stripHtml(pick(h, 'homework', 'remark')), 400) };
}
export function normalizeMessage(c) {
  const first = (pick(c, 'messages') || [])[0] || {};
  return { id: pick(c, 'conversationId', 'messageId'), subject: pick(c, 'subject'), from: pick(first, 'senderName') || pick(c, 'senderName'),
    date: pick(c, 'sendTime', 'lastUpdate', 'sendDate'), unread: !!pick(c, 'isNew'), attachments: !!pick(c, 'hasAttachments') };
}
export function normalizeLesson(t, bells = []) {
  const tt = t.timeTable || t, gd = t.groupDetails || {};
  const n = pick(tt, 'lesson'), bell = bells.find(b => pick(b, 'lessonNumber', 'lesson') === n) || {};
  const teachers = (pick(gd, 'groupTeachers') || []).map(x => pick(x, 'teacherName')).filter(Boolean);
  return { lesson: n, start: pick(bell, 'startTime'), end: pick(bell, 'endTime'), subject: pick(gd, 'subjectName', 'groupName'),
    teacher: teachers.join(', ') || null, room: pick(tt, 'roomNum', 'room') };
}

// ---------- the four functions (auth = AuthManager) ----------
export async function getRecentGrades(auth, { days = 14, now = new Date() } = {}) {
  const raw = await auth.run(c => c.grades());
  const since = now.getTime() - days * DAY;
  const grades = (Array.isArray(raw) ? raw : []).map(normalizeGrade)
    .filter(g => g.date && new Date(g.date).getTime() >= since - DAY).sort((a, b) => b.date.localeCompare(a.date));
  return { days, count: grades.length, grades };
}

export async function getHomework(auth, { days = 7, now = new Date() } = {}) {
  const raw = await auth.run(c => c.homework());
  const from = new Date(now); from.setHours(0, 0, 0, 0);
  const to = from.getTime() + (days + 1) * DAY;
  const homework = (Array.isArray(raw) ? raw : []).map(normalizeHomework)
    .filter(h => h.task && h.date && new Date(h.date).getTime() >= from.getTime() - DAY && new Date(h.date).getTime() < to).sort((a, b) => a.date.localeCompare(b.date));
  return { days, count: homework.length, homework };
}

export async function getRecentMessages(auth, { limit = 10 } = {}) {
  const n = Math.max(1, Math.min(50, Number(limit) || 10));
  const raw = await auth.run(c => c.conversations(n));
  const messages = (Array.isArray(raw) ? raw : []).slice(0, n).map(normalizeMessage);
  return { count: messages.length, unread: messages.filter(m => m.unread).length, messages };
}

// Mashov's timetable is the weekly plan: day 1 = Sunday … 6 = Friday
export async function getDailySchedule(auth, { date = new Date() } = {}) {
  const d = new Date(date);
  const [raw, bells] = await Promise.all([auth.run(c => c.timetable()), auth.run(c => c.bells()).catch(() => [])]);
  const lessons = (Array.isArray(raw) ? raw : []).filter(t => Number(pick(t.timeTable || t, 'day')) === d.getDay() + 1)
    .map(t => normalizeLesson(t, Array.isArray(bells) ? bells : [])).sort((a, b) => (a.lesson ?? 99) - (b.lesson ?? 99));
  return { date: isoDay(d), day: DAYS_HE[d.getDay()], count: lessons.length, lessons, note: lessons.length ? null : 'אין שיעורים ביום הזה במערכת הקבועה' };
}
