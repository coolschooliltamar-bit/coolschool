// Aluma as the phone's assistant (assistant.js) with a pretend phone (AlumaAssist + AlumaSpeech plugins).
// Usage: node aluma/tests/e2e-assistant.cjs <screenshot dir> (needs python3 -m http.server 8765)
const { chromium, devices } = require('playwright');
const { execFileSync } = require('child_process'), path = require('path'), fs = require('fs'), os = require('os');
const idx = path.join(os.tmpdir(), `aluma-index-${process.pid}.html`); execFileSync('node', [path.join(__dirname, '../../integrations/mashov/apps/android/make-index.mjs'), idx], { env: { ...process.env, ALUMA_VERSION: '2026.1230.1200' } });
const FLOAT_HEAD = (fs.readFileSync(idx, 'utf8').match(/<script>if \(\/\[\?&\]assist=1.*?<\/script>/) || [''])[0]; fs.unlinkSync(idx);
const OUT = process.argv[2] || '.';
let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
(async () => {
  const b = await chromium.launch();
  const open = async ({ assist = true, says = [], lock = false, role = 'student', plugin = true, mic = true, float = false, ctx = null } = {}) => {
    const c = ctx || await b.newContext({ ...devices['Pixel 7'] }), p = await c.newPage(); p.errs = []; p.on('pageerror', e => p.errs.push(e.message));
    await p.route('https://aluma.aluma-school.workers.dev/**', r => r.abort());
    if (float) await p.route(u => u.pathname === '/aluma/', async r => { const x = await r.fetch(); r.fulfill({ response: x, body: (await x.text()).replace('</head>', FLOAT_HEAD + '</head>') }); });   // the app's own start page (make-index.mjs)
    await p.addInitScript(([assist, says, lock, plugin, mic]) => {
      const L = {}, emit = (k, d) => (L[k] || []).slice().forEach(f => f(d || {}));
      const on = (k, f) => { (L[k] ||= []).push(f); return Promise.resolve({ remove: () => { L[k] = L[k].filter(x => x !== f); } }); };
      const T = window.__t = { spoken: [], starts: [], stops: 0, settings: 0, closed: 0, opened: 0, isDefault: false, pending: assist, says, unlock: null, endSpeech: null, hold: false,
        gesture() { T.pending = true; emit('assist'); } };
      if (lock) localStorage.setItem('aluma-bio-lock', '1');
      const Plugins = { AlumaSpeech: { addListener: on, openSettings() {}, stop: () => { emit('end'); return Promise.resolve(); },
        start: o => { T.starts.push(o); if (!mic) return Promise.reject(new Error('mic-denied')); const t = T.says.shift() || ''; setTimeout(() => { if (t) { emit('partial', { text: t }); emit('final', { text: t }); } emit('end'); }, 300); return Promise.resolve(); } } };
      if (lock) Plugins.AlumaBio = { available: () => Promise.resolve({ available: true }), unlock: () => new Promise(r => { T.unlock = () => r({ ok: true }); }) };
      if (plugin) Plugins.AlumaAssist = { addListener: on, take: () => { const a = T.pending; T.pending = false; return Promise.resolve({ assist: a }); }, status: () => Promise.resolve({ on: T.isDefault }), close: () => { T.closed++; return Promise.resolve(); }, openApp: () => { T.opened++; return Promise.resolve(); }, openSettings: () => { T.settings++; T.isDefault = true; return Promise.resolve(); },
        speak: o => { T.spoken.push(o); return new Promise(r => { T.endSpeech = () => r({ ok: true }); if (!T.hold) setTimeout(T.endSpeech, 200); }); }, stopSpeaking: () => { T.stops++; if (T.endSpeech) T.endSpeech(); return Promise.resolve(); } };
      window.Capacitor = { isNativePlatform: () => true, Plugins };
    }, [assist, says, lock, plugin, mic]);
    await p.goto(`http://localhost:8765/aluma/?demo=${role}${float ? '&assist=1' : ''}`); await p.waitForSelector(lock ? '.lockscreen' : '#app .main, #app *', { state: float ? 'attached' : 'visible' }); return p;
  };
  const T = (p, f) => p.evaluate(f);
  // 1. the gesture opens Aluma: listens, answers aloud with the data, listens again, silence ends it
  let p = await open({ says: ['מה הציונים שלי'] });
  await p.waitForSelector('#assist', { timeout: 5000 }); await p.waitForFunction(() => window.__t.spoken.length === 1, null, { timeout: 15000 });
  await p.screenshot({ path: OUT + '/assistant.png' });
  const say = await T(p, () => window.__t.spoken[0]);
  ok(await p.locator('.msg.me .bubble').last().innerText() === 'מה הציונים שלי', 'what was said is a question in the chat');
  ok(say.lang === 'he-IL' && /88/.test(say.text) && !/[*•📎]/u.test(say.text), 'the answer is read aloud, with the grades from the cards: ' + say.text);
  ok((await T(p, () => window.__t.starts)).every(s => s.once === true), 'listens to one sentence each time');
  await p.waitForFunction(() => window.__t.starts.length === 2); await p.waitForSelector('#assist', { state: 'detached', timeout: 5000 });
  await p.waitForTimeout(800); ok(await T(p, () => window.__t.starts.length) === 2, 'listens again after the answer; silence → the conversation ends (30.12, the user)');
  ok(!/\d{1,2}:\d{2}|\d{1,2}\.\d{1,2}\./.test(say.text), 'no "08:00" / "31.12." read as numbers: ' + say.text);
  // the gesture starts again; "תודה" ends it
  await T(p, () => { window.__t.says = ['תודה']; window.__t.gesture(); }); await p.waitForFunction(() => window.__t.starts.length === 3, null, { timeout: 10000 }); await p.waitForSelector('#assist', { state: 'detached' });
  ok(await p.locator('.msg.me').count() === 1, '"תודה" ends the conversation (not a question)');
  // the gesture again while running, from another screen; stopping the reading
  await T(p, () => { const t = window.__t; t.says = ['מה יש לי מחר']; t.hold = true; t.gesture(); });
  await p.waitForFunction(() => window.__t.spoken.length === 2, null, { timeout: 15000 });
  const tm = await T(p, () => window.__t.spoken[1].text); ok(/שיעורים/.test(tm) && !/undefined|NaN/.test(tm), 'tomorrow: ' + tm);
  ok(await T(p, () => window.alumaBack()) === 'ok' && await p.locator('#assist').count() === 0 && await T(p, () => window.__t.stops) > 0, 'the back button stops the reading and closes');
  // leaving the app
  await T(p, () => { const t = window.__t; t.says = ['מה הציונים שלי']; t.gesture(); }); await p.waitForFunction(() => window.__t.spoken.length === 3, null, { timeout: 15000 });
  await T(p, () => { Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' }); document.dispatchEvent(new Event('visibilitychange')); });
  ok(await p.locator('#assist').count() === 0, 'leaving Aluma ends the conversation'); ok(!p.errs.length, 'no page errors ' + p.errs.join(' | ')); await p.close();
  // 2. the fingerprint lock comes first
  p = await open({ says: ['מה הציונים שלי'], lock: true }); await p.waitForTimeout(1500);
  ok(await T(p, () => window.__t.starts.length) === 0 && await p.locator('#assist').count() === 0, 'locked: does not listen');
  await T(p, () => window.__t.unlock()); await p.waitForFunction(() => window.__t.starts.length === 1, null, { timeout: 5000 }); ok(true, 'after unlocking: listens'); await p.close();
  // 3. opened from its icon; the settings page; answers only in writing
  p = await open({ assist: false }); await p.waitForTimeout(1200); ok(await T(p, () => window.__t.starts.length) === 0, 'opened from the icon: does not listen');
  const settings = async q => { await q.click('#burger').catch(() => {}); await q.waitForTimeout(300); await q.click('#mebtn'); await q.click('[data-acct=settings]'); await q.waitForSelector('.slist'); };
  await settings(p); await p.waitForFunction(() => document.querySelector('#asval')?.textContent === 'כבויה'); ok(true, 'settings: "עוזרת קולית – כבויה"');
  await p.click('[data-spage=assist]'); await p.waitForSelector('#asbody b'); await p.screenshot({ path: OUT + '/assistant-settings.png', fullPage: true });
  await p.click('#asopen'); ok(await T(p, () => window.__t.settings) === 1, "the button opens the phone's settings");
  await T(p, () => document.dispatchEvent(new Event('visibilitychange'))); await p.waitForSelector('#asbody .sent'); ok(true, 'coming back: shown as chosen');
  await p.click('#asaloud'); await T(p, () => { window.__t.says = ['מה הציונים שלי']; window.__t.gesture(); });
  await p.waitForSelector('.msg.ai:not(.thinking) .card', { timeout: 15000 }); await p.waitForSelector('#assist', { state: 'detached' });
  ok(await T(p, () => window.__t.spoken.length) === 0, 'reading aloud off: only written'); ok(!p.errs.length, 'no page errors ' + p.errs.join(' | ')); await p.close();
  // 4. no microphone permission → the usual help window
  p = await open({ mic: false }); await p.waitForSelector('#michelp', { timeout: 5000 }); await p.waitForSelector('#assist', { state: 'detached' }); ok(true, 'no permission → the help window'); await p.close();
  // 5. an app without the native part (older APK) and the admin
  p = await open({ plugin: false, assist: false }); await settings(p); ok(await p.locator('[data-spage=assist]').count() === 0 && !p.errs.length, 'without the native part: no settings row, no errors'); await p.close();
  p = await open({ role: 'admin' }); await p.waitForTimeout(1500); ok(await p.locator('#assist').count() === 0 && !p.errs.length, 'an admin (no chat): nothing happens'); await p.close();
  // 6. the floating window (30.12): over the open Aluma, both on the same history
  const both = await b.newContext({ ...devices['Pixel 7'] });
  const appPage = await open({ assist: false, ctx: both }); await appPage.fill('#q', 'מה יש לי מחר'); await appPage.keyboard.press('Enter'); await appPage.waitForSelector('.msg.ai:not(.thinking) .card', { timeout: 15000 }); await appPage.waitForTimeout(500);
  p = await open({ float: true, ctx: both, says: ['מה הציונים שלי'] });
  await p.evaluate(() => { document.documentElement.style.setProperty('--shot', '1'); });
  ok(await p.locator('#app').isHidden() && await p.evaluate(() => getComputedStyle(document.body).backgroundColor) === 'rgba(0, 0, 0, 0)', 'floating: the app itself is not shown, the page is see-through');
  await p.waitForFunction(() => window.__t.spoken.length === 1, null, { timeout: 15000 });
  ok(await p.locator('.as-answer .card').count() > 0 && await p.locator('#assist [data-a=words]').innerText() === 'מה הציונים שלי', 'the question and the answer with its cards are in the window');
  const box = await p.locator('#assist').boundingBox(); ok(box.y > 100 && box.y + box.height <= p.viewportSize().height, `a card at the bottom, not the whole screen (${Math.round(box.height)} of ${p.viewportSize().height})`);
  await p.waitForFunction(() => document.querySelector('#assist').dataset.state === 'idle', null, { timeout: 5000 });
  await p.evaluate(() => { document.documentElement.style.background = ''; document.body.style.setProperty('background', 'linear-gradient(160deg,#7aa,#357)', 'important'); }); await p.screenshot({ path: OUT + '/assistant-float.png' }); await p.evaluate(() => document.body.style.removeProperty('background'));
  ok(await T(p, () => window.__t.closed) === 0, 'silence with an answer on the screen: she stops listening, the window stays');
  await p.fill('#assist input', 'מה יש לי מחר'); await p.keyboard.press('Enter'); await p.waitForFunction(() => /שיעורים/.test(document.querySelector('.as-answer').innerText), null, { timeout: 15000 }); await p.waitForFunction(() => document.querySelector('#assist').dataset.state === 'idle');
  ok(await T(p, () => window.__t.spoken.length) === 1, 'a typed question: answered in writing, not aloud');
  await appPage.evaluate(async () => { const S = await import(document.querySelector('script[type=module]').src.replace('app.js', 'store.js')); S.db().stats.x = 1; S.save(); });   // the app behind saves something meanwhile
  await p.click('[data-a=enter]'); await p.waitForFunction(() => window.__t.opened === 1);
  ok(await T(p, () => window.__t.closed) === 0, '"פתיחת אלומה" opens the app');
  await appPage.evaluate(() => window.alumaResume()); await appPage.waitForFunction(() => document.querySelectorAll('.msg.me').length === 2, null, { timeout: 5000 });
  ok(await appPage.locator('.msg.me .bubble').first().innerText() === 'מה הציונים שלי', 'the app shows the conversation of the window');
  ok(await appPage.locator('[data-conv]').count() === 2, "the app's own conversation is still there");
  await appPage.fill('#q', 'מה הציונים שלי'); await appPage.keyboard.press('Enter'); await appPage.waitForFunction(() => document.querySelectorAll('.msg.ai:not(.thinking) .card').length > 0 && document.querySelectorAll('.msg.me').length === 3); await appPage.waitForTimeout(2500);
  const kept = await appPage.evaluate(() => Object.values(JSON.parse(localStorage.getItem('aluma-proto-v1')).convs).flat().map(c => c.messages.length).sort()); ok(kept.join() === '2,6', 'both conversations are saved whole: ' + kept);
  ok(!p.errs.length && !appPage.errs.length, 'no page errors ' + [...p.errs, ...appPage.errs].join(' | ')); await both.close();
  p = await open({ float: true, says: ['מה הציונים שלי'] }); await p.waitForFunction(() => window.__t.spoken.length === 1, null, { timeout: 15000 }); await p.waitForFunction(() => document.querySelector('#assist').dataset.state === 'idle', null, { timeout: 5000 });
  await T(p, () => { window.__t.says = ['מה יש לי מחר']; window.__t.gesture(); }); await p.waitForFunction(() => window.__t.spoken.length === 2, null, { timeout: 15000 }); await p.waitForTimeout(300);
  const chats = await p.evaluate(() => Object.values(JSON.parse(localStorage.getItem('aluma-proto-v1')).convs).flat().map(c => c.messages[0].text)); ok(chats.join('|') === 'מה יש לי מחר|מה הציונים שלי', 'called again while the window is open: a new chat, the previous one is kept: ' + chats.join(' | ')); ok(!p.errs.length, 'no page errors ' + p.errs.join(' | ')); await p.close();
  p = await open({ float: true, says: [] }); await p.waitForFunction(() => window.__t.closed === 1, null, { timeout: 12000 }); ok(true, 'nothing said at all: the window closes'); await p.close();
  p = await open({ float: true, says: ['מה הציונים שלי'] }); await p.waitForFunction(() => window.__t.spoken.length === 1, null, { timeout: 15000 }); await p.mouse.click(200, 30); await p.waitForFunction(() => window.__t.closed === 1); ok(true, 'a tap outside the card closes it'); await p.close();
  p = await open({ float: true, says: ['מה הציונים שלי'] }); await p.waitForFunction(() => document.querySelector('#assist').dataset.state === 'think', null, { timeout: 9000 }); await p.click('[data-a=enter]'); await p.waitForFunction(() => window.__t.opened === 1, null, { timeout: 15000 });
  ok(await p.evaluate(() => Object.values(JSON.parse(localStorage.getItem('aluma-proto-v1')).convs).flat()[0].messages.length) === 2, 'going in while she thinks: waits for the answer, nothing is lost'); await p.close();
  p = await open({ float: true, lock: true, says: ['מה הציונים שלי'] }); await p.waitForTimeout(1200); ok(await T(p, () => window.__t.starts.length) === 0, 'floating + fingerprint lock: does not listen before it is opened'); await p.screenshot({ path: OUT + '/assistant-float-lock.png' });
  await T(p, () => window.__t.unlock()); await p.waitForFunction(() => window.__t.starts.length === 1, null, { timeout: 5000 }); ok(true, 'unlocked: listens'); await p.close();
  p = await open({ float: true, mic: false }); await p.waitForFunction(() => document.querySelector('#assist').dataset.state === 'idle' && document.querySelector('[data-a=state]').textContent.length > 5, null, { timeout: 9000 }); ok(await T(p, () => window.__t.closed) === 0, 'no microphone: says so and one can type – ' + await p.locator('[data-a=state]').innerText()); await p.close();
  p = await open({ float: true, role: 'admin' }); await p.waitForFunction(() => document.querySelector('#assist').dataset.state === 'off', null, { timeout: 5000 }); ok(await p.locator('[data-a=enter]').isVisible(), 'an admin: a short explanation and the way into Aluma'); await p.close();
  await b.close(); console.log(fails ? `${fails} FAILED` : 'ALL PASSED'); process.exit(fails ? 1 : 0);
})().catch(e => { console.error('FAIL', e.message); process.exit(1); });
