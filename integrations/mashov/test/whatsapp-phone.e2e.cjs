// WhatsApp on the phone (fake Android plugin): notification access instead of linking; the approved groups are passed
// to the service and only their updates appear. Usage: MASHOV_MOCK=1 node src/server.js & node test/whatsapp-phone.e2e.cjs
const { chromium, devices } = require('playwright');
(async () => {
  const b = await chromium.launch(); let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
  const c = await b.newContext({ ...devices['Pixel 7'] });
  await c.addInitScript(() => {
    let enabled = false, groups = [];
    const at = Date.now() - 3600e3;
    window.Capacitor = { isNativePlatform: () => true, Plugins: { AlumaWhatsApp: {
      status: async () => ({ enabled }), setGroups: async o => { groups = o.groups; window.__groups = groups; }, seen: async () => ({ groups: enabled ? ['הורי ט׳2', 'חברים'] : [] }),
      openSettings: async () => { window.__opened = (window.__opened || 0) + 1; setTimeout(() => { enabled = true; }, 800); },
      openAppInfo: async () => {}, clear: async () => {},
      list: async () => ({ items: [{ id: 'a', group: 'הורי ט׳2', from: 'המחנכת', text: 'מחר השיעור השני מבוטל', at }, { id: 'b', group: 'חברים', from: 'x', text: 'סוד', at }].filter(o => groups.includes(o.group)) }),
    } } };
  });
  const p = await c.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.route('**/gemini/roles/me', r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ role: 'user', whatsapp: { readOnly: true, groups: [] } }) }));
  await p.goto('http://127.0.0.1:8790/aluma-mashov/'); await p.waitForSelector('#mlogin');
  await p.fill('#mschool', '123456'); await p.fill('[name=username]', '000000018'); await p.fill('#mpass', 'x'); await p.locator('[name=ai]').uncheck(); await p.click('#mgo');
  await p.waitForSelector('#q', { timeout: 15000 }); await p.waitForTimeout(1000);
  await p.click('#burger').catch(() => {}); await p.click('#mebtn'); await p.click('[data-acct="settings"]'); await p.click('[data-spage="wa"]'); await p.waitForSelector('#waon', { timeout: 5000 });
  ok(!(await p.locator('#waphone').count()), 'phone: no phone number / code – notification access instead');
  await p.click('#waon'); await p.waitForSelector('#waoff', { timeout: 6000 });
  ok((await p.evaluate(() => window.__opened)) === 1, 'the notification-access settings open once');
  ok((await p.locator('.wa-pick input').count()) === 2, 'the groups seen in notifications can be picked');
  await p.fill('#waadd', 'מתמטיקה ט׳2'); await p.click('#waaddb');
  await p.locator('.wa-pick input[value="הורי ט׳2"]').check(); await p.click('#wasave'); await p.waitForTimeout(1300);
  ok(JSON.stringify(await p.evaluate(() => window.__groups)) === '["הורי ט׳2","מתמטיקה ט׳2"]', 'a typed group name can be added; only the picked groups are passed');
  ok(/פעיל/.test(await p.locator('#waset').innerText()), 'after turning it on: active, read only');
  await p.locator('#waset').screenshot({ path: (process.argv[2] || '/tmp') + '/wa-phone.png' });
  await p.evaluate(() => document.querySelector('.newchat, #newchat')?.click()); await p.waitForSelector('#q');
  await p.fill('#q', 'יש שינויים במערכת?'); await p.press('#q', 'Enter'); await p.waitForTimeout(2500);
  const a = await p.locator('.msg.ai').last().innerText(); ok(/מבוטל/.test(a) && !/סוד/.test(a), 'the change from the approved group is in the answer; the other group is not');
  ok(!errs.length, 'no page errors ' + errs.join(' | '));
  await b.close(); console.log(fails ? `${fails} FAILED` : 'ALL PASSED'); process.exit(fails ? 1 : 0);
})();
