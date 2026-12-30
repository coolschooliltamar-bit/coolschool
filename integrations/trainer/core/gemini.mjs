// Gemini for Aluma's trainer: writes made-up student questions and double-checks a topic. Only made-up text is ever sent
// (never a real student's question, never WhatsApp). The key is the owner's own Gemini key (Google AI Studio), kept by the
// trainer app encrypted on the PC (Windows DPAPI) – it is passed in here and never written anywhere by this module.
// used when Google's list cannot be read: the cheapest names Google keeps (the -latest aliases first)
const FALLBACK = ['models/gemini-flash-lite-latest', 'models/gemini-3.5-flash-lite', 'models/gemini-flash-latest', 'models/gemini-3.5-flash'];
const BASE = (globalThis.process && process.env.ALUMA_TRAINER_GEMINI) || 'https://generativelanguage.googleapis.com/v1beta';   // the env: tests only (a pretend Gemini)

// the model: the cheapest fast one Google lists now (flash-lite first, newest version first); a retired model answers 404
// and the next one is tried
export function rankModels(models) {
  const ok = models.filter(m => (m.supportedGenerationMethods || []).includes('generateContent'))
    .map(m => String(m.name || '')).filter(n => /gemini-([\d.]+-)?flash/.test(n) && !/(tts|image|embed|live|audio|exp|thinking|native)/.test(n));   // also gemini-flash-lite-latest
  const ver = n => parseFloat((n.match(/gemini-([\d.]+)/) || [])[1] || '0');
  const tier = n => (/flash-lite/.test(n) ? 0 : 1) + (/preview/.test(n) ? 2 : 0);
  return ok.sort((a, b) => tier(a) - tier(b) || ver(b) - ver(a));
}

// minGapMs: at least this long between two requests (19.12: with a big budget the trainer sent several a second and a
// free key's per-minute limit stopped it after 18). The env: tests only (0 = no wait).
const GAP = () => { const v = globalThis.process && process.env.ALUMA_TRAINER_GEMINI_GAP_MS; return v !== undefined && v !== '' ? +v : 4000; };
// Google's 429 says which limit was hit: per day (stop for tonight) or per minute (wait retryDelay and go on)
export function quotaInfo(body) {
  // any per-day quota in Google's list of what was broken = the daily limit (20.12: before, a list with both day and minute was taken as "per minute"
  // and the trainer waited minute after minute instead of saying the day's quota is gone)
  const t = String(body || ''), daily = /PerDay/i.test(t), m = t.match(/"retryDelay"\s*:\s*"(\d+(?:\.\d+)?)s"/);
  const id = (t.match(/"quotaId"\s*:\s*"([\w-]{1,80})"/) || [])[1] || '';
  return { daily, retryMs: m ? Math.round(+m[1] * 1000) : 0, quotaId: id };
}
export function makeGemini(key, { fetchImpl = globalThis.fetch, timeoutMs = 60000, minGapMs = GAP(), sleep = ms => new Promise(r => setTimeout(r, ms)) } = {}) {
  let list = null, model = null, lastAt = 0;
  const call = async (url, init = {}) => {
    const ac = new AbortController(); const t = setTimeout(() => ac.abort(), timeoutMs);
    try { return await fetchImpl(url, { ...init, headers: { 'x-goog-api-key': key, 'Content-Type': 'application/json', ...(init.headers || {}) }, signal: ac.signal }); }
    finally { clearTimeout(t); }
  };
  // Google's list of models (all pages). 20.12: the trainer stopped with an error here that had no name ('err-other') – now a
  // bad key still stops (400/403), and any other trouble with the list (no answer, 5xx, 429, nothing that fits) falls back
  // to Google's fixed names; a name that does not exist answers 404 and the next one is tried.
  async function pick() {
    if (!list) {
      let models = [], token = '', why = '';
      try {
        for (let page = 0; page < 5; page++) {
          const r = await call(`${BASE}/models?pageSize=200${token ? '&pageToken=' + encodeURIComponent(token) : ''}`);
          if (r.status === 400 || r.status === 403) throw Object.assign(new Error('מפתח Gemini לא תקין'), { status: r.status, badKey: true, code: `http-${r.status}` });
          if (!r.ok) { why = `list-http-${r.status}`; break; }
          const d = await r.json().catch(() => ({})); models.push(...(d.models || [])); token = d.nextPageToken || ''; if (!token) break;
        }
      } catch (e) { if (e.badKey) throw e; why = e.name === 'AbortError' ? 'list-timeout' : 'list-net'; }
      list = rankModels(models);
      if (!list.length) { listWhy = why || 'list-empty'; list = [...FALLBACK]; }
    }
    model = list[0]; return model;
  }
  let listWhy = '';
  // → the parsed JSON Gemini returned for the prompt (with a response schema)
  // 20.12: a night stopped after 10 errors from Google that were not the quota (reason 'gemini'). Now every error has a short
  // code (http-503 / json / empty / timeout / net) for the window and the phone, and a model that fails (5xx, a bad or empty
  // answer, no answer in time) is skipped for this run – the next model in Google's list is tried at once.
  const bad = new Set();
  const fail = (m, code, msg) => { bad.add(m); model = null; return Object.assign(new Error(msg), { code }); };
  async function json(prompt, schema, { temperature = 1 } = {}) {
    let last = null;
    for (let i = 0; i < 3; i++) {
      if (!model) { await pick(); const ok = list.filter(x => !bad.has(x)); if (!ok.length) bad.clear(); model = ok[0] || list[0]; }
      const m = model;
      const wait = lastAt + minGapMs - Date.now(); if (wait > 0) await sleep(wait);
      lastAt = Date.now();
      let r;
      try {
        r = await call(`${BASE}/${m}:generateContent`, { method: 'POST', body: JSON.stringify({
          contents: [{ role: 'user', parts: [{ text: prompt }] }],
          generationConfig: { responseMimeType: 'application/json', responseSchema: schema, temperature } }) });
      } catch (e) { last = fail(m, e.name === 'AbortError' ? 'timeout' : 'net', e.name === 'AbortError' ? 'Gemini לא ענה בזמן' : 'אין חיבור ל-Gemini'); continue; }
      if (r.status === 404) { list = list.filter(x => x !== m); model = null; if (!list.length) list = null; continue; }   // retired model → the next
      if (r.status === 429) { const q = quotaInfo(await r.text().catch(() => '')); throw Object.assign(new Error(q.daily ? 'Gemini: המכסה היומית נגמרה' : 'Gemini: יותר מדי בקשות בדקה'), { status: 429, quota: true, code: 'http-429', ...q }); }
      if (r.status === 400 || r.status === 401 || r.status === 403) throw Object.assign(new Error('מפתח Gemini לא תקין'), { status: r.status, badKey: true, code: `http-${r.status}` });
      if (!r.ok) { last = fail(m, `http-${r.status}`, `Gemini: ${r.status} (${m.replace(/^models\//, '')})`); continue; }
      const d = await r.json().catch(() => null);
      const text = ((((d && d.candidates || [])[0] || {}).content || {}).parts || []).map(p => p.text || '').join('');
      if (!text) { last = fail(m, 'empty', `Gemini: תשובה ריקה (${m.replace(/^models\//, '')})`); continue; }
      try { return JSON.parse(text); } catch { last = fail(m, 'json', `Gemini: תשובה לא תקינה (${m.replace(/^models\//, '')})`); continue; }
    }
    throw last || Object.assign(new Error('Gemini: אין מודל זמין' + (listWhy ? ` (${listWhy})` : '')), { code: listWhy || 'no-model' });
  }
  return { json, model: () => model, listWhy: () => listWhy, test: async () => { await pick(); return model; } };
}
