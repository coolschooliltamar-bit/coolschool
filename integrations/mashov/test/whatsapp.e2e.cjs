// The Windows app has NO connection to WhatsApp (31.12, the user's choice). Even if a bridge from an older version is there,
// Aluma never calls it, and the settings say why. Usage: MASHOV_MOCK=1 node src/server.js & node test/whatsapp.e2e.cjs <shots>
const { chromium } = require('playwright'), fs = require('fs'), path = require('path');
(async () => {
  let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
  const win = f => fs.readFileSync(path.join(__dirname, '../apps/windows', f), 'utf8');
  ok(!/baileys|wa:/.test(win('main.cjs') + win('app.package.json')) && !/alumaWhatsApp|wa:/.test(win('preload.cjs')), 'the Windows app has no WhatsApp code or library');
  ok(/wa-session\.bin/.test(win('main.cjs')) && /wa-updates\.bin/.test(win('main.cjs')), 'and deletes what an older version kept');
  const b = await chromium.launch(), c = await b.newContext({ viewport: { width: 1200, height: 900 } });
  await c.addInitScript(() => {
    window.__wa = []; const f = n => async () => { window.__wa.push(n); return n === 'groups' || n === 'list' ? [] : { state: 'connected' }; };
    window.alumaWhatsApp = Object.fromEntries(['groups', 'setGroups', 'start', 'status', 'list', 'logout', 'invite'].map(n => [n, f(n)]));
  });
  const p = await c.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.route('**/gemini/roles/me', r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ role: 'user', whatsapp: { readOnly: true, groups: [] } }) }));
  await p.goto('http://127.0.0.1:8790/aluma-mashov/'); await p.waitForSelector('#mlogin');
  await p.fill('#mschool', '123456'); await p.fill('[name=username]', '000000018'); await p.fill('#mpass', 'x'); await p.locator('[name=ai]').uncheck(); await p.click('#mgo');
  await p.waitForSelector('#q', { timeout: 15000 }); await p.waitForTimeout(1000);
  await p.fill('#q', 'יש לך גישה לוואטסאפ?'); await p.press('#q', 'Enter'); await p.waitForTimeout(2500);
  ok(/בטלפון אנדרואיד/.test(await p.locator('.msg.ai').last().innerText()), 'the chat says: only in the Android app');
  await p.click('#mebtn'); await p.click('[data-acct="settings"]'); await p.click('[data-spage="wa"]'); await p.waitForSelector('#waofpc', { timeout: 5000 });
  const t = await p.locator('#waofpc').innerText();
  ok(/לא רשמי/.test(t) && /מכשירים מקושרים/.test(t), 'the settings say why, and how to remove an old connection');
  ok(!(await p.locator('#waphone').count()), 'nothing to connect with');
  if (process.argv[2]) await p.screenshot({ path: process.argv[2] + '/wa-off-pc.png' });
  ok(!(await p.evaluate(() => window.__wa)).length, 'the old bridge was never called');
  ok(!errs.length, 'no page errors ' + errs.join(' | '));
  await b.close(); console.log(fails ? `${fails} FAILED` : 'ALL PASSED'); process.exit(fails ? 1 : 0);
})();
