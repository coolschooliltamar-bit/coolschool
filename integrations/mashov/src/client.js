// A thin Mashov client on Node's built-in fetch.
// It calls the same endpoints as the open-source wrapper neryash/MashovAPI (commit ea310c9), which is kept as the
// reference, but without its problems: it never prints the auth token, keeps the session per instance (not in a
// global), throws real errors, and needs no third-party HTTP library.
// Mashov has no official public API: these endpoints are unofficial and may change without notice.

// MASHOV_API_BASE: tests only (a fake Mashov on this computer)
export const BASE_URL = (globalThis.process && process.env && process.env.MASHOV_API_BASE) || 'https://web.mashov.info/api';

// the client identification that the web app sends on login (from the reference wrapper)
// (31.12) Mashov has two applications behind the same login: the students' / parents' one and the staff's one
export const APPS = { students: 'info.mashov.students', teachers: 'info.mashov.teachers' };
const APP = {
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

// the children of a parent's login: [{ guid, name, cls }]
export function kidsOf(children) {
  return (Array.isArray(children) ? children : []).map(k => ({ guid: k.childGuid || k.studentGuid || k.guid || null,
    name: String(k.childName || k.name || [k.privateName, k.familyName].filter(Boolean).join(' ') || 'ילד/ה').trim(), cls: k.cls || classOf(k) })).filter(k => k.guid);
}
// the school's switches Aluma needs (true / false / null = Mashov did not say)
export function schoolOptions(a = {}) {
  const o = a.schoolOptions || {}, has = k => (Array.isArray(o) ? o.some(x => (x && (x.name || x.key || x)) === k) : o[k] === undefined ? null : !!o[k]);
  const s = a.schoolSettings || {};
  return { outgoingMail: has('hasParentsOutgoingMail'), denyJustify: has('denyStudentsJustificationRequests'), topicRequired: s.forceFillLessonTopic === true || s.forceFillLessonDeliveryMethod === true || has('forceFillLessonMethods') === true };
}
// who logged in, from Mashov's login answer – the same for a password login and for Mashov's own page (login-hook.js)
export function whoOf(body, { userId, schoolId } = {}) {
  const b = body || {}, a = b.accessToken || {}, c = b.credential || {}, kids = Array.isArray(a.children) ? a.children : [];
  const guid = k => k.childGuid || k.studentGuid, own = kids.length && userId && userId === c.userId && !kids.some(k => guid(k) === userId);
  const id = (own ? guid(kids[0]) : userId) || (kids[0] && guid(kids[0])) || c.userId || null;   // a parent's own id has no grades: the first child
  const kid = kids.find(k => guid(k) === id) || kids[0] || {}, mine = c.userId || null, list = kidsOf(kids);
  const name = kid.childName || [kid.privateName, kid.familyName].filter(Boolean).join(' ') || ownNameOf(a, c);   // best effort: field names are unofficial
  const parent = mine && list.length && !list.some(k => k.guid === mine);                          // the same test as Mashov's own site (isParent)
  return { userId: id, children: kids.length, name, cls: classOf(kid, a, c, b), semel: semelOf(a, c, schoolId), ...userKind(c, a, kids, id), role: parent ? 'parent' : 'student', ownId: mine || id, options: schoolOptions(a),
    ...(parent ? { kids: list, ownName: String(a.displayName || c.displayName || '').trim() || null, student: false } : {}) };
}
// a staff login (teacher / principal): there is no student id – the teacher's own one is used
export function staffOf(body, { userId, schoolId } = {}) {
  const b = body || {}, a = b.accessToken || {}, c = b.credential || {}, id = c.userId || userId || null;
  return { userId: id, ownId: id, children: 0, name: ownNameOf(a, c), cls: null, role: 'teacher', semel: semelOf(a, c, schoolId), ...userKind(c, a, [], id), teacher: true, student: false, options: schoolOptions(a) };
}
const ownNameOf = (a, c) => a.displayName || c.displayName || [a.privateName || c.privateName, a.familyName || c.familyName].filter(Boolean).join(' ') || null;
const semelOf = (a, c, schoolId) => String(c.semel ?? a.semel ?? schoolId ?? '').replace(/\D/g, '') || null;

export class MashovClient {
  // fetchImpl: injectable for tests; timeoutMs: per request
  constructor({ fetchImpl = globalThis.fetch, timeoutMs = 15000 } = {}) {
    this.fetch = (...a) => fetchImpl(...a);   // called on its own: a browser's fetch throws "Illegal invocation" when called as a method of another object
    this.timeoutMs = timeoutMs;
    this.session = null;   // { userId, csrf, cookie, at }
  }

  // the same login, seen as one of a parent's children: only the student id in the addresses changes (31.12)
  as(kid) {
    const c = new MashovClient({ fetchImpl: this.fetch, timeoutMs: this.timeoutMs });
    c.session = this.session && { ...this.session, userId: kid.guid, name: kid.name || null, cls: kid.cls || null };
    return c;
  }

  async login({ schoolId, year, username, password, studentId, app = 'students' }) {
    const res = await this.#call('/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ semel: Number(schoolId), year: Number(year), username, password, appName: APPS[app] || APPS.students, ...APP }),
    }, false);
    const body = await res.json().catch(() => ({}));
    const csrf = res.headers.get('x-csrf-token') || '';
    // a student logs in as themself; a parent account lists its children – use MASHOV_STUDENT_ID or the first child
    const teach = app === 'teachers', who = teach ? staffOf(body, { schoolId }) : whoOf(body, { userId: studentId || null, schoolId }), { userId, children, name } = who;
    if (!userId) throw new MashovError(`ההתחברות הצליחה אבל לא התקבל מזהה ${teach ? 'מורה' : 'תלמיד'}`, { status: res.status, endpoint: '/login' });
    this.session = { ...who, csrf, cookie: cookieHeader(res, csrf), at: Date.now() };
    return { userId, children, name };
  }
  logout() { this.session = null; }

  // a session made by Mashov's own login page (SMS, the Ministry's unified login or a password typed there):
  // Aluma never sees the password – only the session the page created
  // login: the few fields login-hook.js took from the login answer (name, class, school, kind of user, children); null = not seen
  // (kids / ownId / ownName: a session kept by the first "אלומה נסיונות" build)
  useSession({ userId, csrf, cookie, name = null, login = null, role = 'student', kids = [], ownId = null, ownName = null }) {
    if (!userId || !csrf || !cookie) throw new MashovError('ההתחברות דרך האתר של משוב לא הושלמה', { status: 401 });
    const from = login || (kids && kids.length ? { credential: { userId: ownId }, accessToken: { displayName: ownName, children: kids } } : null);
    const who = role === 'teacher' ? staffOf(from, { userId }) : whoOf(from, { userId });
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
    const text = await res.text();
    if (!text) return null;                       // an empty answer (204, e.g. no report of a lesson yet)
    return JSON.parse(text);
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

  // the requests the student / parent already sent, with the school's answer (requestStatus 0 sent, 1 in work, 2 approved, 3 rejected)
  justificationRequests({ start, end } = {}) {
    const q = [start && `start=${encodeURIComponent(start)}`, end && `end=${encodeURIComponent(end)}`].filter(Boolean).join('&');
    return this.get(`/students/${this.session?.userId}/justificationrequests${q ? `?${q}` : ''}`);
  }
  uploadJustificationFile(id, file) { return this.upload(`/students/${this.session?.userId}/justificationrequests/${encodeURIComponent(id)}/files`, file); }

  // ---------- 31.12: more of what Mashov's own site does (addresses and fields read from the site's own code) ----------
  timetableChanges(start, end) { return this.get(`/students/${this.session?.userId}/timetable/changes?start=${encodeURIComponent(start)}&end=${encodeURIComponent(end)}`); }
  conversation(id) { return this.get(`/mail/conversations/${encodeURIComponent(id)}`); }
  mailMessage(id) { return this.get(`/mail/messages/${encodeURIComponent(id)}`); }
  mailFile(messageId, fileId, name) { return this.download(`/mail/messages/${encodeURIComponent(messageId)}/files/${encodeURIComponent(fileId)}/download/${encodeURIComponent(name)}`); }
  mailRecipients() { return this.get('/mail/recipients'); }                       // only whom Mashov lets this user write to
  saveDraft(message) { return this.send('PUT', '/mail/conversations/draft', message); }
  sendMail(messageId, message) { return this.send('POST', `/mail/messages/${encodeURIComponent(messageId)}`, message); }
  deleteDraft(messageId) { return this.send('PUT', '/mail/messages/delete?isHardDelete=true', [messageId]); }
  recallMail(messageId) { return this.send('DELETE', `/mail/messages/${encodeURIComponent(messageId)}/recall`); }
  activities() { return this.get('/schoolActivities/permitted'); }
  activityAnswers(id) { return this.get(`/schoolActivities/${encodeURIComponent(id)}/userAnswers`); }
  answerActivity(id, answer) { return this.send('PUT', `/students/${this.session?.userId}/schoolActivities/${encodeURIComponent(id)}`, answer); }
  // staff
  teacherTimetable() { return this.get(`/teachers/${this.session?.userId}/timetable`); }
  teacherFillIns() { return this.get(`/teachers/${this.session?.userId}/tempTimetable`); }
  teacherEvents() { return this.get(`/teachers/${this.session?.userId}/achvas?achvaType=1`); }   // the school's kinds of lesson events
  groupStudents(groupId, day) { return this.get(`/groups/${encodeURIComponent(groupId)}/students?date=${encodeURIComponent(day)}`); }
  findLesson(groupId, day, lesson) { return this.get(`/lessons/find/${encodeURIComponent(groupId)}/${encodeURIComponent(day)}/${encodeURIComponent(lesson)}/${this.session?.userId}`); }
  lessonBehave(lessonId) { return this.get(`/lessons/${encodeURIComponent(lessonId)}/behave`); }
  saveLesson(body) { return this.send('PUT', '/lessons', body); }

  #auth() { return { 'X-Csrf-Token': this.session.csrf, ...(this.session.cookie ? { Cookie: this.session.cookie } : {}) }; }
  // a file to Mashov, as its own site sends it (one form field: fileUpload)
  async upload(path, { name, type, bytes }) {
    if (!this.session) throw new MashovError('אין סשן פעיל', { status: 401, endpoint: path });
    const form = new FormData(); form.append('fileUpload', new File([bytes], name, { type: type || 'application/octet-stream' }));
    const res = await this.#call(path, { method: 'POST', headers: { ...this.#auth(), Accept: 'application/json' }, body: form }, true, 60000);
    const text = await res.text().catch(() => ''); try { return text ? JSON.parse(text) : {}; } catch { return {}; }
  }
  async download(path) {
    if (!this.session) throw new MashovError('אין סשן פעיל', { status: 401, endpoint: path });
    const res = await this.#call(path, { headers: this.#auth() }, true, 60000);
    return { type: res.headers.get('content-type') || 'application/octet-stream', bytes: new Uint8Array(await res.arrayBuffer()) };
  }

  async send(method, path, body) {
    if (!this.session) throw new MashovError('אין סשן פעיל', { status: 401, endpoint: path });
    const res = await this.#call(path, {
      method,
      headers: { 'X-Csrf-Token': this.session.csrf, ...(this.session.cookie ? { Cookie: this.session.cookie } : {}), Accept: 'application/json', ...(body ? { 'Content-Type': 'application/json' } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}),
    }, true);
    const text = await res.text().catch(() => '');
    // GET answers may be empty too (e.g. a lesson that was not reported yet): see get()
    try { return text ? JSON.parse(text) : {}; } catch { return {}; }
  }

  async #call(path, init, authed, ms = this.timeoutMs) {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), ms);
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
