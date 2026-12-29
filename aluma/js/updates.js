// Automatic updates (real Google accounts): while Aluma is open she checks Classroom and the calendar by herself and
// shows what changed under the bell – a new grade, assignment, announcement or class, a due date or an event that moved.
// Two ways to know that something is new:
//   · while the site is open: the new data is compared with the previous data
//   · on the next visit: by Google's own dates (created / graded) since the last time the bell was opened
// Nothing from Classroom is stored: this browser keeps only two times per account (see privacy.html).
import * as G from './google.js';

const MIN = 60e3, EVERY = 5 * MIN, EVERY_HIDDEN = 15 * MIN, MAX_WAIT = 30 * MIN, RETURN_GAP = 2 * MIN;
const MAX_BACK = 14 * 864e5, MAX_ITEMS = 30;

// ---------- what is new (pure functions, tested in tests/updates-test.mjs) ----------
const day = d => { d = new Date(d); return `${d.getDate()}.${d.getMonth() + 1}`; };
const when = e => (e.allDay ? day(e.start) : `${day(e.start)} בשעה ${new Date(e.start).toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit' })}`);
const short = (s, n = 90) => { s = String(s || '').replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s; };
const web = u => (/^https:\/\//.test(u || '') ? u : null);
const after = (t, since) => !!t && new Date(t) > new Date(since);
// popup: the text of a browser notification, which others may see on the screen – without the grade itself
const item = (key, icon, at, text, link, popup = text) => ({ key, icon, at, text, popup, link: web(link) });
const ofGrade = (x, changed) => item(`g:${x.id}:${x.score}`, 'chart', x.gradedAt || x.date, `${changed ? 'ציון עודכן' : 'ציון חדש'} · ${x.subject}: ${x.title} – ${x.score} מתוך ${x.max}`, x.link, `${changed ? 'ציון עודכן' : 'ציון חדש'} · ${x.subject}: ${x.title}`);
const ofWork = x => item(`a:${x.id}`, 'task', x.created, `מטלה חדשה · ${x.subject}: ${x.title}${x.due ? ` (להגשה עד ${day(x.due)})` : ''}`, x.link);
const ofAnn = x => item(`n:${x.id}`, 'mail', x.created || x.date, `הודעה חדשה · ${x.subject}: ${short(x.body) || 'בלי טקסט'}`, x.link);
const ofEvent = x => item(`e:${x.series || x.id}`, 'calendar', x.created, `אירוע חדש ביומן: ${x.title}, ${when(x)}`, x.link);
const tidy = list => { const seen = new Set(); return list.filter(x => !seen.has(x.key) && seen.add(x.key)).sort((a, b) => new Date(b.at) - new Date(a.at)).slice(0, MAX_ITEMS); };
// only classes where the user is a student: a teacher wrote the work and the announcements themselves
const studied = data => new Map(data.courses.filter(c => c.role === 'student').map(c => [c.id, c]));

export function sinceVisit(data, since) {
  const mine = studied(data);
  return tidy([
    ...data.grades.filter(x => mine.has(x.courseId) && after(x.gradedAt, since)).map(x => ofGrade(x)),
    ...data.assignments.filter(x => mine.has(x.courseId) && after(x.created, since)).map(ofWork),
    ...data.announcements.filter(x => mine.has(x.courseId) && after(x.created, since)).map(ofAnn),
    ...(data.events || []).filter(x => !x.own && after(x.created, since)).map(ofEvent),
  ]);
}

export function changes(prev, next) {
  const at = next.fetchedAt, since = prev.fetchedAt, was = studied(prev), mine = studied(next), out = [];
  const by = list => new Map(list.map(x => [x.id, x]));
  for (const c of mine.values()) if (!was.has(c.id)) out.push(item(`c:${c.id}`, 'users', at, `נוספת לכיתה חדשה: ${c.name}`, c.link));
  // a class just joined is one update, not one for each old assignment in it
  const known = x => mine.has(x.courseId) && was.has(x.courseId);
  const work = by(prev.assignments), grades = by(prev.grades), anns = by(prev.announcements);
  for (const x of next.assignments.filter(known)) {
    const o = work.get(x.id);
    if (!o) { if (was.get(x.courseId).workLoaded || after(x.created, since)) out.push({ ...ofWork(x), at }); }
    else if (o.due !== x.due) out.push(item(`d:${x.id}:${x.due}`, 'calendar', at, `מועד ההגשה השתנה · ${x.subject}: ${x.title} – ${x.due ? `עד ${day(x.due)}` : 'בלי תאריך'}`, x.link));
  }
  for (const x of next.grades.filter(known)) {
    const o = grades.get(x.id);
    if (!o ? was.get(x.courseId).workLoaded || after(x.gradedAt, since) : o.score !== x.score) out.push({ ...ofGrade(x, !!o), at });
  }
  // only the last 10 announcements are read: when one is deleted an old one comes back in, so the date must be new too
  for (const x of next.announcements.filter(known)) if (!anns.has(x.id) && after(x.date, since)) out.push({ ...ofAnn(x), at });
  if (prev.events && next.events) {
    const old = by(prev.events), cur = by(next.events), ends = Math.max(0, ...prev.events.map(e => +new Date(e.start)));
    const moved = (o, x) => out.push(item(`m:${x.id}:${x.start}`, 'calendar', at, `אירוע הוזז ביומן: ${x.title}, ${when(x)}`, x.link));
    const added = next.events.filter(x => !x.own && !old.has(x.id)), paired = new Set();
    for (const o of prev.events.filter(o => !o.own && new Date(o.start) > new Date(at))) {
      const x = cur.get(o.id);
      if (x) { if (+new Date(x.start) !== +new Date(o.start)) moved(o, x); continue; }
      // a whole series that moved gets new ids: match it with the new event of the same series
      const twin = o.series && added.find(y => y.series === o.series && !paired.has(y.id) && +new Date(y.start) <= ends + 864e5);
      if (twin) { paired.add(twin.id); if (!out.some(i => i.series === o.series)) { moved(o, twin); out[out.length - 1].series = o.series; } }
      else if (next.events.length < 50) out.push(item(`x:${o.id}`, 'calendar', at, `אירוע ירד מהיומן: ${o.title}, ${when(o)}`));   // 50 = the most one request returns
    }
    for (const x of added) if (!paired.has(x.id) && after(x.created, since)) out.push({ ...ofEvent(x), at });
  }
  return tidy(out);
}

// ---------- the two times kept in this browser: { seen: the bell was opened, checked: the last check } ----------
const KEY = 'aluma-updates';
const times = id => { try { return (JSON.parse(localStorage.getItem(KEY)) || {})[id] || {}; } catch { return {}; } };
function setTimes(id, t) { try { const all = JSON.parse(localStorage.getItem(KEY)) || {}; all[id] = { ...all[id], ...t }; localStorage.setItem(KEY, JSON.stringify(all)); } catch { /* ignore */ } }

// ---------- checking by itself ----------
let run = null;      // { userId, onChange, onNew, base, list, timer, tried, fails, failed, ended, checking }
const snapshot = () => ({ ...G.LIVE });        // google.js replaces the lists, it never changes them
export const items = () => (run ? run.list : []);
export const unseen = () => items().filter(x => !x.seen).length;
export const status = () => ({ at: G.LIVE.fetchedAt, failed: !!run && run.failed, ended: !!run && run.ended, checking: !!run && !!run.checking });

export function start({ userId, onChange, onNew }) {
  stop();
  const me = (run = { userId, onChange, onNew, base: snapshot(), list: [], timer: null, tried: Date.now(), fails: 0, failed: false, ended: false, checking: null });
  const t = times(userId), now = me.base.fetchedAt;
  if (t.seen) {
    me.list = sinceVisit(me.base, new Date(Math.max(new Date(t.seen), Date.now() - MAX_BACK)));
    const fresh = me.list.filter(x => after(x.at, t.checked || t.seen));
    if (fresh.length) onNew(fresh);
  }
  setTimes(userId, { seen: t.seen || now, checked: now });       // the first visit is the starting point: nothing is "new" yet
  onChange(); plan(me);
}
export function stop() { if (run) clearTimeout(run.timer); run = null; }
export function markSeen() {
  if (!run) return;
  run.list.forEach(x => { x.seen = true; });
  setTimes(run.userId, { seen: run.base.fetchedAt });
}
function plan(me) {
  clearTimeout(me.timer); if (me !== run || me.ended) return;
  const base = document.visibilityState === 'hidden' ? EVERY_HIDDEN : EVERY;
  me.timer = setTimeout(() => check().catch(() => {}), Math.min(MAX_WAIT, base * 2 ** me.fails));
}
// one check; it rejects when the check failed (the next one is planned either way)
export function check({ teachers = false } = {}) {
  const me = run; if (!me) return Promise.resolve();
  if (me.checking) return me.checking;
  me.tried = Date.now(); clearTimeout(me.timer);
  me.checking = (async () => {
    try {
      if (!G.isLive() && G.hasSavedSession()) await G.renew();
      if (!G.isLive()) throw new Error('ההתחברות ל-Google פגה. התחברו מחדש.');
      await G.refresh({ teachers });
      if (me !== run) return;
      const next = snapshot(), fresh = changes(me.base, next);
      me.base = next; me.fails = 0; me.failed = false; me.ended = false;
      me.list = tidy([...fresh, ...me.list]);
      setTimes(me.userId, { checked: next.fetchedAt });
      if (fresh.length) me.onNew(fresh);
    } catch (e) {
      me.fails++; me.failed = true; me.ended = !G.isLive() && !G.hasSavedSession();
      throw e;
    } finally {
      me.checking = null;
      if (me === run) { plan(me); me.onChange(); }
    }
  })();
  me.onChange();
  return me.checking;
}
// back to the tab, or back online: check now instead of waiting for the timer
const wake = () => { if (run && !run.ended && document.visibilityState === 'visible' && Date.now() - run.tried > RETURN_GAP) check().catch(() => {}); };
if (typeof document !== 'undefined') { document.addEventListener('visibilitychange', wake); window.addEventListener('online', wake); }

// a browser notification for each update (up to 3, more become one)
export function popup(list) {
  const show = list.length > 3 ? [{ key: `many:${list[0].key}`, popup: `${list.length} עדכונים חדשים מבית הספר` }] : list;
  for (const x of show) try { new Notification('אלומה', { body: x.popup, tag: x.key, icon: 'img/aluma-icon.webp', lang: 'he', dir: 'rtl' }); } catch { /* ignore */ }
}
