// Aluma as the phone's assistant (assistant.js) with a pretend phone (AlumaAssist + AlumaSpeech plugins).
// Usage: node aluma/tests/e2e-assistant.cjs <screenshot dir> (needs python3 -m http.server 8765)
const { chromium, devices } = require('playwright');
const OUT = process.argv[2] || '.';
let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
(async () => {
  const b = await chromium.launch();
  const open = async ({ assist = true, says = [], lock = false, role = 'student', plugin = true, mic = true } = {}) => {
    const c = await b.newContext({ ...devices['Pixel 7'] }), p = await c.newPage(); p.errs = []; p.on('pageerror', e => p.errs.push(e.message));
    await p.route('https://aluma.aluma-school.workers.dev/**', r => r.abort());
    await p.addInitScript(([assist, says, lock, plugin, mic]) => {
      const L = {}, emit = (k, d) => (L[k] || []).slice().forEach(f => f(d || {}));
      const on = (k, f) => { (L[k] ||= []).push(f); return Promise.resolve({ remove: () => { L[k] = L[k].filter(x => x !== f); } }); };
      const T = window.__t = { spoken: [], starts: [], stops: 0, settings: 0, isDefault: false, pending: assist, says, unlock: null, endSpeech: null, hold: false,
        gesture() { T.pending = true; emit('assist'); } };
      if (lock) localStorage.setItem('aluma-bio-lock', '1');
      const Plugins = { AlumaSpeech: { addListener: on, openSettings() {}, stop: () => { emit('end'); return Promise.resolve(); },
        start: o => { T.starts.push(o); if (!mic) return Promise.reject(new Error('mic-denied')); const t = T.says.shift() || ''; setTimeout(() => { if (t) { emit('partial', { text: t }); emit('final', { text: t }); } emit('end'); }, 300); return Promise.resolve(); } } };
      if (lock) Plugins.AlumaBio = { available: () => Promise.resolve({ available: true }), unlock: () => new Promise(r => { T.unlock = () => r({ ok: true }); }) };
      if (plugin) Plugins.AlumaAssist = { addListener: on, take: () => { const a = T.pending; T.pending = false; return Promise.resolve({ assist: a }); }, status: () => Promise.resolve({ on: T.isDefault }), openSettings: () => { T.settings++; T.isDefault = true; return Promise.resolve(); },
        speak: o => { T.spoken.push(o); return new Promise(r => { T.endSpeech = () => r({ ok: true }); if (!T.hold) setTimeout(T.endSpeech, 200); }); }, stopSpeaking: () => { T.stops++; if (T.endSpeech) T.endSpeech(); return Promise.resolve(); } };
      window.Capacitor = { isNativePlatform: () => true, Plugins };
    }, [assist, says, lock, plugin, mic]);
    await p.goto(`http://localhost:8765/aluma/?demo=${role}`); await p.waitForSelector(lock ? '.lockscreen' : '#app .main, #app *'); return p;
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
  await b.close(); console.log(fails ? `${fails} FAILED` : 'ALL PASSED'); process.exit(fails ? 1 : 0);
})().catch(e => { console.error('FAIL', e.message); process.exit(1); });
