// Runs an evaluation set through the fast router + engine (like router-test.mjs, for the sets router-eval-*.mjs).
// Usage: node aluma/tests/router-eval.mjs aluma/tests/router-eval-a.mjs [--verbose]
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
globalThis.sessionStorage = globalThis.localStorage;
const { routeQuestion, answer } = await import('../js/engine.js');
const { buildContext } = await import('../js/auth.js');
const file = process.argv.find(a => a.endsWith('.mjs') && a.includes('router-eval-'));
const { EVAL } = await import(pathToFileURL(resolve(file)).href);
const verbose = process.argv.includes('--verbose');
let n = 0, ok = 0, fastWanted = 0, fastGot = 0, wrongFast = 0, aiWanted = 0;
const fails = [];
for (const [uid, rows] of Object.entries(EVAL)) {
  const ctx = buildContext(uid);
  for (const [q, want] of rows) {
    n++;
    const r = routeQuestion(ctx, q);
    let good, ans = '';
    if (want === 'ai') { aiWanted++; good = !r.intent; if (!good) wrongFast++; }
    else {
      fastWanted++; good = r.intent === want;
      if (good) {
        const a = answer(ctx, q, { activeStudentId: ctx.allowedStudentIds[0], intent: r.intent, routed: r.t });
        ans = (a.text || '').replace(/\s+/g, ' ');
        if (/לא בטוחה שהבנתי|משהו השתבש|^אפשר לשאול אותי על/.test(ans)) good = false; else fastGot++;   // a generic menu is not an answer
      }
    }
    if (good) ok++; else fails.push(`${uid.padEnd(7)} ${want.padEnd(16)} ${q}  →  ${r.intent || r.why}${ans ? '  | ' + ans.slice(0, 90) : ''}`);
    if (verbose) console.log(good ? 'ok  ' : 'FAIL', want.padEnd(16), q, '→', r.intent || r.why);
  }
}
if (!process.argv.includes('--quiet')) console.log(fails.map(f => 'FAIL ' + f).join('\n'));
console.log(`\n${ok}/${n} correct (${Math.round(ok / n * 100)}%) · fast coverage ${fastGot}/${fastWanted} (${Math.round(fastGot / fastWanted * 100)}%) · wrong fast answers on AI questions: ${wrongFast}/${aiWanted}`);
