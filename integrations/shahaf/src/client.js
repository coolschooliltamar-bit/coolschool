// A thin Shahaf client on Node's built-in fetch.
// It calls the same endpoints as the Android app "שחף מערכת שעות" (com.shahafsoft.timetableapp), as documented by the
// open-source Home Assistant integration NirBY/ha-shahaf (MIT, custom_components/shahaf/api.py), which is kept as the
// reference. Shahaf has no official public API: these endpoints are unofficial and may change without notice.
//
// Shahaf takes the username, the password and the session token IN THE ADDRESS (query string). So an address is
// never printed, logged or put in an error – only the path, with no query.

// SHAHAF_API_BASE: tests only (a fake Shahaf on this computer)
export const BASE_URL = (globalThis.process && process.env && process.env.SHAHAF_API_BASE) || 'https://view.shahaf.info/api/';

export class ShahafError extends Error {
  constructor(message, { status = 0, endpoint = '', code = '' } = {}) {
    super(message);
    this.name = 'ShahafError';
    this.status = status;
    this.endpoint = endpoint;
    this.code = code;
  }
  get isAuth() { return this.status === 401 || this.status === 403; }
  get noData() { return this.code === 'NO_DATA'; }
}

// Shahaf answers an error with HTTP 200 and { Status: 'failed', Error: <code> }
// which step a path is, in words – so an error says where it failed (never the address: it holds the password)
const STEP = ep => (/authstudent/.test(ep) ? 'התחברות' : /school\/student/.test(ep) ? 'רשימת בתי הספר' : /classes/.test(ep) ? 'רשימת הכיתות'
  : /appdata/.test(ep) ? 'מערכת השעות' : 'בקשה');
const AUTH_CODES = new Set(['INVALID_TOKEN', 'NO_TOKEN', 'NO_USER_OR_PASSWORD', 'INVALID_USER']);

export class ShahafClient {
  // fetchImpl: injectable for tests; timeoutMs: per request
  constructor({ fetchImpl = globalThis.fetch, timeoutMs = 30000 } = {}) {
    this.fetch = (...a) => fetchImpl(...a);
    this.timeoutMs = timeoutMs;
    this.session = null;   // { token, at, schoolId, campus, schoolName, campuses }
  }

  // log in as a student, then find the school's campus(es) by the school code (סמל מוסד)
  async login({ schoolId, username, password, campus }) {
    const data = await this.#call('user/authstudent/', { usr: username, pwd: password }, false);
    if (!data || typeof data.Token !== 'string' || !data.Token) throw new ShahafError('שם משתמש או סיסמה שגויים', { status: 401, endpoint: 'user/authstudent/' });
    // only the token is kept – the answer's Student details (name, ID number) are not stored
    this.session = { token: data.Token, at: Date.now(), schoolId: String(schoolId) };
    const campuses = await this.campuses();
    if (!campuses.length) { this.session = null; throw Object.assign(new ShahafError('סמל המוסד לא נמצא בחשבון הזה בשחף – בדקו את סמל המוסד', { status: 400, endpoint: 'school/student/' }), { missing: ['schoolId'] }); }
    const pick = campus != null && campus !== '' ? campuses.find(c => String(c.code) === String(campus)) : campuses[0];
    if (!pick) { this.session = null; throw new ShahafError(`השלוחה ${campus} לא נמצאה בבית הספר`, { status: 400, endpoint: 'school/student/' }); }
    Object.assign(this.session, { campus: pick.code, schoolName: pick.name, campuses, schoolId: pick.semel || this.session.schoolId });
    return { schoolName: pick.name, campus: pick.code, campuses: campuses.length };
  }

  logout() { this.session = null; }

  // the campuses of this school that the account can see: [{ code, name }]
  // The school code is compared as a number (Shahaf or Mashov may write leading zeros). If none matches but the account
  // sees campuses of ONE school only, those are its campuses (a student account belongs to one school).
  async campuses() {
    let raw = await this.get('school/student/');
    if (raw && !Array.isArray(raw) && typeof raw === 'object') raw = Object.values(raw).find(Array.isArray) || raw;   // { Schools: [...] }
    if (!Array.isArray(raw)) throw new ShahafError('תשובה לא צפויה משחף (רשימת בתי הספר)', { endpoint: 'school/student/' });
    const num = v => String(v ?? '').replace(/\D/g, '').replace(/^0+/, '');
    const all = raw.filter(s => s && s.code != null).map(s => ({ code: Number(s.code), name: String(s.name ?? '').trim(), semel: String(s.semel ?? '').trim() }));
    let mine = all.filter(s => num(s.semel) === num(this.session.schoolId));
    if (!mine.length && all.length && new Set(all.map(s => num(s.semel))).size === 1) mine = all;
    return mine;                                       // [{ code, name, semel – as Shahaf writes it, used in the next addresses }]
  }

  // the classes of a campus: [{ id, name }] – the id is Shahaf's own, not grade×100+number
  async classes(campus = this.session?.campus) {
    const raw = await this.get(`student/${enc(this.session?.schoolId)}/${Number(campus)}/classes/`);
    if (!raw || !Array.isArray(raw.Classes)) throw new ShahafError('תשובה לא צפויה משחף (רשימת כיתות)', { endpoint: 'classes' });
    return raw.Classes.filter(c => c && c.Id != null).map(c => ({ id: Number(c.Id), name: String(c.Name ?? '').trim() }));
  }

  // one week of the app's views (timetable, changes, exams, events, messages) for a class; day = any day of that week
  async week(classId, day, campus = this.session?.campus) {
    const raw = await this.get(`view/${enc(this.session?.schoolId)}/${Number(campus)}/appdata/`, { clsid: Number(classId), date: String(day).replace(/-/g, '') });
    if (!raw || !Array.isArray(raw.views)) throw new ShahafError('תשובה לא צפויה משחף (מערכת שעות)', { endpoint: 'appdata' });
    return raw;
  }

  async get(path, params = {}) {
    if (!this.session) throw new ShahafError('אין סשן פעיל', { status: 401, endpoint: path });
    return this.#call(path, { ...params, token: this.session.token }, true);
  }

  async #call(path, params, authed) {
    const url = new URL(path, BASE_URL);
    for (const [k, v] of Object.entries(params)) url.searchParams.set(k, String(v));
    const endpoint = path.replace(/\/\d+\//g, '/:n/');
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), this.timeoutMs);
    let res, data;
    try {
      // a hard limit too: in the phone app the native HTTP layer ignores the AbortSignal (CLAUDE.md: mashov-direct.js)
      const late = new Promise((_, no) => { ctrl.signal.addEventListener('abort', () => no(Object.assign(new Error('timeout'), { name: 'AbortError' }))); });
      res = await Promise.race([this.fetch(url.toString(), { headers: { Accept: 'application/json' }, redirect: 'manual', signal: ctrl.signal }), late]);
      if (res.status === 401 || res.status === 403) throw new ShahafError(authed ? 'הסשן פג תוקף' : 'שם משתמש או סיסמה שגויים', { status: res.status, endpoint });
      if (res.status !== 200) throw new ShahafError(`שחף החזיר שגיאה ${res.status} (${STEP(endpoint)})`, { status: res.status, endpoint });
      data = await Promise.race([res.json(), late]);
    } catch (e) {
      if (e instanceof ShahafError) throw e;
      // never e.message of a network error as is: some runtimes put the address (with the password) in it
      throw new ShahafError(e.name === 'AbortError' ? 'שחף לא ענה בזמן' : e instanceof SyntaxError ? 'תשובה לא תקינה משחף' : 'אין חיבור לשחף', { endpoint });
    } finally { clearTimeout(t); }
    if (data && typeof data === 'object' && data.Status === 'failed') {
      const code = String(data.Error || '');
      if (AUTH_CODES.has(code)) throw new ShahafError(authed && code.includes('TOKEN') ? 'הסשן פג תוקף' : 'שם משתמש או סיסמה שגויים', { status: 401, endpoint, code });
      if (code === 'NO_DATA') throw new ShahafError('בית הספר לא פרסם את המידע הזה בשחף', { status: 404, endpoint, code });
      // the login itself refused, whatever the code (Shahaf has more codes than the reference documents): wrong details,
      // so Aluma asks for the Shahaf username and password instead of stopping
      if (!authed) throw new ShahafError(`שחף לא קיבל את שם המשתמש והסיסמה${code ? ` (${code})` : ''}`, { status: 401, endpoint, code });
      throw new ShahafError(`שחף דחה את הבקשה (${STEP(endpoint)}${code ? `, ${code}` : ', בלי קוד'})`, { status: 502, endpoint, code });
    }
    return data;
  }
}

const enc = v => encodeURIComponent(String(v ?? ''));
