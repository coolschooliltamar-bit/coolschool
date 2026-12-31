// The phone app (Capacitor): Mashov straight from the device – no server at all. The app's native HTTP layer is not
// bound by the browser's cross-site rules, so the same bridge code (integrations/mashov/src) runs here, in the app.
// The password goes from the phone to Mashov only, and is kept in memory until the app is closed or logged out.
import { AuthManager, configFromEnv } from '../../integrations/mashov/src/auth.js';
import { MashovClient } from '../../integrations/mashov/src/client.js';
import { toLive } from '../../integrations/mashov/src/live.js';
import { act, loginEither, forStudent, roleOf } from '../../integrations/mashov/src/actions.js';
import { MockClient } from '../../integrations/mashov/src/mock.js';
import { sendJustifications, cancelJustification } from '../../integrations/mashov/src/justify.js';

const MOCK = globalThis.ALUMA_DIRECT_MOCK === true;   // tests only: invented data, no network

let schools = null;
// Shahaf from the Mashov login (integrations/mashov/src/shahaf-link.js) – loaded only when used
// auth: the account on screen; other: the same person's second role in Mashov (31.12)
const sh = { auth: null, other: null, shahaf: null, shahafSite: undefined };
const link = () => import('../../integrations/mashov/src/shahaf-link.js');
export async function call(path, body = {}) {
  if (path.startsWith('act/')) return act(sh, path.slice(4), body);
  switch (path) {
    case 'status': return { loggedIn: !!sh.auth && sh.auth.loggedIn, mock: false, name: sh.auth && sh.auth.client.session ? sh.auth.client.session.name : null };
    case 'schools':
      if (!schools) schools = (await (MOCK ? new MockClient() : new MashovClient()).schools()).sort((a, b) => a.name.localeCompare(b.name, 'he'));
      return { schools };
    case 'login': {
      const cfg = MOCK ? { mock: true, username: String(body.username || '').trim() } : configFromEnv({ MASHOV_SCHOOL_ID: String(body.schoolId || '').trim(), MASHOV_YEAR: String(body.year || '').trim(),
        MASHOV_USERNAME: String(body.username || '').trim(), MASHOV_PASSWORD: String(body.password || ''), MASHOV_STUDENT_ID: body.studentId ? String(body.studentId) : '' });
      const a = await loginEither(cfg, { app: ['students', 'teachers'].includes(body.app) ? body.app : null });
      if (!sh.auth || String(sh.auth.cfg.username) !== String(a.cfg.username) || String(sh.auth.cfg.schoolId) !== String(a.cfg.schoolId)) { sh.shahaf = null; sh.shahafSite = undefined; }
      sh.auth = a; sh.other = null;
      return { ok: true, name: a.client.session.name, role: roleOf(a) };
    }
    case 'live': {
      if (!sh.auth) throw new Error('לא מחוברים למשוב');
      const d = await toLive(sh.auth);
      return sh.shahaf && roleOf(sh.auth) !== 'teacher' ? (await link()).mergeLive(d, sh) : d;
    }
    case 'shahaf/offer': return (await link()).offer(sh);
    case 'shahaf/connect':
      try { return await (await link()).connect(sh, body, { mock: MOCK }); }
      catch (e) { throw Object.assign(new Error(e.message), { status: e.status, missing: e.missing || null, wrongPassword: !!e.isAuth, useLogin: !!e.useLogin }); }
    case 'shahaf/class': return (await link()).chooseClass(sh, body.cls);
    case 'shahaf/disconnect': sh.shahaf = null; return { ok: true };
    case 'adopt': {                       // a session from Mashov's own login page (the native login screen)
      const a = new AuthManager({ external: true }, { client: new MashovClient() });
      a.adopt({ userId: body.userId, csrf: body.csrf, cookie: body.cookie || '', login: body.login || null, role: body.role, kids: body.kids || [], ownId: body.ownId || null, ownName: body.ownName || null });
      if (/^\d{5,9}$/.test(String(body.tz || ''))) a.client.session.tz = String(body.tz);   // a username to offer for Shahaf, as in server.js
      if (!sh.auth || !sh.auth.client.session || sh.auth.client.session.userId !== a.client.session.userId) { sh.shahaf = null; sh.shahafSite = undefined; }   // another student: not their Shahaf
      sh.auth = a; sh.other = null; return { ok: true };
    }
    case 'justify': if (!sh.auth) throw new Error('לא מחוברים למשוב'); return sendJustifications(forStudent(sh.auth, body.student), body);
    case 'unjustify': if (!sh.auth) throw new Error('לא מחוברים למשוב'); return cancelJustification(forStudent(sh.auth, body.student), body);
    case 'verify': if (!sh.auth) throw new Error('לא מחוברים למשוב'); await sh.auth.run(c => (roleOf(sh.auth) === 'teacher' ? c.teacherTimetable() : c.grades())); return { ok: true };
    case 'logout': if (sh.auth) sh.auth.client.logout(); if (sh.other) sh.other.client.logout(); sh.auth = null; sh.other = null; sh.shahaf = null; sh.shahafSite = undefined; return { ok: true };
  }
  throw new Error(`unknown: ${path}`);
}
