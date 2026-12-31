// "חזרתי ממחלה" in the chat (demo): the card, changing the days, the justification, the note to the homeroom teacher
// (sent only after approval) and the text for a classmate. Usage: node aluma/tests/e2e-catchup.cjs (needs python3 -m http.server 8765)
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch(); let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
  const p = await (await b.newContext({ viewport: { width: 390, height: 844 } })).newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  let gemini = 0; await p.route('https://aluma.aluma-school.workers.dev/**', r => { if (r.request().url().includes('/v1beta/')) gemini++; return r.fulfill({ status: 404, body: '{}' }); });
  const askQ = async q => { await p.fill('#q', q); await p.press('#q', 'Enter'); await p.waitForTimeout(1800); };
  for (const who of ['student', 'parent']) {
    await p.goto(`http://localhost:8765/aluma-demo/?demo=${who}`); await p.evaluate(() => localStorage.removeItem('aluma-proto-v1')); await p.reload(); await p.waitForSelector('#q');
    await askQ(who === 'student' ? 'הייתי חולה שלושה ימים' : 'דנה הייתה חולה שלושה ימים');
    const card = () => p.locator('.card.catchup').last();
    ok(await card().count() === 1, `${who}: the card appears`);
    ok(await card().locator('.cday[aria-pressed="true"]').count() === 3, `${who}: three days are marked`);
    ok(/השיעורים/.test(await card().innerText()), `${who}: lessons are listed`);
    const users = await p.locator('.msg.me').count();
    await card().locator('.cday[aria-pressed="true"]').first().click(); await p.waitForTimeout(200);
    ok(await card().locator('.cday[aria-pressed="true"]').count() === 2 && await p.locator('.msg.me').count() === users, `${who}: a day is removed, nothing is asked in the chat`);
    ok(await card().locator('[data-cfriend]').count() === (who === 'student' ? 1 : 0), `${who}: classmate button only for the student`);
    if (who === 'student') { await card().locator('[data-cfriend]').click(); ok(/הייתי חולה/.test(await card().locator('.jmsg textarea').inputValue()), 'student: the text for a classmate'); }
    await p.screenshot({ path: `${process.argv[2] || '/tmp'}/catchup-${who}.png`, fullPage: true });
    await card().locator('[data-cteach]').click(); await p.waitForTimeout(300);
    const act = card().locator('.card.action');
    ok(await act.locator('[data-do=send]').count() === 1, `${who}: the note to the homeroom teacher waits for approval`);
    await act.locator('[data-do=send]').click(); await p.waitForTimeout(500);
    ok(/נשלח/.test(await act.innerText()), `${who}: sent after approval`);
    if (await card().locator('[data-cext]').count()) { await card().locator('[data-cext]').first().click(); await p.waitForTimeout(400); ok(/הייתי חולה/.test(await p.locator('.card[data-mreq]').last().locator('.mdetail').inputValue()), `${who}: extension request is filled`); }
    else console.log(`--   ${who}: nothing to hand in for these days (extension button not tried)`);
    if (await card().locator('[data-cjust]').count()) { await card().locator('[data-cjust]').click(); await p.waitForTimeout(400); ok(await p.locator('.card[data-jcard]').last().count() === 1, `${who}: the justification card opens`); }
    else console.log(`--   ${who}: no unjustified absence on these days (justification button not tried)`);
    await p.reload(); await p.waitForSelector('#q'); await p.waitForTimeout(500);
    ok(await p.locator('.card.catchup .cday[aria-pressed="true"]').count() === 2, `${who}: after a reload the card keeps the chosen days`);
  }
  ok(gemini === 0, 'nothing went to Gemini');
  ok(!errs.length, 'no page errors ' + errs.join(' | '));
  await b.close(); console.log(fails ? `${fails} FAILED` : 'ALL PASSED'); process.exit(fails ? 1 : 0);
})();
