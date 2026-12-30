// Justifying several absences in Mashov mode (mock data): Aluma sends them to Mashov after "אישור ושליחה למשוב",
// checks that they arrived, and a request can be cancelled.
// Usage: MASHOV_MOCK=1 node src/server.js & node test/justify-mashov.e2e.cjs
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch(); let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
  const p = await (await b.newContext({ viewport: { width: 1200, height: 900 } })).newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto('http://127.0.0.1:8790/aluma-mashov/'); await p.waitForSelector('#mlogin');
  await p.fill('#mschool', '123456'); await p.fill('[name=username]', '000000018'); await p.fill('#mpass', 'x'); await p.locator('[name=ai]').uncheck(); await p.click('#mgo');
  await p.waitForSelector('#q', { timeout: 15000 });
  await p.fill('#q', 'תבקשי הצדקה על החיסורים בגלל שהייתי חולה'); await p.press('#q', 'Enter'); await p.waitForTimeout(1500);
  const card = p.locator('.card.justify').last(); const n = await card.locator('.jev').count();
  ok(n === 3, `the events waiting for a justification are listed, "לא מוצדק" included (${n})`);
  ok(/שיעור 3/.test(await card.locator('.jev').first().innerText()), 'each event shows its lesson');
  const opts = await card.locator('.jreason option').allInnerTexts();
  ok(opts.slice(1).join(',') === 'אישור רפואי,אישור מחנך,אישור הורים', 'the kinds of approval are Mashov\'s own list: ' + opts.slice(1).join(', '));
  ok(await card.locator('.jnote').inputValue() === 'מחלה', '"הייתי חולה" filled the reason the teacher sees');
  await card.locator('[data-jall]').click(); await card.locator('.jreason').selectOption('אישור רפואי'); await card.locator('.jnote').fill('הייתי חולה בשפעת');
  await card.locator('[data-jgo]').click(); await p.waitForTimeout(300);
  ok(await card.locator('.jreq').count() === n, `one request per event is shown before sending (${n})`);
  ok(/אישור רפואי/.test(await card.innerText()) && /הייתי חולה בשפעת/.test(await card.innerText()), 'the kind of approval and the reason are shown before sending');
  await card.locator('[data-jsend]').click();
  await p.waitForSelector('.card.justify .jmsg p', { timeout: 10000 });
  const st = await card.locator('.jreq-st').allInnerTexts();
  ok(st.length === n && st.every(x => /נקלט במשוב/.test(x)), 'every request was received by Mashov: ' + st.join(' | '));
  ok(/כל 3 הבקשות נקלטו במשוב/.test(await card.locator('.jmsg').innerText()), 'and the summary says so only after Mashov saved them');
  const api = await p.evaluate(() => fetch('/api/mashov/live').then(r => r.json()));
  ok(api && Array.isArray(api.attendance), 'the session is still fine after sending');
  await card.locator('.jreq-b button').first().click(); await p.waitForTimeout(500);
  ok(/בוטל/.test(await card.locator('.jreq-st').first().innerText()), '"ביטול הבקשה" cancels it in Mashov');
  // asking again: the sent one is not offered again, the cancelled one is
  await p.fill('#q', 'תבקשי הצדקה'); await p.press('#q', 'Enter'); await p.waitForTimeout(1200);
  ok(await p.locator('.card.justify').last().locator('.jev').count() === 1, 'asking again offers only the cancelled event');
  // a Mashov account never sends the user to connect Gmail
  for (const q of ['מי המורה שלי למתמטיקה', 'תכתבי למורה למתמטיקה שאני אאחר מחר', 'מה החיסורים שלי']) {
    const before = await p.locator('.msg.ai').count();
    await p.fill('#q', q); await p.press('#q', 'Enter');
    await p.waitForFunction(n => document.querySelectorAll('.msg.ai').length > n && !document.querySelector('.msg.ai:last-child .steps .run'), before, { timeout: 15000 }).catch(() => {});
    await p.waitForTimeout(800);
    const a = await p.locator('.msg.ai').last().innerText().catch(() => '');
    if (q === 'מה החיסורים שלי') ok(/היסטוריה/.test(a) && !/לא שולחת הודעות/.test(a), 'and "מה החיסורים שלי" lists the absences');
    ok(!/Gmail|ג'ימייל/.test(a) && a.length > 5, `"${q}" – no Gmail: ${a.replace(/\s+/g, ' ').slice(0, 90)}`);
  }
  ok(!errs.length, 'no page errors ' + errs.join(' | '));
  await b.close(); console.log(fails ? `${fails} FAILED` : 'ALL PASSED'); process.exit(fails ? 1 : 0);
})();
