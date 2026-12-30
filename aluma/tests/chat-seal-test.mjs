// The chat history encrypted on the device (28.12, the user's choice: "start – just make sure not to create bugs").
// store.js unlock() + mashov-live.js chatSealer(), with real AES-GCM (Node's WebCrypto) and a pretend vault.
// The cases that could lose a history are the point of this test.
let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
const LS = {}; globalThis.localStorage = { getItem: k => (k in LS ? LS[k] : null), setItem: (k, v) => { LS[k] = String(v); }, removeItem: k => { delete LS[k]; } };
globalThis.sessionStorage = globalThis.localStorage;
globalThis.location = { origin: 'http://localhost', href: 'http://localhost/', search: '', hash: '' };
const V = {}; let vaultDown = false, vaultKeeps = true;
globalThis.alumaSecure = { available: async () => true,
  save: async (v, k) => { if (vaultDown || !vaultKeeps) return false; V[k] = v; return true; },
  load: async k => { if (vaultDown) throw new Error('down'); return V[k] ?? null; }, clear: async k => { delete V[k]; } };
const KEY = 'aluma-proto-v1', SEALED = KEY + '.sealed';
let n = 0; const fresh = () => import('../js/store.js?i=' + (++n));     // a new start of the app (the module loaded again)
const ML = await import('../js/mashov-live.js');
const wait = ms => new Promise(r => setTimeout(r, ms));

// 1. a browser (no vault): plain, as before
delete globalThis.alumaSecure; { const S = await fresh(); ok(await S.unlock(ML.chatSealer) === 'plain', 'no vault: plain, as before');
  S.db().memories.u1 = [{ id: 1, text: 'אוהבת מתמטיקה' }]; S.save(); ok(/אוהבת מתמטיקה/.test(LS[KEY] || '') && !LS[SEALED], 'no vault: saved plain, nothing sealed'); }
// 2. the app (vault): the old plain history is converted, nothing lost, the plain copy deleted only after
globalThis.alumaSecure = { available: async () => true, save: async (v, k) => { if (vaultDown || !vaultKeeps) return false; V[k] = v; return true; }, load: async k => { if (vaultDown) throw new Error('down'); return V[k] ?? null; }, clear: async k => { delete V[k]; } };
{ const S = await fresh(); ok(S.db().memories.u1 && S.db().memories.u1[0].text === 'אוהבת מתמטיקה', 'before unlock: the old plain history is there');
  ok(await S.unlock(ML.chatSealer) === 'sealed', 'the app: sealed');
  ok(S.db().memories.u1[0].text === 'אוהבת מתמטיקה', 'converted: nothing lost');
  ok(!!LS[SEALED] && !(KEY in LS), 'the plain copy is gone, the encrypted one is there');
  ok(!/אוהבת|מתמטיקה/.test(LS[SEALED]), 'the encrypted copy does not show the text');
  ok(!!V['aluma-chat-key'] && V['aluma-chat-key'] !== V['aluma-mashov-snap'], 'its own key in the vault (not the Mashov copy\'s key)');
  (S.db().convs = { a: [{ title: 'מה יש לי מחר?' }] }); S.save(); await wait(400); await S.flush();
  ok(!(KEY in LS), 'a later save never writes the plain copy again'); }
// 3. the next start: the history opens
{ const S = await fresh(); await S.unlock(ML.chatSealer);
  ok(S.sealedState() === 'sealed' && S.db().convs.a[0].title === 'מה יש לי מחר?' && S.db().memories.u1[0].text === 'אוהבת מתמטיקה', 'next start: the whole history opens'); }
// 4. the vault does not answer while a sealed history exists: locked – nothing written over it, no new key
const before = LS[SEALED], keyBefore = V['aluma-chat-key'];
vaultDown = true; { const S = await fresh(); ok(await S.unlock(ML.chatSealer) === 'locked', 'vault down: locked');
  S.db().memories.x = [{ text: 'חדש' }]; S.save(); await wait(400);
  ok(LS[SEALED] === before && !(KEY in LS), 'locked: the encrypted history is NOT overwritten, no plain copy written'); }
vaultDown = false; ok(V['aluma-chat-key'] === keyBefore, 'no new key was made while the vault was down');
{ const S = await fresh(); await S.unlock(ML.chatSealer); ok(S.db().convs.a[0].title === 'מה יש לי מחר?', 'vault back: the history is all there'); }
// 5. the key is missing (e.g. app data cleared) but an encrypted copy exists: no new key over it, nothing overwritten
const k = V['aluma-chat-key']; delete V['aluma-chat-key'];
{ const sealedNow = LS[SEALED]; const S = await fresh(); const st = await S.unlock(ML.chatSealer); S.save(); await wait(400);
  ok(st === 'locked' && !V['aluma-chat-key'] && LS[SEALED] === sealedNow, 'no key + an encrypted copy: locked, no new key, the copy untouched'); }
V['aluma-chat-key'] = k;
// 6. a vault that says "saved" but does not keep it (older Windows app): plain, no encryption with a key we would lose
{ for (const x of Object.keys(LS)) delete LS[x]; for (const x of Object.keys(V)) delete V[x]; vaultKeeps = false;
  const S = await fresh(); ok(await S.unlock(ML.chatSealer) === 'plain' && !V['aluma-chat-key'], 'the vault cannot keep the key: plain, as before'); vaultKeeps = true; }
// 7. slow vault: after the time limit, an existing encrypted copy stays untouched
{ const S0 = await fresh(); await S0.unlock(ML.chatSealer); S0.db().memories.z = [{ text: 'z' }]; S0.save(); await S0.flush(); const sealed = LS[SEALED];
  const S = await fresh(); ok(await S.unlock(() => new Promise(r => setTimeout(() => r(null), 5000)), { timeoutMs: 100 }) === 'locked', 'a slow vault: locked after the time limit');
  S.save(); await wait(400); ok(LS[SEALED] === sealed, 'and the encrypted copy is untouched'); }
// 8. unlock runs once: a second call (the demo login calls boot again) never reloads over newer changes
{ const S = await fresh(); await S.unlock(ML.chatSealer); S.db().memories.y = [{ text: 'עכשיו' }]; S.save();
  await S.unlock(ML.chatSealer); ok(S.db().memories.y && S.db().memories.y[0].text === 'עכשיו', 'a second unlock does not reload over a change not yet written'); }
console.log(fails ? `${fails} FAILED` : 'ALL PASSED'); process.exit(fails ? 1 : 0);
