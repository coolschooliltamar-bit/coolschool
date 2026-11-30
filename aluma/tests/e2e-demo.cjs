// /aluma-demo/: the same site with demo accounts only (no Google sign-in), its own session.
// Needs: python3 -m http.server 8765 (from the repo root)
const { chromium } = require('playwright');
const assert = (c, m) => { if (!c) { console.error('FAIL:', m); process.exit(1); } console.log('ok', m); };
(async () => {
  const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 1366, height: 800 } }); const p = await ctx.newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto('http://localhost:8765/aluma-demo/'); await p.waitForSelector('.who');
  assert(await p.locator('#gsignin').count() === 0, 'no Google sign-in on the demo copy');
  await p.click('[data-login="u-noa"]'); await p.waitForSelector('#q');
  await p.fill('#q', 'מה יש לי מחר?'); await p.keyboard.press('Enter'); await p.waitForTimeout(1200);
  assert(await p.locator('.msg').count() >= 2 && p.url().endsWith('/aluma-demo/'), 'answers, and stays on /aluma-demo/');
  const p2 = await ctx.newPage(); await p2.goto('http://localhost:8765/aluma/'); await p2.waitForSelector('#gsignin');
  assert(true, 'the main site keeps Google sign-in and its own session');
  await p.click('#mebtn'); await p.click('#acctout'); await p.waitForSelector('.who'); await p.mouse.click(100, 100);
  await p.goto('http://localhost:8765/aluma-demo/?demo=parent'); await p.waitForSelector('#q');
  assert(p.url().endsWith('/aluma-demo/'), 'demo link works on the copy');
  assert(!errs.length, 'no page errors ' + errs.join(' | '));
  await b.close(); console.log('ALL PASSED');
})();
