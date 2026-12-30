// Authentication manager: login from environment variables, session kept in memory,
// automatic re-login when the session expires (401/403) or gets old.
// ONE Mashov account per process – never share an instance between users.
import { MashovClient, MashovError } from './client.js';
import { MockClient } from './mock.js';

export const SESSION_TTL_MS = 45 * 60 * 1000;   // log in again before Mashov's session would time out

export function configFromEnv(env = process.env) {
  const mock = env.MASHOV_MOCK === '1' || env.MASHOV_MOCK === 'true';
  const cfg = {
    mock,
    schoolId: env.MASHOV_SCHOOL_ID,
    year: env.MASHOV_YEAR,
    username: env.MASHOV_USERNAME,
    password: env.MASHOV_PASSWORD,
    studentId: env.MASHOV_STUDENT_ID || undefined,
  };
  if (!mock) {
    const missing = ['MASHOV_SCHOOL_ID', 'MASHOV_YEAR', 'MASHOV_USERNAME', 'MASHOV_PASSWORD'].filter(k => !env[k]);
    if (missing.length) throw new MashovError(`חסרים פרטים: ${missing.join(', ')} (ראו .env.example)`, { status: 400 });
    if (!/^\d+$/.test(String(cfg.schoolId))) throw new MashovError('סמל מוסד צריך להיות מספר בלבד (MASHOV_SCHOOL_ID)', { status: 400 });
    if (!/^\d{4}$/.test(String(cfg.year))) throw new MashovError('השנה צריכה להיות 4 ספרות, למשל 2027 (MASHOV_YEAR)', { status: 400 });
  }
  return cfg;
}

export class AuthManager {
  constructor(cfg, { client, now = () => Date.now() } = {}) {
    this.cfg = cfg;
    this.client = client || (cfg.mock ? new MockClient() : new MashovClient());
    this.now = now;
    this.logins = 0;
    this.pending = null;
    this.loginAt = 0;   // measured on this manager's clock
  }

  get mock() { return !!this.cfg.mock; }
  // a session from Mashov's own login page lives as long as Mashov keeps it (no password to renew it with)
  get loggedIn() { return !!this.client.session && (this.cfg.external || this.now() - this.loginAt < SESSION_TTL_MS); }

  // one login at a time, even if several calls start together
  // take over a session from Mashov's login page (no password involved)
  adopt(session) { this.client.useSession(session); this.logins++; this.loginAt = this.now(); }

  async ensure() {
    if (this.loggedIn) return;
    if (this.cfg.external) throw new MashovError('ההתחברות דרך האתר של משוב הסתיימה – התחברו שוב', { status: 401 });
    if (!this.pending) {
      this.pending = this.client.login(this.cfg).then(r => { this.logins++; this.loginAt = this.now(); return r; }).finally(() => { this.pending = null; });
    }
    await this.pending;
  }

  // run a call; if the session expired, log in again and retry once
  async run(fn) {
    await this.ensure();
    try { return await fn(this.client); }
    catch (e) {
      if (!(e instanceof MashovError) || !e.isAuth) throw e;
      this.client.logout();
      await this.ensure();
      return fn(this.client);
    }
  }

  status() {
    const s = this.client.session;
    return { mode: this.mock ? 'mock' : 'live', loggedIn: this.loggedIn, logins: this.logins, children: s ? s.children : null,
      sessionAgeMin: s ? Math.round((this.now() - this.loginAt) / 60000) : null };
  }
}
