// Browser test: "התחברות עם משוב" on the login screen explains and leads to the app; no password field on the site.
// Start a server first: cd <repo> && python3 -m http.server 8765
const { chromium } = require('playwright');
let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
const BASE = 'http://localhost:8765/';
(async () => {
  const b = await chromium.launch(); const c = await b.newContext({ viewport: { width: 390, height: 844 } });
  await c.route(/^https:/, r => r.abort());
  const p = await c.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  // the real config: every address on our own site must be a file that is in the repo
  const { readFileSync, existsSync } = require('node:fs'), { join } = require('node:path');
  const urls = readFileSync(join(__dirname, '../js/config.js'), 'utf8').match(/MASHOV_APP = \{.*\}/)[0].match(/https:[^']+/g) || [];
  ok(urls.every(u => !u.includes('github.io/coolschool/') || existsSync(join(__dirname, '../..', u.split('/coolschool/')[1]))), `the app files of config.js exist (${urls.length})`);
  // no files at all
  await p.route('**/js/config.js', async r => { const res = await r.fetch(); r.fulfill({ response: res, body: (await res.text()).replace(/MASHOV_APP = \{.*\}/, "MASHOV_APP = { android: '', windows: '' }") }); });
  await p.goto(BASE + 'aluma/'); await p.click('#mashovbtn'); await p.waitForSelector('#mashovdlg[open]');
  if (process.env.SHOT) { await p.screenshot({ path: process.env.SHOT }); }
  ok(!(await p.locator('input[type=password]').count()), 'no password field anywhere');
  ok(!(await p.locator('#mashovdlg a').count()) && (await p.locator('.mashov-ask').count()) === 1 && (await p.locator('.appicon.soon').count()) === 2, 'no files yet → two gray "בקרוב" icons, who to ask, and no dead link');
  ok(await p.evaluate(() => { const r = document.getElementById('mashovdlg').getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight; }), 'the window fits a phone');
  await p.keyboard.press('Escape'); ok(!(await p.locator('#mashovdlg[open]').count()), 'Escape closes it');
  if (process.env.SHOT) await p.locator('.login-pick').screenshot({ path: process.env.SHOT.replace('.png', '-2.png') });
  // with addresses in config.js; anything that is not https is ignored
  const q = await c.newPage();
  await q.route('**/js/config.js', async r => { const res = await r.fetch(); r.fulfill({ response: res, body: (await res.text()).replace(/MASHOV_APP = \{.*\}/, "MASHOV_APP = { android: 'https://example.com/a', windows: 'javascript:alert(1)' }") }); });
  await q.goto(BASE + 'aluma/'); await q.click('#mashovbtn');
  ok((await q.locator('#mashovdlg a').count()) === 1 && (await q.locator('#mashovdlg a').getAttribute('href')) === 'https://example.com/a', 'with an address: a download button (https only)');
  // both apps: two icons, each one downloads the file at once, with no other page opened
  const w = await c.newPage();
  await c.route('https://example.com/**', r => r.fulfill({ body: 'app', headers: { 'Content-Type': 'application/octet-stream', 'Content-Disposition': `attachment; filename="${r.request().url().split('/').pop()}"` } }));
  await w.route('**/js/config.js', async r => { const res = await r.fetch(); r.fulfill({ response: res, body: (await res.text()).replace(/MASHOV_APP = \{.*\}/, "MASHOV_APP = { android: 'https://example.com/Aluma.apk', windows: 'https://example.com/Aluma.exe' }") }); });
  await w.goto(BASE + 'aluma/'); await w.click('#mashovbtn');
  if (process.env.SHOT) await w.screenshot({ path: process.env.SHOT.replace('.png', '-3.png') });
  for (const [k, f] of [['android', 'Aluma.apk'], ['windows', 'Aluma.exe']]) {
    const [dl] = await Promise.all([w.waitForEvent('download', { timeout: 8000 }), w.click(`.appicon.${k}`)]);
    ok(dl.suggestedFilename() === f && w.url().endsWith('/aluma/'), `the ${k} icon downloads ${f}, the page stays`);
  }
  const d = await c.newPage(); await d.goto(BASE + 'aluma-demo/'); await d.waitForSelector('[data-login]');
  ok(!(await d.locator('#mashovbtn').count()), 'not on the demo copy');
  ok(!errs.length, 'no page errors ' + errs.join(' | '));
  await b.close(); console.log(fails ? `${fails} FAILED` : 'ALL PASSED'); process.exit(fails ? 1 : 0);
})();
