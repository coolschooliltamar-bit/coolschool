// Class timetables (22.12): the class's timetable that a teacher / developer / admin uploaded is the default of everyone
// in the class; the settings choose another one; a developer uploads for a class; the admin page shows "בקרת מורים".
// Aluma's server is faked here (Playwright routes) – nothing reaches the real one.
// Usage: MASHOV_MOCK=1 node src/server.js &  node test/class-timetable.e2e.cjs
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch(); let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
  const c = await b.newContext({ viewport: { width: 1200, height: 900 } });
  const p = await c.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  // the fake server: one class timetable for ט2 of school 111111, a developer role, the admin's list
  const days = [0, 1, 2, 3, 4];
  const store = { '111111|ט2': { plan: { lessons: days.flatMap(d => [{ day: d, lesson: 1, start: '08:00', end: '08:45', subject: 'אסטרונומיה', info: 'מורה מבית הספר' }]), days }, name: 'מערכת ט2.xlsx', cls: 'ט׳2', by: 'מורה', at: '2026-12-22T10:00:00Z' } };
  const puts = [];
  await p.route('**/gemini/**', async r => {
    const u = new URL(r.request().url()), path = u.pathname.replace(/^\/gemini/, ''), body = JSON.parse(r.request().postData() || '{}');
    const json = o => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(o) });
    if (path === '/roles/me') return json({ role: 'dev', whatsapp: null });
    if (path === '/tt/get') { const k = `${body.semel}|${String(body.cls).replace(/[\s"'׳״`\-/.]/g, '')}`; return json(store[k] || { plan: null }); }
    if (path === '/tt/put') { puts.push(body); return json({ ok: true, lessons: body.plan.lessons.length }); }
    if (path === '/admin/tt/list') return json({ teachers: [{ idh: 'h1', hint: '••••••018', name: 'מורה לדוגמה', semel: '111111', status: 'ok', uploads: 2, last_at: '2026-12-22T10:00:00Z' }],
      classes: [{ semel: '111111', cls: 'ט2', clsName: 'ט׳2', name: 'מערכת ט2.xlsx', by: 'מורה', byHint: '••••••018', at: '2026-12-22T10:00:00Z', lessons: 5 }] });
    return r.abort();
  });
  await p.goto('http://127.0.0.1:8790/aluma-mashov/'); await p.waitForSelector('#mlogin');
  await p.fill('#mschool', '111111'); await p.fill('[name=username]', '000000018'); await p.fill('#mpass', 'x');
  await p.click('#mgo'); await p.waitForSelector('#q'); await p.waitForTimeout(1500);

  // 1. the student's class timetable (ט׳2 of school 111111) is the default
  await p.fill('#q', 'מה יש לי מחר?'); await p.keyboard.press('Enter'); await p.waitForTimeout(2500);
  const ans = await p.innerText('#chat');
  ok(/אסטרונומיה/.test(ans) || /אין לימודים|שבת|שישי/.test(ans), 'by default the timetable the school uploaded for the class');
  ok(/המערכת שבית הספר העלה לכיתה/.test(ans) || /אין לימודים|שבת|שישי/.test(ans), 'and it says where it comes from');

  // 2. settings: the line about the school's timetable, the choice, and the developer's upload
  await p.click('#mebtn'); await p.click('[data-acct="settings"]'); await p.click('[data-spage="mashov"]');
  await p.waitForSelector('#ttsource');
  const view = await p.innerText('#view');
  ok(/כנראה שהיא מדויקת יותר מהמערכת שבמשוב/.test(view), 'the settings say a timetable the school publishes is probably more accurate than Mashov\'s');
  ok(/בית הספר העלה מערכת לכיתה ט׳2/.test(view), 'and which class timetable there is');
  await p.selectOption('#ttsource', 'mashov'); await p.waitForTimeout(300);
  ok(/משוב/.test(await p.innerText('#view')) && !/המערכת שבית הספר העלה לכיתה ט׳2\n/.test(await p.innerText('.sgroup')), 'choosing Mashov\'s timetable');
  const choice = await p.evaluate(() => Object.keys(localStorage).filter(k => k.startsWith('aluma-timetable-source:')).map(k => localStorage.getItem(k)));
  ok(choice[0] === 'mashov', 'the choice is kept on this device');
  await p.selectOption('#ttsource', 'auto');
  ok(await p.locator('#ttclassfile').count() === 1, 'a developer sees "העלאת מערכת לכיתה"');
  await p.fill('#ttcls', 'ט׳3');
  const csv = `שיעור,ראשון,שני,שלישי\n1 08:00-08:45,ביולוגיה,כימיה,פיזיקה\n`;
  await p.setInputFiles('#ttclassfile', { name: 'ט3.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) });
  await p.waitForFunction(() => /עלתה|err/.test((document.querySelector('#ttupmsg') || {}).innerHTML || ''), null, { timeout: 8000 }).catch(() => {});
  ok(/המערכת של כיתה ט׳3 עלתה/.test(await p.innerText('#ttupmsg')), 'uploaded for ט׳3');
  ok(puts.length === 1 && puts[0].semel === '111111' && puts[0].cls === 'ט׳3' && puts[0].plan.lessons.length === 3 && puts[0].id === 'm:000000018', 'sent with the school code from Mashov, the class and the lessons');

  // 3. the admin page: "בקרת מורים"
  await p.evaluate(() => sessionStorage.setItem('aluma-admin', JSON.stringify({ token: 'x', exp: Date.now() + 3600e3, master: true })));
  await p.reload(); await p.waitForSelector('#q');       // the menu is built with the admin token now in this tab
  await p.click('#mebtn'); await p.click('[data-acct="admin"]');
  await p.waitForSelector('#ttadmin', { timeout: 8000 }).catch(() => {});
  await p.waitForFunction(() => /מורה לדוגמה/.test((document.querySelector('#ttadmin') || {}).textContent || ''), null, { timeout: 8000 }).catch(() => {});
  const adm = await p.innerText('#ttadmin').catch(() => '');
  ok(/מורה לדוגמה/.test(adm) && /חסימה/.test(adm) && /ט׳2/.test(adm) && /מחיקה/.test(adm), 'admin: the teachers (block) and the class timetables (delete)');
  ok(!errs.length, 'no page errors' + (errs.length ? ': ' + errs.join(' | ') : ''));
  await b.close(); process.exit(fails ? 1 : 0);
})();
