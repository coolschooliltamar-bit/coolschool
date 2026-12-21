// Shahaf, connected from the Mashov login: no second login screen. After logging in to Mashov, Aluma asks once whether
// to connect the school's Shahaf timetable too, and the details come from Mashov:
//   school code (סמל מוסד) – the one typed for Mashov (it is the Ministry's code, the same in both systems)
//   username and password – the Mashov ones (kept only in this server's memory, like the Mashov session itself)
//   class – from Mashov's login answer (classCode + classNum, e.g. ט + 2), matched to Shahaf's list of classes
// Anything Mashov could not give (a login through Mashov's own page has no password; a school where the Shahaf
// password is different; a class Shahaf writes differently) is asked for – only that.
// The Shahaf code itself is integrations/shahaf (client, parser and the four AI functions).
import { AuthManager as ShahafAuth, findClass } from '../../shahaf/src/auth.js';
import { ShahafError } from '../../shahaf/src/client.js';
import { toLive as shahafLive } from '../../shahaf/src/live.js';
import { ilDay } from '../../shahaf/src/time.js';

// Mashov's class → the name Shahaf would write ("ט'2"); findClass ignores quote marks and spaces
export const classGuess = cls => (cls && cls.code && cls.num ? `${cls.code}׳${cls.num}` : null);

// what Mashov already gives for Shahaf, and what is still missing
export function details(state) {
  const a = state.auth, cfg = (a && a.cfg) || {}, s = (a && a.client.session) || {};
  const have = {
    schoolId: cfg.schoolId ? String(cfg.schoolId) : null,
    username: cfg.username ? String(cfg.username) : (s.tz || null),
    password: !!cfg.password,
    cls: classGuess(s.cls),
  };
  const missing = a && a.mock ? [] : ['schoolId', 'username', 'password'].filter(k => !have[k]);
  return { have, missing };
}

// does the school use Shahaf? Mashov names its Shahaf site – '' means no; null = could not ask (then Aluma still offers)
async function site(state) {
  if (state.shahafSite !== undefined) return state.shahafSite;
  let v = null;
  try { const r = await state.auth.run(c => (c.coolSite ? c.coolSite() : null)); v = typeof r === 'string' ? r.trim() : r && typeof r.url === 'string' ? r.url : null; }
  catch { v = null; }
  state.shahafSite = v;
  return v;
}

// for Aluma: { can, connected, site, missing: [fields to ask for], class, school }
export async function offer(state) {
  if (!state.auth || !state.auth.loggedIn) return { can: false, connected: false };
  const { have, missing } = details(state);
  const sh = state.shahaf;
  return { can: true, connected: !!(sh && sh.cls), site: await site(state), missing, classGuess: have.cls,
    username: have.username, school: sh && sh.client.session ? sh.client.session.schoolName : null, class: sh ? sh.cls : null };
}

// connect: Mashov's details, plus what the user typed for the missing ones (body: { schoolId, username, password, cls })
export async function connect(state, body = {}, { mock = false } = {}) {
  if (!state.auth || !state.auth.loggedIn) throw new ShahafError('קודם מתחברים למשוב', { status: 401 });
  const { have } = details(state), cfg = state.auth.cfg || {};
  const pick = (k, v) => { const t = body[k] != null ? String(body[k]).trim() : ''; return t || v; };
  const schoolId = pick('schoolId', have.schoolId), username = pick('username', have.username);
  const password = body.password ? String(body.password) : cfg.password;
  if (!mock) {
    const lack = [['schoolId', schoolId], ['username', username], ['password', password]].filter(([, v]) => !v).map(([k]) => k);
    if (lack.length) throw Object.assign(new ShahafError('חסרים פרטים להתחברות לשחף', { status: 400 }), { missing: lack });
    if (!/^\d+$/.test(schoolId)) throw new ShahafError('סמל מוסד צריך להיות מספר בלבד', { status: 400 });
  }
  const auth = new ShahafAuth(mock ? { mock: true } : { schoolId, username, password, campus: body.campus || undefined });
  await auth.ensure();                                    // a wrong password throws here; the old Shahaf connection stays as it was
  // the class: what the user chose, else Mashov's class, else ask
  const classes = await auth.run(c => c.classes());
  const want = body.cls != null && body.cls !== '' ? String(body.cls) : have.cls;
  const c = findClass(classes, want);
  if (c) { auth.cls = c; auth.cfg.cls = String(c.id); }
  state.shahaf = auth;
  return { ok: true, school: auth.client.session.schoolName, class: auth.cls, ...(c ? {} : { needClass: true, classes, classGuess: have.cls }),
    samePassword: !body.password };
}

export async function chooseClass(state, cls) {
  if (!state.shahaf) throw new ShahafError('לא מחוברים לשחף', { status: 401 });
  return { ok: true, class: await state.shahaf.chooseClass(cls) };
}

export function disconnect(state) { if (state.shahaf) state.shahaf.client.logout(); state.shahaf = null; }

// Aluma's live data from Mashov + Shahaf: Shahaf's dated timetable (it has the day's changes) replaces Mashov's weekly
// plan; Shahaf's exams and school events are added to the calendar, and its timetable changes to the announcements.
// If Shahaf fails, Mashov's data stays as it was and the reason is listed in errors.
export async function mergeLive(d, state, { now = new Date() } = {}) {
  const sh = state.shahaf;
  if (!sh || (!sh.cls && !(sh.cfg && sh.cfg.cls))) return d;   // no class yet (still to be chosen): nothing from Shahaf
  let s;
  try { s = await shahafLive(sh, { now }); }
  catch (e) { d.errors.push(`שחף: ${e.message}`); return d; }
  for (const e of s.errors) d.errors.push(`שחף – ${e}`);
  const lessons = s.events.filter(e => !e.kind);
  // Mashov's lessons out only on the days Shahaf sent (a week Shahaf has not published keeps Mashov's weekly plan)
  const covered = new Set(lessons.length ? s.days : []);
  d.events = d.events.filter(e => e.source === 'שחף' || !covered.has(ilDay(new Date(e.start))));
  d.events = [...d.events, ...s.events].sort((p, q) => p.start.localeCompare(q.start));
  d.announcements = [...s.announcements, ...d.announcements];
  const names = new Set(d.courses.map(c => c.name));
  for (const c of s.courses) if (!names.has(c.name)) d.courses.push({ ...c, id: `${c.id}-sh` });
  d.calSource = lessons.length ? (covered.size && d.events.some(e => !e.source && !covered.has(ilDay(new Date(e.start)))) ? 'שחף ומשוב (מערכת שעות)' : 'שחף (מערכת שעות)') : d.calSource;
  d.exams = s.exams;
  d.shahaf = { class: sh.cls, school: sh.client.session ? sh.client.session.schoolName : null, updatedAt: s.updatedAt };
  return d;
}
