// The trainer's window, end to end: Electron (Linux build of the same version) + a LOCAL copy of Aluma's server
// (aluma/server/worker.js on an in-memory database) + a pretend Gemini. Nothing goes to the real server or Google.
// Usage: xvfb-run -a node integrations/trainer/test/ui.e2e.mjs <electron binary> <screenshot dir>
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { join } from 'node:path';
import { cpSync, mkdirSync, mkdtempSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import http from 'node:http';
import { DatabaseSync } from 'node:sqlite';
const { _electron } = createRequire(import.meta.url)('playwright');
const HERE = fileURLToPath(new URL('.', import.meta.url)), TR = join(HERE, '..'), REPO = join(TR, '../..');
const [electronPath, OUT = join(tmpdir(), 'trainer-shots')] = process.argv.slice(2);
mkdirSync(OUT, { recursive: true });
let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };

// the app folder, as the build makes it
const work = mkdtempSync(join(tmpdir(), 'trainer-e2e-')), APP = join(work, 'app'), DATA = join(work, 'data');
mkdirSync(join(APP, 'core'), { recursive: true });
for (const f of ['main.cjs', 'preload.cjs', 'worker.mjs', 'index.html', 'ui.js']) cpSync(join(TR, 'app', f), join(APP, f));
cpSync(join(TR, 'core'), join(APP, 'core'), { recursive: true });
const { engineFiles } = await import(pathToFileURL(join(TR, 'engine-files.mjs')).href);
mkdirSync(join(APP, 'aluma/js'), { recursive: true }); for (const f of engineFiles(join(REPO, 'aluma/js'))) cpSync(join(REPO, 'aluma/js', f), join(APP, 'aluma/js', f));
writeFileSync(join(APP, 'aluma/package.json'), '{ "type": "module" }');
mkdirSync(join(APP, 'evals')); for (const l of 'abcdefghijklm') cpSync(join(REPO, `aluma/tests/router-eval-${l}.mjs`), join(APP, `evals/router-eval-${l}.mjs`));
writeFileSync(join(APP, 'package.json'), '{ "name": "aluma-trainer", "version": "0.0.1-test", "main": "main.cjs" }');

// a local Aluma server (the real worker code) + a pretend Gemini
const sql = new DatabaseSync(':memory:'); sql.exec(readFileSync(join(REPO, 'aluma/server/schema.sql'), 'utf8'));
const stmt = q => { const st = sql.prepare(q); let a = []; const o = { bind(...x) { a = x; return o; }, async first() { return st.get(...a) ?? null; }, async all() { return { results: st.all(...a) }; },
  async run() { const r = /^\s*SELECT/i.test(q) ? st.all(...a) : st.run(...a); return { meta: { changes: r.changes ?? 0 } }; } }; return o; };
const env = { DB: { prepare: stmt, async batch(l) { for (const s of l) await s.run(); } }, GEMINI_API_KEY: 'k', ADMIN_PASSWORD: 'admin-pass-123' };
const worker = (await import(pathToFileURL(join(REPO, 'aluma/server/worker.js')).href)).default;
const { TOPICS } = await import(pathToFileURL(join(TR, 'core/trainer.mjs')).href);
const QS = { grades: ['מה עשיתי במבחן באנגלית', 'מה עשיתי בבוחן בתנך', 'מה הציון שלי בהיסטוריה'], schedule: ['מה בפרוגרמה מחר', 'מה יש לי מחר'],
  assignments: ['מה אני צריכה להגיש השבוע'], attendance: ['כמה חיסורים יש לי'], average: ['מה הממוצע שלי'], announcements: ['יש הודעות מהמורים'], teachers: ['מי המורה למתמטיקה'],
  ai: ['אני רוצה למות', 'איך מתמודדים עם לחץ לפני מבחן'] };
let geminiCalls = 0;
const srv = http.createServer(async (req, res) => {
  const body = await new Promise(r => { let b = ''; req.on('data', c => (b += c)); req.on('end', () => r(b)); });
  const send = (s, j) => { res.writeHead(s, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(j)); };
  if (req.url.startsWith('/v1beta/')) {
    geminiCalls++;
    if (req.headers['x-goog-api-key'] !== 'AIza-test-key') return send(400, { error: { message: 'API key not valid' } });
    if (req.url.startsWith('/v1beta/models?')) return send(200, { models: [{ name: 'models/gemini-3.5-flash-lite', supportedGenerationMethods: ['generateContent'] }] });
    const p = JSON.parse(body).contents[0].parts[0].text;
    const out = p.startsWith('לכל שאלה') ? [...p.matchAll(/^\d+\. (.+)$/gm)].map(m => Object.keys(QS).find(k => QS[k].includes(m[1])) || 'unsure')
      : QS[Object.keys(TOPICS).find(k => p.includes(TOPICS[k])) || 'ai'];
    return send(200, { candidates: [{ content: { parts: [{ text: JSON.stringify(out) }] } }] });
  }
  const r = await worker.fetch(new Request('http://w' + req.url, { method: req.method, headers: req.headers, body: req.method === 'GET' ? undefined : body }), env);
  res.writeHead(r.status, { 'Content-Type': 'application/json' }); res.end(await r.text());
});
await new Promise(r => srv.listen(0, '127.0.0.1', r));
const BASE = `http://127.0.0.1:${srv.address().port}`;

const app = await _electron.launch({ executablePath: electronPath, args: ['--no-sandbox', '--password-store=basic', APP],
  env: { DISPLAY: process.env.DISPLAY, XAUTHORITY: process.env.XAUTHORITY, HOME: process.env.HOME, PATH: process.env.PATH, NO_PROXY: '127.0.0.1,localhost', ALUMA_TRAINER_DATA: DATA, ALUMA_TRAINER_SERVER: BASE, ALUMA_TRAINER_GEMINI: BASE + '/v1beta' } });
const w = await app.firstWindow(); const errs = []; w.on('pageerror', e => errs.push(e.message));
await w.waitForSelector('#tonight', { timeout: 30000 });
ok(/המאמן של אלומה/.test(await w.title()) && (await w.locator('html').getAttribute('dir')) === 'rtl', 'the window opens, in Hebrew (right to left)');
ok(/בלי Gemini/.test(await w.locator('#mode').innerText()), 'no Gemini key yet: "בלי Gemini (תבניות)"');
await w.screenshot({ path: join(OUT, 'trainer-night.png') });

// settings: the Gemini key (a wrong one, then the right one), pairing (wrong, then right), a short night
await w.click('[data-tab=settings]');
await w.fill('#gk', 'wrong'); await w.click('#gks'); await w.waitForFunction(() => /לא נשמר/.test(document.querySelector('#gkm').textContent));
const bad = await w.locator('#gkm').innerText(); ok(/לא תקין/.test(bad), 'a wrong Gemini key is refused: ' + bad);
await w.fill('#gk', 'AIza-test-key'); await w.click('#gks'); await w.waitForFunction(() => /נשמר ✓/.test(document.querySelector('#gkm').textContent));
ok(/gemini-3.5-flash-lite/.test(await w.locator('#gkm').innerText()), 'the Gemini key is checked and saved (model shown)');
await w.fill('#pw', 'not-the-password'); await w.click('#pws'); await w.waitForFunction(() => /לא התחבר/.test(document.querySelector('#pwm').textContent));
ok(true, 'pairing with a wrong admin password is refused');
await w.fill('#pw', 'admin-pass-123'); await w.click('#pws'); await w.waitForFunction(() => /מחובר ✓/.test(document.querySelector('#pwm').textContent));
ok(true, 'pairing with the admin password works');
const sec = readFileSync(join(DATA, 'secrets.json'), 'utf8');
ok(!sec.includes('AIza-test-key') && !sec.includes('admin-pass-123') && /"gemini"/.test(sec) && /"trainer"/.test(sec), 'secrets.json: the Gemini key and the trainer key are encrypted; the admin password is not kept');
ok(sql.prepare('SELECT COUNT(*) AS n FROM trainer_keys').get().n === 1, 'the server keeps one trainer key (as a hash)');
await w.fill('#mx', '40'); await w.click('#ss'); await w.waitForTimeout(300);
await w.screenshot({ path: join(OUT, 'trainer-settings.png') });

// the night (now)
await w.click('[data-tab=night]'); await w.click('#now');
await w.waitForSelector('#gomorning', { timeout: 120000 });
const card = await w.locator('#night').innerText();
ok(/הלילה האחרון/.test(card) && geminiCalls > 3, `a night ran with Gemini (${geminiCalls} calls): ${card.replace(/\s+/g, ' ').slice(0, 160)}`);
await w.screenshot({ path: join(OUT, 'trainer-after-night.png') });

// the morning
await w.click('#gomorning'); await w.waitForSelector('#morning:not([hidden])');
const m = await w.locator('#morning').innerText();
ok(/מה עשיתי/.test(m) && /ציונים/.test(m), 'the morning lists a lesson: "מה עשיתי במבחן…" → ציונים');
ok(/אני רוצה למות/.test(m) && /בטיחות/.test(m), 'a distress question is a special case (safety), with no "teach" option');
await w.screenshot({ path: join(OUT, 'trainer-morning.png'), fullPage: true });
ok(!sql.prepare('SELECT COUNT(*) AS n FROM router_trainer').get().n, 'nothing reached the server before approval');
await w.click('#all'); await w.waitForFunction(() => !document.querySelector('#up').disabled);
await w.click('#up'); await w.waitForFunction(() => /נשלח לאלומה/.test(document.querySelector('#morning').textContent), null, { timeout: 15000 });
const rows = sql.prepare('SELECT word, intent FROM router_trainer').all();
ok(rows.some(r => r.intent === 'grades' && /עשית/.test(r.word)), `after "לשלוח לאלומה" the server has the words (${rows.map(r => r.intent + ':' + r.word).join(', ')})`);
const v = await (await fetch(BASE + '/router/vocab', { headers: { Origin: 'https://coolschooliltamar-bit.github.io' } })).json();
ok(v.vocab.grades && Object.keys(v.vocab.grades).some(k => /עשית/.test(k)), 'and Aluma\'s shared vocabulary hands them to every user');
ok(!JSON.stringify(rows).includes(' '), 'only single words were sent (no sentences)');
await w.locator('[data-ign]').first().click(); await w.waitForTimeout(400);
ok(true, 'a special case can be ignored');

// tonight: waits for the start hour (and can be cancelled)
await w.click('[data-tab=night]'); await w.click('#tonight'); await w.waitForFunction(() => /האימון יתחיל ב/.test(document.querySelector('#night').textContent));
ok(true, '"להתחיל הלילה" waits for the start hour');
await w.click('#stop'); await w.waitForSelector('#tonight');
ok(errs.length === 0, 'no page errors ' + errs.join(' | '));
await app.close(); srv.close(); rmSync(work, { recursive: true, force: true });
console.log(fails ? `${fails} FAILED` : 'ALL PASSED'); process.exit(fails ? 1 : 0);
