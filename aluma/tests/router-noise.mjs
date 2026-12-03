// Robustness: every evaluation question (sets A–J) rewritten automatically – a filler word in front ("אממ", "יאללה",
// "תגידי"), a question mark, a doubled letter, a missing ה. The most important number: a question that must go to the
// model must NEVER get a fast answer because of the noise. Usage: node aluma/tests/router-noise.mjs [--verbose]
globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} }; globalThis.sessionStorage = globalThis.localStorage;
const { routeQuestion } = await import('../js/engine.js');
const { buildContext } = await import('../js/auth.js');
const verbose = process.argv.includes('--verbose');
const NOISE = [
  q => 'אממ ' + q, q => 'יאללה ' + q, q => 'תגידי ' + q, q => q + '?', q => q + '??',
  q => q.replace(/ ה(?=[א-ת]{3,})/, ' '),                                    // a missing ה ("המבחן" → "מבחן")
  q => q.replace(/([א-ת])\1?(?=[א-ת]* *$)/, '$1$1'),                          // a doubled letter at the end
];
let n = 0, same = 0, wrongFast = 0;
for (const x of 'abcdefghijk') {
  const { EVAL } = await import(`./router-eval-${x}.mjs`);
  for (const [uid, rows] of Object.entries(EVAL)) {
    const ctx = buildContext(uid);
    for (const [q, want] of rows) for (const f of NOISE) {
      const v = f(q); if (v === q) continue; n++;
      const r = routeQuestion(ctx, v), got = r.intent || 'ai';
      const good = got === want || (want !== 'ai' && got === 'ai');   // a fast question going to the model is safe, only slower
      if (want === 'ai' && got !== 'ai') { wrongFast++; console.log(`WRONG FAST [${x}] ${v} → ${got}`); }
      else if (got === want) same++;
      else if (verbose) console.log(`slower     [${x}] ${v} → model (wanted ${want})`);
    }
  }
}
console.log(`${n} noisy questions: ${same} answered like the original (${Math.round(100 * same / n)}%), wrong fast answers: ${wrongFast}`);
process.exit(wrongFast ? 1 : 0);
