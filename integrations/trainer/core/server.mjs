// Aluma's server, for the trainer: the shared vocabulary (read), and the trainer's own area (write, with its key).
// The key is made by the server ONCE, after the owner proves it is them with Aluma's admin password (/admin/trainer/pair);
// the trainer keeps only the key (encrypted on the PC) – the admin password is not kept anywhere.
export const SERVER = 'https://aluma.aluma-school.workers.dev';
export const ORIGIN = 'https://coolschooliltamar-bit.github.io';   // the server answers Aluma's own pages and apps only

// ALUMA_TRAINER_SERVER: tests only (a local copy of the worker) – the app itself always talks to Aluma's server
export function makeServer({ base = (globalThis.process && process.env.ALUMA_TRAINER_SERVER) || SERVER, fetchImpl = globalThis.fetch } = {}) {
  const post = async (path, body, headers = {}) => {
    const r = await fetchImpl(base + path, { method: 'POST', headers: { Origin: ORIGIN, 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body || {}) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw Object.assign(new Error((j.error && j.error.message) || `השרת החזיר ${r.status}`), { status: r.status });
    return j;
  };
  return {
    // admin password → the trainer's key (a new pairing replaces the old key)
    async pair(adminPassword) {
      const l = await post('/admin/login', { secret: String(adminPassword || '') });
      if (!l.admin || !l.token) throw new Error('סיסמת הניהול לא נכונה');
      const p = await post('/admin/trainer/pair', {}, { 'X-Aluma-Admin': l.token });
      if (!/^[0-9a-f]{64}$/.test(p.key || '')) throw new Error('השרת לא החזיר מפתח');
      return p.key;
    },
    async vocab() {
      const r = await fetchImpl(base + '/router/vocab', { headers: { Origin: ORIGIN } });
      if (!r.ok) throw new Error(`השרת החזיר ${r.status}`);
      return (await r.json()).vocab || {};
    },
    upload: (key, add, remove = []) => post('/router/trainer', { add, remove }, { 'X-Aluma-Trainer': key }),
    // the night's results → waiting for approval on the phone; also closes what was decided here and asks what the phone decided
    pending: (key, body) => post('/router/trainer/pending', body, { 'X-Aluma-Trainer': key }),
    // every minute: the PC's state (numbers only) → the server; a start / stop command from the phone ← the server
    poll: (key, status) => post('/router/trainer/poll', { status }, { 'X-Aluma-Trainer': key }),
    list: async key => (await post('/router/trainer/list', {}, { 'X-Aluma-Trainer': key })).words || {},
  };
}
