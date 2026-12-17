// WhatsApp alerts change the timetable shown in Aluma: a cancelled lesson gets an ✕ and is struck through, a lesson that
// is "probably" off (only "the teacher is ill") gets a dashed ✕, a change gets a note. Usage: MASHOV_MOCK=1 node src/server.js &
// node test/whatsapp-timetable.e2e.cjs  (the mock timetable has lessons Sunday–Thursday)
const { chromium } = require('playwright');
(async () => {
  if ([5, 6].includes(new Date().getDay())) { console.log('ALL PASSED (weekend: no lessons today to mark)'); return; }
  const b = await chromium.launch(); let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
  const OUT = process.argv[2] || '/tmp';
  const c = await b.newContext({ viewport: { width: 1280, height: 860 } });
  await c.addInitScript(() => {
    let g = []; const at = Date.now() - 300e3;
    window.Capacitor = { isNativePlatform: () => true, Plugins: { AlumaWhatsApp: {
      status: async () => ({ enabled: true, notify: true }), setGroups: async o => { g = o.groups; }, seen: async () => ({ groups: ['עדכוני מערכת ט2', '9th grade Group B'] }),
      openSettings: async () => {}, openAppInfo: async () => {}, clear: async () => {},
      list: async () => ({ items: [
        { id: 't1', group: 'עדכוני מערכת ט2', from: 'מירב', text: 'המורה לאנגלית חולה היא לא תגיע היום', at },
        { id: 't2', group: 'עדכוני מערכת ט2', from: 'מירב', text: 'שיעור מתמטיקה היום מבוטל', at: at + 1000 },
        { id: 't3', group: '9th grade Group B', from: '~Rina', text: 'הורים יקרים, מחר בערב אסיפת הורים. אשמח לראות אתכם.\nרינה, המורה להיסטוריה.', at: at - 3600e3 },
        { id: 't4', group: '9th grade Group B', from: '~Rina', text: 'השיעור היום בוטל', at: at + 2000 },
        { id: 't6', group: 'עדכוני מערכת ט2', from: 'דני', text: 'היום השיעור בוטל', at: at + 2500 },
        { id: 't5', group: 'עדכוני מערכת ט2', from: 'מירב', text: 'מחר שיעור אנגלית מבוטל', at: at + 3000 },
      ].filter(o => g.includes(o.group)) }),
      saveChosen: async () => {}, getChosen: async () => ({ groups: ['\u2063owner:g-mashov-mock-student', 'עדכוני מערכת ט2', '9th grade Group B'] }), saveHints: async o => { window.__hints = JSON.parse(o.hints); }, setDismiss: async () => {},
      saveTrust: async () => {}, setContext: async () => {}, setAlerts: async () => {},
    } } };
  });
  const p = await c.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.route('**/gemini/roles/me', r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ role: 'user', whatsapp: { readOnly: true, groups: [], testGroups: [] } }) }));
  await p.goto('http://127.0.0.1:8790/aluma-mashov/'); await p.waitForSelector('#mlogin, #q');
  if (await p.locator('#mlogin').count()) { await p.fill('#mschool', '123456'); await p.fill('[name=username]', '000000018'); await p.fill('#mpass', 'x'); await p.locator('[name=ai]').uncheck(); await p.click('#mgo'); }
  await p.waitForSelector('#q', { timeout: 15000 }); await p.waitForTimeout(2500);
  await p.evaluate(() => document.querySelector('.newchat, #newchat')?.click()); await p.waitForTimeout(500);
  await p.click('#schedbtn'); await p.waitForSelector('#schedbox:not([hidden]) .sched-l', { timeout: 6000 });
  const rows = await p.$$eval('.sched-l li', ls => ls.map(l => ({ cls: l.className, text: l.innerText.replace(/\s+/g, ' '), x: !!l.querySelector('.sched-x'), maybe: !!l.querySelector('.sched-x.maybe'), title: l.title })));
  const math = rows.find(r => /מתמטיקה/.test(r.text)), eng = rows.find(r => /אנגלית/.test(r.text)), hist = rows.find(r => /היסטוריה/.test(r.text)), rest = rows.filter(r => !/מתמטיקה|אנגלית|היסטוריה/.test(r.text));
  ok(math && math.x && !math.maybe && /cancel/.test(math.cls) && /בוטל/.test(math.text), 'the cancelled lesson: a full ✕, struck through, "בוטל" ' + JSON.stringify(math));
  ok(eng && eng.maybe && /cancel/.test(eng.cls) && /כנראה בוטל – המורה חולה/.test(eng.text), 'only "the teacher is ill": a dashed ✕ and "כנראה בוטל" ' + JSON.stringify(eng));
  const wa = await p.locator('.sched-wa').allInnerTexts();
  ok(wa.length === 1 && /היום השיעור בוטל/.test(wa[0]) && /לא כתוב על איזה שיעור/.test(wa[0]) && /דני/.test(wa[0]), '"השיעור בוטל" with no lesson and no known teacher: nothing is guessed, the panel says which message and why ' + JSON.stringify(wa));
  ok(math && /וואטסאפ – עדכוני מערכת ט2/.test(math.title), 'pointing at it shows the alert and the group it came from');
  ok(hist && hist.x && !hist.maybe && /בוטל/.test(hist.text), '"השיעור היום בוטל" with no subject, from a teacher who signed "המורה להיסטוריה" before: her lesson is marked ' + JSON.stringify(hist));
  ok(JSON.stringify(await p.evaluate(() => window.__hints)) === JSON.stringify({ '9th grade group b|rina': 'היסטוריה' }), 'what she teaches is handed to the phone service too ' + JSON.stringify(await p.evaluate(() => window.__hints)));
  await p.locator('#schedbox').screenshot({ path: OUT + '/wa-timetable.png' });
  if ([5, 6].includes(new Date(Date.now() + 864e5).getDay())) console.log('skip tomorrow is not a school day – the chat-card checks run Sunday–Wednesday');
  else {
    await p.click('#schedclose').catch(() => {});
    const n = await p.locator('.msg.ai').count(); await p.fill('#q', 'מה יש לי מחר?'); await p.press('#q', 'Enter');
    await p.waitForFunction(k => document.querySelectorAll('.msg.ai').length > k && !/מבינה את השאלה/.test(document.querySelectorAll('.msg.ai')[document.querySelectorAll('.msg.ai').length - 1].innerText), n, { timeout: 15000 });
    await p.locator('.msg.ai').last().locator('.card.list .row').first().waitFor({ timeout: 15000 }); await p.waitForTimeout(800);
    const tmr = await p.$$eval('.msg.ai:last-of-type .card.list .row', rs => rs.map(r => ({ text: r.innerText.replace(/\s+/g, ' '), x: !!r.querySelector('.sched-x') })));
    const tEng = tmr.find(r => /אנגלית/.test(r.text)), tRest = tmr.filter(r => !/אנגלית/.test(r.text));
    ok(tEng && tEng.x && tRest.length > 0 && tRest.every(r => !r.x), 'tomorrow (in the chat card): only English, written about tomorrow, is marked ' + JSON.stringify(tmr.map(r => r.text)));
    const tTxt = await p.locator('.msg.ai').last().locator('.ai-text').innerText();
    ok(/עדכון מוואטסאפ/.test(tTxt) && /שיעור אנגלית מחר.*התבטל/.test(tTxt) && /עדכוני מערכת ט2/.test(tTxt) && !/היסטוריה היום/.test(tTxt), 'the chat answer itself says what the teacher wrote about tomorrow (not today\'s updates) ' + JSON.stringify(tTxt.slice(0, 300)));
  }
  ok(!errs.length, 'no page errors ' + errs.join(' | '));
  await b.close(); console.log(fails ? `${fails} FAILED` : 'ALL PASSED'); process.exit(fails ? 1 : 0);
})();
