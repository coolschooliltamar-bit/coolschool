// The phone's back button (Android calls window.alumaBack()): close what is open, else one screen back; 'exit' only on the first screen.
// Needs: python3 -m http.server 8765 (from the repo root)
const { chromium } = require('playwright');
const assert = (c, m) => { if (!c) { console.error('FAIL:', m); process.exit(1); } console.log('ok', m); };
(async () => {
  const b = await chromium.launch(); const p = await (await b.newContext({ viewport: { width: 412, height: 900 } })).newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  const back = () => p.evaluate(() => window.alumaBack());
  await p.goto('http://localhost:8765/aluma-demo/'); await p.waitForSelector('.who');
  assert(await back() === 'exit', 'on the login screen: ask before leaving');
  await p.click('[data-login="u-noa"]'); await p.waitForSelector('#q');
  assert(await back() === 'exit', 'in the chat right after login: nothing to go back to – ask before leaving');
  await p.click('#burger'); assert(await p.evaluate(() => document.body.classList.contains('side-open')), 'side menu open');
  assert(await back() === 'ok' && !(await p.evaluate(() => document.body.classList.contains('side-open'))), 'back closes the side menu');
  await p.click('#burger'); await p.click('#mebtn'); assert(await back() === 'ok' && await p.locator('#acctmenu').isHidden(), 'back closes the account menu (the side menu stays)');
  assert(await back() === 'ok', 'and the next back closes the side menu');
  await p.click('#burger'); await p.click('#mebtn'); await p.click('[data-acct="settings"]'); await p.waitForSelector('[data-spage]');
  await p.click('[data-spage="voice"]'); await p.waitForSelector('#spback');
  assert(await back() === 'ok' && await p.locator('#spback').count() === 0 && await p.locator('[data-spage]').count() > 0, 'settings › inner page › back = the settings list');
  await p.click('#burger'); await p.click('.side [data-go="homework"]'); await p.waitForTimeout(200);
  assert(await back() === 'ok' && await p.locator('[data-spage]').count() > 0, 'homework › back = settings (the screen before)');
  assert(await back() === 'ok' && await p.locator('#q').count() === 1, 'settings › back = the chat');
  assert(await back() === 'exit', 'chat with nothing before it: ask before leaving');
  assert(!errs.length, 'no page errors ' + errs.join(' | '));
  await b.close(); console.log('ALL PASSED');
})();
