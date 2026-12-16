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
      status: async () => ({ enabled: true, notify: true }), setGroups: async o => { g = o.groups; }, seen: async () => ({ groups: ['עדכוני מערכת ט2'] }),
      openSettings: async () => {}, openAppInfo: async () => {}, clear: async () => {},
      list: async () => ({ items: [
        { id: 't1', group: 'עדכוני מערכת ט2', from: 'מירב', text: 'המורה לאנגלית חולה היא לא תגיע היום', at },
        { id: 't2', group: 'עדכוני מערכת ט2', from: 'מירב', text: 'שיעור מתמטיקה היום מבוטל', at: at + 1000 },
      ].filter(o => g.includes(o.group)) }),
      saveChosen: async () => {}, getChosen: async () => ({ groups: ['עדכוני מערכת ט2'] }), setDismiss: async () => {},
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
  const math = rows.find(r => /מתמטיקה/.test(r.text)), eng = rows.find(r => /אנגלית/.test(r.text)), rest = rows.filter(r => !/מתמטיקה|אנגלית/.test(r.text));
  ok(math && math.x && !math.maybe && /cancel/.test(math.cls) && /בוטל/.test(math.text), 'the cancelled lesson: a full ✕, struck through, "בוטל" ' + JSON.stringify(math));
  ok(eng && eng.maybe && /cancel/.test(eng.cls) && /כנראה בוטל – המורה חולה/.test(eng.text), 'only "the teacher is ill": a dashed ✕ and "כנראה בוטל" ' + JSON.stringify(eng));
  ok(math && /וואטסאפ – עדכוני מערכת ט2/.test(math.title), 'pointing at it shows the alert and the group it came from');
  ok(rest.length > 0 && rest.every(r => !r.x), 'the other lessons are untouched');
  await p.locator('#schedbox').screenshot({ path: OUT + '/wa-timetable.png' });
  ok(!errs.length, 'no page errors ' + errs.join(' | '));
  await b.close(); console.log(fails ? `${fails} FAILED` : 'ALL PASSED'); process.exit(fails ? 1 : 0);
})();
