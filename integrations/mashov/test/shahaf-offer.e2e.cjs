// Shahaf by default (22.12, the user): after the Mashov login Aluma connects to Shahaf by itself – the school's site,
// no login – and the timetable comes from Shahaf. "ניתוק משחף" in the settings turns it off; "חיבור לשחף" asks again.
// Usage: MASHOV_MOCK=1 MASHOV_MOCK_SHAHAF=1 node src/server.js &  node test/shahaf-offer.e2e.cjs   (the invented school with a Shahaf site)
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch(); let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
  const c = await b.newContext({ viewport: { width: 1200, height: 900 }, deviceScaleFactor: 2 });
  const p = await c.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.route('**/gemini/**', r => r.abort());
  await p.goto('http://127.0.0.1:8790/aluma-mashov/'); await p.waitForSelector('#mlogin');
  await p.fill('#mschool', '123456'); await p.fill('[name=username]', '000000018'); await p.fill('#mpass', 'x');
  await p.click('#mgo'); await p.waitForSelector('#q');
  await p.waitForFunction(() => document.body.innerText.includes('מערכת השעות מגיעה עכשיו משחף'), null, { timeout: 10000 }).catch(() => {});
  ok(/מערכת השעות מגיעה עכשיו משחף/.test(await p.innerText('body')), 'after the Mashov login: connected to Shahaf by itself, with a short note');
  ok(await p.locator('#shahafcard').count() === 0, 'no question – nothing to answer, nothing to type');
  const choice = await p.evaluate(() => Object.keys(localStorage).filter(k => k.startsWith('aluma-shahaf:')).map(k => localStorage.getItem(k)));
  ok(choice.length === 1 && /"on":true/.test(choice[0]) && /"mode":"site"/.test(choice[0]), 'remembered on this device: the site way (no password in it)');
  ok(!/"x"|000000018/.test(choice[0] || ''), 'no login details in what is remembered');
  // the timetable comes from Shahaf
  await p.fill('#q', 'מה יש לי מחר?'); await p.keyboard.press('Enter'); await p.waitForTimeout(2500);
  const ans = await p.innerText('#chat');
  ok(/שחף/.test(ans) || /אין לימודים|שבת|שישי/.test(ans), 'the timetable answer comes from Shahaf');
  await p.screenshot({ path: process.env.SHOT || '/tmp/shahaf-offer.png' });
  // settings: connected; disconnect is remembered (no automatic connection again); "חיבור לשחף" asks
  await p.click('#mebtn'); await p.click('[data-acct="settings"]'); await p.click('[data-spage="mashov"]');
  await p.waitForSelector('#shconnect');
  ok(/שחף[\s\S]*כיתה ט'2[\s\S]*מחובר/.test(await p.innerText('#view')), 'settings: Shahaf connected, with the class');
  await p.click('#shconnect'); await p.waitForFunction(() => /חיבור לשחף/.test((document.querySelector('#shconnect') || {}).textContent || ''), null, { timeout: 8000 }).catch(() => {});
  ok(/חיבור לשחף/.test(await p.innerText('#shconnect')), 'settings: disconnect works');
  const off = await p.evaluate(() => Object.keys(localStorage).filter(k => k.startsWith('aluma-shahaf:')).map(k => localStorage.getItem(k))[0]);
  ok(/"skip":true/.test(off || ''), 'disconnecting is remembered – Aluma does not connect again by itself');
  await p.click('#shconnect');
  await p.waitForSelector('#shahafcard', { timeout: 8000 }).catch(() => {});
  const card = p.locator('#shahafcard');
  ok(await card.count() === 1 && /לא צריך סיסמה ולא כניסה עם משרד החינוך/.test(await card.innerText().catch(() => '')), '"חיבור לשחף" asks again: the site way, no password, no Ministry login');
  ok(await card.locator('[data-sh=login]').count() === 1, 'the username / password way is one button away');
  ok(!errs.length, 'no page errors' + (errs.length ? ': ' + errs.join(' | ') : ''));
  await b.close(); process.exit(fails ? 1 : 0);
})();
