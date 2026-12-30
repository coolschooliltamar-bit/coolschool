// Local server: the bridge API for an AI agent and a test page, for a Shahaf account.
// Listens on 127.0.0.1 only – never on the network.
//   http://localhost:8791/bridge/   the test page: log in, choose the class, see the JSON an agent gets
//   npm start  |  npm run mock (invented data, any login works)  |  node src/server.js --open (opens the browser)
import express from 'express';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { AuthManager, configFromEnv } from './auth.js';
import { ShahafError } from './client.js';
import { anthropicTools, openaiTools, geminiTools, runTool } from './tools.js';
import { toLive } from './live.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const LOCAL_HOSTS = ['localhost', '127.0.0.1', '[::1]'];

// state: { auth } – one Shahaf account per server (this computer's user)
export function createApp(state, { mock = false } = {}) {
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
  app.use(express.json({ limit: '10kb' }));

  // ---------- pages ----------
  app.get('/', (req, res) => res.redirect('/bridge/'));
  app.use('/bridge', express.static(join(HERE, '..', 'public')));

  const need = () => { if (!state.auth) throw new ShahafError('לא מחוברים לשחף', { status: 401 }); return state.auth; };
  const wrap = fn => async (req, res) => {
    try { res.json(await fn(req)); }
    catch (e) {
      const status = e instanceof ShahafError ? (e.isAuth ? 401 : [400, 404, 409].includes(e.status) ? e.status : 502) : e.status && e.status < 500 ? e.status : 500;
      res.status(status).json({ error: e.message });   // message only: never the request, never a secret
    }
  };

  // ---------- login from the page ----------
  app.get('/api/shahaf/status', (req, res) => {
    const a = state.auth;
    res.json({ loggedIn: !!a && a.loggedIn, mock, school: a && a.client.session ? a.client.session.schoolName : null, class: a ? a.cls : null });
  });
  app.post('/api/shahaf/login', wrap(async req => {
    const b = req.body || {};
    const cfg = mock ? { mock: true, cls: b.cls ? String(b.cls) : undefined } : configFromEnv({ SHAHAF_SCHOOL_ID: String(b.schoolId || '').trim(),
      SHAHAF_USERNAME: String(b.username || '').trim(), SHAHAF_PASSWORD: String(b.password || ''), SHAHAF_CAMPUS: b.campus ? String(b.campus) : '', SHAHAF_CLASS: b.cls ? String(b.cls) : '' });
    const auth = new AuthManager(cfg);
    await auth.ensure();                 // a wrong password throws here, and the old session stays as it was
    state.auth = auth;
    const s = auth.client.session;
    return { ok: true, school: s.schoolName, campus: s.campus, campuses: s.campuses, class: auth.cls, classes: auth.cls ? undefined : await auth.run(c => c.classes()) };
  }));
  app.get('/api/shahaf/classes', wrap(async () => ({ classes: await need().run(c => c.classes()) })));
  app.post('/api/shahaf/class', wrap(async req => ({ ok: true, class: await need().chooseClass((req.body || {}).cls) })));
  app.post('/api/shahaf/logout', (req, res) => { if (state.auth) state.auth.client.logout(); state.auth = null; res.json({ ok: true }); });
  app.get('/api/shahaf/live', wrap(() => toLive(need())));

  // ---------- the bridge for an AI agent ----------
  const int = (v, d) => (v == null || v === '' ? d : Number(v));
  app.get('/api/status', (req, res) => res.json(state.auth ? state.auth.status() : { mode: mock ? 'mock' : 'live', loggedIn: false }));
  app.get('/api/schedule', wrap(req => runTool(need(), 'get_daily_schedule', req.query.date ? { date: req.query.date } : {})));
  app.get('/api/changes', wrap(req => runTool(need(), 'get_schedule_changes', { days: int(req.query.days, 7) })));
  app.get('/api/exams', wrap(req => runTool(need(), 'get_upcoming_exams', { days: int(req.query.days, 30) })));
  app.get('/api/events', wrap(req => runTool(need(), 'get_school_events', { days: int(req.query.days, 14) })));
  app.get('/api/tools', (req, res) => res.json({ anthropic: anthropicTools, openai: openaiTools, gemini: geminiTools }[req.query.format || 'anthropic'] || anthropicTools));
  app.post('/api/tools/:name', wrap(req => runTool(need(), req.params.name, (req.body && req.body.input) || {})));
  app.post('/api/login', wrap(async () => { const a = need(); a.client.logout(); await a.ensure(); return a.status(); }));
  return app;
}

function openBrowser(url) {
  const [cmd, args] = process.platform === 'win32' ? ['cmd', ['/c', 'start', '', url]] : process.platform === 'darwin' ? ['open', [url]] : ['xdg-open', [url]];
  try { const c = spawn(cmd, args, { stdio: 'ignore', detached: true }); c.on('error', () => {}); c.unref(); } catch { /* the address is printed anyway */ }
}

// started directly: node src/server.js [--open]
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try { process.loadEnvFile(join(HERE, '..', '.env')); } catch { /* no .env: log in from the page */ }
  const mock = process.env.SHAHAF_MOCK === '1' || process.env.SHAHAF_MOCK === 'true';
  const state = { auth: null };
  // credentials in .env (optional): logged in from the start
  if (mock) state.auth = new AuthManager({ mock: true, cls: process.env.SHAHAF_CLASS || "ט'2" });
  else if (process.env.SHAHAF_USERNAME && process.env.SHAHAF_PASSWORD) {
    try { state.auth = new AuthManager(configFromEnv()); } catch (e) { console.error('✗ .env:', e.message); }
  }
  const port = Number(process.env.SHAHAF_BRIDGE_PORT || 8791);
  const server = createApp(state, { mock }).listen(port, '127.0.0.1', () => {
    const url = `http://localhost:${port}/bridge/`;
    console.log(`\nהגשר לשחף ${mock ? '(נתונים מומצאים) ' : ''}פועל:\n  ${url}\n\nלסגירה: Ctrl+C (או סגירת החלון הזה)\n`);
    if (process.argv.includes('--open')) openBrowser(url);
  });
  server.on('error', e => { console.error(e.code === 'EADDRINUSE' ? `✗ הפורט ${port} תפוס – אולי הגשר לשחף כבר פתוח בחלון אחר` : `✗ ${e.message}`); process.exit(1); });
}
