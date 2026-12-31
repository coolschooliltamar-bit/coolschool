// Speaking to Aluma (the microphone button). The words appear in the message box WHILE the user speaks, everywhere:
//  1. the phone app: Android's own speech recognition (AlumaSpeech plugin) – live words, Hebrew or English;
//  2. a browser with speech recognition (Chrome, Edge, Safari) – live words; Chrome uses Google's speech service;
//  3. the Windows app and other browsers: the sound is recorded and Gemini writes it down every ~2 seconds while
//     the user talks (and once more at the end). Asked once before the first use, because it goes to Google.
// Nothing is sent to the chat until the user presses send, and no recording is kept.
import * as AI from './gemini.js';

const LANG_KEY = 'aluma-voice-lang', OK_KEY = 'aluma-voice-gemini-ok';
const SR = globalThis.SpeechRecognition || globalThis.webkitSpeechRecognition;
const cap = () => globalThis.Capacitor;
const native = () => { const C = cap(); return C && C.isNativePlatform && C.isNativePlatform() && C.Plugins && C.Plugins.AlumaSpeech; };
const electron = () => !!globalThis.alumaMashov || /Electron/.test(navigator.userAgent || '');
const useSR = () => !!SR && !electron() && !native();
const canRecord = () => !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia && globalThis.MediaRecorder);
export const available = () => !!native() || useSR() || canRecord();
export const live = () => true;
// where the microphone permission is changed: the phone app / the Windows app open that settings page; a browser cannot
export const canOpenSettings = () => !!native() || !!(globalThis.alumaMashov && globalThis.alumaMashov.micSettings);
export function openSettings() { if (native()) return native().openSettings(); if (globalThis.alumaMashov && globalThis.alumaMashov.micSettings) return globalThis.alumaMashov.micSettings(); }
const NO_MIC = 'no-mic';   // onError(message, NO_MIC) → the app offers "פתיחת ההגדרות"                                           // every way shows the words while speaking
export const lang = () => { try { return localStorage.getItem(LANG_KEY) || 'he-IL'; } catch { return 'he-IL'; } };
export const setLang = l => { try { localStorage.setItem(LANG_KEY, l); } catch { /* ignore */ } };
const ls = { get: k => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* ignore */ } } };

const MAX_MS = 90000;
// onText(text, final) · onEnd() · onError(message). Returns stop(drop).
// stop(): the last words still come. stop(true) – the message was already sent: no more words, nothing more is transcribed.
// once (the phone app): one sentence – ends by itself at the first pause (assistant.js)
export function start({ onText, onEnd, onError, once = false }) {
  if (native()) return viaPhone({ onText, onEnd, onError, once });
  if (useSR()) return viaBrowser({ onText, onEnd, onError });
  if (!AI.enabled() && ls.get(OK_KEY) !== '1') {
    if (!confirm('כדי לכתוב את מה שאומרים, ההקלטה נשלחת ל-Gemini של Google (רק לתמלול, ולא נשמרת). להמשיך?')) { onEnd(); return () => {}; }
    ls.set(OK_KEY, '1');
  }
  return viaRecording({ onText, onEnd, onError });
}

// 1. the phone app
let winding = null;   // a dropped recording Android is still closing: the next one waits for it, so its last words never land there
function viaPhone({ onText, onEnd, onError, once }) {
  const P = native(), subs = []; let done = false, last = '';
  const finish = () => { if (done) return; done = true; subs.forEach(s => s && s.remove && s.remove()); onEnd(); };
  const before = winding; let gone = false;
  (async () => {
    if (before) await before;
    if (gone) return;
    subs.push(await P.addListener('partial', d => { last = d.text || last; onText(last, false); }));
    subs.push(await P.addListener('final', d => { last = d.text || last; if (last) onText(last, true); }));
    subs.push(await P.addListener('error', d => (d && d.code === 9 ? onError('לאלומה אין הרשאה למיקרופון.', NO_MIC) : onError('זיהוי הדיבור נכשל. נסו שוב.'))));
    subs.push(await P.addListener('end', finish));
    try { await P.start({ lang: lang(), once }); }
    catch (e) { if (/denied/.test(String(e && e.message))) onError('לאלומה אין הרשאה למיקרופון.', NO_MIC); else onError('זיהוי הדיבור לא זמין בטלפון הזה.'); finish(); }
  })();
  return drop => {
    if (!drop) { try { P.stop(); } catch { finish(); } return; }
    if (done) return;
    gone = true; onText = onError = () => {};
    const closed = new Promise(res => { let sub = null; const end = () => { if (sub && sub.remove) sub.remove(); res(); }; setTimeout(end, 1500); Promise.resolve(P.addListener('end', end)).then(s => { sub = s; }, () => {}); });
    winding = closed; closed.then(() => { if (winding === closed) winding = null; });
    try { Promise.resolve(P.stop()).catch(() => {}); } catch { /* already closed */ }
    finish();
  };
}

// 2. the browser's own speech recognition
function viaBrowser({ onText, onEnd, onError }) {
  const rec = new SR(); let text = '', stopped = false;
  rec.lang = lang(); rec.interimResults = true; rec.continuous = true; rec.maxAlternatives = 1;
  rec.onresult = e => {
    let fin = '', tmp = '';
    for (let i = 0; i < e.results.length; i++) (e.results[i].isFinal ? (fin += e.results[i][0].transcript) : (tmp += e.results[i][0].transcript));
    text = (fin + tmp).trim(); onText(text, false);
  };
  rec.onerror = e => { if (e.error === 'no-speech' || e.error === 'aborted') return; stopped = true;   // a real error: do not start again
    e.error === 'not-allowed' ? onError('לדפדפן אין הרשאה למיקרופון.', NO_MIC) : onError(e.error === 'network' ? 'זיהוי הדיבור לא זמין כרגע (אין חיבור).' : 'זיהוי הדיבור נכשל.'); };
  rec.onend = () => { if (!stopped) { try { rec.start(); return; } catch { /* ended */ } } clearTimeout(timer); if (text) onText(text, true); onEnd(); };   // Chrome stops after a pause – go on until stop
  const timer = setTimeout(() => { stopped = true; rec.stop(); }, MAX_MS);
  try { rec.start(); } catch { onError('זיהוי הדיבור לא זמין כאן.'); onEnd(); }
  return drop => {
    stopped = true;
    if (drop) { clearTimeout(timer); rec.onresult = rec.onerror = rec.onend = null; text = ''; }
    try { if (drop && rec.abort) rec.abort(); else rec.stop(); } catch { /* ignore */ }
    if (drop) onEnd();
  };
}

// 3. recording + Gemini, updated every ~2 seconds while speaking
const TICK_MS = 2000;
function viaRecording({ onText, onEnd, onError }) {
  let rec = null, stream = null, chunks = [], timer = null, tick = null, cancelled = false, dropped = false, busy = false, seq = 0, shown = -1, lastSize = 0, text = '';
  const done = () => { clearTimeout(timer); clearInterval(tick); if (stream) stream.getTracks().forEach(t => t.stop()); };
  const mime = () => (rec && rec.mimeType || 'audio/webm').split(';')[0];
  const update = async final => {
    const blob = new Blob(chunks, { type: mime() });
    if (!blob.size || (!final && (busy || blob.size === lastSize))) return;
    busy = true; lastSize = blob.size; const n = ++seq;
    try { const t = await transcribe(blob); if (dropped) return; if (n > shown) { shown = n; text = t || text; onText(text, final); } }
    catch (e) { if (final && !dropped) onError(e.message || 'לא הצלחתי לתמלל את ההקלטה.'); }
    finally { busy = false; }
  };
  (async () => {
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } }); }
    catch { onError('לאלומה אין הרשאה למיקרופון.', NO_MIC); onEnd(); return; }
    if (cancelled) { done(); if (!dropped) onEnd(); return; }
    const type = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg'].find(t => MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(t)) || '';
    rec = new MediaRecorder(stream, type ? { mimeType: type, audioBitsPerSecond: 32000 } : undefined);
    rec.ondataavailable = e => { if (e.data && e.data.size) chunks.push(e.data); };
    rec.onstop = async () => {
      done();
      if (dropped) return;
      while (busy) await new Promise(r => setTimeout(r, 100));
      if (dropped) return;
      onText(text, false, 'writing'); await update(true); if (!dropped) onEnd();
    };
    rec.start(500);                                                    // a piece every half second
    tick = setInterval(() => update(false), TICK_MS);                  // the words so far, while speaking
    timer = setTimeout(() => { if (rec && rec.state === 'recording') rec.stop(); }, MAX_MS);
  })();
  return drop => {
    cancelled = true; const first = drop && !dropped; if (drop) dropped = true;
    if (rec && rec.state === 'recording') rec.stop(); else done();
    if (first) onEnd();
  };
}

async function transcribe(blob) {
  if (blob.size > 6 * 1024 * 1024) throw new Error('ההקלטה ארוכה מדי.');
  const data = await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1] || ''); r.onerror = rej; r.readAsDataURL(blob); });
  const hint = lang() === 'en-US' ? 'The speaker probably speaks English.' : 'The speaker probably speaks Hebrew (Israeli); write Hebrew in Hebrew letters.';
  const out = await AI.generateJSON(`Transcribe this recording word for word, in the language that is spoken. ${hint} If nothing is said yet, return an empty string.`,
    { type: 'object', properties: { text: { type: 'string' } }, required: ['text'] },
    { parts: [{ inlineData: { mimeType: blob.type || 'audio/webm', data } }], system: 'You are a speech-to-text tool. Return only JSON: {"text": "..."} with the exact words spoken, with correct spelling and punctuation. Do not answer, translate or add anything.', deadlineMs: 20000, maxTokens: 1024, timeoutMs: 20000 });
  return String(out.text || '').trim();
}
