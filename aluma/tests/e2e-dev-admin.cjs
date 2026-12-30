// A developer account has the admin page (30.12, the user's choice): their own code opens it; roles are read-only and
// publishing versions is not offered. The server is the REAL worker.js on an in-memory database.
// Usage: node aluma/tests/e2e-dev-admin.cjs <screenshot dir>   (needs python3 -m http.server 8765 --bind 127.0.0.1)
const { chromium, devices } = require('playwright'), { readFileSync } = require('fs'), path = require('path');
const OUT = process.argv[2] || '/tmp';
(async () => {
  const { DatabaseSync } = await import('node:sqlite');
  const sql = new DatabaseSync(':memory:'); sql.exec(readFileSync(path.join(__dirname, '../server/schema.sql'), 'utf8'));
  const stmt = q => { const st = sql.prepare(q); let a = []; const o = { bind(...x) { a = x; return o; }, async first() { return st.get(...a) ?? null; }, async all() { return { results: st.all(...a) }; },
    async run() { const r = /^\s*SELECT/i.test(q) ? st.all(...a) : st.run(...a); return { meta: { changes: r.changes ?? 0 } }; } }; return o; };
  const env = { DB: { prepare: stmt, async batch(l) { for (const s of l) await s.run(); } }, FILES: {}, GEMINI_API_KEY: 'k', ADMIN_PASSWORD: 'pw-12345678' };
  const worker = (await import(path.join(__dirname, '../server/worker.js'))).default, O = 'https://coolschooliltamar-bit.github.io';
  const W = async (p, body, h = {}) => (await worker.fetch(new Request('https://w' + p, { method: 'POST', headers: { Origin: O, 'Content-Type': 'application/json', ...h }, body: JSON.stringify(body || {}) }), env)).json();
  const adm = { 'X-Aluma-Admin': (await W('/admin/login', { secret: 'pw-12345678' })).token };
  const code = (await W('/admin/set', { kind: 'd', id: 'u-noa', role: 'dev' }, adm)).code; await W('/admin/set', { kind: 'd', id: 'u-avi', role: 'admin' }, adm);
  const b = await chromium.launch(); let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; }; const errs = [];
  const open = async who => { const p = await (await b.newContext({ ...devices['Pixel 7'] })).newPage(); p.on('pageerror', e => errs.push(e.message)); p.on('dialog', d => d.accept());
    await p.route('https://aluma.aluma-school.workers.dev/**', async r => { const q = r.request(), res = await worker.fetch(new Request(q.url(), { method: q.method(), headers: { ...q.headers(), origin: O }, body: q.method() === 'GET' ? undefined : q.postData() || '' }), env);
      r.fulfill({ status: res.status, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: await res.text() }); });
    await p.goto(`http://localhost:8765/aluma-demo/?demo=${who}`); await p.waitForSelector('#q'); await p.waitForTimeout(1200); return p; };
  const has = p => p.evaluate(() => !!document.querySelector('[data-acct="admin"]'));
  const p = await open('student'); ok(await has(p), 'a developer sees "דף ניהול" in the menu');
  await p.evaluate(() => document.querySelector('[data-acct="admin"]').click()); await p.waitForSelector('#apw');
  await p.fill('#apw', 'WRONG-CODE-1234'); await p.click('#ago'); await p.waitForSelector('#amsg .err'); ok(true, 'a wrong code: stays out');
  await p.fill('#apw', code); await p.click('#ago'); await p.waitForSelector('#rolelist table');
  ok(/נכנסת כמפתח/.test(await p.innerText('#adminpanel')) && !(await p.locator('#roleform').isVisible()), 'their code opens the page; no form for changing roles');
  ok(await p.locator('[data-rrole]:not([disabled])').count() === 0 && await p.locator('[data-rcode]').count() === 0, 'the roles are shown read-only');
  await p.waitForFunction(() => ['#ttadmin', '#trremote', '#trauto', '#trbody', '#walist', '#wtmsgs'].every(s => { const t = document.querySelector(s)?.innerText || ''; return t && !/טוענת/.test(t); }), null, { timeout: 8000 }).catch(() => {});
  ok(await p.locator('#view .err').count() === 0 && !/טוענת/.test(await p.innerText('#view')), 'teachers, trainer and WhatsApp parts load with no error');
  await p.screenshot({ path: OUT + '/dev-admin.png' });
  await p.evaluate(() => document.querySelector('[data-acct="settings"]').click()); await p.click('[data-spage="updates"]'); await p.waitForTimeout(500);
  ok(await p.locator('#verform').count() === 0 && await p.locator('#view [data-go="admin"]').count() === 0, 'publishing a version is not offered to a developer');
  const a = await open('parent'); await a.evaluate(() => document.querySelector('[data-acct="admin"]').click()); await a.fill('#apw', 'pw-12345678'); await a.click('#ago'); await a.waitForSelector('[data-rcode]');
  await a.locator('tr', { hasText: 'נועה' }).locator('[data-rcode]').click(); await a.waitForSelector('.admin-code'); const c2 = (await a.innerText('.admin-code code')).trim();
  ok(await a.locator('#roleform').isVisible() && (await W('/admin/login', { secret: c2 })).role === 'dev', 'an admin gives a developer a new code – they stay a developer');
  ok((await W('/admin/login', { secret: code })).admin === false, 'the code before it stops working');
  const t = await open('teacher'); ok(!(await has(t)), 'a regular account has no "דף ניהול"');
  ok(!errs.length, 'no page errors ' + errs.join(' | ')); await b.close(); console.log(fails ? `${fails} FAILED` : 'ALL PASSED'); process.exit(fails ? 1 : 0);
})();
