// Check a built APK before sending it: the app's own start page (Mashov login), the Mashov code where the app
// imports it, the login screen showing with no page errors, and the back button on that screen.
// Usage: node integrations/mashov/apps/android/check-apk.cjs path/to/Aluma.apk [version]
const { execFileSync, spawn } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');
const { chromium } = require('playwright');
let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
(async () => {
  const apk = path.resolve(process.argv[2] || 'Aluma.apk');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'apk-'));
  execFileSync('unzip', ['-q', apk, 'assets/public/*', '-d', dir]);
  const root = path.join(dir, 'assets/public'), has = f => fs.existsSync(path.join(root, f));
  const index = has('index.html') ? fs.readFileSync(path.join(root, 'index.html'), 'utf8') : '';
  ok(/window\.ALUMA_MASHOV = true/.test(index) && /<base href="aluma\/">/.test(index), "the app's own start page (Mashov on, base aluma/) – not the public site's page");
  const beta = process.env.ALUMA_BETA === '1'; ok(/window\.ALUMA_BETA = true/.test(index) === beta, `אלומה נסיונות: ${beta}`);
  const want = process.argv[3], own = (index.match(/window\.ALUMA_APP = \{ app: 'android', version: '([\d.]+)' \}/) || [])[1];
  ok(!!own && (!want || own === want), `the page knows the app's version (settings → עדכונים): ${own || 'none'}`);
  for (const f of ['vendor/pdf.min.js', 'vendor/pdf.worker.min.js', 'vendor/mammoth.browser.min.js', 'aluma/js/app.js', 'aluma/ocr/heb.traineddata', 'aluma/ocr/worker.min.js', 'aluma/ocr/tesseract-core-simd-lstm.wasm.js', 'aluma/js/mashov-direct.js', 'integrations/mashov/src/auth.js', 'integrations/mashov/src/client.js', 'integrations/mashov/src/live.js', 'integrations/mashov/src/shahaf-link.js', 'integrations/shahaf/src/client.js', 'integrations/shahaf/src/parse.js', 'integrations/shahaf/src/site.js', 'integrations/shahaf/src/html.js'])
    ok(has(f), `in the APK: ${f}`);
  ok(!has('integrations/mashov/src/server.js') && !has('aluma/tests'), 'no server or test files');
  // the native parts: the plugins and the morning alarm are compiled in and declared in the manifest
  const bin = execFileSync('unzip', ['-p', apk, 'classes*.dex', 'AndroidManifest.xml'], { maxBuffer: 512 << 20 }).toString('latin1');
  for (const n of ['AlumaBio', 'AlumaMorning', 'AlumaWhatsApp', 'MorningReceiver', 'MorningSpeakService', 'AlumaAssist']) ok(bin.includes(n), `native: ${n}`);
  ok(bin.includes('androidx/biometric/BiometricPrompt'), 'native: Android fingerprint prompt (androidx.biometric)');
  const man = execFileSync('unzip', ['-p', apk, 'AndroidManifest.xml']).toString('utf16le') + execFileSync('unzip', ['-p', apk, 'AndroidManifest.xml']).toString('latin1');
  ok(/MorningReceiver/.test(man) && /RECEIVE_BOOT_COMPLETED/.test(man), 'manifest: the morning alarm survives a restart (MorningReceiver, RECEIVE_BOOT_COMPLETED)');
  ok(/android\.intent\.action\.ASSIST/.test(man), 'manifest: Aluma can be chosen as the phone\'s assistant (ACTION_ASSIST)');
  ok(/AssistActivity/.test(man) && /il\.aluma\.app\.assist/.test(man), 'manifest: the assistant opens in its floating window (AssistActivity, its own task)');
  const acfg = JSON.parse(execFileSync('unzip', ['-p', apk, 'assets/assist/capacitor.config.json']).toString() || '{}');
  ok(acfg.server && acfg.server.appStartPath === '/index.html?assist=1' && /classList\.add\('floating'\)/.test(index), 'the floating window has its own start page');
  const port = 8790 + Math.floor(Math.random() * 100);
  const srv = spawn('python3', ['-m', 'http.server', String(port), '--bind', '127.0.0.1'], { cwd: root, stdio: 'ignore' });
  await new Promise(r => setTimeout(r, 800));
  const b = await chromium.launch(); const p = await (await b.newContext({ viewport: { width: 412, height: 900 } })).newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.route(/^https?:\/\/(?!127\.0\.0\.1)/, r => r.abort());   // offline: only the app's own files
  await p.goto(`http://127.0.0.1:${port}/`); await p.waitForTimeout(2500);
  const text = await p.evaluate(() => document.body.innerText);
  ok(/התחברות עם משוב/.test(text) && await p.locator('input[type=password]').count() > 0, 'the login screen shows the Mashov login');
  ok(await p.evaluate(() => typeof window.alumaBack === 'function' && window.alumaBack()) === 'exit', 'back button on the login screen: ask before leaving');
  ok(!errs.length, 'no page errors ' + errs.join(' | '));
  await b.close(); srv.kill(); fs.rmSync(dir, { recursive: true, force: true });
  console.log(fails ? `${fails} FAILED – do not send this APK` : 'APK OK'); process.exit(fails ? 1 : 0);
})();
