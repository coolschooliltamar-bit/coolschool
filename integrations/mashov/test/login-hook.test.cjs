// login-hook.js in a (fake) Mashov page: the session is found from the page's own calls – XHR login answer,
// a fetch with the CSRF header, or an API address – and reported once. Usage: node integrations/mashov/test/login-hook.test.cjs
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const HOOK = fs.readFileSync(path.join(__dirname, '..', 'src', 'login-hook.js'), 'utf8');
const ID = '11111111-2222-3333-4444-555555555555';
(async () => {
  const b = await chromium.launch(); let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
  const run = async (script, label) => {
    const p = await b.newPage();
    await p.route('https://web.mashov.info/**', r => {
      const u = r.request().url();
      if (u.endsWith('/students/login')) return r.fulfill({ contentType: 'text/html', body: `<!doctype html><body><script>${script}</script>` });
      if (u.includes('/api/login')) return r.fulfill({ contentType: 'application/json', headers: { 'x-csrf-token': 'CSRF-1' }, body: JSON.stringify({ credential: { userId: ID } }) });
      return r.fulfill({ contentType: 'application/json', body: '[]' });
    });
    await p.addInitScript(HOOK);
    await p.addInitScript(() => { window.__got = []; window.addEventListener('message', e => { if (e.data && e.data.__alumaLogin) window.__got.push(e.data); }); });
    await p.goto('https://web.mashov.info/students/login'); await p.waitForTimeout(700);
    const got = await p.evaluate(() => window.__got); await p.close();
    ok(got.length === 1 && got[0].id === ID && got[0].csrf === 'CSRF-1', `${label} → reported once (${JSON.stringify(got)})`);
  };
  await run(`var x=new XMLHttpRequest();x.open('POST','/api/login');x.send('{}');`, 'XHR login answer (header + body)');
  await run(`fetch('/api/login',{method:'POST'});`, 'fetch login answer');
  await run(`fetch('/api/students/${ID}/grades',{headers:{'X-Csrf-Token':'CSRF-1'}}); fetch('/api/students/${ID}/behave',{headers:{'X-Csrf-Token':'CSRF-1'}});`, 'API calls with the CSRF header');
  await run(`var x=new XMLHttpRequest();x.open('GET','/api/students/${ID}');x.setRequestHeader('X-Csrf-Token','CSRF-1');x.send();`, 'XHR without a trailing slash');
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
  const LOGIN = `fetch('/api/login',{method:'POST'});`;
  let g = await at('students', { credential: { userId: ME }, accessToken: { displayName: 'הורה', children: [{ childGuid: ID, privateName: 'א', familyName: 'ב', classCode: 'ט', classNum: 2, secret: 'x' }] } }, LOGIN);
  ok(g.length === 1 && g[0].id === ID && g[0].more.ownId === ME && g[0].more.kids.length === 1 && !('secret' in g[0].more.kids[0]), 'a parent: the child + the parent\'s own id, only the needed fields');
  g = await at('teachers', { credential: { userId: ME }, accessToken: { displayName: 'מורה' } }, `fetch('/api/students/${ID}/behave',{headers:{'X-Csrf-Token':'CSRF-1'}});setTimeout(function(){${LOGIN}},150)`);
  ok(g.length === 1 && g[0].id === ME && g[0].more.role === 'teacher', 'the staff page: the teacher, never a student they looked at');
  await b.close(); console.log(fails ? `${fails} FAILED` : 'ALL PASSED'); process.exit(fails ? 1 : 0);
})();
