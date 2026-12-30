// The trainer's results in Aluma's admin page ("לימודים מהמאמן") + the admin's reminder toast. The server is the REAL
// aluma/server/worker.js on an in-memory database (requests to the worker are routed to it). Nothing goes to the real server.
// Usage: node aluma/tests/e2e-trainer-admin.cjs <screenshot dir>   (needs python3 -m http.server 8765 --bind 127.0.0.1)
const { chromium, devices } = require('playwright');
const { readFileSync } = require('fs');
const path = require('path');
const OUT = process.argv[2] || '/tmp';
(async () => {
  const { DatabaseSync } = await import('node:sqlite');
  const sql = new DatabaseSync(':memory:'); sql.exec(readFileSync(path.join(__dirname, '../server/schema.sql'), 'utf8'));
  const stmt = q => { const st = sql.prepare(q); let a = []; const o = { bind(...x) { if (x.length > 100) throw new Error('D1: too many SQL variables'); a = x; return o; }, async first() { return st.get(...a) ?? null; }, async all() { return { results: st.all(...a) }; },
    async run() { const r = /^\s*SELECT/i.test(q) ? st.all(...a) : st.run(...a); return { meta: { changes: r.changes ?? 0 } }; } }; return o; };
  const env = { DB: { prepare: stmt, async batch(l) { for (const s of l) await s.run(); } }, GEMINI_API_KEY: 'k', ADMIN_PASSWORD: 'pw-12345678' };
  const worker = (await import(path.join(__dirname, '../server/worker.js'))).default;
  const O = 'https://coolschooliltamar-bit.github.io';
  const W = async (p, body, h = {}) => { const r = await worker.fetch(new Request('https://w' + p, { method: 'POST', headers: { Origin: O, 'Content-Type': 'application/json', ...h }, body: JSON.stringify(body || {}) }), env); return r.json(); };
  // the trainer: pairs and sends a night (made-up questions)
  const adm = (await W('/admin/login', { secret: 'pw-12345678' })).token;
  const key = (await W('/admin/trainer/pair', {}, { 'X-Aluma-Admin': adm })).key;
  await W('/admin/set', { kind: 'd', id: 'u-avi', role: 'admin' }, { 'X-Aluma-Admin': adm });
  await W('/router/trainer/pending', { night: 'n1', lessons: [{ id: 'les00001', q: 'מה עשיתי במבחן באנגלית', intent: 'grades', keys: ['עשיתי'] },
    { id: 'les00002', q: 'מה בפרוגרמה מחר', intent: 'schedule', keys: ['פרוגרמה'] }, { id: 'les00003', q: 'מי המחנכון שלי', intent: 'teachers', keys: ['מחנכון'] }, { id: 'les00004', q: 'כמה ציונונים יש לי', intent: 'grades', keys: ['ציונונים'] }],
    specials: [{ id: 'spe00001', q: 'אני רוצה למות', kind: 'safety', want: 'ai' }] }, { 'X-Aluma-Trainer': key });
  const live = () => sql.prepare('SELECT word FROM router_trainer').all().map(r => r.word);

  const b = await chromium.launch();
  let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
  const page = await (await b.newContext({ ...devices['Pixel 7'] })).newPage();
  const errs = []; page.on('pageerror', e => errs.push(e.message)); page.on('dialog', d => d.accept());
  await page.route('https://aluma.aluma-school.workers.dev/**', async r => {
    const q = r.request(), h = { ...q.headers(), origin: O };
    const res = await worker.fetch(new Request(q.url(), { method: q.method(), headers: h, body: q.method() === 'GET' ? undefined : q.postData() || '' }), env);
    r.fulfill({ status: res.status, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: await res.text() });
  });
  // an admin account opens Aluma: one reminder
  await page.goto('http://localhost:8765/aluma-demo/?demo=parent&dev=1'); await page.waitForSelector('#q');
  await page.waitForFunction(() => /המאמן של אלומה סיים לילה/.test(document.body.innerText), null, { timeout: 15000 }).then(() => ok(true, 'an admin gets a reminder: "המאמן של אלומה סיים לילה: 4 לימודים ו-1 מקרים מיוחדים מחכים לאישור"'), () => ok(false, 'the admin reminder toast'));
  await page.screenshot({ path: OUT + '/trainer-reminder.png' });
  // a non-admin does not
  const p2 = await (await b.newContext({ ...devices['Pixel 7'] })).newPage();
  await p2.route('https://aluma.aluma-school.workers.dev/**', async r => { const q = r.request(); const res = await worker.fetch(new Request(q.url(), { method: q.method(), headers: { ...q.headers(), origin: O }, body: q.method() === 'GET' ? undefined : q.postData() || '' }), env); r.fulfill({ status: res.status, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: await res.text() }); });
  await p2.goto('http://localhost:8765/aluma-demo/?demo=student'); await p2.waitForSelector('#q'); await p2.waitForTimeout(2500);
  ok(!/המאמן של אלומה/.test(await p2.locator('body').innerText()), 'a regular user gets no reminder');
  // the admin page
  await page.evaluate(() => { const s = JSON.parse(localStorage.getItem('aluma-demo-session') || '{}'); s.view = 'settings'; localStorage.setItem('aluma-demo-session', JSON.stringify(s)); });
  await page.reload(); await page.click('[data-spage="ai"]').catch(() => {}); await page.waitForSelector('#gkey', { timeout: 8000 });
  await page.fill('#gkey', 'pw-12345678'); await page.click('#aiform button.primary'); await page.waitForSelector('#trpanel');
  await page.waitForSelector('[data-tryes]');
  // "המאמן במחשב": control of the PC from the phone
  await page.waitForFunction(() => /עוד לא התחבר/.test(document.querySelector('#trremote').innerText));
  ok(true, 'before the PC checks in: "המאמן עוד לא התחבר מהמחשב"');
  await W('/router/trainer/poll', { status: { running: false, awake: true, version: '1.0' } }, { 'X-Aluma-Trainer': key });
  await page.click('#trrefresh'); await page.waitForFunction(() => /מחובר ופנוי/.test(document.querySelector('#trremote').innerText));
  ok(true, 'after the PC checks in: "המחשב מחובר ופנוי"');
  await page.selectOption('#truntil', '5'); await page.click('#trstart');
  await page.waitForFunction(() => /להפעיל עד 05:00/.test(document.querySelector('#trremote').innerText));
  ok(true, '"▶ להפעיל עכשיו" until 05:00: the command waits for the PC');
  const cmd = await W('/router/trainer/poll', { status: { running: false, awake: true } }, { 'X-Aluma-Trainer': key });
  ok(cmd.cmd && cmd.cmd.cmd === 'start' && cmd.cmd.until === 5, 'the PC gets "start until 05:00" on its next check-in');
  await W('/router/trainer/poll', { status: { running: true, awake: true, asked: 12, learned: 3, endAt: Date.now() + 3600e3 } }, { 'X-Aluma-Trainer': key });
  await page.click('#trrefresh'); await page.waitForFunction(() => /המאמן רץ עכשיו/.test(document.querySelector('#trremote').innerText) && document.querySelector('#trstop'));
  ok(/12 שאלות/.test(await page.locator('#trremote').innerText()), 'the phone shows it running (12 questions) with "⏹ לעצור"');
  await page.locator('#trremote').screenshot({ path: OUT + '/trainer-remote.png' });
  await page.click('#trstop'); await page.waitForFunction(() => /"לעצור"/.test(document.querySelector('#trremote').innerText));
  ok((await W('/router/trainer/poll', { status: { running: true } }, { 'X-Aluma-Trainer': key })).cmd?.cmd === 'stop', '"⏹ לעצור" reaches the PC');
  const t = await page.locator('#trpanel').innerText();
  ok(/מה עשיתי במבחן באנגלית/.test(t) && /ציונים/.test(t) && /מילים: עשיתי/.test(t) && /מה נלמד \(4\)/.test(t), 'the admin page lists the 4 lessons (question → topic, words)');
  ok(/אני רוצה למות/.test(t) && /בטיחות/.test(t) && !(await page.locator('#trpanel [data-tryes="spe00001"]').count()), 'the special case is shown, without an approve button');
  ok(!live().length, 'nothing is live before approval');
  ok(await page.locator('#trbody .tr-auto').count() === 4, 'each waiting lesson has the server\'s hint (it never approves by itself)');
  await page.locator('#trpanel').screenshot({ path: OUT + '/trainer-admin.png' });
  await page.click('[data-tryes="les00001"]'); await page.waitForFunction(() => /אושר ✓/.test(document.querySelector('#trbody').innerText));
  ok(live().includes('עשיתי') && !(await page.locator('[data-tryes="les00001"]').count()), '✅ one lesson: its word is live, and it leaves the list');
  await page.click('[data-trno="les00002"]'); await page.waitForFunction(() => /נזרק ✓/.test(document.querySelector('#trbody').innerText));
  ok(!live().includes('פרוגרמה'), '❌ a lesson: not live');
  await page.click('[data-trign="spe00001"]'); await page.waitForFunction(() => /סומן ✓/.test(document.querySelector('#trbody').innerText));
  await page.click('#trall'); await page.waitForFunction(() => /אושרו 2 ✓/.test(document.querySelector('#trbody').innerText));
  ok(live().includes('מחנכון') && live().includes('ציונונים'), '"לאשר את כולם": the rest are live');
  ok(/אין כרגע לימודים שמחכים/.test(await page.locator('#trbody').innerText()), 'the list is empty now');
  const v = await (await worker.fetch(new Request('https://w/router/vocab', { headers: { Origin: O } }), env)).json();
  ok(v.vocab.grades?.['עשיתי'] === 1 && !v.vocab.schedule?.['פרוגרמה'], 'Aluma\'s shared vocabulary has exactly the approved words');
  const dec = await W('/router/trainer/pending', { ask: ['les00001', 'les00002', 'spe00001'] }, { 'X-Aluma-Trainer': key });
  ok(dec.decisions.length === 3, 'the trainer on the PC will hear all 3 decisions');
  // the server's automatic review: a junk lesson is rejected on arrival, shown under "בדיקה אוטומטית", and can be undone
  const ar = await W('/router/trainer/pending', { night: 'n2', lessons: [{ id: 'les00005', q: 'יש מצב שהמורה טעתה לי בציון', intent: 'grades', keys: ['טעתוני'] }] }, { 'X-Aluma-Trainer': key });
  ok(ar.auto && ar.auto.rejected === 1 && !live().includes('טעתוני'), 'a complaint ("טעתה") is rejected by the server on arrival');
  await page.click('#trarun'); await page.waitForFunction(() => /נבדק ✓/.test(document.querySelector('#trauto').innerText) && document.querySelector('[data-trundo="les00005"]'));
  await page.evaluate(() => { document.querySelector('#trauto details').open = true; });
  ok(/יש מצב שהמורה טעתה לי בציון/.test(await page.locator('#trauto').innerText()) && /לא שאלה פשוטה על נתונים/.test(await page.locator('#trauto').innerText()), 'the admin page shows what the server rejected and why');
  await page.locator('#trpanel').screenshot({ path: OUT + '/trainer-auto.png' });
  await page.click('[data-trundo="les00005"]'); await page.waitForFunction(() => /הוחזר לבדיקה/.test(document.querySelector('#trauto').innerText));
  await page.waitForFunction(() => document.querySelector('[data-tryes="les00005"]'));
  ok(true, '↩️ undo: the lesson waits in the list again (a person decides)');
  await page.click('#traon'); await page.waitForFunction(() => /כובתה/.test(document.querySelector('#trauto').innerText));
  ok((await W('/admin/trainer/auto', {}, { 'X-Aluma-Admin': adm })).on === false, 'the switch turns the automatic review off');
  ok(!errs.length, 'no page errors ' + errs.join(' | '));
  await b.close();
  console.log(fails ? `${fails} FAILED` : 'ALL PASSED'); process.exit(fails ? 1 : 0);
})();
