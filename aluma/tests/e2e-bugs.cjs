// Browser test: settings → "דיווח על באג" (24.12, the user's choice). The report goes to the Google Apps Script web app
// of the owner's sheet (here a pretend one – nothing leaves this machine). Start a server first: python3 -m http.server 8765
const { chromium } = require('playwright');
let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
const BASE = 'http://localhost:8765/aluma/', OUT = process.argv[2] || '/tmp';
const URL = 'https://script.google.com/macros/s/AKfycbx_test-123/exec';
(async () => {
  const b = await chromium.launch();
  const open = async (withUrl) => {
    const p = await b.newPage({ viewport: { width: 1200, height: 900 } }); const errs = []; p.on('pageerror', e => errs.push(e.message));
    await p.route('https://aluma.aluma-school.workers.dev/**', r => r.abort());
    await p.addInitScript(u => { window.ALUMA_BUG_URL = u; }, withUrl ? URL : 'none');   // never the real address in a test
    await p.goto(BASE); await p.evaluate(() => localStorage.clear());
    await p.goto(BASE + '?demo=student'); await p.waitForSelector('#q');
    return { p, errs };
  };
  const toBug = async p => { await p.click('#acct').catch(() => {}); await p.click('[data-acct="settings"]'); await p.click('[data-spage="bug"]'); await p.waitForSelector('#sp-bug'); };
  // 1. not set up yet: a clear sentence, no form
  let { p, errs } = await open(false);
  await toBug(p);
  ok(/עוד לא הוגדר/.test(await p.innerText('#sp-bug')) && await p.locator('#bugform').count() === 0, 'no address yet: says so, no form');
  await p.close();
  // 2. set up: ask something, then report with the conversation attached
  ({ p, errs } = await open(true));
  await p.fill('#q', 'מה יש לי מחר?'); await p.keyboard.press('Enter'); await p.waitForTimeout(1500);
  let body = null;
  await p.route('https://script.google.com/**', r => { body = r.request().postData(); r.fulfill({ status: 200, body: '{"ok":true}', headers: { 'content-type': 'application/json' } }); });
  await toBug(p);
  ok(await p.locator('#bugform select#bugscreen').count() === 1 && await p.locator('#bugtext').count() === 1 && await p.locator('#bugchat').count() === 1, 'the form: where, what happened, attach the conversation');
  await p.selectOption('#bugscreen', 'צ׳אט'); await p.fill('#bugtext', 'התשובה הגיעה ריקה, הת"ז שלי 123456789'); await p.check('#bugchat');
  await p.screenshot({ path: OUT + '/bug-report.png' });
  await p.click('#bugform [type=submit]');
  await p.waitForFunction(() => /הדיווח נשלח/.test((document.querySelector('#bugmsg') || {}).textContent || ''), null, { timeout: 8000 }).catch(() => {});
  ok(/תודה! הדיווח נשלח ✓/.test(await p.innerText('#bugmsg')), 'sent: "תודה! הדיווח נשלח ✓" with its number');
  const d = body ? JSON.parse(body) : {};
  ok(d.token === 'aluma-bugs-1' && d.screen === 'צ׳אט' && /ריקה/.test(d.text) && /דמו/.test(d.account), 'what reached the sheet: text, screen, account kind');
  ok(!/123456789/.test(body || '') && !/נועה/.test(body || '') && !/u-noa/.test(body || ''), 'no ID number, no name, no user id');
  ok(/אני: מה יש לי מחר/.test(d.chat || ''), 'the conversation is attached (the box was ticked)');
  ok(await p.inputValue('#bugtext') === '', 'the form is cleared after sending');
  // 3. no internet: says so
  await p.unroute('https://script.google.com/**'); await p.route('https://script.google.com/**', r => r.abort());
  await p.fill('#bugtext', 'עוד באג'); await p.click('#bugform [type=submit]'); await p.waitForTimeout(800);
  ok(/לא נשלח/.test(await p.innerText('#bugmsg')), 'no internet: "הדיווח לא נשלח"');
  ok(!errs.length, 'no page errors' + (errs.length ? ': ' + errs.join(' | ') : ''));
  console.log(fails ? `${fails} FAILED` : 'ALL PASSED'); await b.close(); process.exit(fails ? 1 : 0);
})();
