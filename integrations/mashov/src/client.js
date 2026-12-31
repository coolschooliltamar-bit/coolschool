// A thin Mashov client on Node's built-in fetch.
// It calls the same endpoints as the open-source wrapper neryash/MashovAPI (commit ea310c9), which is kept as the
// reference, but without its problems: it never prints the auth token, keeps the session per instance (not in a
// global), throws real errors, and needs no third-party HTTP library.
// Mashov has no official public API: these endpoints are unofficial and may change without notice.

// MASHOV_API_BASE: tests only (a fake Mashov on this computer)
export const BASE_URL = (globalThis.process && process.env && process.env.MASHOV_API_BASE) || 'https://web.mashov.info/api';

// the client identification that the web app sends on login (from the reference wrapper)
const APP = {
  appName: 'info.mashov.students',
  apiVersion: '3.20210425',
  appVersion: '3.20210425',
  appBuild: '3.20210425',
  deviceUuid: 'chrome',
  devicePlatform: 'chrome',
  deviceManufacturer: 'win',
  deviceModel: 'desktop',
  deviceVersion: '91.0.4472.77',
};

export class MashovError extends Error {
  constructor(message, { status = 0, endpoint = '' } = {}) {
    super(message);
    this.name = 'MashovError';
    this.status = status;
    this.endpoint = endpoint;
  }
  get isAuth() { return this.status === 401 || this.status === 403; }
}

// cookies from the login response → the Cookie header for the next calls
function cookieHeader(res, csrf) {
  const list = typeof res.headers.getSetCookie === 'function' ? res.headers.getSetCookie() : [res.headers.get('set-cookie') || ''];
  const jar = {};
  for (const c of list) {
    const [pair] = String(c).split(';');
    const i = pair.indexOf('=');
    if (i > 0) jar[pair.slice(0, i).trim()] = pair.slice(i + 1).trim();
  }
  if (!Object.keys(jar).length) return '';   // cookies not readable here (the phone app): its native cookie jar sends them
  if (csrf && !jar['Csrf-Token']) jar['Csrf-Token'] = csrf;
  return Object.entries(jar).map(([k, v]) => `${k}=${v}`).join('; ');
}

// the student's class from the login answer – grade letters (classCode, e.g. ט) and number (classNum, e.g. 2) –
// for connecting Shahaf with the same class. Best effort: the field names are unofficial, so a few places are looked at.
export function classOf(...places) {
  const seen = new Set();
  const find = (o, depth) => {
    if (!o || typeof o !== 'object' || depth > 3 || seen.has(o)) return null;
    seen.add(o);
    const code = String(o.classCode ?? '').trim(), num = String(o.classNum ?? '').trim();
    if (code && code.length <= 6 && /^\d{1,2}$/.test(num)) return { code, num };
    for (const v of Array.isArray(o) ? o : Object.values(o)) { const r = find(v, depth + 1); if (r) return r; }
    return null;
  };
  for (const p of places) { const r = find(p, 0); if (r) return r; }
  return null;
}

// what kind of Mashov user logged in – for the class timetables (a teacher may upload one, 22.12). Mashov's numbers
// (credential.userType / schoolUserType) are not documented, so they are KEPT and shown in the settings, and a teacher is
// recognized only by what is certain: a field that says so. A student is one of the children of its own login answer.
export function userKind(c = {}, a = {}, children = [], userId = null) {
  const num = v => (typeof v === 'number' && Number.isInteger(v) ? v : null);
  const said = [c.userType, a.userType, c.schoolUserType, c.userRole, a.userRole, c.role, a.role].map(v => String(v ?? '').toLowerCase());
  const teacher = said.some(v => /teacher|מורה|staff|employee/.test(v)) || c.isTeacher === true || a.isTeacher === true;
  const child = children.some(k => (k.childGuid || k.studentGuid) === userId);
  return { userType: num(c.userType ?? a.userType), schoolUserType: num(c.schoolUserType), teacher, student: child || !teacher };
}

// who logged in, from Mashov's login answer – the same for a password login and for Mashov's own page (login-hook.js)
export function whoOf(body, { userId, schoolId } = {}) {
  const b = body || {}, a = b.accessToken || {}, c = b.credential || {}, kids = Array.isArray(a.children) ? a.children : [];
  const guid = k => k.childGuid || k.studentGuid, own = kids.length && userId && userId === c.userId && !kids.some(k => guid(k) === userId);
  const id = (own ? guid(kids[0]) : userId) || (kids[0] && guid(kids[0])) || c.userId || null;   // a parent's own id has no grades: the first child
  const kid = kids.find(k => guid(k) === id) || kids[0] || {};
  const name = kid.childName || [kid.privateName, kid.familyName].filter(Boolean).join(' ') || a.displayName || c.displayName
    || [a.privateName || c.privateName, a.familyName || c.familyName].filter(Boolean).join(' ') || null;   // best effort: field names are unofficial
  return { userId: id, children: kids.length, name, cls: classOf(kid, a, c, b), semel: String(c.semel ?? a.semel ?? schoolId ?? '').replace(/\D/g, '') || null, ...userKind(c, a, kids, id) };
}

export class MashovClient {
  // fetchImpl: injectable for tests; timeoutMs: per request
  constructor({ fetchImpl = globalThis.fetch, timeoutMs = 15000 } = {}) {
    this.fetch = (...a) => fetchImpl(...a);   // called on its own: a browser's fetch throws "Illegal invocation" when called as a method of another object
    this.timeoutMs = timeoutMs;
    this.session = null;   // { userId, csrf, cookie, at }
  }

  async login({ schoolId, year, username, password, studentId }) {
    const res = await this.#call('/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ semel: Number(schoolId), year: Number(year), username, password, ...APP }),
    }, false);
    const body = await res.json().catch(() => ({}));
    const csrf = res.headers.get('x-csrf-token') || '';
    // a student logs in as themself; a parent account lists its children – use MASHOV_STUDENT_ID or the first child
    const who = whoOf(body, { userId: studentId || null, schoolId }), { userId, children, name } = who;
    if (!userId) throw new MashovError('ההתחברות הצליחה אבל לא התקבל מזהה תלמיד', { status: res.status, endpoint: '/login' });
    this.session = { ...who, csrf, cookie: cookieHeader(res, csrf), at: Date.now() };
    return { userId, children, name };
  }

  logout() { this.session = null; }

  // a session made by Mashov's own login page (SMS, the Ministry's unified login or a password typed there):
  // Aluma never sees the password – only the session the page created
  // login: the few fields login-hook.js took from the login answer (name, class, school, kind of user); null = not seen
  useSession({ userId, csrf, cookie, name = null, login = null }) {
    if (!userId || !csrf || !cookie) throw new MashovError('ההתחברות דרך האתר של משוב לא הושלמה', { status: 401 });
    const who = whoOf(login, { userId });
    this.session = { ...who, csrf, cookie, at: Date.now(), name: who.name || name, external: true };
    return { userId: who.userId, children: who.children, name: this.session.name };
  }

  // the public list of schools that use Mashov (no login): [{ id: school code (סמל מוסד), name, years }]
  async schools() {
    const res = await this.#call('/schools', { headers: { Accept: 'application/json' } }, false);
    const raw = await res.json();
    return (Array.isArray(raw) ? raw : []).map(s => ({ id: Number(s.semel ?? s.id), name: String(s.name ?? s.schoolName ?? '').trim(), years: (Array.isArray(s.years) ? s.years : []).map(Number).filter(Boolean) }))
      .filter(s => s.id && s.name);
  }

  async get(path) {
    if (!this.session) throw new MashovError('אין סשן פעיל', { status: 401, endpoint: path });
    const res = await this.#call(path, {
      headers: { 'X-Csrf-Token': this.session.csrf, ...(this.session.cookie ? { Cookie: this.session.cookie } : {}), Accept: 'application/json' },
    }, true);
    return res.json();
  }

  grades() { return this.get(`/students/${this.session?.userId}/grades`); }
  homework() { return this.get(`/students/${this.session?.userId}/homework`); }
  timetable() { return this.get(`/students/${this.session?.userId}/timetable`); }
  bells() { return this.get('/bells'); }
  behave() { return this.get(`/students/${this.session?.userId}/behave`); }   // absences, lateness and other lesson events
  // the school's Shahaf timetable site, as Mashov names it ('' when the school has none) – used only as a hint
  coolSite() { return this.get('/shahaf/coolSite'); }
  conversations(take = 20) { return this.get(`/mail/inbox/conversations?skip=0&take=${Math.max(1, Math.min(50, take))}`); }

  // ---------- justification requests (בקשות הצדקה): exactly what Mashov's own site sends ----------
  // (checked against the site's own network log: the same address, the same fields)
  // the school's kinds of approval: [{ justificationId, justification, hidden, displayOrder }] (-1 ללא הערות, 0 לא מוצדק, 1… the real ones)
  justificationTypes() { return this.get('/justifications'); }
  // send one request – { eventCode, requestedJustification, startDate, endDate, startLesson, endLesson, requestComment };
  // Mashov answers with the saved request ({ requestId, … the same fields })
  requestJustification(body) {
    return this.send('PUT', `/students/${this.session?.userId}/justificationRequests`, { requestFiles: '', requestStatus: 0, ...body, userGuid: this.session?.userId });
  }
  // cancel a request that was sent (the "undo" in Aluma)
  cancelJustification(id) { return this.send('DELETE', `/students/${this.session?.userId}/justificationrequests/${encodeURIComponent(id)}`); }

  async send(method, path, body) {
    if (!this.session) throw new MashovError('אין סשן פעיל', { status: 401, endpoint: path });
    const res = await this.#call(path, {
      method,
      headers: { 'X-Csrf-Token': this.session.csrf, ...(this.session.cookie ? { Cookie: this.session.cookie } : {}), Accept: 'application/json', ...(body ? { 'Content-Type': 'application/json' } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}),
    }, true);
    const text = await res.text().catch(() => '');
    try { return text ? JSON.parse(text) : {}; } catch { return {}; }
  }

  async #call(path, init, authed) {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), this.timeoutMs);
    let res;
    try { res = await this.fetch(BASE_URL + path, { ...init, signal: ctrl.signal }); }
    catch (e) { throw new MashovError(e.name === 'AbortError' ? 'משוב לא ענה בזמן' : `אין חיבור למשוב (${e.message})`, { endpoint: path }); }
    finally { clearTimeout(t); }
    if (!res.ok) {
      // never include the request (it holds the password / cookies) in an error
      const msg = res.status === 401 || res.status === 403 ? (authed ? 'הסשן פג תוקף' : 'תעודת זהות, סיסמה או סמל מוסד שגויים') : `משוב החזיר שגיאה ${res.status}`;
      throw new MashovError(msg, { status: res.status, endpoint: path.replace(/\/students\/[^/]+/, '/students/:id') });
    }
    return res;
  }
}
