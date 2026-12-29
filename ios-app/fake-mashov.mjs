// Tests only: a small fake Mashov (invented data) that is strict about what the real one checks – the login body,
// the session cookie and the CSRF header – and collects what selftest.js reports.
// Usage: node fake-mashov.mjs <pilot folder> <report file>
import { createServer } from 'node:http';
import { appendFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
const { rawFixtures } = await import(pathToFileURL(resolve(process.argv[2], 'integrations/mashov/src/mock.js')));
const F = rawFixtures(), REPORT = process.argv[3];
const read = req => new Promise(r => { let s = ''; req.on('data', d => s += d); req.on('end', () => r(s)); });
createServer(async (req, res) => {
  const body = await read(req), path = req.url.replace(/\?.*/, ''), cookie = req.headers.cookie || '';
  const cors = req.headers['access-control-request-method'];
  const send = (code, data, headers = {}) => { console.log(req.method, path, code, `cookie:${/MashovSessionID=/.test(cookie)}`); res.writeHead(code, { 'Content-Type': 'application/json', ...headers }); res.end(JSON.stringify(data)); };
  if (cors) return send(405, {});                              // like Mashov: no CORS at all, so a plain web request fails
  if (path === '/report') { appendFileSync(REPORT, body + '\n'); return send(200, {}); }
  if (path === '/api/schools') return send(200, [{ semel: 111111, name: 'בית ספר לבדיקה', years: [2026, 2027] }]);
  if (path === '/api/login') {
    let b = {}; try { b = JSON.parse(body); } catch { /* bad body */ }
    if (b.semel !== 111111 || b.username !== '000000018' || b.password !== 'test-pass') return send(401, {});
    return send(200, { credential: { userId: 'u-1', semel: 111111 }, accessToken: { displayName: 'תלמיד בדיקה', children: [{ childGuid: 'u-1', privateName: 'תלמיד', familyName: 'בדיקה', classCode: 'ט', classNum: 2 }] } },
      { 'Set-Cookie': ['MashovSessionID=sess-1; Path=/; HttpOnly', 'Csrf-Token=csrf-1; Path=/'], 'X-Csrf-Token': 'csrf-1' });
  }
  if (!/MashovSessionID=sess-1/.test(cookie) || req.headers['x-csrf-token'] !== 'csrf-1') return send(401, {});
  const key = path.split('/').pop();
  if (key === 'coolSite') return send(200, '');
  if (key in F) return send(200, F[key]);
  return send(404, {});
}).listen(9999, () => console.log('fake Mashov on 9999'));
