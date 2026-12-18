// Browser test: while the Tools are locked ("Coming soon") the chat must not create or open them
// (bug from the user: "תיצרי לי מסלול" built a path and opened the locked tool).
// Start a server first: cd <repo> && python3 -m http.server 8765
const { chromium } = require('playwright');
let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
const BASE = 'http://localhost:8765/aluma/';
const done = p => p.waitForFunction(() => document.querySelectorAll('.msg.ai:not(.thinking)').length && !document.querySelector('.msg.thinking') && !document.querySelector('.ai-text.typing'), null, { timeout: 30000 });
const paths = p => p.evaluate(() => Object.keys(JSON.parse(localStorage.getItem('aluma-proto-v1') || '{}').paths || {}).length);
async function send(p, q) { const n = await p.locator('.msg.ai:not(.thinking)').count(); await p.fill('#q', q); await p.press('#q', 'Enter');
  await p.waitForFunction(n0 => document.querySelectorAll('.msg.ai:not(.thinking)').length > n0 && !document.querySelector('.msg.thinking') && !document.querySelector('.ai-text.typing'), n, { timeout: 30000 });
  return p.locator('.msg.ai:not(.thinking)').last(); }

(async () => {
  const b = await chromium.launch();
  const errs = [];

  // 1) no Gemini (the fast engine answers); the server says this user is an ADMIN – the Tools stay locked anyway
  const p = await b.newPage({ viewport: { width: 1200, height: 900 } });
  p.on('pageerror', e => errs.push(e.message));
  await p.route('https://aluma.aluma-school.workers.dev/**', r => r.request().url().endsWith('/roles/me')
    ? r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ role: 'admin' }) }) : r.abort());
  await p.goto(BASE); await p.evaluate(() => localStorage.clear());
  await p.goto(BASE + '?demo=student'); await p.waitForSelector('#q');
  await p.waitForTimeout(800);   // the role answer arrives
  const before = await paths(p);
  ok(!(await p.locator('.side [data-go="tools"]').count()) && await p.locator('.side .nav.soon').count() === 1, 'locked, also for an admin: the menu shows "Coming soon", no Tools button');

  let m = await send(p, 'תיצרי לי מסלול במתמטיקה');
  ok((await m.innerText()).includes('בקרוב') && !(await m.locator('[data-tool]').count()), '"תיצרי לי מסלול" answers "coming soon" with no tool card');
  ok(await paths(p) === before, 'no path was built');
  m = await send(p, 'תכיני לי כרטיסיות על מלחמת העולם השנייה');
  ok(!(await m.locator('[data-tool]').count()) && await paths(p) === before, 'flashcards request: nothing built, no card');
  m = await send(p, 'אני רוצה לתרגל מתמטיקה');
  ok((await m.innerText()).includes('בקרוב') && !(await m.locator('[data-tool]').count()), '"לתרגל" answers "coming soon" with no tool card');
  m = await send(p, 'כמה XP יש לי?');
  const chips = await m.locator('.chip').allInnerTexts();
  ok(!(await m.locator('[data-tool]').count()) && !chips.some(c => /מסלול|כרטיסי/.test(c)), `XP answer: no rewards card and no tool chip (${chips.join(' | ')})`);

  await p.close();

  // 2) an old tool card in a saved chat (made while the Tools were on): once locked, clicking it does not open the tool
  const p2 = await b.newPage({ viewport: { width: 1200, height: 900 } });
  p2.on('pageerror', e => errs.push(e.message));
  await p2.route('https://aluma.aluma-school.workers.dev/**', r => r.abort());
  await p2.goto(BASE); await p2.evaluate(() => { localStorage.clear(); localStorage.setItem('aluma-tools', 'on'); });
  await p2.goto(BASE + '?demo=student'); await p2.waitForSelector('#q');
  m = await send(p2, 'תיצרי לי מסלול במתמטיקה');
  ok(await m.locator('[data-tool]').count() === 1, 'unlocked (developer switch): the same request builds a path with a card');
  await p2.evaluate(() => localStorage.removeItem('aluma-tools'));
  await p2.reload(); await p2.waitForSelector('#q');
  const old = p2.locator('[data-tool]').first();
  if (await old.count()) {
    await old.click(); await p2.waitForTimeout(400);
    ok(!(await p2.locator('.tool-card, .pmap, .path-map').count()) && await p2.locator('#q').count() === 1, 'locked again: clicking the old card stays in the chat');
    ok((await p2.locator('.toast').allInnerTexts()).some(t => t.includes('בקרוב')), 'and shows "הכלים יגיעו בקרוב"');
  } else ok(true, '(the reloaded chat does not show the old card – nothing to click)');
  await p2.close();

  // 3) Gemini on: the tool that opens tools is not offered, and even a model that calls it gets no card
  const p3 = await b.newPage({ viewport: { width: 1200, height: 900 } });
  p3.on('pageerror', e => errs.push(e.message));
  const gem = []; let turn = 0;
  await p3.route('https://aluma.aluma-school.workers.dev/**', r => { const u = r.request().url();
    if (u.includes(':generateContent')) {
      gem.push(r.request().postData() || '');
      const body = turn++ % 2 === 0
        ? { candidates: [{ content: { role: 'model', parts: [{ functionCall: { name: 'open_learning_tool', args: { tool: 'path', subject: 'מתמטיקה' } } }] } }] }
        : { candidates: [{ content: { role: 'model', parts: [{ text: 'הכלים יגיעו בקרוב.' }] } }] };
      return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
    }
    if (/\/v1beta\/models(\?|$)/.test(u)) return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ models: [{ name: 'models/gemini-2.5-flash', supportedGenerationMethods: ['generateContent'] }] }) });
    return r.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
  });
  await p3.goto(BASE); await p3.evaluate(() => localStorage.clear());
  await p3.goto(BASE + '?demo=student'); await p3.waitForSelector('#q');
  m = await send(p3, 'מה דעתך שנעשה משהו מעניין עם אלגברה היום בערב');
  ok(gem.length > 0, `the question went to Gemini (${gem.length} requests)`);
  ok(gem.length > 0 && !gem[0].includes('open_learning_tool"') && !gem[0].includes('"name":"open_learning_tool'), 'Gemini is not offered open_learning_tool while locked');
  ok(gem.length > 0 && gem[0].includes('יגיעו בקרוב'), 'Gemini is told the tools are coming soon');
  ok(!(await m.locator('[data-tool]').count()), 'a model that calls open_learning_tool anyway: no tool card in the answer');
  await p3.close();

  ok(!errs.length, `no page errors ${errs.join(' | ')}`);
  await b.close();
  console.log(fails ? `${fails} FAILED` : 'ALL PASSED'); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
