// Two windows of Aluma over one saved history (store.js REV / join): the assistant's floating window and the app, plain and
// encrypted. Neither may write its older copy over what the other one saved.
let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
const LS = {}; globalThis.localStorage = { getItem: k => (k in LS ? LS[k] : null), setItem: (k, v) => { LS[k] = String(v); }, removeItem: k => { delete LS[k]; } };
globalThis.sessionStorage = globalThis.localStorage;
let n = 0; const open = () => import('../js/store.js?w=' + (++n));
const wait = ms => new Promise(r => setTimeout(r, ms));
const sealer = { seal: async t => { await wait(5); return JSON.stringify([...t].reverse().join('')); }, open: async b => { await wait(5); return [...JSON.parse(b)].reverse().join(''); } };
const conv = (id, at, k) => ({ id, at, messages: Array.from({ length: k }, (_, i) => ({ who: 'me', text: id + i })) });
for (const sealed of [false, true]) {
  const w = sealed ? 'encrypted' : 'plain'; for (const k of Object.keys(LS)) delete LS[k];
  const start = async () => { const S = await open(); await S.unlock(async () => (sealed ? sealer : null)); return S; };
  const done = S => (sealed ? S.flush() : S.save());
  const A = await start(); A.db().convs = { u: [conv('a', '2026-01-01', 2)] }; A.save(); await done(A);
  const B = await start(); ok(B.db().convs.u.length === 1, w + ': the window sees the saved history'); ok(await A.sync() === sealed, w + ': nothing new from the window yet');
  const held = A.db().convs.u[0];                                     // an answer is being written into it
  B.db().convs.u.unshift(conv('b', '2026-01-02', 2)); (B.db().memories.u = []).push({ id: 'm1', text: 'x' }); B.db().policies.dailyMessageLimit = 3; B.save(); await done(B);
  held.messages.push({ who: 'ai', text: 'more' }); A.save(); await done(A);   // the older window saves WITHOUT having looked
  const C = await start(), u = C.db().convs.u;
  ok(u.map(c => c.id).join() === 'b,a' && u[1].messages.length === 3 && u[0].messages.length === 2, w + ': both conversations are kept whole');
  ok(C.db().memories.u.length === 1 && C.db().policies.dailyMessageLimit === 3, w + ': the memory and the setting too');
  ok(A.db().convs.u.find(c => c.id === 'a') === held, w + ': the conversation being answered is still the same object');
  await A.sync(); A.db().convs.u.splice(0, 1); A.save(); await done(A); await A.sync();
  ok((await start()).db().convs.u.map(c => c.id).join() === 'a', w + ': a deleted conversation stays deleted');
  B.db().convs.u.unshift(conv('c', '2026-01-03', 1)); if (sealed) await Promise.all([B.flush(), A.flush()]); else { B.save(); A.save(); }
  ok((await start()).db().convs.u.some(c => c.id === 'c'), w + ': both saving at the same moment');
}
console.log(fails ? `${fails} FAILED` : 'ALL PASSED'); process.exit(fails ? 1 : 0);
