// Tests only: Aluma's real worker.js with an in-memory D1 and KV.
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
export async function fakeServer() {
  const W = new URL('../server/', import.meta.url).pathname, sql = new DatabaseSync(':memory:'); sql.exec(readFileSync(W + 'schema.sql', 'utf8'));
  const stmt = q => { const st = sql.prepare(q); let args = []; const o = {
    bind(...a) { args = a; return o; }, async first() { return st.get(...args) ?? null; }, async all() { return { results: st.all(...args) }; },
    async run() { const r = /^\s*SELECT/i.test(q) ? st.all(...args) : st.run(...args); return { meta: { changes: r.changes ?? 0 } }; } }; return o; };
  const kv = new Map();
  const FILES = { async put(k, v) { if (v.byteLength > 25 * 1024 * 1024) throw new Error('KV: value too big'); kv.set(k, new Uint8Array(v)); }, async get(k, type) { return !kv.has(k) ? null : type === 'arrayBuffer' ? kv.get(k).slice().buffer : new Blob([kv.get(k)]).stream(); }, async delete(k) { kv.delete(k); } };
  const env = { DB: { prepare: stmt, async batch(l) { for (const s of l) await s.run(); } }, FILES, GEMINI_API_KEY: 'k', ADMIN_PASSWORD: 'open-sesame-123' };
  return { worker: (await import(W + 'worker.js')).default, env, kv, sql };
}
