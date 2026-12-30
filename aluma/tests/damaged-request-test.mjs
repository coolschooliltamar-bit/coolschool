// "השרת המקומי החזיר שגיאה 400" with no reason (30.12): a request damaged inside the computer is asked once more, then explained;
// a real refusal (with a reason) is never repeated.
globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} }; globalThis.sessionStorage = globalThis.localStorage; globalThis.ALUMA_MASHOV = true; globalThis.location = { origin: 'http://localhost', search: '', href: 'http://localhost/' };
let answers = [], n = 0; globalThis.fetch = async () => { n++; const [s, t] = answers.shift(); return new Response(t, { status: s }); };
const M = await import('../js/mashov-live.js'); let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
const run = async a => { answers = a; n = 0; try { return { v: await M.justify({}), n }; } catch (e) { return { e: e.message, n }; } };
let r = await run([[400, '<html>'], [200, '{"results":[]}']]); ok(r.v && r.n === 2, 'damaged once → asked again, works');
r = await run([[400, ''], [400, '{"error":"x","damaged":true,"kind":"entity.parse.failed"}']]); ok(/נפגמה בדרך/.test(r.e) && /entity\.parse\.failed/.test(r.e) && r.n === 2, 'damaged twice → says so');
r = await run([[400, '{"error":"משוב החזיר שגיאה 400"}']]); ok(r.e === 'משוב החזיר שגיאה 400' && r.n === 1, 'Mashov\'s own refusal: shown as is, not repeated');
r = await run([[401, '{"error":"שגויים"}']]); ok(r.e === 'שגויים' && r.n === 1, 'a wrong password: tried once');
r = await run([[500, '']]); ok(/500/.test(r.e) && r.n === 1, 'another error: not repeated');
const { createApp } = await import('../../integrations/mashov/src/server.js'); const s = createApp({ auth: null }).listen(0, '127.0.0.1'); await new Promise(x => s.once('listening', x));
const http = await import('node:http'); const out = await new Promise(done => { const q = http.request({ port: s.address().port, host: '127.0.0.1', path: '/api/mashov/login', method: 'POST', headers: { 'Content-Type': 'application/json' } }, x => { let b = ''; x.on('data', d => b += d).on('end', () => done({ s: x.statusCode, b })); }); q.end('{"password":"SECRET-1'); });
ok(out.s === 400 && JSON.parse(out.b).damaged === true && !/SECRET/.test(out.b), 'the server: JSON, marked damaged, without what was sent'); s.close();
console.log(fails ? `${fails} FAILED` : 'ALL PASSED'); process.exit(fails ? 1 : 0);
