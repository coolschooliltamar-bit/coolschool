// Settings → משוב → "מערכת שעות מקובץ": upload a weekly timetable (CSV here; xlsx is checked in aluma/tests/timetable-file-test.mjs)
// and it replaces Mashov's fixed timetable. Usage: MASHOV_MOCK=1 node src/server.js &  node test/timetable-file.e2e.cjs
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch(); let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
  const c = await b.newContext({ viewport: { width: 1200, height: 900 } });
  const p = await c.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.route('**/gemini/**', r => r.abort());
  await p.goto('http://127.0.0.1:8790/aluma-mashov/'); await p.waitForSelector('#mlogin');
  await p.fill('#mschool', '123456'); await p.fill('[name=username]', '000000018'); await p.fill('#mpass', 'x');
  await p.click('#mgo'); await p.waitForSelector('#q');
  await p.click('#mebtn'); await p.click('[data-acct="settings"]'); await p.click('[data-spage="mashov"]');
  await p.waitForSelector('#ttfile', { state: 'attached' });
  ok(/המערכת שלי מקובץ Excel/.test(await p.innerText('#view')), 'settings → משוב: the timetable-from-a-file section');
  const days = ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי'];
  const csv = `שיעור,${days.join(',')}\n1 08:00-08:45,${days.map(() => 'גאוגרפיה').join(',')}\n2 08:50-09:35,${days.map(() => '"ביולוגיה\nמורה מהקובץ"').join(',')}\n`;
  await p.setInputFiles('#ttfile', { name: 'מערכת.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) });
  await p.waitForFunction(() => /נמצאו \d+ שיעורים/.test((document.querySelector('#ttmsg') || {}).textContent || ''), null, { timeout: 8000 }).catch(() => {});
  ok(/נמצאו 10 שיעורים/.test(await p.innerText('#view')), 'the file is read: 10 lessons');
  ok(/שמורה/.test(await p.innerText('#view')), 'the section shows it is kept');
  await p.reload();                                   // the app opens on the chat again (the Mashov session is kept)
  await p.waitForSelector('#q');
  await p.fill('#q', 'מה יש לי מחר?'); await p.keyboard.press('Enter'); await p.waitForTimeout(2500);
  const ans = await p.innerText('#chat');
  ok(/גאוגרפיה/.test(ans) && /מערכת שעות מקובץ/.test(ans) || /אין לימודים|שבת|שישי/.test(ans), 'the timetable answer comes from the file');
  ok(!/היסטוריה/.test(ans.split('מה יש לי מחר?').pop()), 'Mashov\'s fixed lessons are not in it');
  // delete → Mashov again
  await p.click('#mebtn'); await p.click('[data-acct="settings"]'); await p.click('[data-spage="mashov"]');
  await p.click('#ttdel');
  ok(!/שמורה/.test(await p.innerText('#view')), 'deleted: back to Mashov\'s timetable');
  ok(!errs.length, 'no page errors' + (errs.length ? ': ' + errs.join(' | ') : ''));
  await b.close(); process.exit(fails ? 1 : 0);
})();
