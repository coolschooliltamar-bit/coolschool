// The admin page's "הפיילוט – סיכום יומי": the REAL worker.js (in memory) and the REAL apps-script.gs's answer shape, a pretend sheet.
// Usage: node aluma/tests/e2e-pilot-summary.cjs <screenshot dir>   (needs python3 -m http.server 8765 --bind 127.0.0.1)
const { chromium, devices } = require('playwright'); const { readFileSync } = require('fs'); const path = require('path'), vm = require('vm'); const OUT = process.argv[2] || '/tmp';
(async () => {
  const { DatabaseSync } = await import('node:sqlite'); const sql = new DatabaseSync(':memory:'); sql.exec(readFileSync(path.join(__dirname, '../server/schema.sql'), 'utf8'));
  const stmt = q => { const st = sql.prepare(q); let a = []; const o = { bind(...x) { a = x; return o; }, async first() { return st.get(...a) ?? null; }, async all() { return { results: st.all(...a) }; }, async run() { const r = /^\s*SELECT/i.test(q) ? st.all(...a) : st.run(...a); return { meta: { changes: r.changes ?? 0 } }; } }; return o; };
  const env = { DB: { prepare: stmt, async batch(l) { for (const s of l) await s.run(); } }, GEMINI_API_KEY: 'k', ADMIN_PASSWORD: 'pw-12345678' };
  // the sheet's script over invented rows
  const KEY = 'ab'.repeat(32); let rows = [], old = false, asked = 0, url = '';
  const G = vm.createContext({ PropertiesService: { getScriptProperties: () => ({ getProperty: () => KEY }) }, ContentService: { MimeType: {}, createTextOutput: t => ({ setMimeType: () => t }) },
    SpreadsheetApp: { getActiveSpreadsheet: () => ({ getSheetByName: n => n === 'סיכום' ? { getRange: () => ({ getValues: () => [[0.1], [0.4]] }) } : { getLastRow: () => rows.length + 1, getRange: () => ({ getValues: () => rows }) } }) } });
  vm.runInContext(readFileSync(path.join(__dirname, '../../integrations/bugs/apps-script.gs'), 'utf8'), G);
  const line = (id, day, v, q) => ['k', day, id, v, 'v', 'p', 2, q, 1, 1, 0, 0, q - 2, 0, 2, 1, 0, 1, 1, 0, 1, 0, 0, 0, 3, 12000, 900, 'ציונים: 2, מערכת: 1', 'm', ''];
  const real = globalThis.fetch; globalThis.fetch = async (u, o) => { if (!/script\.google\.com/.test(String(u))) return real(u, o); asked++; url = String(u); return new Response(old ? '{"ok":false}' : G.doPost({ postData: { contents: o.body } })); };
  const worker = (await import(path.join(__dirname, '../server/worker.js'))).default, O = 'https://coolschooliltamar-bit.github.io';
  const W = async (p, body, h = {}) => { const r = await worker.fetch(new Request('https://w' + p, { method: 'POST', headers: { Origin: O, 'Content-Type': 'application/json', ...h }, body: JSON.stringify(body || {}) }), env); return { status: r.status, d: await r.json() }; };
  let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
  ok((await W('/admin/pilot/summary')).status === 401 && (await W('/admin/pilot/key', { key: KEY })).status === 401 && !asked, 'without the admin login: nothing');
  const boss = { 'X-Aluma-Admin': (await W('/admin/login', { secret: 'pw-12345678' })).d.token }, code = (await W('/admin/set', { kind: 'd', id: 'u-avi', role: 'dev' }, boss)).d.code, dev = { 'X-Aluma-Admin': (await W('/admin/login', { secret: code })).d.token };
  ok((await W('/admin/pilot/key', { key: KEY }, dev)).status === 403, 'a developer cannot connect the sheet');
  old = true; ok(/ישן/.test((await W('/admin/pilot/key', { key: KEY }, boss)).d.error.message), 'the old script in the sheet: said plainly'); old = false;
  const b = await chromium.launch(), p = await (await b.newContext({ ...devices['Pixel 7'] })).newPage(), errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('dialog', d => d.accept());
  await p.route('https://aluma.aluma-school.workers.dev/**', async r => { const q = r.request(), res = await worker.fetch(new Request(q.url(), { method: q.method(), headers: { ...q.headers(), origin: O }, body: q.method() === 'GET' ? undefined : q.postData() || '' }), env); r.fulfill({ status: res.status, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: await res.text() }); });
  await p.goto('http://localhost:8765/aluma-demo/?demo=parent&dev=1'); await p.waitForSelector('#q');
  const open = async () => { await p.evaluate(() => { const s = JSON.parse(localStorage.getItem('aluma-demo-session') || '{}'); s.view = 'settings'; localStorage.setItem('aluma-demo-session', JSON.stringify(s)); });
    await p.reload(); await p.click('[data-spage="ai"]').catch(() => {}); await p.fill('#gkey', 'pw-12345678'); await p.click('#aiform button.primary'); };
  await open(); await p.waitForSelector('#plform'); ok(/קוד לדף הניהול/.test(await p.innerText('#pilotsum')), 'not connected: says where the code is');
  await p.fill('#plkey', 'cd'.repeat(32)); await p.click('#plform button'); await p.waitForSelector('#plmsg .err'); ok(/לא מתאים/.test(await p.innerText('#plmsg')) && !sql.prepare("SELECT 1 FROM trainer_settings WHERE k='pilot_key'").get(), 'a wrong code is not kept');
  await p.fill('#plkey', KEY); await p.click('#plform button'); await p.waitForFunction(() => /עוד לא הגיעו/.test(document.querySelector('#pilotsum').innerText)); ok(true, 'connected, no numbers yet');
  rows = [line('daaaaaaaaaa', '2026-12-30', 'A', 5), line('dbbbbbbbbbb', '2026-12-30', 'B', 9), line('daaaaaaaaaa', '2026-12-31', 'A', 4)];
  const now = Date.now; Date.now = () => now() + 61e3; await p.click('#plagain'); await p.waitForSelector('.pl-t');
  const val = t => p.evaluate(x => [...document.querySelectorAll('.pl-t tr')].find(r => r.cells[0].innerText === x)?.innerText.split('\t').slice(1).join('|'), t);
  ok(/31\.12/.test(await p.locator('#plday option:checked').innerText()) && await val('שאלות') === '4|0|4' && await val('מתוכם: השתמשו גם ביום קודם') === '1|0|1', 'opens on the last day: ' + await val('שאלות'));
  await p.locator('#pilotpanel').screenshot({ path: OUT + '/pilot-summary.png' });
  await p.click('#plprev'); ok(await val('שאלות') === '5|9|14' && await p.isDisabled('#plprev'), 'the day before'); await p.selectOption('#plday', 'all'); ok(await val('שאלות') === '9|9|18' && await val('חזרו ביום נוסף') === '100%|0%|50%', 'the whole pilot');
  ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'fits a phone');
  const s = await W('/admin/pilot/summary', {}, dev); ok(s.d.days.length === 2 && !JSON.stringify(s.d).includes(KEY) && !/daaaa/.test(JSON.stringify(s.d)), 'a developer sees it; the code and the devices are never sent'); ok(url.endsWith('/exec') && !url.includes(KEY), 'the code is not in the address');
  const cfg = readFileSync(path.join(__dirname, '../js/config.js'), 'utf8').match(/BUG_REPORT_URL = '([^']+)'/)[1]; ok(cfg === url, 'the same sheet as the app\'s');
  ok(!errs.length, 'no page errors ' + errs.join(' | ')); await b.close(); console.log(fails ? `${fails} FAILED` : 'ALL PASSED'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('FAIL ' + e.message); process.exit(1); });
