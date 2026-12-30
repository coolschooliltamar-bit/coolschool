// WhatsApp test groups + "do you have access?": (1) no permission → the settings and the chat say exactly why;
// (2) with an admin's test group → it is read, only its messages are reported to the admin page (once), and the chat
// lists the messages. Usage: MASHOV_MOCK=1 node src/server.js & node test/whatsapp-test-groups.e2e.cjs
const { chromium, devices } = require('playwright');
const plugin = enabled0 => `(() => {
  let enabled = ${enabled0}, groups = []; const at = Date.now() - 600e3;
  window.Capacitor = { isNativePlatform: () => true, Plugins: { AlumaWhatsApp: {
    status: async () => ({ enabled }), setGroups: async o => { groups = o.groups; window.__groups = groups; }, seen: async () => ({ groups: ['בדיקה אלומה', 'חברים'] }),
    openSettings: async () => { enabled = true; }, openAppInfo: async () => {}, clear: async () => {},
    saveChosen: async o => { window.__saved = o.groups; }, getChosen: async () => ({ groups: ['\u2063owner:g-mashov-mock-student', 'הורי ט2'] }), setDismiss: async o => { window.__dis = o.on; },
    list: async () => ({ items: [{ id: 't1', group: 'בדיקה אלומה', from: 'לביא', text: 'בדיקה 1 2 3', at }, { id: 'f1', group: 'חברים', from: 'x', text: 'סוד', at }].filter(o => groups.includes(o.group)) }),
  } } };
})()`;
async function login(p) {
  await p.goto('http://127.0.0.1:8790/aluma-mashov/'); await p.waitForSelector('#mlogin, #q');
  if (await p.locator('#q').count()) { await p.waitForTimeout(1500); return; }   // the mock server keeps one session
  await p.fill('#mschool', '123456'); await p.fill('[name=username]', '000000018'); await p.fill('#mpass', 'x'); await p.locator('[name=ai]').uncheck(); await p.click('#mgo');
  await p.waitForSelector('#q', { timeout: 15000 }); await p.waitForTimeout(1200);
}
async function ask(p, q) {
  await p.evaluate(() => document.querySelector('.newchat, #newchat')?.click()); await p.waitForSelector('#q');
  const n = await p.locator('.msg.ai').count();
  await p.fill('#q', q); await p.press('#q', 'Enter');
  await p.waitForFunction(k => document.querySelectorAll('.msg.ai').length > k, n, { timeout: 8000 });
  let t = '', same = 0;                                  // the answer appears word by word: read it once it stopped changing
  for (let i = 0; i < 40 && same < 3; i++) { await p.waitForTimeout(250); const x = await p.locator('.msg.ai').last().innerText(); same = x === t ? same + 1 : 0; t = x; }
  return t;
}
async function settings(p) { await p.click('#burger').catch(() => {}); await p.click('#mebtn'); await p.click('[data-acct="settings"]'); await p.click('[data-spage="wa"]'); await p.waitForSelector('#wabody', { timeout: 5000 }); await p.waitForTimeout(800); }
(async () => {
  const b = await chromium.launch(); let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
  const OUT = process.argv[2] || '/tmp';
  // 2. permission + an admin test group
  const c2 = await b.newContext({ ...devices['Pixel 7'] }); await c2.addInitScript(plugin(true));
  const p2 = await c2.newPage(); const e2 = []; p2.on('pageerror', e => e2.push(e.message));
  const reports = [];
  const ids = [];
  await p2.route('**/gemini/roles/me', r => ids.push(JSON.parse(r.request().postData() || '{}').id) && r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ role: 'user', whatsapp: { readOnly: true, groups: [], testGroups: ['בדיקה אלומה'] } }) }));
  await p2.route('**/gemini/wa/test/report', r => { reports.push(JSON.parse(r.request().postData() || '{}')); r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"saved":1}' }); });
  await login(p2); await p2.waitForTimeout(1500);
  ok((await p2.evaluate(() => window.__groups || [])).includes('בדיקה אלומה'), 'the test group is read even though the user picked no group');
  ok((await p2.evaluate(() => window.__groups || [])).includes('הורי ט2'), 'the groups chosen before (kept by the phone app) come back after an update / signing in again');
  ok((await p2.evaluate(() => window.__dis)) === true, 'clearing read notifications is on by default');
  const sent = reports.flatMap(x => x.items || []);
  ok(sent.length === 1 && sent[0].group === 'בדיקה אלומה' && sent[0].text === 'בדיקה 1 2 3' && !JSON.stringify(reports).includes('סוד'), 'only the test-group message is reported to the admin page');
  ok(reports.every(x => x.id === 'm:000000018'), 'the report carries the account ID (the server checks the permission) ' + JSON.stringify(reports.map(x => x.id)));
  let a = await ask(p2, 'מה חדש בוואטסאפ?');
  ok(/יש לי גישה לוואטסאפ/.test(a) && /בדיקה 1 2 3/.test(a) && !/סוד/.test(a), 'the chat: has access, lists the test-group message only ' + JSON.stringify(a.slice(0, 700)));
  a = await ask(p2, 'לאיזה קבוצות את מחוברת?');
  ok(/הקבוצות שבחרת: הורי ט2/.test(a) && /קבוצות בדיקה של המנהל: בדיקה אלומה/.test(a), 'which groups (no "WhatsApp" in the question): the chosen groups AND the test groups, each named as such');
  a = await ask(p2, 'מה כתבו בבדיקה אלומה?');
  ok(/בדיקה 1 2 3/.test(a), 'a group named in the question → its messages');
  await settings(p2);
  ok(/קבוצות בדיקה של המנהל/.test(await p2.locator('#waset').innerText()), 'Settings shows the admin test group');
  ok(await p2.locator('#wadis').isChecked() && (await p2.locator('.wa-quiet').count()) === 1, 'Settings: the clear switch (on) and the silent-notifications guide');
  await p2.locator('#wadis').uncheck(); await p2.waitForTimeout(300);
  ok((await p2.evaluate(() => window.__dis)) === false, 'the clear switch turns it off');
  await p2.locator('.wa-quiet summary').click();
  await p2.locator('#waset').screenshot({ path: OUT + '/wa-test-settings.png' });
  ok(reports.flatMap(x => x.items || []).length === 1, 'each message is reported once (not again on refresh)');
  await p2.reload(); await p2.waitForSelector('#q', { timeout: 15000 }); await p2.waitForTimeout(1500);
  ok(ids.length >= 2 && ids.every(x => x === 'm:000000018'), 'after a reload the ID number is still sent (else: "no access") ' + JSON.stringify(ids));
  ok(!e2.length, 'no page errors ' + e2.join(' | '));
  // 1. no permission
  const c1 = await b.newContext({ ...devices['Pixel 7'] }); await c1.addInitScript(plugin(true));
  const p1 = await c1.newPage(); const e1 = []; p1.on('pageerror', e => e1.push(e.message));
  await p1.route('**/gemini/roles/me', r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ role: 'user', whatsapp: null }) }));
  await login(p1);
  // since 17.12: no admin permission is needed – every account may pick its own groups (read only, on its own device)
  a = await ask(p1, 'יש לך גישה להודעות בוואטסאפ?');
  ok(/יש לי גישה לוואטסאפ/.test(a) && !/עוד אין לי גישה/.test(a), 'no admin permission: personal access – the chat says it has access ' + JSON.stringify(a.slice(0, 160)));
  await settings(p1);
  const s1 = await p1.locator('#waset').innerText();
  ok(/הקבוצות שאלומה קוראת/.test(s1) && await p1.locator('#waaddb').count() === 1 && !/הרשאה לוואטסאפ/.test(s1), 'no admin permission: Settings lets the user pick and add groups');
  await p1.locator('#waset').screenshot({ path: OUT + '/wa-diag.png' });
  ok(!e1.length, 'no page errors ' + e1.join(' | '));
  await b.close(); console.log(fails ? `${fails} FAILED` : 'ALL PASSED'); process.exit(fails ? 1 : 0);
})();
