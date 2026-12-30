// The trainer's work, off the window's thread (worker_threads): Aluma's engine, the night, the morning, the upload.
// main.cjs owns the window, the secrets (DPAPI) and the state file; it sends commands here and saves every 'state' message.
import { parentPort, workerData } from 'node:worker_threads';
import { createTrainer, runNight, emptyState, geminiSource, templateSource } from './core/trainer.mjs';
import { makeGemini } from './core/gemini.mjs';
import { makeServer } from './core/server.mjs';

const { alumaDir, evalDir } = workerData;
const state = Object.assign(emptyState(), workerData.state || {});
const server = makeServer();
let T = null, running = false, stopFlag = false;
const send = (type, data = {}) => parentPort.postMessage({ type, ...data });
const saveState = () => send('state', { state });

async function ready() {
  if (T) return T;
  T = await createTrainer({ alumaDir, evalDir, state });
  try { T.setShared(await server.vocab()); } catch (e) { send('note', { text: `לא הצלחתי להוריד את המילון המשותף (${e.message}) – ממשיכה בלעדיו` }); }
  return T;
}

const handlers = {
  async init() { await ready(); saveState(); return { ok: true, keep: T.keepCount() }; },
  async run({ geminiKey, max, endAt, budget }) {
    if (running) return { ok: false, why: 'running' };
    await ready(); running = true; stopFlag = false;
    try { T.setShared(await server.vocab()); } catch { /* the copy from the start stays */ }
    const source = geminiKey ? geminiSource(makeGemini(geminiKey)) : templateSource(T.evals, { seed: Date.now() % 100000 });
    send('running', { on: true, source: source.name });
    try {
      const night = await runNight(T, source, { max, endAt, budget: geminiKey ? budget : Infinity, stop: () => stopFlag, persist: saveState,
        emit: e => { if (e.type === 'progress' || e.type === 'wait' || e.type === 'start') send('progress', { e: { ...e, cur: e.cur && { ...e.cur, items: undefined } } }); } });
      send('night', { night });
      return { ok: true, night };
    } catch (e) { send('note', { text: `האימון נעצר בגלל שגיאה: ${e.message}` }); return { ok: false, why: e.message }; }
    finally { running = false; send('running', { on: false }); saveState(); }
  },
  async stop() { stopFlag = true; return { ok: true }; },
  async approve({ id, yes }) { await ready(); T.approve(id, yes); saveState(); return { ok: true }; },
  async approveAll() { await ready(); for (const l of state.lessons.filter(x => x.status === 'new')) T.approve(l.id, true); saveState(); return { ok: true }; },
  async decide({ id, intent }) { await ready(); const r = T.decide(id, intent || null); saveState(); return r; },
  // the phone: send the new results (waiting for approval in Aluma's admin page), close what was decided here, bring
  // back what was decided on the phone
  async sync({ key }) {
    await ready();
    const out = T.forPhone(), close = T.toClose(), ask = T.askIds();
    if (!out.lessons.length && !out.specials.length && !close.length && !ask.length) return { ok: true, sent: 0, decided: 0 };
    const night = (state.nights[state.nights.length - 1] || {}).id || '';
    const r = await server.pending(key, { night, ...out, close, ask });
    if (!r.full) T.markPhone(out);
    T.closed(close);
    const decided = T.applyPhone(r.decisions || []);
    saveState();
    return { ok: true, sent: r.full ? 0 : out.lessons.length + out.specials.length, decided, full: !!r.full };
  },
  async upload({ key }) {
    await ready();
    const add = T.toUpload(); if (!add.length) return { ok: true, sent: 0 };
    const r = await server.upload(key, add);
    T.uploaded(); saveState();
    return { ok: true, sent: r.added || 0 };
  },
};
parentPort.on('message', async m => {
  try { send('reply', { id: m.id, result: await handlers[m.cmd](m.args || {}) }); }
  catch (e) { send('reply', { id: m.id, error: e.message || String(e) }); }
});
