// The keys of every eval question (aluma/tests/router-eval-*.mjs), for the server's automatic review of the trainer's lessons
// (worker.js autoReview). A word the trainer wants to teach can change an eval answer only if an eval question has one of
// its keys (engine.js matchKeys: the stems + skeletons of the question's words). So: no eval question has it → nothing
// can break → the server may approve it alone. Run after changing the eval sets or engine.js' word handling:
//   node aluma/tools/eval-keys.mjs            → writes aluma/server/eval-keys.js
//   node aluma/tools/eval-keys.mjs --check    → exit 1 if the file is out of date (tests run this)
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { loadAluma, loadEvals } from '../../integrations/trainer/core/trainer.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'server', 'eval-keys.js');
const { E, A } = await loadAluma(root);
const evals = await loadEvals(join(root, 'tests'));
const ctxs = {}; const ctxOf = u => (ctxs[u] = ctxs[u] || A.buildContext(u));
const keys = new Set();
for (const [u, q] of evals) for (const k of E.matchKeys(ctxOf(u), q)) if (/^~?[\u05D0-\u05EA]{2,20}$/.test(k)) keys.add(k);
const files = readdirSync(join(root, 'tests')).filter(f => /^router-eval-[a-z]+\.mjs$/.test(f)).sort();
const sig = createHash('sha256').update(files.map(f => readFileSync(join(root, 'tests', f), 'utf8')).join('\n') + readFileSync(join(root, 'js', 'engine.js'), 'utf8')).digest('hex').slice(0, 16);
const text = `// MADE BY aluma/tools/eval-keys.mjs – do not edit. The stems / skeletons of the words of all ${evals.length} eval questions
// (only Hebrew words of made-up test questions). worker.js autoReview: a trainer word that is not here cannot change an eval answer.
export const EVAL_SIG = '${sig}';
export const EVAL_COUNT = ${evals.length};
export const EVAL_KEYS = new Set(${JSON.stringify([...keys].sort().join(' '))}.split(' '));
`;
if (process.argv.includes('--check')) {
  let cur = ''; try { cur = readFileSync(out, 'utf8'); } catch { /* none */ }
  if (cur !== text) { console.log('eval-keys.js is OUT OF DATE – run: node aluma/tools/eval-keys.mjs'); process.exit(1); }
  console.log('eval-keys.js up to date:', keys.size, 'keys,', evals.length, 'questions');
} else { writeFileSync(out, text); console.log('wrote', out, keys.size, 'keys,', evals.length, 'questions'); }
