// The four AI-ready functions. Each returns small, flat JSON: only what an agent needs to answer, so it costs few
// tokens. Unlike Mashov's weekly plan, Shahaf's timetable is DATED: it already includes this week's changes
// (a cancelled lesson, a substitute teacher), and exams, events and changes come with their dates.
// Shahaf's raw data is read defensively, because the API is unofficial – check it once with: node test-shahaf-pilot.mjs --shape
import { parseWeek } from './parse.js';
import { ilDay, addDays, sunday, daysBetween, weekday, DAYS_HE, isDay } from './time.js';

const MAX_WEEKS = 6;
const clip = (s, n) => (s && s.length > n ? s.slice(0, n - 1) + '…' : s);

// one week (any day in it) → parsed, or null when the school has not published that week
export async function fetchWeek(auth, day) {
  if (!auth.cls && auth.cfg.cls) await auth.ensure();
  const want = sunday(day);
  try {
    const raw = await auth.run(c => c.week(auth.classId(), want));
    return raw && raw.parsedWeek ? raw.parsedWeek : parseWeek(raw, want);   // the site client returns its week already read
  }
  catch (e) { if (e.noData || e.code === 'NO_DATA') return null; throw e; }
}

// every week from `from` to `to`, in parallel; the weeks Shahaf has not published are left out
export async function fetchWeeks(auth, from, to) {
  if (!auth.cls && auth.cfg.cls) await auth.ensure();     // the class from .env is looked up at login
  auth.classId();                                         // a clear error before any request when no class was chosen
  const starts = [];
  for (let d = sunday(from); d <= to && starts.length < MAX_WEEKS; d = addDays(d, 7)) starts.push(d);
  // only the first week's error counts: a later week Shahaf answers oddly (not published yet, another week) is left
  // out, so one bad week never hides the weeks that did come
  const weeks = await Promise.all(starts.map((d, i) => (i === 0 ? fetchWeek(auth, d) : fetchWeek(auth, d).catch(e => { if (e.isAuth) throw e; return null; }))));
  return weeks.filter(Boolean);
}

const lessonOut = l => ({ lesson: l.lesson, start: l.start, end: l.end, subject: l.subject, ...(l.info.length ? { info: l.info.join(' · ') } : {}),
  ...(l.change ? { change: l.change.text } : {}) });   // the site's change in that lesson (בוטל / מילוי מקום / הוזז…), as the school wrote it
const itemOut = x => ({ date: x.date, ...(x.lesson ? { lesson: x.lesson } : {}), title: clip(x.heading, 120), text: clip(x.text, 400) });

// the items of one kind across weeks, with no repeats (the same notice can come with every week)
function collect(weeks, kind, from, to) {
  const seen = new Set(), out = [];
  for (const w of weeks) for (const x of w[kind]) {
    const key = `${x.date}|${x.heading}|${x.text}`;
    if (seen.has(key)) continue;
    seen.add(key);
    if (x.date && (x.date < from || x.date > to)) continue;
    out.push(x);
  }
  return out.sort((a, b) => (a.date || '9999').localeCompare(b.date || '9999') || (a.lesson || 0) - (b.lesson || 0)).map(itemOut);
}
const updated = weeks => weeks.map(w => w.updatedAt).filter(Boolean).sort().pop() || null;

// ---------- the four functions (auth = AuthManager) ----------

// one day's lessons, as Shahaf shows them for that date (with that day's changes)
export async function getDailySchedule(auth, { date, now = new Date() } = {}) {
  const day = isDay(date) ? date : ilDay(now);
  const w = await fetchWeek(auth, day);
  const d = w && w.days.find(x => x.date === day);
  const lessons = d ? d.lessons.map(lessonOut) : [];
  const changes = w ? collect([w], 'changes', day, day).filter(c => c.date === day) : [];
  const note = !w ? 'בית הספר עוד לא פרסם בשחף את מערכת השעות לשבוע הזה'
    : lessons.length ? null : weekday(day) === 6 ? 'שבת – אין לימודים' : 'אין שיעורים ביום הזה בשחף';
  return { date: day, day: DAYS_HE[weekday(day)], class: auth.cls ? auth.cls.name : null, count: lessons.length, lessons, changes, note, updatedAt: w ? w.updatedAt : null };
}

// changes to the timetable (cancelled lessons, substitute teachers, room changes) for the next days
export async function getScheduleChanges(auth, { days = 7, now = new Date() } = {}) {
  const from = ilDay(now), to = addDays(from, days);
  const weeks = await fetchWeeks(auth, from, to);
  const changes = collect(weeks, 'changes', from, to);
  return { days, count: changes.length, changes, updatedAt: updated(weeks), note: weeks.length ? null : 'בית הספר עוד לא פרסם בשחף שינויים לימים האלה' };
}

// exams in the next days, as the school published them in Shahaf
export async function getUpcomingExams(auth, { days = 30, now = new Date() } = {}) {
  const from = ilDay(now), to = addDays(from, days);
  const weeks = await fetchWeeks(auth, from, to);
  const exams = collect(weeks, 'exams', from, to);
  return { days, count: exams.length, exams, note: daysBetween(from, to) > MAX_WEEKS * 7 ? `נבדקו רק ${MAX_WEEKS} השבועות הקרובים` : null };
}

// school events (trips, ceremonies, special days) and other notices in the next days
export async function getSchoolEvents(auth, { days = 14, now = new Date() } = {}) {
  const from = ilDay(now), to = addDays(from, days);
  const weeks = await fetchWeeks(auth, from, to);
  const events = collect(weeks, 'events', from, to);
  const notices = collect(weeks, 'notices', from, to);
  return { days, count: events.length, events, notices };
}
