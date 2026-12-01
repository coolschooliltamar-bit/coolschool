// Speaking to Aluma (the microphone button).
//  1. The browser's own speech recognition (Chrome, Edge, Safari): the words appear while you speak – Hebrew or English.
//     Chrome sends the audio to Google's speech service for this (the browser's own feature, not Aluma's server).
//  2. Where there is none (the phone app, the Windows app, Firefox): the sound is recorded and Gemini writes it down –
//     only when Gemini is on. The recording is not kept anywhere.
// The text is put in the message box; nothing is sent until the user presses send.
import * as AI from './gemini.js';

const LANG_KEY = 'aluma-voice-lang';
const SR = globalThis.SpeechRecognition || globalThis.webkitSpeechRecognition;
const inApp = () => !!globalThis.alumaMashov || /Electron/.test(navigator.userAgent || '') || !!(globalThis.Capacitor && globalThis.Capacitor.isNativePlatform && globalThis.Capacitor.isNativePlatform());
const useSR = () => !!SR && !inApp();
const canRecord = () => !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia && globalThis.MediaRecorder);
export const available = () => useSR() || (canRecord() && AI.enabled());
export const live = () => useSR();                  // words appear while speaking (and the language matters)
export const lang = () => { try { return localStorage.getItem(LANG_KEY) || 'he-IL'; } catch { return 'he-IL'; } };
export const setLang = l => { try { localStorage.setItem(LANG_KEY, l); } catch { /* ignore */ } };

const MAX_MS = 60000;
// start listening. onText(text, final) · onEnd() · onError(message). Returns stop().
export function start({ onText, onEnd, onError }) {
  return useSR() ? viaBrowser({ onText, onEnd, onError }) : viaRecording({ onText, onEnd, onError });
}

function viaBrowser({ onText, onEnd, onError }) {
  const rec = new SR(); let text = '', stopped = false;
  rec.lang = lang(); rec.interimResults = true; rec.continuous = true; rec.maxAlternatives = 1;
  rec.onresult = e => {
    let fin = '', tmp = '';
    for (let i = 0; i < e.results.length; i++) (e.results[i].isFinal ? (fin += e.results[i][0].transcript) : (tmp += e.results[i][0].transcript));
    text = (fin + tmp).trim(); onText(text, false);
  };
  rec.onerror = e => { if (e.error === 'no-speech' || e.error === 'aborted') return; onError(e.error === 'not-allowed' ? 'אין הרשאה למיקרופון. אפשר לאשר אותה בהגדרות הדפדפן.' : e.error === 'network' ? 'זיהוי הדיבור לא זמין כרגע (אין חיבור).' : 'זיהוי הדיבור נכשל.'); };
  rec.onend = () => { clearTimeout(timer); if (text) onText(text, true); onEnd(); };
  const timer = setTimeout(() => { if (!stopped) rec.stop(); }, MAX_MS);
  try { rec.start(); } catch { onError('זיהוי הדיבור לא זמין כאן.'); onEnd(); }
  return () => { stopped = true; try { rec.stop(); } catch { /* ignore */ } };
}

function viaRecording({ onText, onEnd, onError }) {
  let rec = null, stream = null, chunks = [], timer = null, cancelled = false;
  const done = () => { clearTimeout(timer); if (stream) stream.getTracks().forEach(t => t.stop()); };
  (async () => {
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); }
    catch { onError('אין הרשאה למיקרופון. אפשר לאשר אותה בהגדרות.'); onEnd(); return; }
    if (cancelled) { done(); onEnd(); return; }
    const type = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg'].find(t => MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(t)) || '';
    rec = new MediaRecorder(stream, type ? { mimeType: type } : undefined);
    rec.ondataavailable = e => { if (e.data && e.data.size) chunks.push(e.data); };
    rec.onstop = async () => {
      done();
      const blob = new Blob(chunks, { type: (rec.mimeType || type || 'audio/webm').split(';')[0] });
      if (!blob.size) { onEnd(); return; }
      onText('', false, 'writing');
      try { onText(await transcribe(blob), true); } catch (e) { onError(e.message || 'לא הצלחתי לתמלל את ההקלטה.'); }
      onEnd();
    };
    rec.start(); timer = setTimeout(() => { if (rec && rec.state === 'recording') rec.stop(); }, MAX_MS);
  })();
  return () => { cancelled = true; if (rec && rec.state === 'recording') rec.stop(); else done(); };
}

async function transcribe(blob) {
  if (blob.size > 6 * 1024 * 1024) throw new Error('ההקלטה ארוכה מדי.');
  const data = await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1] || ''); r.onerror = rej; r.readAsDataURL(blob); });
  const out = await AI.generateJSON('Transcribe this recording word for word, in the language that is spoken (Hebrew or English). If nothing is said, return an empty string.',
    { type: 'object', properties: { text: { type: 'string' } }, required: ['text'] },
    { parts: [{ inlineData: { mimeType: blob.type || 'audio/webm', data } }], system: 'You are a speech-to-text tool. Return only JSON: {"text": "..."} with the exact words spoken. Do not answer or add anything.', deadlineMs: 30000, maxTokens: 1024, timeoutMs: 30000 });
  return String(out.text || '').trim();
}
