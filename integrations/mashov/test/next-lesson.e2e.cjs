// "מה השיעור הבא" and the marks of the lessons that are over, by the clock – also when Aluma has been open for hours (30.12).
// Usage: MASHOV_MOCK=1 node src/server.js & node test/next-lesson.e2e.cjs <screenshot dir>
const { chromium, devices } = require('playwright');
(async () => {
  const b = await chromium.launch(); let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
  const day = new Date(); while (day.getDay() > 4) day.setDate(day.getDate() + 1);           // a school day (the mock has 5 days)
  const at = (h, m) => { const d = new Date(day); d.setHours(h, m, 0, 0); return d; }, errs = [];
  const p = await (await b.newContext({ ...devices['Pixel 7'] })).newPage(); p.on('pageerror', e => errs.push(e.message)); await p.route('**/gemini/**', r => r.abort());
  await p.clock.install({ time: at(7, 30) });
  const ask = async q => { const n = await p.locator('.msg.ai').count(); await p.fill('#q', q); await p.press('#q', 'Enter'); for (let i = 0; i < 60; i++) { await p.clock.runFor(200); await new Promise(r => setTimeout(r, 30)); if (await p.locator('.msg.ai').count() > n && !await p.locator('.steps .run').count() && await p.locator('.msg.ai').last().locator('.card').count()) break; } return p.locator('.msg.ai').last(); };
  const marks = m => m.locator('.card .row').evaluateAll(x => x.map(r => r.classList.contains('past') ? 'past' : r.classList.contains('cur') ? 'cur' : '-').join(','));
  await p.goto('http://127.0.0.1:8790/aluma-mashov/'); await p.waitForSelector('#mlogin');
  await p.fill('#mschool', '123456'); await p.fill('[name=username]', '000000018'); await p.fill('#mpass', 'x'); await p.locator('[name=ai]').uncheck().catch(() => {}); await p.click('#mgo');
  for (let i = 0; i < 100 && !await p.locator('#q').count(); i++) { await p.clock.runFor(200); await new Promise(r => setTimeout(r, 50)); }
  let m = await ask('מה השיעור הבא?'), t = await m.innerText();
  ok(/08:00/.test(t) && /מתמטיקה/.test(t), '07:30 the first lesson: ' + t.split('\n').find(x => /הבא/.test(x))); ok(await marks(m) === '-,-,-', '07:30 nothing is marked: ' + await marks(m));
  await p.clock.pauseAt(at(9, 0)); await p.clock.runFor(31000);                                // Aluma stays open
  ok(await marks(m) === 'past,cur,-', '09:00 the same card is marked by itself: ' + await marks(m));
  m = await ask('מה השיעור הבא?'); t = await m.innerText();
  ok(/השיעור הבא: היום ב-09:50 – היסטוריה/.test(t), '09:00 the next lesson, not the first: ' + t.split('\n').find(x => /הבא:/.test(x))); ok(await marks(m) === 'past,cur,-', '09:00 marks in a new answer: ' + await marks(m));
  await p.click('#schedbtn'); const top = await p.locator('.sched-l li').evaluateAll(x => x.map(r => r.classList.contains('past') ? 'past' : r.classList.contains('cur') ? 'cur' : '-').join(',')); ok(top === 'past,cur,-', 'the same as the top bar: ' + top); await p.click('#schedclose');
  if (process.argv[2]) await p.screenshot({ path: process.argv[2] + '/next-lesson.png' });
  m = await ask('מה יש לי היום?'); ok(await marks(m) === 'past,cur,-', '"what do I have today" is marked too');
  ok(!errs.length, 'no page errors ' + errs.join(' | '));
  await b.close(); console.log(fails ? `${fails} FAILED` : 'ALL PASSED'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('FAIL', e.message); process.exit(1); });
