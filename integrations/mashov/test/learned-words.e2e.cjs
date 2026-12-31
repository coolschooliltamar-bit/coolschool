// The words approved from the trainer reach the Mashov apps (31.12): downloaded only, kept for when there is no internet; sending while
// recording ends the recording. Usage: MASHOV_MOCK=1 node src/server.js &  node test/learned-words.e2e.cjs
const { chromium, devices } = require('playwright');
(async () => {
  let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
  const b = await chromium.launch(), c = await b.newContext({ ...devices['Pixel 7'] }), p = await c.newPage(), reqs = [], errs = []; let up = true;
  p.on('pageerror', e => errs.push(e.message)); p.on('request', r => { if (/gemini.router./.test(r.url())) reqs.push(r); });
  await p.route('**/gemini/roles/me', r => r.fulfill({ status: 200, contentType: 'application/json', body: '{"role":"user","whatsapp":null}' }));
  await p.route('**/gemini/router/**', r => up ? r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ vocab: { schedule: { 'זבנגו': 1 }, common: { 'קשקשתא': 1 } } }) }) : r.abort());
  const open = async () => { await p.goto('http://127.0.0.1:8790/aluma-mashov/'); await p.waitForSelector('#mlogin, #q'); if (await p.locator('#mlogin').count()) { await p.fill('#mschool', '123456'); await p.fill('[name=username]', '000000018'); await p.fill('#mpass', 'x'); await p.locator('[name=ai]').uncheck(); await p.click('#mgo'); } await p.waitForSelector('#q'); await p.waitForTimeout(1200); };
  const size = () => p.evaluate(async () => (await import('/aluma/js/engine.js')).sharedSize());
  await open(); ok(await size() === 1 && /זבנגו/.test(await p.evaluate(() => localStorage.getItem('aluma-vocab'))), 'the learned words arrive and are kept on the device');
  ok(reqs.length === 1 && reqs[0].method() === 'GET' && !reqs[0].postData() && !reqs[0].headers().authorization && !/\?/.test(reqs[0].url()), 'only a download: nothing about the user is sent');
  up = false; await open(); ok(await size() === 1, 'no answer from the server: the words from last time');
  ok(!reqs.some(r => /learn/.test(r.url())), 'nothing is taught to the server from a Mashov account');
  ok(!errs.length, 'no page errors ' + errs.join(' | ')); await b.close(); console.log(fails ? `${fails} FAILED` : 'ALL PASSED'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('FAIL ' + e.message); process.exit(1); });
