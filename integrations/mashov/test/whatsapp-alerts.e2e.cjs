// WhatsApp updates understood on the device: trusted senders per group, the timetable crossed, alerts (bell, chat,
// phone service). Usage: MASHOV_MOCK=1 node src/server.js & node test/whatsapp-alerts.e2e.cjs  (the mock timetable
// has lessons Sunday–Thursday; on Friday/Saturday the "today" checks have nothing to match)
const { chromium, devices } = require('playwright');
(async () => {
  const b = await chromium.launch(); let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
  const OUT = process.argv[2] || '/tmp';
  const c = await b.newContext({ ...devices['Pixel 7'] });
  await c.addInitScript(() => {
    let g = []; const at = Date.now() - 300e3;
    window.Capacitor = { isNativePlatform: () => true, Plugins: { AlumaWhatsApp: {
      status: async () => ({ enabled: true, notify: window.__notify !== false }), setGroups: async o => { g = o.groups; }, seen: async () => ({ groups: ['עדכוני מערכת ט2', '\u2068הורי ט2\u2069'] }),
      openSettings: async () => {}, openAppInfo: async () => {}, clear: async () => {},
      list: async () => ({ items: [
        { id: 'm1', group: 'עדכוני מערכת ט2', from: '~ מירב צבירי', text: 'המורה לאנגלית חולה היא לא תגיע היום', at },
        { id: 'm2', group: 'עדכוני מערכת ט2', from: 'דני', text: 'שיעור מתמטיקה מבוטל היום חחח', at: at + 1000 },
        { id: 'm3', group: 'עדכוני מערכת ט2', from: 'דני', text: 'מישהו יודע מה שיעורי הבית?', at: at + 2000 },
      ].filter(o => g.includes(o.group)) }),
      saveChosen: async () => {}, getChosen: async () => ({ groups: ['\u2063owner:g-mashov-mock-student', 'עדכוני מערכת ט2'] }), setDismiss: async () => {},
      saveTrust: async o => { window.__trust = JSON.parse(o.trust); }, setContext: async o => { window.__ctx = JSON.parse(o.lessons); }, setAlerts: async o => { window.__alerts = o.on; },
    } } };
  });
  const p = await c.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.route('**/gemini/roles/me', r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ role: 'user', whatsapp: { readOnly: true, groups: [], testGroups: [] } }) }));
  await p.goto('http://127.0.0.1:8790/aluma-mashov/'); await p.waitForSelector('#mlogin, #q');
  if (await p.locator('#mlogin').count()) { await p.fill('#mschool', '123456'); await p.fill('[name=username]', '000000018'); await p.fill('#mpass', 'x'); await p.locator('[name=ai]').uncheck(); await p.click('#mgo'); }
  await p.waitForSelector('#q', { timeout: 15000 }); await p.waitForTimeout(2000);
  const ask = async q => { const n = await p.locator('.msg.ai').count(); await p.fill('#q', q); await p.press('#q', 'Enter'); await p.waitForFunction(k => { const m = document.querySelectorAll('.msg.ai'); return m.length > k && !/מבינה את השאלה/.test(m[m.length - 1].innerText); }, n, { timeout: 15000 }); let prev = ''; for (let i = 0; i < 30; i++) { await p.waitForTimeout(400); const t = await p.locator('.msg.ai').last().innerText(); if (t === prev) break; prev = t; } return prev; };   // the answer is typed out
  ok((await p.evaluate(() => (window.__ctx || []).length)) > 0, 'the timetable is handed to the phone service (to understand messages while Aluma is closed)');
  ok((await p.evaluate(() => window.__alerts)) === true, 'alerts about changes are on by default');
  let a = await ask('יש שינויים במערכת?');
  ok(/שיעור אנגלית היום \(שיעור 2.*\) – המורה חולה, כנראה אין שיעור/.test(a) && /שיעור מתמטיקה היום/.test(a), 'no trusted list yet → everyone counts: both changes understood and crossed with the timetable');
  // mark the trusted sender (tap her name), only she counts now
  await p.click('#burger').catch(() => {}); await p.click('#mebtn'); await p.click('[data-acct="settings"]'); await p.click('[data-spage="wa"]'); await p.waitForSelector('[data-tadd]', { timeout: 6000 });
  await p.click('[data-tadd]'); await p.waitForSelector('[data-add]');
  ok(await p.locator('[data-add="מירב צבירי"]').count() === 1, 'the senders seen in the group can be tapped (the "~" is dropped)');
  await p.click('[data-add="מירב צבירי"]'); await p.waitForTimeout(800);
  ok(await p.locator('.tchip', { hasText: 'מירב צבירי' }).count() === 1, 'one tap adds her – no typing, no "save"');
  await p.click('[data-tadd]'); await p.waitForSelector('[data-add="דני"]'); await p.click('[data-add="דני"]'); await p.waitForTimeout(800);
  ok(await p.locator('.tchip').count() === 2, 'adding another keeps the first (nothing is retyped)');
  await p.click('[data-rmt="דני"]'); await p.waitForTimeout(800);
  ok(await p.locator('.tchip').count() === 1 && await p.locator('.tchip', { hasText: 'מירב צבירי' }).count() === 1, '✕ removes only that one');
  await p.click('#wagadd'); await p.waitForSelector('[data-gadd]');
  ok(await p.locator('[data-gadd]').count() === 1 && /הורי ט2/.test(await p.locator('#wagaddbox').innerText()), '"+ הוספת קבוצה" offers only the groups not chosen yet');
  await p.click('[data-gadd]'); await p.waitForTimeout(900);
  ok(await p.locator('.wa-trust > li').count() === 2 && await p.locator('.tchip', { hasText: 'מירב צבירי' }).count() === 1, 'the group is added next to the chosen one; the trusted list stays');
  ok(await p.locator('.wa-pick input:checked').count() === 2, 'the picker shows both chosen (a name with invisible marks still counts as chosen)');
  ok(JSON.stringify(await p.evaluate(() => window.__trust)) === JSON.stringify({ 'עדכוני מערכת ט2': ['מירב צבירי'] }), 'the trusted list goes to the phone service too');
  await p.locator('#waset').screenshot({ path: OUT + '/wa-trust.png' });
  await p.evaluate(() => document.querySelector('.newchat, #newchat')?.click()); await p.waitForSelector('#q');
  a = await ask('יש שינויים במערכת?');
  ok(/שיעור אנגלית היום/.test(a) && !/שיעור מתמטיקה היום/.test(a), 'with a trusted list: only her update counts (the student\'s joke does not) ' + JSON.stringify(a.slice(0, 200)));
  a = await ask('מה חדש בוואטסאפ?');
  ok(/הבנתי: שיעור אנגלית היום/.test(a) && /ממי אני קוראת:[\s\S]*רק מירב צבירי/.test(a), 'the WhatsApp answer: what was understood, and whose messages are read ' + JSON.stringify(a.slice(0, 600)));
  ok(!/חחח|מישהו יודע/.test(a) && /יש עוד 2 הודעות מאנשים שלא סימנת כאמינים/.test(a), 'messages of senders not marked trusted are not shown – only how many were left out');
  a = await ask('את יכולה לתת לי התראות אם יהיה שינוי לגבי ביטול שיעור?');
  ok(/זה כבר פועל/.test(a) && /רק מירב צבירי/.test(a) && /גם כשאלומה סגורה/.test(a), 'asked for alerts (no "WhatsApp" in the question): it says they already work, and from whom');
  a = await ask('אני לא רוצה לשאול אותך פה אני רוצה שתשלחי לי התראות');
  ok(/זה כבר פועל/.test(a), '"I want you to send me notifications" → the same exact answer (not Gemini\'s "I can\'t")');
  await p.evaluate(() => { window.__notify = false; });
  a = await ask('תתריעי לי אם שיעור מתבטל');
  ok(/אנדרואיד חוסם התראות מאלומה/.test(a), 'Android blocks Aluma\'s notifications → it says so and how to allow them');
  await p.click('#bell'); await p.waitForTimeout(500);
  const bell = await p.locator('body').innerText();
  ok(/שיעור אנגלית היום \(שיעור 2.*\) – המורה חולה/.test(bell) && /מירב צבירי/.test(bell), 'the bell shows the alert, with who wrote it');
  ok(!errs.length, 'no page errors ' + errs.join(' | '));
  await b.close(); console.log(fails ? `${fails} FAILED` : 'ALL PASSED'); process.exit(fails ? 1 : 0);
})();
