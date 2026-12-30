// Gemini over a shaky network: a request that fails at once is tried again once; the error says why in plain words.
// Usage: node aluma/tests/gemini-net-test.mjs
const store = {}; globalThis.localStorage = { getItem: k => store[k] ?? null, setItem: (k, v) => { store[k] = String(v); }, removeItem: k => { delete store[k]; } };
globalThis.sessionStorage = globalThis.localStorage;
globalThis.location = { origin: 'http://localhost', href: 'http://localhost/', search: '', hash: '' };
let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
let plan = [], calls = 0;
globalThis.fetch = async () => { calls++; const p = plan.shift(); if (p instanceof Error) throw p; return { ok: true, status: 200, json: async () => p || { models: [{ name: 'models/gemini-9-flash-lite', supportedGenerationMethods: ['generateContent'] }] } }; };
const AI = await import('../js/gemini.js');
const answer = { candidates: [{ content: { parts: [{ text: '{"a":"שלום"}' }] } }] };
const schema = { type: 'object', properties: { a: { type: 'string' } } };

plan = [{ models: [{ name: 'models/gemini-9-flash-lite', supportedGenerationMethods: ['generateContent'] }] }, new TypeError('Failed to fetch'), answer]; calls = 0;
let t = Date.now(), r = await AI.generateJSON('x', schema, { deadlineMs: 20000 });
ok(r && r.a === 'שלום' && calls === 3, `a request that failed at once is tried again and answers (${calls} requests, ${Date.now() - t} ms)`);

for (const [err, want, label] of [
  [new TypeError('Unable to resolve host "aluma.aluma-school.workers.dev": No address associated with hostname'), /DNS/, 'DNS'],
  [new TypeError('java.security.cert.CertPathValidatorException: Trust anchor for certification path not found.'), /המאובטח/, 'SSL'],
  [new TypeError('Failed to fetch'), /אין חיבור לשרתים של Gemini/, 'other'],
]) {
  plan = [err, err]; calls = 0;
  try { await AI.generateJSON('x', schema, { deadlineMs: 20000 }); ok(false, label + ': should fail'); }
  catch (e) { ok(want.test(e.message) && calls === 2 && !/workers\.dev"?:/.test(e.message.replace(/\(.*$/, '')), `${label}: tried twice, says why – ${e.message.slice(0, 90)}`); }
}
console.log(fails ? `${fails} FAILED` : 'ALL PASSED'); process.exit(fails ? 1 : 0);
