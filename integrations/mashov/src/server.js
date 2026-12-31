// Local server: Aluma with a Mashov account (aluma-mashov), the bridge API for an agent, and a raw test page.
// Listens on 127.0.0.1 only – never on the network.
//   http://localhost:8790/aluma-mashov/   Aluma, with "התחברות עם משוב"
//   http://localhost:8790/bridge/         the raw JSON test page
//   npm start  |  npm run mock (invented data, any login works)  |  node src/server.js --open (opens the browser)
import express from 'express';
import { existsSync, readFileSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join, resolve } from 'node:path';
import { AuthManager, configFromEnv } from './auth.js';
import { MashovClient, MashovError } from './client.js';
import { MockClient } from './mock.js';
import { anthropicTools, openaiTools, geminiTools, runTool } from './tools.js';
import { act, isAction, loginEither, forStudent, roleOf } from './actions.js';
import { toLive } from './live.js';
import { sendJustifications, cancelJustification } from './justify.js';
import * as ShahafLink from './shahaf-link.js';

const HERE = dirname(fileURLToPath(import.meta.url));
export const ALUMA_DIR = resolve(process.env.ALUMA_DIR || join(HERE, '..', '..', '..', 'aluma'));

// the pilot's two versions (js/pilot.js): 'A' / 'B' from the build; anything else = not a pilot build
const pilotVariant = (v = process.env.ALUMA_VARIANT) => (/^[ABR]$/.test(v || '') ? ` window.ALUMA_VARIANT = '${v}';` : '');

// the Windows app's own version (main.cjs), for settings → עדכונים; not set = a PC browser, no version
const appVersion = (v = process.env.ALUMA_VERSION) => (/^\d{4}\.\d{4}\.\d{4}$/.test(v || '') ? ` window.ALUMA_APP = { app: 'windows', version: '${v}' };` : '');

// aluma/index.html with the files read from /aluma/ and the Mashov switches on (no Google, no AI)
export function alumaMashovPage(dir = ALUMA_DIR) {
  const html = readFileSync(join(dir, 'index.html'), 'utf8');
  const head = '<meta charset="UTF-8">';
  if (!html.includes(head)) throw new Error('aluma/index.html: <meta charset> not found');
  return html.replace(head, `${head}\n<base href="/aluma/">\n<script>window.ALUMA_NO_GOOGLE = true; window.ALUMA_MASHOV = true;${appVersion()}${pilotVariant()}${process.env.ALUMA_BETA === '1' ? ' window.ALUMA_BETA = true;' : ''}</script>`)
    .replace(/<title>[^<]*<\/title>/, process.env.ALUMA_BETA === '1' ? '<title>אלומה נסיונות</title>' : '<title>אלומה · משוב</title>')
    .replace("var K = 'aluma-ver';", "var K = 'aluma-ver-mashov';")
    .replace(/<div class="proto-banner">[^<]*<\/div>/, '<div class="proto-banner">אלומה עם משוב · רצה רק על המחשב הזה · הסיסמה לא נשמרת</div>');
}

const LOCAL_HOSTS = ['localhost', '127.0.0.1', '[::1]'];
// Aluma's Gemini proxy (aluma/server/worker.js) and the local-development origin it already allows
export const GEMINI_PROXY = process.env.ALUMA_GEMINI_PROXY || 'https://aluma.aluma-school.workers.dev';
const GEMINI_ORIGIN = 'http://localhost:8765';

// the Windows app: a session from Mashov's own login page (main.cjs) becomes this server's Mashov account
export function adoptSession(state, session) {
  const auth = new AuthManager({ external: true }, { client: new MashovClient() });
  auth.adopt(session);
  if (/^\d{5,9}$/.test(String(session.tz || ''))) auth.client.session.tz = String(session.tz);   // the ID number – a username to offer for Shahaf
  const prev = state.auth && state.auth.client.session;
  if (!prev || prev.userId !== auth.client.session.userId) { ShahafLink.disconnect(state); state.shahafSite = undefined; }   // another student
  state.auth = auth; state.other = null;
  return auth;
}

// state: { auth } – one Mashov account per server (this computer's user)
export function createApp(state, { mock = false, geminiProxy = GEMINI_PROXY } = {}) {
  const app = express();
  app.disable('x-powered-by');
  app.use((req, res, next) => {
    // only this computer: the Host must be local (DNS-rebinding), and a request from another site is refused (CSRF)
    const host = String(req.headers.host || '').replace(/:\d+$/, '');
    if (!LOCAL_HOSTS.includes(host)) return res.status(403).json({ error: 'מותר רק מהמחשב הזה' });
    const origin = req.headers.origin;
    if (origin && !LOCAL_HOSTS.some(h => origin === `http://${h}` || origin.startsWith(`http://${h}:`))) return res.status(403).json({ error: 'בקשה מאתר אחר נחסמה' });
    if (req.path.startsWith('/api/')) res.set('Cache-Control', 'no-store');
    next();
  });
  // limit: a photo / scanned PDF of up to 14 MB goes in the request (studio.js MAX_INLINE_MB; the worker takes 20 MB). It was 2 MB: photos failed on a PC.
  // Gemini, only if the user turned it on in Aluma: the page calls /gemini/v1beta/… here and this server forwards it to
  // Aluma's Gemini proxy (the API key stays there). Only the two Gemini calls Aluma uses are let through.
  app.use('/gemini', express.raw({ type: '*/*', limit: '21mb' }), async (req, res) => {
    const path = req.path;
    const ok = (req.method === 'GET' && (path === '/v1beta/models' || path === '/router/vocab'))   // the learned words (download only)
      || (req.method === 'POST' && /^\/v1beta\/models\/gemini-[\w.-]+:generateContent$/.test(path))
      || (req.method === 'POST' && /^\/(roles\/me|admin\/(login|roles|set))$/.test(path))   // developer/admin roles (Aluma's admin panel)
      || (req.method === 'POST' && /^\/(tt\/(get|put|delete)|admin\/tt\/(list|teacher|delete))$/.test(path))   // class timetables + the admin's control of them
      || (req.method === 'POST' && /^\/(admin\/(password|trainer\/(auto|command|decide|pending|remote|undo)|pilot\/(summary|key)|wa\/test\/(list|set)|app\/delete)|router\/trainer\/waiting|wa\/test\/report)$/.test(path));   // 30.12: the rest of the admin page said "not allowed" on a PC (the server itself checks the admin)
    if (!ok) return res.status(404).json({ error: { message: 'not allowed' } });
    const admin = req.get('X-Aluma-Admin');
    try {
      const r = await fetch(geminiProxy + path, { method: req.method, headers: { 'Content-Type': 'application/json', Origin: GEMINI_ORIGIN, ...(admin ? { 'X-Aluma-Admin': admin } : {}) },
        body: req.method === 'POST' ? req.body : undefined, signal: AbortSignal.timeout(60000) });
      res.status(r.status).type('application/json').send(Buffer.from(await r.arrayBuffer()));
    } catch (e) { res.status(502).json({ error: { message: `אין חיבור ל-Gemini (${e.name === 'TimeoutError' ? 'זמן' : e.message})` } }); }
  });
  // 31.12: messages, files (up to 10 MB, in base64) and a lesson's report – the rest stays at 10 KB
  app.use('/api/mashov/act', express.json({ limit: '15mb' }));
  app.use(express.json({ limit: '10kb' }));

  // ---------- pages ----------
  app.get('/', (req, res) => res.redirect('/aluma-mashov/'));
  app.get(['/aluma-mashov', '/aluma-mashov/'], (req, res) => {
    if (!existsSync(join(ALUMA_DIR, 'index.html'))) return res.status(500).send(`לא נמצאה תיקיית אלומה ב-${ALUMA_DIR}. אפשר לקבוע אותה ב-ALUMA_DIR.`);
    res.type('html').set('Cache-Control', 'no-store').send(alumaMashovPage());
  });
  app.use('/aluma', express.static(ALUMA_DIR, { index: false }));
  app.use('/vendor', express.static(join(ALUMA_DIR, '..', 'vendor'), { index: false }));   // the PDF / Word readers (studio.js VENDOR)
  app.use('/bridge', express.static(join(HERE, '..', 'public')));

  const need = () => { if (!state.auth) throw new MashovError('לא מחוברים למשוב', { status: 401 }); return state.auth; };
  const wrap = fn => async (req, res) => {
    try { res.json(await fn(req)); }
    catch (e) {
      const status = e instanceof MashovError ? (e.isAuth ? 401 : e.status === 400 ? 400 : 502) : e.status && e.status < 500 ? e.status : 500;
      res.status(status).json({ error: e.message });   // message only: never the request, never a secret
    }
  };

  // a staff account has no class of its own: nothing of Shahaf's (a class timetable) goes into it
  const live = async auth => { const d = await toLive(auth); return roleOf(auth) === 'teacher' ? d : ShahafLink.mergeLive(d, state); };

  // ---------- the list of schools (public, cached for a day) ----------
  let schools = null, schoolsAt = 0;
  app.get('/api/mashov/schools', wrap(async () => {
    if (!schools || Date.now() - schoolsAt > 864e5) {
      const list = await (mock ? new MockClient() : new MashovClient()).schools();
      schools = list.sort((a, b) => a.name.localeCompare(b.name, 'he')); schoolsAt = Date.now();
    }
    return { schools };
  }));

  // ---------- login from the aluma-mashov page ----------
  app.get('/api/mashov/status', (req, res) => {
    const a = state.auth;
    res.json({ loggedIn: !!a && a.loggedIn, mock, name: a && a.client.session ? a.client.session.name : null });
  });
  app.post('/api/mashov/login', wrap(async req => {
    const b = req.body || {};
    const cfg = mock ? { mock: true, username: String(b.username || '').trim() } : configFromEnv({ MASHOV_SCHOOL_ID: String(b.schoolId || '').trim(), MASHOV_YEAR: String(b.year || '').trim(),
      MASHOV_USERNAME: String(b.username || '').trim(), MASHOV_PASSWORD: String(b.password || ''), MASHOV_STUDENT_ID: b.studentId ? String(b.studentId) : '' });
    // the students' + parents' application, and only if it refused – the staff's one; app: what worked last time (31.12)
    const auth = await loginEither(cfg, { app: ['students', 'teachers'].includes(b.app) ? b.app : null });                 // a wrong password throws here, and the old session stays as it was
    const prev = state.auth && state.auth.cfg, same = prev && String(prev.schoolId) === String(cfg.schoolId) && String(prev.username) === String(cfg.username);
    if (!same) { ShahafLink.disconnect(state); state.shahafSite = undefined; }   // another account: its Shahaf is connected again from its own login
    state.auth = auth; state.other = null;
    return { ok: true, name: auth.client.session.name, role: roleOf(auth) };
  }));
  app.post('/api/mashov/logout', (req, res) => { if (state.auth) state.auth.client.logout(); if (state.other) state.other.client.logout(); state.auth = null; state.other = null; ShahafLink.disconnect(state); state.shahafSite = undefined; res.json({ ok: true }); });
  app.get('/api/mashov/live', wrap(async () => live(need())));
  app.post('/api/mashov/act/:name', wrap(async req => { if (!isAction(req.params.name)) throw new MashovError('פעולה לא מוכרת', { status: 400 }); return act(state, req.params.name, req.body || {}); }));
  // Shahaf with the Mashov login's details (src/shahaf-link.js) – offered by Aluma after logging in to Mashov
  app.get('/api/mashov/shahaf/offer', wrap(() => ShahafLink.offer(state)));
  app.post('/api/mashov/shahaf/connect', async (req, res) => {
    try { res.json(await ShahafLink.connect(state, req.body || {}, { mock })); }
    catch (e) { res.status(e.isAuth ? 401 : e.status === 400 || e.status === 404 ? e.status : 502).json({ error: e.message, ...(e.missing ? { missing: e.missing } : {}), wrongPassword: !!e.isAuth, useLogin: !!e.useLogin }); }
  });
  app.post('/api/mashov/shahaf/class', wrap(req => ShahafLink.chooseClass(state, (req.body || {}).cls)));
  app.post('/api/mashov/shahaf/disconnect', (req, res) => { ShahafLink.disconnect(state); res.json({ ok: true }); });
  // justification requests – sent only when the user pressed "אישור ושליחה" in Aluma
  app.post('/api/mashov/justify', wrap(req => sendJustifications(forStudent(need(), (req.body || {}).student), req.body || {})));
  app.post('/api/mashov/unjustify', wrap(req => cancelJustification(forStudent(need(), (req.body || {}).student), req.body || {})));

  // ---------- the bridge for an AI agent ----------
  const int = (v, d) => (v == null || v === '' ? d : Number(v));
  app.get('/api/status', (req, res) => res.json(state.auth ? state.auth.status() : { mode: mock ? 'mock' : 'live', loggedIn: false }));
  app.get('/api/grades', wrap(req => runTool(need(), 'get_recent_grades', { days: int(req.query.days, 14) })));
  app.get('/api/homework', wrap(req => runTool(need(), 'get_homework', { days: int(req.query.days, 7) })));
  app.get('/api/messages', wrap(req => runTool(need(), 'get_recent_messages', { limit: int(req.query.limit, 10) })));
  app.get('/api/schedule', wrap(req => runTool(need(), 'get_daily_schedule', req.query.date ? { date: req.query.date } : {})));
  app.get('/api/tools', (req, res) => res.json({ anthropic: anthropicTools, openai: openaiTools, gemini: geminiTools }[req.query.format || 'anthropic'] || anthropicTools));
  app.post('/api/tools/:name', wrap(req => runTool(need(), req.params.name, (req.body && req.body.input) || {})));
  app.post('/api/login', wrap(async () => { const a = need(); a.client.logout(); await a.ensure(); return a.status(); }));
  // a request that arrived damaged (e.g. security software on the PC changed it) never reaches a route: Express would answer
  // an HTML page. Say so in JSON, with the kind of damage only – never the body (it may hold a password) (30.12, "שגיאה 400")
  app.use((err, req, res, next) => {
    if (res.headersSent) return next(err);
    const status = err.status >= 400 && err.status < 500 ? err.status : 500, kind = /^[a-z.]{3,40}$/.test(err.type || '') ? err.type : 'unknown';
    res.status(status).json({ error: status === 500 ? 'שגיאה באלומה עצמה' : `הבקשה הגיעה פגומה (${kind})`, damaged: status === 400, kind });
  });
  return app;
}

function openBrowser(url) {
  const [cmd, args] = process.platform === 'win32' ? ['cmd', ['/c', 'start', '', url]] : process.platform === 'darwin' ? ['open', [url]] : ['xdg-open', [url]];
  try { const c = spawn(cmd, args, { stdio: 'ignore', detached: true }); c.on('error', () => {}); c.unref(); } catch { /* the address is printed anyway */ }   // no browser opener: the address is printed
}

// started directly: node src/server.js [--open]
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try { process.loadEnvFile(join(HERE, '..', '.env')); } catch { /* no .env: log in from the page */ }
  const mock = process.env.MASHOV_MOCK === '1' || process.env.MASHOV_MOCK === 'true';
  const state = { auth: null };
  // credentials in .env (optional): logged in from the start
  if (mock) state.auth = new AuthManager({ mock: true });
  else if (process.env.MASHOV_USERNAME && process.env.MASHOV_PASSWORD) {
    try { state.auth = new AuthManager(configFromEnv()); } catch (e) { console.error('✗ .env:', e.message); }
  }
  const port = Number(process.env.MASHOV_BRIDGE_PORT || 8790);
  const server = createApp(state, { mock }).listen(port, '127.0.0.1', () => {
    const url = `http://localhost:${port}/aluma-mashov/`;
    console.log(`\nאלומה עם משוב ${mock ? '(נתונים מומצאים)' : ''} פועלת:\n  ${url}\n\nלסגירה: Ctrl+C (או סגירת החלון הזה)\n`);
    if (process.argv.includes('--open')) openBrowser(url);
  });
  server.on('error', e => { console.error(e.code === 'EADDRINUSE' ? `✗ הפורט ${port} תפוס – אולי אלומה-משוב כבר פתוחה בחלון אחר` : `✗ ${e.message}`); process.exit(1); });
}
