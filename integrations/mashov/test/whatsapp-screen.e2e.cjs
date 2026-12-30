// Groups from a screenshot of WhatsApp's home screen (pretend screens with invented names, fixtures/): really read here,
// in the chat and in the settings. Checked: only groups, nothing is added before "הוספה", the picture goes nowhere.
// Usage: MASHOV_MOCK=1 node src/server.js & node test/whatsapp-screen.e2e.cjs <screenshot dir>
const { chromium, devices } = require('playwright'); const path = require('path');
const dir = process.argv[2] || '/tmp', fx = n => path.join(__dirname, 'fixtures', `wa-home-${n}.jpg`);
(async () => {
  const b = await chromium.launch(); let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
  const c = await b.newContext({ ...devices['Pixel 7'] });
  await c.addInitScript(() => { window.__groups = []; window.Capacitor = { isNativePlatform: () => true, Plugins: { AlumaWhatsApp: { status: async () => ({ enabled: true, lastAny: Date.now(), enabledAt: Date.now() - 1000 }), setGroups: async o => { window.__groups = o.groups; }, seen: async () => ({ groups: ['מתמטיקה ט2 – המורה דנה'] }), list: async () => ({ items: [] }), openSettings: async () => {}, clear: async () => {}, takeShared: async () => ({ text: '' }), addListener: () => {} } } }; });
  const p = await c.newPage(), errs = [], sent = []; p.on('pageerror', e => errs.push(e.message)); p.on('dialog', d => d.accept());
  c.on('request', r => { const d = r.postDataBuffer(); if (d && (d.length > 20000 || /inlineData|הורי כיתה|יואב/.test(d.toString()))) sent.push(r.url()); });
  await p.route('**/gemini/roles/me', r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ role: 'user', whatsapp: null }) }));
  await p.goto('http://127.0.0.1:8790/aluma-mashov/'); await p.waitForSelector('#mlogin'); await p.fill('#mschool', '123456'); await p.fill('[name=username]', '000000018'); await p.fill('#mpass', 'x'); if (process.env.NO_AI) await p.locator('[name=ai]').uncheck(); await p.click('#mgo'); await p.waitForSelector('#q', { timeout: 20000 });
  const groups = () => p.evaluate(() => window.__groups), names = s => p.locator(`${s} .wa-pick input[type=checkbox]`).evaluateAll(l => l.map(i => [i.value, i.checked]));
  await p.setInputFiles('#qfile', fx('light')); await p.waitForSelector('.att-x'); await p.fill('#q', 'תוסיפי את כולם'); await p.press('#q', 'Enter');
  await p.waitForSelector('.msg.ai .wadd', { timeout: 60000 }); const last = p.locator('.msg.ai').last(), n = await names('.msg.ai:last-child'); await p.waitForTimeout(400); await p.screenshot({ path: `${dir}/wa-screen-chat.png` });
  ok(['הורי כיתה ט׳2', 'מתמטיקה ט2 – המורה דנה', 'כדורגל יום שני', 'ועד הורים תשפ״ז'].every(x => n.some(([v, on]) => v === x && on)) && n.length === 5, 'the chat: the 5 groups, ticked ' + JSON.stringify(n));
  ok(!/אמא|יואב|שירה/.test(await p.innerText('#chat')), 'people are not named'); ok(!(await groups()).length, 'nothing is added before "הוספה"');
  await last.locator('.wa-read input[type=text]').first().fill('הורי כיתה ט׳3'); await last.locator('[data-wadd]').click(); await p.waitForFunction(() => window.__groups.length === 5);
  ok((await groups()).includes('הורי כיתה ט׳3') && !(await groups()).includes('הורי כיתה ט׳2'), 'a corrected name is the one added');
  await p.evaluate(() => document.querySelector('#burger')?.click()); await p.click('#mebtn'); await p.click('[data-acct="settings"]'); await p.click('[data-spage="wa"]'); await p.waitForSelector('#washot', { state: 'attached' });
  await p.setInputFiles('#washot', [fx('filterDark'), fx('light')]); await p.waitForSelector('#waincoming .wadd', { timeout: 90000 }); const s = await names('#waincoming'); await p.screenshot({ path: `${dir}/wa-screen-settings.png` });
  ok(s.some(([v, on]) => v === 'ביולוגיה 5 יח״ל' && on) && s.some(([v]) => v === 'משפחת ברקוביץ'), 'the settings: two pictures at once, the "קבוצות" filter ' + JSON.stringify(s)); ok(/כבר ברשימה/.test(await p.innerText('#waincoming')), 'groups that are already in the list are said so');
  await p.setInputFiles('#washot', { name: 'x.png', mimeType: 'image/png', buffer: await p.screenshot({ clip: { x: 0, y: 0, width: 300, height: 60 } }) }); await p.waitForSelector('#waincoming .err', { timeout: 30000 }); ok(/לא זיהיתי/.test(await p.innerText('#waincoming')), 'another picture: said plainly');
  ok(!sent.length, 'the picture and the names are sent nowhere ' + sent); ok(!(await p.evaluate(() => JSON.stringify({ ...localStorage }))).includes('base64'), 'the picture is not kept'); ok(!errs.length, 'no page errors ' + errs);
  console.log(fails ? `${fails} FAILED` : 'ALL PASSED'); await b.close(); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
