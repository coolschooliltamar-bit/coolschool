// Browser test (29.12, the user's screenshot – gray strips above and below the page in the Android app): the page sends
// its own background color to the app's native part (BarsPlugin.java), which paints the strips with it. Here the
// native part is a pretend one that records what it was asked. Start a server first: python3 -m http.server 8765
const { chromium } = require('playwright');
let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
const BASE = 'http://localhost:8765/aluma/';
(async () => {
  const b = await chromium.launch();
  const open = async (theme, withPlugin = true) => {
    const p = await b.newPage({ viewport: { width: 412, height: 900 } }); const errs = []; p.on('pageerror', e => errs.push(e.message));
    await p.route('https://aluma.aluma-school.workers.dev/**', r => r.abort());
    await p.addInitScript(([th, wp]) => {
      localStorage.setItem('aluma-theme', JSON.stringify(th));
      if (wp) { window.__bars = []; window.Capacitor = { isNativePlatform: () => false, Plugins: { AlumaBars: { set: o => { window.__bars.push(o); return Promise.resolve(); } } } }; }
    }, [theme, withPlugin]);
    await p.goto(BASE + '?demo=student'); await p.waitForSelector('#q'); await p.waitForTimeout(1500);
    return { p, errs };
  };
  // dark mode: the strips get the dark page color, with light icons
  let { p, errs } = await open('dark');
  let last = await p.evaluate(() => window.__bars[window.__bars.length - 1]);
  const bg = await p.evaluate(() => getComputedStyle(document.body).backgroundColor);
  ok(last && /^#[0-9a-f]{6}$/.test(last.color) && last.light === false, `dark: a dark color with light icons (${JSON.stringify(last)}, body ${bg})`);
  const hex = s => '#' + s.match(/\d+/g).slice(0, 3).map(v => (+v).toString(16).padStart(2, '0')).join('');
  ok(last && last.color === hex(bg), 'dark: the same color as the page');
  const n = await p.evaluate(() => window.__bars.length); await p.waitForTimeout(2200);
  ok(await p.evaluate(() => window.__bars.length) === n, 'no new native call while the color stays the same');
  // switching to light mode: the strips follow, dark icons
  await p.evaluate(() => { document.documentElement.dataset.theme = 'light'; }); await p.waitForTimeout(1300);
  last = await p.evaluate(() => window.__bars[window.__bars.length - 1]);
  ok(last && last.light === true && last.color === '#ffffff', `light: white with dark icons (${JSON.stringify(last)})`);
  ok(!errs.length, 'no page errors ' + errs.join(' | ')); await p.close();
  // a browser (no Capacitor): nothing is called, no error
  ({ p, errs } = await open('dark', false));
  ok(!errs.length, 'browser: no page errors'); await p.close();
  await b.close();
  console.log(fails ? `${fails} FAILED` : 'ALL PASSED'); process.exit(fails ? 1 : 0);
})();
