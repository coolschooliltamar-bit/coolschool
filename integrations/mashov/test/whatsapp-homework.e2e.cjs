// The "שיעורי בית" area: always in the sidebar under Tools; per WhatsApp group, the homework messages of trusted senders.
// Usage: MASHOV_MOCK=1 node src/server.js & node test/whatsapp-homework.e2e.cjs [outDir]
const { chromium, devices } = require('playwright');
(async () => {
  const b = await chromium.launch(); let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
  const OUT = process.argv[2] || '/tmp';
  const c = await b.newContext({ ...devices['Pixel 7'] });
  await c.addInitScript(() => {
    try { localStorage.setItem('aluma-wa-trust', JSON.stringify({ 'עדכוני מערכת ט2': ['מירב צבירי'] })); } catch { /* ignore */ }
    let g = []; const at = Date.now() - 600e3;
    window.Capacitor = { isNativePlatform: () => true, Plugins: { AlumaWhatsApp: {
      status: async () => ({ enabled: true, notify: true }), setGroups: async o => { g = o.groups; }, seen: async () => ({ groups: ['עדכוני מערכת ט2', 'בדיקה כיתתית'] }),
      openSettings: async () => {}, openAppInfo: async () => {}, clear: async () => {},
      list: async () => ({ items: [
        { id: 'h1', group: 'עדכוני מערכת ט2', from: '~ מירב צבירי', text: 'שיעורי בית במתמטיקה: עמודים 154-155 תרגילים 3-6 למחר', at },
        { id: 'h2', group: 'עדכוני מערכת ט2', from: 'דני', text: 'להגיש עמוד 27 עד יום שני חחח', at: at + 1000 },
        { id: 'h3', group: 'עדכוני מערכת ט2', from: '~ מירב צבירי', text: 'בוקר טוב לכולם', at: at + 2000 },
        { id: 'h4', group: 'עדכוני מערכת ט2', from: '~ מירב צבירי', text: 'מחר בשעה 10:30 אסיפת הורים', at: at + 3000 },
        { id: 'h5', group: 'בדיקה כיתתית', from: 'נועה', text: "לקרוא פרק 3 בספר ולענות על שאלות 1-4 עד יום שני", at: at + 4000 },
      ].filter(o => g.includes(o.group)) }),
      saveChosen: async () => {}, getChosen: async () => ({ groups: ['\u2063owner:g-mashov-mock-student', 'עדכוני מערכת ט2'] }), setDismiss: async () => {},
      saveTrust: async () => {}, setContext: async () => {}, setAlerts: async () => {}, setHwAlerts: async o => { window.__hw = o.on; },
    } } };
  });
  const p = await c.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.route('**/gemini/roles/me', r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ role: 'user', whatsapp: { readOnly: true, groups: [], testGroups: ['בדיקה כיתתית'] } }) }));
  await p.goto('http://127.0.0.1:8790/aluma-mashov/'); await p.waitForSelector('#mlogin, #q');
  if (await p.locator('#mlogin').count()) { await p.fill('#mschool', '123456'); await p.fill('[name=username]', '000000018'); await p.fill('#mpass', 'x'); await p.locator('[name=ai]').uncheck(); await p.click('#mgo'); }
  await p.waitForSelector('#q', { timeout: 15000 }); await p.waitForTimeout(2500);
  await p.click('#burger').catch(() => {});
  const order = await p.$$eval('.side .nav, aside .nav, .nav', n => n.map(x => x.innerText.replace(/\s+/g, ' ').trim()));
  const ti = order.findIndex(t => /כלים/.test(t)), hi = order.findIndex(t => /שיעורי בית/.test(t));
  ok(hi >= 0 && hi === ti + 1, 'the sidebar has "שיעורי בית" right under Tools ' + JSON.stringify(order));
  ok(await p.locator('[data-go="homework"]:not([disabled])').count() === 1, 'it is open (not "Coming soon")');
  await p.click('[data-go="homework"]'); await p.waitForSelector('.hw-group', { timeout: 6000 }); await p.waitForTimeout(500);
  const groups = await p.$$eval('.hw-group', n => n.map(x => ({ h: x.querySelector('h3').innerText, t: x.innerText })));
  ok(groups.length === 2 && /בדיקה כיתתית/.test(groups[0].h) && /עדכוני מערכת ט2/.test(groups[1].h), 'both groups shown; the one with the newest homework is first');
  const g1 = groups[1].t, g2 = groups[0].t;
  ok(await p.locator('.hw-group.new').count() === 2 && /1 חדש/.test(groups[0].h), 'groups with homework not marked done glow, with a count');
  ok(await p.evaluate(() => window.__hw) === true, 'homework alerts are on by default (also handed to the phone service)');
  ok(/עמודים 154-155/.test(g1) && /מירב צבירי/.test(g1), 'the trusted teacher\'s homework is under the group, with who sent it');
  ok(/מקצוע: מתמטיקה/.test(g1) && /עד: מחר/.test(g1) && /עמודים: 154-155/.test(g1), 'what was understood: subject, pages, due');
  ok(!/עמוד 27/.test(g1), 'a non-trusted sender\'s "homework" is not shown');
  ok(!/בוקר טוב/.test(g1) && !/אסיפת הורים/.test(g1), 'messages that are not homework are not shown');
  ok(/פרק 3/.test(g2) && /עד: יום שני/.test(g2), 'the test group (no trusted list → everyone) shows its homework');
  await p.screenshot({ path: OUT + '/wa-homework.png', fullPage: true });
  await p.click('[data-hwdone="h5"]'); await p.waitForTimeout(400);
  const after = await p.$$eval('.hw-group', n => n.map(x => ({ h: x.querySelector('h3').innerText, glow: x.classList.contains('new') })));
  ok(/עדכוני מערכת ט2/.test(after[0].h) && after[0].glow && !after[1].glow, 'marked "עשיתי" → that group stops glowing and the other one moves up');
  ok(await p.locator('.hw-item.done [data-hwdone="h5"]:checked').count() === 1, 'the done homework stays, checked and greyed');
  await p.click('#hwalerts'); await p.waitForTimeout(300);
  ok(await p.evaluate(() => window.__hw) === false && await p.evaluate(() => localStorage.getItem('aluma-wa-hw-alerts')) === 'off', 'the alert switch turns homework alerts off (phone service too)');
  await p.click('#hwalerts'); await p.waitForTimeout(300);
  await p.screenshot({ path: OUT + '/wa-homework-done.png', fullPage: true });
  // the chat answers too
  await p.evaluate(() => document.querySelector('.newchat, #newchat')?.click()); await p.waitForSelector('#q');
  const ask = async q => { const n = await p.locator('.msg.ai').count(); await p.fill('#q', q); await p.press('#q', 'Enter'); await p.waitForFunction(k => { const m = document.querySelectorAll('.msg.ai'); return m.length > k && !/מבינה את השאלה/.test(m[m.length - 1].innerText); }, n, { timeout: 15000 }); let prev = ''; for (let i = 0; i < 30; i++) { await p.waitForTimeout(400); const t = await p.locator('.msg.ai').last().innerText(); if (t === prev) break; prev = t; } return prev; };
  let a = await ask('מה שיעורי הבית?');
  ok(/שיעורי בית מקבוצות הוואטסאפ/.test(a) && /עמ' 154-155/.test(a) && /עדכוני מערכת ט2/.test(a) && !/עמוד 27/.test(a), 'chat "מה שיעורי הבית?": the WhatsApp homework is added, trusted only ' + JSON.stringify(a.slice(-500)));
  ok(/הכול מסומן שעשית/.test(a), 'chat: knows what was marked done');
  a = await ask('יש שיעורי בית בוואטסאפ?');
  ok(/שיעורי בית מקבוצות הוואטסאפ/.test(a) && /154-155/.test(a), 'asking about WhatsApp homework → the homework list (not the raw messages)');
  const hist = await p.evaluate(() => Object.keys(localStorage).some(k => /"waFrom":\d+/.test(localStorage.getItem(k) || '')));
  ok(hist, 'saved answers carry where the WhatsApp part starts (that part is kept out of Gemini history)');
  // kept on the device after the phone's list no longer has it
  ok(await p.evaluate(() => JSON.parse(localStorage.getItem('aluma-wa-homework') || '[]').map(u => u.id).sort().join(',')) === 'h1,h5', 'kept on this device only the homework items');
  ok(!errs.length, 'no page errors ' + errs.join(' | '));
  await b.close(); console.log(fails ? `${fails} FAILED` : 'ALL PASSED'); process.exit(fails ? 1 : 0);
})();
