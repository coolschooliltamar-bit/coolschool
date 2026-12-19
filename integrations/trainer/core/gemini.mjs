// Gemini for Aluma's trainer: writes made-up student questions and double-checks a topic. Only made-up text is ever sent
// (never a real student's question, never WhatsApp). The key is the owner's own Gemini key (Google AI Studio), kept by the
// trainer app encrypted on the PC (Windows DPAPI) – it is passed in here and never written anywhere by this module.
const BASE = (globalThis.process && process.env.ALUMA_TRAINER_GEMINI) || 'https://generativelanguage.googleapis.com/v1beta';   // the env: tests only (a pretend Gemini)

// the model: the cheapest fast one Google lists now (flash-lite first, newest version first); a retired model answers 404
// and the next one is tried
export function rankModels(models) {
  const ok = models.filter(m => (m.supportedGenerationMethods || []).includes('generateContent'))
    .map(m => String(m.name || '')).filter(n => /gemini-[\d.]+-flash/.test(n) && !/(tts|image|embed|live|audio|exp|thinking|native)/.test(n));
  const ver = n => parseFloat((n.match(/gemini-([\d.]+)/) || [])[1] || '0');
  const tier = n => (/flash-lite/.test(n) ? 0 : 1) + (/preview/.test(n) ? 2 : 0);
  return ok.sort((a, b) => tier(a) - tier(b) || ver(b) - ver(a));
}

export function makeGemini(key, { fetchImpl = globalThis.fetch, timeoutMs = 60000 } = {}) {
  let list = null, model = null;
  const call = async (url, init = {}) => {
    const ac = new AbortController(); const t = setTimeout(() => ac.abort(), timeoutMs);
    try { return await fetchImpl(url, { ...init, headers: { 'x-goog-api-key': key, 'Content-Type': 'application/json', ...(init.headers || {}) }, signal: ac.signal }); }
    finally { clearTimeout(t); }
  };
  async function pick() {
    if (!list) {
      const r = await call(`${BASE}/models?pageSize=200`);
      if (!r.ok) throw Object.assign(new Error(r.status === 400 || r.status === 403 ? 'מפתח Gemini לא תקין' : `Gemini: ${r.status}`), { status: r.status, badKey: r.status === 400 || r.status === 403 });
      list = rankModels((await r.json()).models || []);
      if (!list.length) throw new Error('לא נמצא מודל Gemini מתאים');
    }
    model = list[0]; return model;
  }
  // → the parsed JSON Gemini returned for the prompt (with a response schema)
  async function json(prompt, schema, { temperature = 1 } = {}) {
    for (let i = 0; i < 3; i++) {
      const m = model || await pick();
      const r = await call(`${BASE}/${m}:generateContent`, { method: 'POST', body: JSON.stringify({
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        generationConfig: { responseMimeType: 'application/json', responseSchema: schema, temperature } }) });
      if (r.status === 404) { list = list.filter(x => x !== m); model = null; if (!list.length) list = null; continue; }   // retired model → the next
      if (!r.ok) throw Object.assign(new Error(r.status === 429 ? 'Gemini: מכסה' : `Gemini: ${r.status}`), { status: r.status, quota: r.status === 429, badKey: r.status === 400 || r.status === 403 });
      const d = await r.json();
      const text = ((((d.candidates || [])[0] || {}).content || {}).parts || []).map(p => p.text || '').join('');
      try { return JSON.parse(text); } catch { throw new Error('Gemini: תשובה לא תקינה'); }
    }
    throw new Error('Gemini: אין מודל זמין');
  }
  return { json, model: () => model, test: async () => { await pick(); return model; } };
}
