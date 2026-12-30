// Authentication manager: login from environment variables, session kept in memory,
// automatic re-login when the session expires (401/403) or gets old. Also remembers which class to read.
// ONE Shahaf account per process – never share an instance between users.
import { ShahafClient, ShahafError } from './client.js';
import { MockClient } from './mock.js';
import { SiteClient } from './site.js';

export const SESSION_TTL_MS = 45 * 60 * 1000;   // log in again before a token could get old

export function configFromEnv(env = process.env) {
  const mock = env.SHAHAF_MOCK === '1' || env.SHAHAF_MOCK === 'true';
  const cfg = {
    mock,
    schoolId: env.SHAHAF_SCHOOL_ID,
    username: env.SHAHAF_USERNAME,
    password: env.SHAHAF_PASSWORD,
    campus: env.SHAHAF_CAMPUS || undefined,
    cls: env.SHAHAF_CLASS || undefined,          // the class: its Shahaf id or its name as Shahaf writes it (e.g. ט'2)
  };
  if (!mock) {
    const missing = ['SHAHAF_SCHOOL_ID', 'SHAHAF_USERNAME', 'SHAHAF_PASSWORD'].filter(k => !env[k]);
    if (missing.length) throw new ShahafError(`חסרים פרטים: ${missing.join(', ')} (ראו .env.example)`, { status: 400 });
    if (!/^\d+$/.test(String(cfg.schoolId))) throw new ShahafError('סמל מוסד צריך להיות מספר בלבד (SHAHAF_SCHOOL_ID)', { status: 400 });
    if (cfg.campus && !/^\d+$/.test(String(cfg.campus))) throw new ShahafError('קוד השלוחה צריך להיות מספר (SHAHAF_CAMPUS)', { status: 400 });
  }
  return cfg;
}

// the class the user asked for, by id or by name (spaces, quote marks and geresh ignored)
// "ט'2", "ט׳ 2", "ט-2", "ט/2", "כיתה ט2" are the same class
const norm = s => String(s ?? '').replace(/^\s*כיתה\s*/, '').replace(/[\s"'׳״`\-/.]/g, '').toLowerCase();
export function findClass(classes, want) {
  if (want == null || want === '') return null;
  return classes.find(c => String(c.id) === String(want)) || classes.find(c => norm(c.name) === norm(want)) || null;
}

export class AuthManager {
  constructor(cfg, { client, now = () => Date.now() } = {}) {
    this.cfg = cfg;
    // cfg.site: the school's Shahaf site, read with no login (site.js); otherwise the app's student login (client.js)
    this.client = client || (cfg.mock ? new MockClient() : cfg.site ? new SiteClient({ site: cfg.site }) : new ShahafClient());
    this.now = now;
    this.logins = 0;
    this.pending = null;
    this.loginAt = 0;
    this.cls = null;        // { id, name } – the class whose timetable is read
  }

  get mock() { return !!this.cfg.mock; }
  get loggedIn() { return !!this.client.session && this.now() - this.loginAt < SESSION_TTL_MS; }

  // one login at a time, even if several calls start together
  async ensure() {
    if (this.loggedIn) return;
    if (!this.pending) {
      this.pending = (async () => {
        await this.client.login(this.cfg);
        this.cfg.campus = this.client.session.campus;              // the same campus on every later login
        this.logins++; this.loginAt = this.now();
        if (!this.cls && this.cfg.cls != null && this.cfg.cls !== '') {
          const c = findClass(await this.client.classes(), this.cfg.cls);
          if (!c) throw new ShahafError(`הכיתה "${this.cfg.cls}" לא נמצאה בשחף – בחרו כיתה מהרשימה`, { status: 400 });
          this.cls = c;
        }
      })().finally(() => { this.pending = null; });
    }
    await this.pending;
  }

  // choose the class (by id or name) from Shahaf's list
  async chooseClass(want) {
    const list = await this.run(c => c.classes());
    const c = findClass(list, want);
    if (!c) throw new ShahafError('הכיתה לא נמצאה בשחף', { status: 400 });
    this.cls = c; this.cfg.cls = String(c.id);
    return c;
  }

  // the chosen class, or a clear error
  classId() {
    if (!this.cls) throw new ShahafError('עוד לא נבחרה כיתה (SHAHAF_CLASS, או בחירה בעמוד)', { status: 409 });
    return this.cls.id;
  }

  // run a call; if the session expired, log in again and retry once
  async run(fn) {
    await this.ensure();
    try { return await fn(this.client); }
    catch (e) {
      if (!(e instanceof ShahafError) || !e.isAuth) throw e;
      this.client.logout();
      await this.ensure();
      return fn(this.client);
    }
  }

  status() {
    const s = this.client.session;
    return { mode: this.mock ? 'mock' : 'live', loggedIn: this.loggedIn, logins: this.logins,
      school: s ? s.schoolName : null, campus: s ? s.campus : null, class: this.cls,
      sessionAgeMin: s ? Math.round((this.now() - this.loginAt) / 60000) : null };
  }
}
