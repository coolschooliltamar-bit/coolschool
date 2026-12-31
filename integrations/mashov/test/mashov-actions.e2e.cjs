// 31.12: the actions in Mashov from Aluma's screens – student, parent of two, teacher, and one person with both roles.
// Invented accounts only (mock.js MOCK_USERS). One fresh server: ALUMA_BETA=1 MASHOV_MOCK=1 MASHOV_MOCK_CHANGES=1 node src/server.js
// Usage: node test/mashov-actions.e2e.cjs <screenshot dir> [student|file|parent|teacher|both|updates|regular] (PORT = another server, to run the parts together)
const { chromium } = require('playwright'); const path = require('path'), fs = require('fs'), os = require('os');
const PORT = process.env.PORT || 8790, ONLY = process.argv[3] || 'all', want = n => ['all', n].includes(ONLY);   // student | file | parent | teacher | both; 'regular' = a server WITHOUT ALUMA_BETA
const URL_ = `http://localhost:${PORT}/aluma-mashov/`, dir = process.argv[2] || os.tmpdir();
let fails = 0; const ok = (c, m, x = '') => { console.log((c ? 'ok   ' : 'FAIL ') + m + (c ? '' : ' ' + x)); if (!c) fails++; };
(async () => {
  const b = await chromium.launch({ env: { ...process.env, LC_ALL: 'C.UTF-8' } }), errors = [], outside = [];
  const open = async user => {
    const c = await b.newContext({ viewport: { width: 390, height: 844 }, locale: 'he-IL', acceptDownloads: true }); const p = await c.newPage(); p.setDefaultTimeout(9000);
    await c.request.post(`http://localhost:${PORT}/api/mashov/logout`, { headers: { 'content-type': 'application/json' }, data: {} }).catch(() => {});
    p.on('pageerror', e => errors.push(`${user}: ${e.message}`)); p.on('request', r => { if (!r.url().startsWith(`http://localhost:${PORT}`) && r.postData()) outside.push(r.postData()); });
    await p.goto(URL_); await p.fill('#mschool', '123456'); await p.fill('[name=username]', user); await p.fill('#mpass', 'x'); await p.uncheck('[name=ai]'); await p.click('#mgo'); await p.waitForSelector('#q', { timeout: 20000 });
    return p;
  };
  const page = async (p, t) => { await p.evaluate(() => document.querySelector('[data-go=mashov]').click()); await p.waitForSelector('.ma-page'); if (t) { await p.click(`[data-matab=${t}]`); } };
  const ask = async (p, q) => { await p.evaluate(() => { const n = document.getElementById('newchat'); n && n.click(); }); await p.waitForSelector('#q'); await p.fill('#q', q); await p.press('#q', 'Enter'); await p.waitForFunction(() => { const m = document.querySelectorAll('.msg.ai:not(.thinking)'); return m.length && !document.querySelector('.thinking') && !document.querySelector('.typing'); }, null, { timeout: 20000 }); await p.waitForTimeout(400); return p.locator('.msg.ai').last().innerText(); };
  const text = async (p, s = '#mabody') => p.locator(s).innerText();
  const shot = (p, n) => p.screenshot({ path: path.join(dir, `actions-${n}.png`), fullPage: true });
  const noWide = async (p, n) => ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `${n}: fits a phone's width`);

  // ---------- student ----------
  let p, a;
  if (want('student')) {
  p = await open('000000018');
  await page(p); ok((await p.locator('.ma-tab').allInnerTexts()).map(s => s.trim()).join('|') === 'הודעות|בקשות הצדקה|התנהגות ושינויי מערכת', 'student: only a student\'s sections'); ok(await p.locator('.ma-page h2 .beta-tag').count() === 1 && await p.title() === 'אלומה נסיונות', 'marked בטא, in the app אלומה נסיונות');
  await p.locator('.ma-item').first().click(); await p.waitForSelector('.ma-msg');
  ok(/להביא כובע ומים & כריך/.test(await text(p)) && !(await p.evaluate(() => window.__evil)), 'the full message, and nothing in it ran');
  ok(await p.locator('.ma-text a[href="https://example.org/tiyul"]').count() === 1, 'a link in it can be opened');
  const [dl] = await Promise.all([p.waitForEvent('download'), p.click('[data-file]')]); const got = [dl.suggestedFilename(), fs.readFileSync(await dl.path(), 'utf8').slice(0, 4)]; ok(got[0] === 'אישור הורים.pdf' && got[1] === '%PDF', 'the attachment is saved', got.join());
  await p.click('[data-reply]'); await p.fill('[data-body]', 'תודה, אביא'); await p.click('[data-next]');
  ok(/כך זה יישלח/.test(await text(p)) && /רינה אברהם/.test(await text(p)), 'a reply: the preview first'); await shot(p, 'reply');
  await p.click('[data-send]'); await p.waitForSelector('[data-undo]'); ok(/נשלח אל רינה אברהם/.test(await text(p)), 'the reply is sent after the approval');
  await p.click('[data-done]'); await p.waitForFunction(() => document.querySelectorAll('.ma-msg').length === 2); ok(/תודה, אביא/.test(await text(p)), 'it is in the conversation in Mashov');
  await p.click('[data-recall]'); await p.click('[data-y]'); await p.waitForSelector('.ma-ok'); ok(/ביטול השליחה/.test(await text(p)), 'taken back');
  await page(p, 'messages'); await p.click('[data-new]'); await p.waitForSelector('[data-people] .ma-item'); await p.fill('[data-find]', 'משה'); await p.click('[data-next]'); ok(/בחרו למי/.test(await text(p)), 'no recipient → said');
  await p.locator('[data-people] .ma-item').first().click(); await p.fill('[data-subject]', 'שאלה <b>'); await p.fill('[data-body]', 'מתי המבחן?'); await p.click('[data-next]');
  await p.click('[data-edit]'); ok(await p.inputValue('[data-body]') === 'מתי המבחן?' && await p.locator('[data-un]').count() === 1, 'edit keeps everything'); await p.click('[data-next]'); await p.click('[data-send]'); await p.waitForSelector('.ma-ok'); await noWide(p, 'messages');
  await page(p, 'requests'); await p.waitForSelector('.ma-row'); ok(/אושרה/.test(await text(p)) && /נדחתה/.test(await text(p)) && /לא מציג סיבה/.test(await text(p)), 'requests: the status, and no invented reason');
  await page(p, 'behaviour'); ok(/דורית לוין/.test(await text(p)) && /השתתפות פעילה/.test(await text(p)), 'changes and behaviour'); await shot(p, 'behaviour'); await noWide(p, 'behaviour');
  a = await ask(p, 'יש שינויים במערכת?'); ok(/מילוי מקום|מחליפ|דורית לוין/.test(a), 'chat: the changes come from Mashov', a);
  a = await ask(p, 'תפתחי את ההודעות'); await p.waitForSelector('.card.mact .ma-item'); ok(/ההודעות שלך/.test(a), 'chat: the messages open inside');
  await p.locator('.card.mact .ma-item').first().click(); await p.waitForSelector('.card.mact .ma-msg');
  ok(!(await p.evaluate(() => JSON.stringify(localStorage))).includes('להביא כובע'), 'the message text is not kept in the conversation');
  a = await ask(p, 'תשלחי הודעה למורה רינה'); await p.waitForSelector('.mact [data-find]'); ok(await p.inputValue('.mact [data-find]') === 'רינה', 'chat: writing, with the name searched');
  a = await ask(p, 'מה ההודעות?'); await p.locator('[data-annopen]').first().click(); await p.waitForSelector('.mact .ma-msg'); ok(true, 'the full message from the answer\'s card');
  await p.context().close();
  }
  // a file for a waiting request
  if (want('file')) {
  p = await open('000000018'); a = await ask(p, 'תבקשי הצדקה על החיסור'); await p.locator('.jev input').first().check(); await p.selectOption('.jreason', { index: 1 }); await p.fill('.jnote', 'הייתי חולה'); await p.click('[data-jgo]'); await p.click('[data-jsend]'); await p.waitForSelector('.jreq.done');
  a = await ask(p, 'מה קורה עם בקשת ההצדקה שלי?'); await p.waitForSelector('.mact .ma-row'); ok(/ממתינה/.test(await text(p, '.mact')), 'chat: the request just sent is waiting');
  await p.setInputFiles('[data-up]', { name: 'אישור.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF demo') }); await p.click('.mact [data-y]'); await p.waitForSelector('.mact .ma-ok'); ok(/📎 .*אישור\.pdf/.test(await text(p, '.mact')), 'the file is attached and seen in Mashov'); await shot(p, 'request');
  // the file in the form itself (31.12): chosen before sending, attached after Mashov saved the request
  await p.context().close(); p = await open('000000018'); a = await ask(p, 'תבקשי הצדקה על החיסור'); await p.locator('.jev input').last().check(); await p.selectOption('.jreason', { index: 1 }); await p.fill('.jnote', 'אישור מרופא');
  await p.setInputFiles('.jfinput', { name: 'ריק.pdf', mimeType: 'application/pdf', buffer: Buffer.from('') }); ok(/ריק/.test(await text(p, '.jmsg')), 'form: an empty file is refused');
  await p.setInputFiles('.jfinput', { name: 'רופא.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF demo') }); ok(/רופא\.pdf/.test(await text(p, '.jfname')) && await p.locator('.jfile .beta-tag').count() === 1, 'form: the file is shown, marked'); await shot(p, 'form-file'); await noWide(p, 'form-file');
  await p.click('[data-jgo]'); ok(/רופא\.pdf/.test(await text(p, '.card.justify')), 'form: the file is in the preview'); await p.click('[data-jback]'); ok(/רופא\.pdf/.test(await text(p, '.jfname')) && await p.inputValue('.jnote') === 'אישור מרופא', 'form: going back keeps the file and the words');
  await p.click('[data-jgo]'); await p.click('[data-jsend]'); await p.waitForFunction(() => /צורף ונשמר במשוב/.test(document.querySelector('.jmsg')?.innerText || '')); ok(true, 'form: sent, then the file attached and read again');
  await p.click('[data-molink]'); await p.waitForSelector('.mact .ma-row'); ok(/📎 .*רופא\.pdf/.test(await text(p, '.mact')), 'form: "מצב הבקשות" under it shows the file');
  a = await ask(p, 'כמה חיסורים יש לי?'); ok((await p.locator('.ma-links').innerText()).includes('מצב הבקשות'), 'absences: the requests are one tap away');
  a = await ask(p, 'מה ההודעות?'); await p.locator('.ma-links button', { hasText: 'הודעה חדשה' }).click(); await p.waitForSelector('.mact [data-find]'); ok(true, 'messages: a new one from the answer');
  await p.context().close();

  }
  // ---------- parent ----------
  if (want('parent')) {
  p = await open('222222226'); await p.waitForSelector('#kid');
  ok((await p.locator('#kid option').allInnerTexts()).join('|') === 'דנה לדוגמה|יואב לדוגמה', 'parent: both children'); ok(/גלית/.test(await p.locator('#view').innerText()), 'greets the parent');
  await p.waitForSelector('[data-remact]', { state: 'attached' }); await p.locator('.rem-strip [data-remact], #remind [data-remact]').first().evaluate(b => b.click()); await p.waitForSelector('#mabody [data-ans]'); ok(/טיול/.test(await text(p)), 'a trip that waits: from the reminder to the answer'); await p.evaluate(() => document.getElementById('newchat').click()); await p.waitForSelector('#q');
  await p.selectOption('#kid', { index: 0 });
  a = await ask(p, 'ציונים אחרונים'); ok(/דנה/.test(a) && !/חומר ואנרגיה/.test(a), 'the first child\'s grades', a);
  a = await ask(p, 'מה הציונים של יואב?'); ok(/64/.test(a) && /יואב/.test(a), 'naming the other child → their grades', a); ok(await p.inputValue('#kid') === await p.locator('#kid option').nth(1).getAttribute('value'), 'and the bar shows them'); await shot(p, 'parent');
  a = await ask(p, 'לאשר את הטיול'); await p.waitForSelector('.mact .ma-row'); ok(/טיול שנתי/.test(await text(p, '.mact')) && /המועד לתשובה עבר/.test(await text(p, '.mact')), 'the trips');
  await p.click('.mact [data-ans]'); await p.locator('.mact input[type=radio]').first().check(); await p.click('.mact [data-next]'); ok(/חסרה תשובה/.test(await text(p, '.mact')), 'a missing answer is said');
  await p.fill('.mact [data-q]', '03-0000000'); await p.click('.mact [data-next]'); ok(/כך זה יישלח/.test(await text(p, '.mact')) && /יואב/.test(await text(p, '.mact')), 'the preview says which child'); await shot(p, 'trip');
  await p.click('.mact [data-send]'); await p.waitForSelector('.mact .ma-ok'); ok(/מאשר/.test(await text(p, '.mact')), 'approved, read again from Mashov');
  await p.selectOption('#kid', { index: 0 }); await page(p, 'activities'); await p.waitForSelector('#mabody .ma-row'); ok(/מחכה לתשובה/.test(await text(p)), 'the other child is still waiting');
  await p.waitForTimeout(500); ok(!(await p.locator('#marole').count()), 'not a teacher → no switch button');
  ok((await p.evaluate(() => Object.keys(localStorage).filter(k => k.startsWith('aluma-mashov-roles:')).map(k => localStorage[k]))).join() === 'no', 'remembered: not asked again');
  await page(p, 'messages'); ok(/של חשבון ההורה/.test(await text(p)), 'the parent\'s own messages');
  await p.context().close();

  }
  // ---------- teacher ----------
  if (want('teacher')) {
  p = await open('333333334'); ok(!(await p.locator('#kid').count()) && /אורן/.test(await p.locator('#view').innerText()), 'teacher: in');
  a = await ask(p, 'מה הממוצע שלי?'); ok(/חשבון מורה/.test(a), 'no personal grades for a teacher', a);
  a = await ask(p, 'מה יש לי היום?'); if (await p.locator('.card.list, .card.sched').count()) ok((await p.locator('.ma-links').innerText()).includes('רישום נוכחות'), 'the day: attendance is one tap away');
  a = await ask(p, 'לרשום נוכחות'); await p.waitForSelector('.mact .ma-item'); ok(/מילוי מקום/.test(await text(p, '.mact')), 'the day, with a fill-in');
  await p.locator('.mact .ma-item').first().click(); await p.waitForSelector('.ma-stu'); await p.locator('.ma-stu').first().locator('[data-k]').first().click(); await p.locator('.ma-stu').nth(1).locator('select').selectOption({ index: 1 });
  await p.fill('[data-topic]', 'הכנסת'); await p.fill('[data-hw]', 'עמוד 12'); await shot(p, 'lesson'); await noWide(p, 'lesson'); await p.click('.mact [data-next]');
  const pv = await text(p, '.mact'); ok(/אלון/.test(pv) && /חיסור/.test(pv) && /השתתפות פעילה/.test(pv) && /עמוד 12/.test(pv), 'the preview', pv); await p.click('[data-save]'); await p.waitForSelector('.mact .ma-ok');
  await p.click('[data-again]'); await p.waitForSelector('.ma-stu'); ok(/כבר דווח/.test(await text(p, '.mact')) && await p.inputValue('[data-topic]') === 'הכנסת' && await p.locator('.ma-stu [aria-pressed=true]').count() === 1, 'saved, as Mashov has it');
  ok(!(await p.evaluate(() => JSON.stringify(localStorage))).includes('דמיוני'), 'student names are not kept in Aluma');
  await p.click('[data-back]'); await p.waitForSelector('[data-n]'); await p.click('[data-n]'); await p.waitForTimeout(300); ok(await p.locator('.mact .ma-item:not([disabled])').count() === 0, 'a future lesson cannot be reported');
  await p.context().close();

  }
  // ---------- both roles ----------
  if (want('both')) {
  p = await open('444444442'); await page(p); await p.waitForSelector('#marole', { timeout: 8000 }); await p.click('#marole'); await p.waitForFunction(() => /מעבר לחשבון ההורה/.test(document.querySelector('#marole')?.innerText || ''), null, { timeout: 15000 });
  ok(await p.locator('[data-matab=lessons]').count() === 1 && !(await p.locator('#kid').count()), 'parent → teacher'); ok(await p.locator('#acctrole').count() === 1, 'the switch is also in the account menu'); await shot(p, 'both');
  await p.click('#marole'); await p.waitForSelector('#kid'); ok(await p.locator('[data-matab=activities]').count() === 1, 'and back');
  await p.context().close();
  }
  if (want('updates')) {
    p = await open('000000018'); const asked = []; await p.route(/\/app\/versions/, r => { asked.push(r.request().url()); return r.fulfill({ json: { versions: [{ id: 'a'.repeat(24), app: 'windows-beta', version: '2099.0101.1000', notes: 'חדש', size: 120e6, sha256: '', at: new Date().toISOString(), file: 'Aluma-Beta.exe' }] }, headers: { 'Access-Control-Allow-Origin': '*' } }); });
    await p.evaluate(() => document.querySelector('[data-acct=settings]').click()); await p.locator('[data-spage=updates]').click(); await p.waitForSelector('#appvers .appver'); const u = await text(p, '#view');
    ok(/עדכוני גרסאות בטא/.test(u) && /EXE/.test(u) && asked.every(x => /beta=1/.test(x)), 'updates: the beta versions page', u); ok(/Aluma-Beta\.exe$/.test(await p.locator('#appvers .appver a').first().getAttribute('href')), 'updates: an EXE to download'); await shot(p, 'updates'); await p.context().close();
  }
  // the regular app: none of it (aluma/js/beta.js) – run with a server that has no ALUMA_BETA
  if (ONLY === 'regular') {
    p = await open('222222226'); ok(!(await p.locator('#kid, [data-go=mashov], .beta-tag').count()), 'regular: no actions, no child picker, no mark');
    a = await ask(p, 'מה ההודעות?'); ok(!(await p.locator('[data-annopen], .mact, .ma-links, [data-remact], #acctrole').count()), 'regular: message cards as before'); a = await ask(p, 'ציונים אחרונים'); ok(/מבחן/.test(a), 'regular: grades as before', a);
    a = await ask(p, 'תשלחי הודעה למורה'); ok(/לא שולחת הודעות חופשיות/.test(a), 'regular: says what it said before', a);
    a = await ask(p, 'יש שינויים במערכת?'); ok(!/דורית/.test(a), 'regular: no Mashov changes', a); await p.context().close();
    const c = await b.newContext(), r = await (await c.newPage()).request.post(`http://localhost:${PORT}/api/mashov/login`, { data: { username: '333333334', password: 'x', app: 'students' } }); ok(!r.ok(), 'regular: the staff login is not tried'); await c.close();
  }
  ok(!outside.some(x => /דמיוני|להביא כובע/.test(x)), 'no message text or student name was sent anywhere else');
  ok(!errors.length, 'no page errors', errors.join(' | ')); await b.close(); console.log(fails ? `${fails} FAILED` : 'ALL PASSED'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('FAIL crashed ' + e.message); process.exit(1); });
