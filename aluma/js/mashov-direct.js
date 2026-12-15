// The phone app (Capacitor): Mashov straight from the device – no server at all. The app's native HTTP layer is not
// bound by the browser's cross-site rules, so the same bridge code (integrations/mashov/src) runs here, in the app.
// The password goes from the phone to Mashov only, and is kept in memory until the app is closed or logged out.
import { AuthManager, configFromEnv } from '../../integrations/mashov/src/auth.js';
import { MashovClient } from '../../integrations/mashov/src/client.js';
import { toLive } from '../../integrations/mashov/src/live.js';
import { MockClient } from '../../integrations/mashov/src/mock.js';
import { sendJustifications, cancelJustification } from '../../integrations/mashov/src/justify.js';

const MOCK = globalThis.ALUMA_DIRECT_MOCK === true;   // tests only: invented data, no network

let auth = null, schools = null;
export async function call(path, body = {}) {
  switch (path) {
    case 'status': return { loggedIn: !!auth && auth.loggedIn, mock: false, name: auth && auth.client.session ? auth.client.session.name : null };
    case 'schools':
      if (!schools) schools = (await (MOCK ? new MockClient() : new MashovClient()).schools()).sort((a, b) => a.name.localeCompare(b.name, 'he'));
      return { schools };
    case 'login': {
      const a = MOCK ? new AuthManager({ mock: true }) : new AuthManager(configFromEnv({ MASHOV_SCHOOL_ID: String(body.schoolId || '').trim(), MASHOV_YEAR: String(body.year || '').trim(),
        MASHOV_USERNAME: String(body.username || '').trim(), MASHOV_PASSWORD: String(body.password || ''), MASHOV_STUDENT_ID: body.studentId ? String(body.studentId) : '' }));
      await a.ensure();
      auth = a;
      return { ok: true, name: a.client.session.name };
    }
    case 'live':
      if (!auth) throw new Error('לא מחוברים למשוב');
      return toLive(auth);
    case 'adopt': {                       // a session from Mashov's own login page (the native login screen)
      const a = new AuthManager({ external: true }, { client: new MashovClient() });
      a.adopt({ userId: body.userId, csrf: body.csrf, cookie: body.cookie || '' });
      auth = a; return { ok: true };
    }
    case 'justify': if (!auth) throw new Error('לא מחוברים למשוב'); return sendJustifications(auth, body);
    case 'unjustify': if (!auth) throw new Error('לא מחוברים למשוב'); return cancelJustification(auth, body);
    case 'verify': if (!auth) throw new Error('לא מחוברים למשוב'); await auth.run(c => c.grades()); return { ok: true };
    case 'logout': if (auth) auth.client.logout(); auth = null; return { ok: true };
  }
  throw new Error(`unknown: ${path}`);
}
