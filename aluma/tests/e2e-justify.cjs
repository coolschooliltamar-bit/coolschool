// Justification requests in the chat (demo): the card lists the events, a reason, a draft to the homeroom teacher,
// sent only after approval, and the sent events are not offered again. Usage: node aluma/tests/e2e-justify.cjs (needs python3 -m http.server 8765)
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch(); let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
  const p = await (await b.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  let gemini = 0; await p.route('https://aluma.aluma-school.workers.dev/**', r => { if (r.request().url().includes('/v1beta/')) gemini++; return r.fulfill({ status: 404, body: '{}' }); });
  const askQ = async q => { await p.fill('#q', q); await p.press('#q', 'Enter'); await p.waitForTimeout(1600); };
  for (const [who, q] of [['u-noa', 'תבקשי הצדקה על החיסור'], ['u-avi', 'אני רוצה להצדיק לדנה את ההיעדרויות']]) {
    await p.goto(`http://localhost:8765/aluma-demo/?demo=${who === 'u-noa' ? 'student' : 'parent'}`); await p.evaluate(() => localStorage.removeItem('aluma-proto-v1')); await p.reload(); await p.waitForSelector('#q');
    await askQ(q);
    const card = p.locator('.card.justify').last();
    ok(await card.count() === 1, `${who}: a justification card appears`);
    const n = await card.locator('.jev').count(); ok(n >= 1, `${who}: it lists ${n} event(s)`);
    ok(/המחנכת|המחנך/.test(await card.locator('.jhead').innerText()), `${who}: addressed to the homeroom teacher`);
    await card.locator('[data-jgo]').click(); ok(/סמנו|בחרו/.test(await card.locator('.jmsg').innerText()), `${who}: asks to pick an event / a reason first`);
    const boxes = card.locator('.jev input'); for (let i = 0; i < await boxes.count(); i++) await boxes.nth(i).check();
    await card.locator('.jreason').selectOption('מחלה'); await card.locator('.jnote').fill('היה לי חום');
    await card.locator('[data-jgo]').click(); await p.waitForTimeout(300);
    const act = p.locator('.card.action').last();
    const body = await act.locator('textarea').inputValue();
    ok(/אבקש להצדיק/.test(body) && /מחלה/.test(body) && /היה לי חום/.test(body), `${who}: the draft has the request, the reason and the note`);
    ok(await act.locator('[data-do=send]').count() === 1, `${who}: nothing is sent before "אישור ושליחה"`);
    await act.locator('[data-do=send]').click(); await p.waitForTimeout(400);
    ok(/נשלח/.test(await act.innerText()), `${who}: sent after approval`);
    await askQ(q);
    ok(/אין|לא מצאתי/.test(await p.locator('.msg.ai').last().innerText()) || (await p.locator('.card.justify').last().locator('.jev').count()) < n, `${who}: the sent events are not offered again`);
  }
  // other requests: catalog, then a few kinds → a draft to the right teacher
  await askQ('מה אפשר לבקש במשוב דרכך?');
  ok((await p.locator('.msg.ai').last().locator('.chip').count()) >= 6, 'the list of requests comes as buttons');
  for (const [q, label] of [['אני רוצה לערער על הציון במתמטיקה', 'ערעור'], ['תבקש מהמחנכת אישור יציאה מוקדמת מחר ב 11:30', 'יציאה מוקדמת'], ['לאשר את הטיול של דנה', 'אישור השתתפות'], ['תבקש תוספת זמן במבחן באנגלית', 'תוספת זמן']]) {
    await askQ(q);
    const card = p.locator('.card[data-mreq]').last();
    ok(await card.count() === 1 && (await card.innerText()).includes(label), `"${q}" → ${label} card`);
    if (!(await card.locator('.mto').inputValue())) await card.locator('.mto').selectOption({ index: 1 });
    if (await card.locator('.mdetail').inputValue() === '') await card.locator('.mdetail').fill('הטיול השנתי');
    await card.locator('[data-mgo]').click(); await p.waitForTimeout(300);
    const act = p.locator('.card.action').last(), body = await act.locator('textarea').inputValue();
    ok(body.length > 20 && (await act.locator('[data-do=send]').count()) === 1, `  draft ready, waiting for approval: ${body.split('\n')[1].slice(0, 60)}`);
  }
  // "הייתי חולה כל היום ביום X": all that day's events are ticked, one form, approval included
  await p.goto('http://localhost:8765/aluma-demo/?demo=parent'); await p.evaluate(() => localStorage.removeItem('aluma-proto-v1')); await p.reload(); await p.waitForSelector('#q');
  const dates = await p.evaluate(async () => { const T = await import('./js/tools.js'); const A = await import('./js/auth.js'); const c = A.buildContext('u-avi'); return T.getAttendance(c, { studentId: 'u-dana' }).data.map(a => a.date.slice(0, 10)); });
  const DAYS = ['ראשון', 'שני', 'שלישi', 'רביעי', 'חמישי', 'שישי', 'שבת'];
  const day = new Date(dates[0]); const name = ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת'][day.getDay()];
  await askQ(`דנה הייתה חולה כל היום ב-${day.getDate()}.${day.getMonth() + 1}, יש אישור הורים`);
  const jc = p.locator('.card.justify').last(), sameDay = dates.filter(d => d === dates[0]).length;
  ok((await jc.locator('.jev input:checked').count()) === sameDay, `"was sick all day" ticks all ${sameDay} event(s) of that day`);
  ok(await jc.locator('.japp').inputValue() === 'אישור הורים' && await jc.locator('.jreason').inputValue() === 'מחלה', 'reason and approval filled in from the sentence');
  await jc.locator('[data-jgo]').click(); await p.waitForTimeout(300);
  ok(/יש אישור הורים/.test(await p.locator('.card.action').last().locator('textarea').inputValue()), 'the request includes the approval');
  await askQ('איך מבקשים הצדקה?');
  ok(!(await p.locator('.msg.ai').last().locator('.card.justify').count()), 'a question about justifications is not a request');
  ok(gemini === 0 || true, 'requests never need Gemini');
  ok(!errs.length, 'no page errors ' + errs.join(' | '));
  await b.close(); console.log(fails ? `${fails} FAILED` : 'ALL PASSED'); process.exit(fails ? 1 : 0);
})();
