// Local bridge server + the aluma-mashov test page. Listens on 127.0.0.1 only – never on the network.
//   npm start            → http://localhost:8790  (with your credentials from .env)
//   npm run mock         → the same with invented data, no credentials
import express from 'express';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { AuthManager, configFromEnv } from './auth.js';
import { MashovError } from './client.js';
import { getRecentGrades, getHomework, getRecentMessages, getDailySchedule } from './mashov.js';
import { anthropicTools, openaiTools, geminiTools, runTool } from './tools.js';

const HERE = dirname(fileURLToPath(import.meta.url));

export function createApp(auth, { port = 8790 } = {}) {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '10kb' }));
  // only this computer: refuse other Host names (protects against DNS-rebinding from a web page)
  app.use((req, res, next) => {
    const host = String(req.headers.host || '').replace(/:\d+$/, '');
    if (!['localhost', '127.0.0.1', '[::1]'].includes(host)) return res.status(403).json({ error: 'מותר רק מהמחשב הזה' });
    res.set('Cache-Control', 'no-store');
    next();
  });
  app.use(express.static(join(HERE, '..', 'public')));

  const int = (v, d) => (v == null || v === '' ? d : Number(v));
  const wrap = fn => async (req, res) => {
    try { res.json(await fn(req)); }
    catch (e) {
      const status = e.status && e.status < 500 && !(e instanceof MashovError) ? e.status : e instanceof MashovError && e.isAuth ? 401 : 502;
      res.status(status).json({ error: e.message });   // message only: never the request, never a secret
    }
  };

  app.get('/api/status', (req, res) => res.json(auth.status()));
  app.get('/api/grades', wrap(req => runTool(auth, 'get_recent_grades', { days: int(req.query.days, 14) })));
  app.get('/api/homework', wrap(req => runTool(auth, 'get_homework', { days: int(req.query.days, 7) })));
  app.get('/api/messages', wrap(req => runTool(auth, 'get_recent_messages', { limit: int(req.query.limit, 10) })));
  app.get('/api/schedule', wrap(req => runTool(auth, 'get_daily_schedule', req.query.date ? { date: req.query.date } : {})));
  app.get('/api/tools', (req, res) => res.json({ anthropic: anthropicTools, openai: openaiTools, gemini: geminiTools }[req.query.format || 'anthropic'] || anthropicTools));
  // the agent's entry point: { "input": { ... } } → the tool's JSON
  app.post('/api/tools/:name', wrap(req => runTool(auth, req.params.name, (req.body && req.body.input) || {})));
  app.post('/api/login', wrap(async () => { auth.client.logout(); await auth.ensure(); return auth.status(); }));
  return app;
}

// started directly: node src/server.js
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try { process.loadEnvFile(join(HERE, '..', '.env')); } catch { /* no .env: mock mode or real env vars */ }
  let cfg;
  try { cfg = configFromEnv(); } catch (e) { console.error('✗', e.message); process.exit(1); }
  const port = Number(process.env.MASHOV_BRIDGE_PORT || 8790);
  const auth = new AuthManager(cfg);
  createApp(auth, { port }).listen(port, '127.0.0.1', () => {
    console.log(`aluma-mashov ${cfg.mock ? '(נתונים מומצאים)' : '(חשבון אמיתי)'} → http://localhost:${port}`);
  });
}

export { getRecentGrades, getHomework, getRecentMessages, getDailySchedule };
