// The WhatsApp settings check on the phone: WhatsApp's notifications off, a muted group, the step after turning reading on.
// Usage: MASHOV_MOCK=1 node src/server.js & node test/whatsapp-setup.e2e.cjs [outDir]
const { chromium, devices } = require('playwright');
const D = 864e5;
async function open(b, st, opts = {}) {
  const c = await b.newContext({ ...devices['Pixel 7'] });
  await c.addInitScript(([st, chosen]) => {
    window.__st = st; window.__opened = 0; let g = [];
    window.Capacitor = { isNativePlatform: () => true, Plugins: { AlumaWhatsApp: {
      status: async () => ({ ...window.__st, seenAt: JSON.stringify(window.__st.seenAt || {}) }), setGroups: async o => { g = o.groups; }, seen: async () => ({ groups: ['עדכוני מערכת ט2'] }),
      openSettings: async () => { window.__st.enabled = true; }, openAppInfo: async () => {}, clear: async () => {}, list: async () => ({ items: [] }),
      saveChosen: async () => {}, getChosen: async () => ({ groups: ['\u2063owner:g-mashov-mock-student', ...chosen] }), setDismiss: async () => {}, saveTrust: async () => {}, setContext: async () => {},
      setAlerts: async () => {}, setHwAlerts: async () => {}, openWaNotifications: async () => { window.__opened++; },
    } } };
  }, [st, opts.chosen || ['עדכוני מערכת ט2']]);
  const p = await c.newPage(); p.errs = []; p.on('pageerror', e => p.errs.push(e.message));
  await p.route('**/gemini/roles/me', r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ role: 'user', whatsapp: { readOnly: true, groups: [], testGroups: [] } }) }));
  await p.goto('http://127.0.0.1:8790/aluma-mashov/'); await p.waitForSelector('#mlogin, #q');
  if (await p.locator('#mlogin').count()) { await p.fill('#mschool', '123456'); await p.fill('[name=username]', '000000018'); await p.fill('#mpass', 'x'); await p.locator('[name=ai]').uncheck(); await p.click('#mgo'); }
  await p.waitForSelector('#q', { timeout: 15000 }); await p.waitForTimeout(2500);
  return { c, p };
}
const settings = async p => { await p.click('#burger').catch(() => {}); await p.click('#mebtn'); await p.click('[data-acct="settings"]'); await p.click('[data-spage="wa"]'); await p.waitForSelector('#wabody', { timeout: 6000 }); await p.waitForTimeout(1200); return p.locator('#wabody').innerText(); };
(async () => {
  const b = await chromium.launch(); let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
  const OUT = process.argv[2] || '/tmp', now = Date.now();
  // 1. reading on for 3 days, no WhatsApp notification ever → WhatsApp's notifications are off
  let { c, p } = await open(b, { enabled: true, notify: true, lastAny: 0, enabledAt: now - 3 * D, seenAt: {}, waInstalled: true });
  let t = await settings(p);
  ok(/וואטסאפ לא מורשה להציג התראות/.test(t), 'no WhatsApp notification since reading was turned on → "WhatsApp is not allowed to show notifications"');
  await p.click('[data-wafix="wa"]'); await p.waitForTimeout(300);
  ok(await p.evaluate(() => window.__opened) === 1, 'the button opens WhatsApp\'s notification settings');
  await p.locator('#wabody').screenshot({ path: OUT + '/wa-setup.png' });
  await p.click('#bell'); await p.waitForTimeout(500);
  ok(/וואטסאפ לא מורשה להציג התראות/.test(await p.locator('body').innerText()), 'the bell says so too');
  await p.keyboard.press('Escape').catch(() => {});
  await p.evaluate(() => document.querySelector('.newchat, #newchat')?.click()); await p.waitForSelector('#q');
  await p.fill('#q', 'מה חדש בוואטסאפ?'); await p.press('#q', 'Enter'); await p.waitForTimeout(4000);
  ok(/בדיקת הגדרות בטלפון/.test(await p.locator('.msg.ai').last().innerText()), 'the chat answer includes the settings check');
  ok(!p.errs.length, 'no page errors ' + p.errs.join(' | ')); await c.close();
  // 2. other chats arrive, the picked group silent for 7 days → probably muted
  ({ c, p } = await open(b, { enabled: true, notify: true, lastAny: now - 3600e3, enabledAt: now - 10 * D, seenAt: { 'עדכוני מערכת ט2': now - 7 * D }, waInstalled: true }));
  t = await settings(p);
  ok(/ייתכן שהיא מושתקת/.test(t) && /7 ימים/.test(t) && !/לא מורשה להציג/.test(t), 'a picked group silent for days while other chats arrive → "probably muted"');
  ok(!p.errs.length, 'no page errors ' + p.errs.join(' | ')); await c.close();
  // 3. all fine → no warnings
  ({ c, p } = await open(b, { enabled: true, notify: true, lastAny: now - 3600e3, enabledAt: now - 10 * D, seenAt: { 'עדכוני מערכת ט2': now - 2 * 3600e3 }, waInstalled: true }));
  t = await settings(p);
  ok(!(await p.locator('.wa-prob').count()), 'everything arrives → no warning');
  await c.close();
  // 4. turning reading on → right after, WhatsApp's notification settings open by themselves (once)
  ({ c, p } = await open(b, { enabled: false, notify: true, lastAny: 0, enabledAt: 0, seenAt: {}, waInstalled: true }));
  await settings(p);
  await p.evaluate(() => { window.__st.enabledAt = Date.now(); });
  await p.click('#waon'); await p.waitForSelector('#wastep2', { timeout: 8000 });
  await p.waitForTimeout(2800);
  ok(await p.evaluate(() => window.__opened) === 1, 'after turning reading on, WhatsApp\'s notification settings open by themselves');
  ok(/שלב אחרון/.test(await p.locator('#wabody').innerText()), 'and a "last step" note with a button stays until a WhatsApp notification arrives');
  await p.locator('#wabody').screenshot({ path: OUT + '/wa-setup-step2.png' });
  await p.click('[data-acct="settings"]').catch(() => {}); 
  ok(!p.errs.length, 'no page errors ' + p.errs.join(' | ')); await c.close();
  await b.close(); console.log(fails ? `${fails} FAILED` : 'ALL PASSED'); process.exit(fails ? 1 : 0);
})();
