// login-hook.js in a (fake) Mashov page: the session is found from the page's own calls – XHR login answer,
// a fetch with the CSRF header, or an API address – and reported once. Usage: node integrations/mashov/test/login-hook.test.cjs
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const HOOK = fs.readFileSync(path.join(__dirname, '..', 'src', 'login-hook.js'), 'utf8');
const ID = '11111111-2222-3333-4444-555555555555';
(async () => {
  const b = await chromium.launch(); let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
  const run = async (script, label, none) => {
    const p = await b.newPage();
    await p.route('https://web.mashov.info/**', r => {
      const u = r.request().url();
      if (u.endsWith('/students/login')) return r.fulfill({ contentType: 'text/html', body: `<!doctype html><body><script>${script}</script>` });
      if (u.includes('/api/login')) return r.fulfill({ contentType: 'application/json', headers: { 'x-csrf-token': 'CSRF-1' }, body: JSON.stringify({ credential: { userId: ID } }) });
      return r.fulfill({ contentType: 'application/json', body: '[]' });
    });
    await p.addInitScript(HOOK);
    await p.addInitScript(() => { window.__got = []; window.addEventListener('message', e => { if (e.data && e.data.__alumaLogin) window.__got.push(e.data); }); });
    await p.goto('https://web.mashov.info/students/login'); await p.waitForTimeout(2600);   // the hook waits up to 2 seconds for the login answer
    const got = await p.evaluate(() => window.__got); await p.close();
    ok(got.length === 1 && got[0].id === ID && got[0].csrf === 'CSRF-1' && (!none || !got[0].login), `${label} → reported once (${JSON.stringify(got)})`);
  };
  await run(`var x=new XMLHttpRequest();x.open('POST','/api/login');x.send('{}');`, 'XHR login answer (header + body)');
  await run(`fetch('/api/login',{method:'POST'});`, 'fetch login answer');
  await run(`fetch('/api/students/${ID}/grades',{headers:{'X-Csrf-Token':'CSRF-1'}}); fetch('/api/students/${ID}/behave',{headers:{'X-Csrf-Token':'CSRF-1'}});`, 'API calls with the CSRF header');
  await run(`var x=new XMLHttpRequest();x.open('GET','/api/students/${ID}');x.setRequestHeader('X-Csrf-Token','CSRF-1');x.send();`, 'XHR without a trailing slash');
  // 31.12: who logged in (before: "תלמיד/ה במשוב" after an SMS / Ministry login)
  const LOGIN = { credential: { userId: '99999999-2222-3333-4444-555555555555', idNumber: '000000018', semel: 123456 }, accessToken: { token: 'SECRET', phone: '0500000000', children: [{ childGuid: ID, childName: 'דנה בדיקה', classCode: 'ט', classNum: 2, idNumber: '000000026' }] } };
  const who = async (label, script, path) => {
    const p = await b.newPage();
    await p.route('https://web.mashov.info/**', r => { const u = r.request().url();
      if (u.endsWith('/students/login')) return r.fulfill({ contentType: 'text/html; charset=utf-8', body: `<!doctype html><body><script>${script}</script>` });
      return r.fulfill({ contentType: 'application/json', headers: { 'x-csrf-token': 'CSRF-1' }, body: path && u.includes(path) ? JSON.stringify(LOGIN) : '[]' }); });
    await p.addInitScript(HOOK); await p.addInitScript(() => { window.__got = []; window.addEventListener('message', e => { if (e.data && e.data.__alumaLogin) window.__got.push(e.data); }); });
    await p.goto('https://web.mashov.info/students/login'); await p.waitForFunction(() => window.__got.length, null, { timeout: 4000 }).catch(() => {});
    const g = (await p.evaluate(() => window.__got))[0], t = JSON.stringify(g && g.login); await p.close();
    ok(g && g.id === ID && g.login.accessToken.children[0].childName === 'דנה בדיקה' && !/SECRET|0500000000|0000000/.test(t), `${label}: the child's id, name and class; no token, phone or ID number in it`);
  };
  await who('password / SMS login', `fetch('/api/login',{method:'POST'});`, '/api/login');
  await who('a login that returns through another address', `var x=new XMLHttpRequest();x.open('GET','/api/openid/done');x.send();`, '/api/openid/done');
  await who('a request seen before the login answer', `fetch('/api/students/${ID}/grades',{headers:{'X-Csrf-Token':'CSRF-1'}});setTimeout(function(){fetch('/api/login')},500);`, '/api/login');
  await who('already logged in (the page kept its login)', `sessionStorage.setItem('auth', ${JSON.stringify(JSON.stringify(LOGIN))});fetch('/api/students/${ID}/grades',{headers:{'X-Csrf-Token':'CSRF-1'}});`, '');
  await run(`sessionStorage.setItem('auth', ${JSON.stringify(JSON.stringify(LOGIN).replace(ID, '33333333-2222-3333-4444-555555555555'))});fetch('/api/students/${ID}/grades',{headers:{'X-Csrf-Token':'CSRF-1'}});`, 'another student\'s kept login is not taken', true);
  const p = await b.newPage(); await p.route('https://web.mashov.info/**', r => r.fulfill({ contentType: 'text/html', body: '<script>fetch("/api/schools")</script>' }));
  await p.addInitScript(HOOK); await p.addInitScript(() => { window.__got = []; window.addEventListener('message', e => { if (e.data && e.data.__alumaLogin) window.__got.push(e.data); }); });
  await p.goto('https://web.mashov.info/students/login'); await p.waitForTimeout(500);
  ok((await p.evaluate(() => window.__got.length)) === 0, 'before login nothing is reported');
  // 31.12: a parent (the children, the parent's own id) and the staff page
  const ME = '99999999-2222-3333-4444-555555555555';
  const at = async (page, answer, script) => {
    const q = await b.newPage();
    await q.route('https://web.mashov.info/**', r => r.request().url().endsWith('/login') && !r.request().url().includes('/api/') ? r.fulfill({ contentType: 'text/html', body: `<!doctype html><body><script>${script}</script>` })
      : r.fulfill({ contentType: 'application/json', headers: { 'x-csrf-token': 'CSRF-1' }, body: JSON.stringify(r.request().url().includes('/api/login') ? answer : []) }));
    await q.addInitScript(HOOK); await q.addInitScript(() => { window.__got = []; window.addEventListener('message', e => { if (e.data && e.data.__alumaLogin) window.__got.push(e.data); }); });
    await q.goto(`https://web.mashov.info/${page}/login`); await q.waitForTimeout(700); const g = await q.evaluate(() => window.__got); await q.close(); return g;
  };
  const GO = `fetch('/api/login',{method:'POST'});`;
  let g = await at('students', { credential: { userId: ME }, accessToken: { displayName: 'הורה', children: [{ childGuid: ID, privateName: 'א', familyName: 'ב', classCode: 'ט', classNum: 2, secret: 'x' }] } }, GO);
  ok(g.length === 1 && g[0].id === ID && g[0].login.credential.userId === ME && g[0].login.accessToken.children.length === 1 && !('secret' in g[0].login.accessToken.children[0]), 'a parent: the child + the parent\'s own id, only the needed fields');
  g = await at('teachers', { credential: { userId: ME }, accessToken: { displayName: 'מורה' } }, `fetch('/api/students/${ID}/behave',{headers:{'X-Csrf-Token':'CSRF-1'}});setTimeout(function(){${GO}},150)`);
  ok(g.length === 1 && g[0].id === ME && g[0].login.credential.userId === ME, 'the staff page: the teacher, never a student they looked at');
  await b.close(); console.log(fails ? `${fails} FAILED` : 'ALL PASSED'); process.exit(fails ? 1 : 0);
})();
