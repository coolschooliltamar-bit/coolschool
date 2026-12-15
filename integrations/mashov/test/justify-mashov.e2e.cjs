// Justifying several absences in Mashov mode (mock data): one request per absence, ready to send in Mashov.
// Usage: MASHOV_MOCK=1 node src/server.js & node test/justify-mashov.e2e.cjs
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch(); let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
  const p = await (await b.newContext({ viewport: { width: 1200, height: 900 } })).newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto('http://127.0.0.1:8790/aluma-mashov/'); await p.waitForSelector('#mlogin');
  await p.fill('#mschool', '123456'); await p.fill('[name=username]', '000000018'); await p.fill('#mpass', 'x'); await p.locator('[name=ai]').uncheck(); await p.click('#mgo');
  await p.waitForSelector('#q', { timeout: 15000 });
  await p.fill('#q', 'תבקשי הצדקה על החיסורים'); await p.press('#q', 'Enter'); await p.waitForTimeout(1500);
  const card = p.locator('.card.justify').last(); const n = await card.locator('.jev').count();
  ok(n >= 2, `the absences from Mashov are listed (${n})`);
  await card.locator('[data-jall]').click(); await card.locator('.jreason').selectOption('מחלה'); await card.locator('.japp').selectOption('אישור רפואי'); await card.locator('.jnote').fill('שפעת');
  await card.locator('[data-jgo]').click(); await p.waitForTimeout(300);
  const reqs = card.locator('.jreq'); ok(await reqs.count() === n, `one request per absence (${await reqs.count()})`);
  ok(/סיבה: מחלה\. יש אישור רפואי\. שפעת\./.test(await reqs.first().innerText()), 'each request has the reason, the approval and the detail');
  await reqs.first().locator('[data-jd]').click(); ok(/נשלח ✓/.test(await reqs.first().innerText()), '"נשלח במשוב" marks it');
  ok(!errs.length, 'no page errors ' + errs.join(' | '));
  await b.close(); console.log(fails ? `${fails} FAILED` : 'ALL PASSED'); process.exit(fails ? 1 : 0);
})();
