// Checks a built trainer folder before it is zipped: the files are there, nothing secret or real is inside, and the
// packed copy of the trainer really trains (a short night from the templates, in Node, on the packed files).
// Usage: node integrations/trainer/check-trainer.mjs <dist/Aluma-Trainer> <version>
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
const [dir, version] = process.argv.slice(2);
let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
const app = join(dir, 'resources', 'app');
ok(existsSync(join(dir, 'Aluma-Trainer.exe')), 'Aluma-Trainer.exe');
for (const f of ['main.cjs', 'preload.cjs', 'worker.mjs', 'index.html', 'ui.js', 'core/trainer.mjs', 'core/gemini.mjs', 'core/server.mjs', 'aluma/js/engine.js', 'aluma/package.json', 'evals/router-eval-a.mjs'])
  ok(existsSync(join(app, f)), 'in the app: ' + f);
ok(JSON.parse(readFileSync(join(app, 'package.json'), 'utf8')).version === version, 'version ' + version);
const all = []; const walk = d => { for (const f of readdirSync(d)) { const p = join(d, f); statSync(p).isDirectory() ? walk(p) : all.push(p); } }; walk(app);
ok(!all.some(f => /(\.env|secrets\.json|trainer-state\.json|\.keystore)$/.test(f)), 'no secrets or saved state inside');
ok(!all.some(f => /integrations[\\/]mashov|whatsapp/i.test(f)), 'no Mashov / WhatsApp code inside');
const T = await import(pathToFileURL(join(app, 'core', 'trainer.mjs')).href);
const tr = await T.createTrainer({ alumaDir: join(app, 'aluma'), evalDir: join(app, 'evals'), state: T.emptyState() });
const b = tr.baseline();
ok(b.total > 500 && b.ok > 0.9 * b.total, `the packed engine answers the eval sets (${b.ok}/${b.total})`);
const n = await T.runNight(tr, T.templateSource(tr.evals, { perCall: 20 }), { max: 60 });
ok(n.asked === 60 && n.reason === 'max', `a short night on the packed files: ${n.asked} questions, ${n.learned} learned`);
console.log(fails ? `${fails} FAILED` : 'TRAINER OK'); process.exit(fails ? 1 : 0);
