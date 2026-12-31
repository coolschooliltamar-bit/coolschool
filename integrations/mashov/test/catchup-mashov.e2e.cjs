// "חזרתי ממחלה" with a Mashov account (mock data): the homework written on the missed day, the absence's justification
// sent to Mashov, and texts to copy (Mashov messages are never sent by Aluma).
// Usage: MASHOV_MOCK=1 node src/server.js & node test/catchup-mashov.e2e.cjs <screenshot dir>
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch(); let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
  const p = await (await b.newContext({ viewport: { width: 390, height: 844 } })).newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto('http://127.0.0.1:8790/aluma-mashov/'); await p.waitForSelector('#mlogin');
  await p.fill('#mschool', '123456'); await p.fill('[name=username]', '000000018'); await p.fill('#mpass', 'x'); await p.locator('[name=ai]').uncheck(); await p.click('#mgo');
  await p.waitForSelector('#q', { timeout: 15000 });
  const d = new Date(); d.setDate(d.getDate() - 2);                      // the mock's absence (and its homework) day
  await p.fill('#q', `הייתי חולה ${d.getDate()}.${d.getMonth() + 1}`); await p.press('#q', 'Enter');
  await p.waitForSelector('.card.catchup', { timeout: 15000 }); await p.waitForTimeout(800);
  const card = p.locator('.card.catchup').last(), text = await card.innerText();
  ok(/לקרוא עמודים 40–43/.test(text), 'the homework written on the missed day is listed');
  ok(!/שיעורי בית ישנים/.test(text), 'older homework is not');
  ok(/בקשת הצדקה \(חיסור אחד\)/.test(text), 'the absence of that day can be justified');
  await p.screenshot({ path: `${process.argv[2] || '/tmp'}/catchup-mashov.png`, fullPage: true });
  await card.locator('[data-cteach]').click();
  ok(/הייתי חולה/.test(await card.locator('.jmsg textarea').inputValue()) && await card.locator('[data-do=send]').count() === 0, 'the note to the homeroom teacher is only copied');
  await card.locator('[data-cjust]').click(); await p.waitForTimeout(600);
  const j = p.locator('.card[data-jcard]').last();
  ok(await j.locator('.jev input:checked').count() === 1, 'the justification card has that absence ticked');
  ok(await j.locator('.jnote').inputValue() === 'מחלה', 'with the reason filled in');
  await j.locator('.jreason').selectOption('אישור הורים'); await j.locator('[data-jgo]').click(); await p.waitForTimeout(300);
  await j.locator('[data-jsend]').click(); await p.waitForSelector('.card[data-jcard] .jmsg p', { timeout: 10000 });
  ok(/נקלט/.test(await j.innerText()), 'sent to Mashov after approval, and Mashov saved it');
  ok(!errs.length, 'no page errors ' + errs.join(' | '));
  await b.close(); console.log(fails ? `${fails} FAILED` : 'ALL PASSED'); process.exit(fails ? 1 : 0);
})();
