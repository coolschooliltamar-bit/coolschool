// After the Mashov login Aluma asks once: connect Shahaf with the same details? – then the timetable comes from Shahaf.
// Usage: MASHOV_MOCK=1 node src/server.js &  node test/shahaf-offer.e2e.cjs
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch(); let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
  const c = await b.newContext({ viewport: { width: 1200, height: 900 }, deviceScaleFactor: 2 });
  const p = await c.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.route('**/gemini/**', r => r.abort());
  await p.goto('http://127.0.0.1:8790/aluma-mashov/'); await p.waitForSelector('#mlogin');
  await p.fill('#mschool', '123456'); await p.fill('[name=username]', '000000018'); await p.fill('#mpass', 'x');
  await p.click('#mgo'); await p.waitForSelector('#q');
  await p.waitForSelector('#shahafcard', { timeout: 8000 }).catch(() => {});
  const card = p.locator('#shahafcard');
  ok(await card.count() === 1, 'after the Mashov login: the Shahaf question appears');
  ok(/לא צריך סיסמה ולא כניסה עם משרד החינוך/.test(await card.innerText()) && /ט׳2/.test(await card.innerText()), 'the school\'s site, no password and no Ministry login, with the class from Mashov');
  ok(await card.locator('[data-sh=login]').count() === 1, 'the username / password way is one button away');
  await card.locator('[data-sh=login]').click();
  ok(/אותם פרטים של משוב/.test(await card.innerText()) && await card.locator('[data-sh=site]').count() === 1, 'the login way: Mashov\'s details, and back to the Ministry / site way');
  await card.locator('[data-sh=site]').click();
  ok(await card.locator('input').count() === 0, 'nothing to type: everything came from Mashov');
  await p.screenshot({ path: process.env.SHOT || '/tmp/shahaf-offer.png' });
  await card.locator('[type=submit]').click();
  await p.waitForSelector('#shahafcard', { state: 'detached', timeout: 8000 }).catch(() => {});
  ok(await card.count() === 0, 'connected: the question closes');
  await p.waitForFunction(() => document.body.innerText.includes('מחוברת לשחף'), null, { timeout: 8000 }).catch(() => {});
  ok(/מחוברת לשחף/.test(await p.innerText('body')), 'a toast says Shahaf is connected');
  const choice = await p.evaluate(() => Object.keys(localStorage).filter(k => k.startsWith('aluma-shahaf:')).map(k => localStorage.getItem(k)));
  ok(choice.length === 1 && /"on":true/.test(choice[0]) && /"mode":"site"/.test(choice[0]), 'the choice (the site way) is remembered on this device (no password in it)');
  ok(!/"x"|000000018/.test(choice[0]), 'no login details in what is remembered');
  // the Mashov settings page shows Shahaf as connected; "ניתוק משחף" disconnects and is remembered
  await p.waitForTimeout(800);
  await p.click('#mebtn'); await p.click('[data-acct="settings"]'); await p.click('[data-spage="mashov"]');
  await p.waitForSelector('#shconnect');
  ok(/שחף[\s\S]*כיתה ט'2[\s\S]*מחובר/.test(await p.innerText('#view')), 'settings: Shahaf connected, with the class');
  await p.click('#shconnect'); await p.waitForFunction(() => /חיבור לשחף/.test((document.querySelector('#shconnect') || {}).textContent || ''), null, { timeout: 8000 }).catch(() => {});
  ok(/חיבור לשחף/.test(await p.innerText('#shconnect')), 'settings: disconnect works, the button offers to connect again');
  ok(!errs.length, 'no page errors' + (errs.length ? ': ' + errs.join(' | ') : ''));
  await b.close(); process.exit(fails ? 1 : 0);
})();
