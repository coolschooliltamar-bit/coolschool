// Sending while recording (31.12): stop(true) in each way of listening. node aluma/tests/voice-drop-test.mjs
let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; }, wait = ms => new Promise(r => setTimeout(r, ms));
const ls = {}; globalThis.localStorage = { getItem: k => ls[k] ?? null, setItem: (k, v) => { ls[k] = String(v); }, removeItem: k => delete ls[k] };
globalThis.location = { origin: 'http://x', href: 'http://x/', search: '', hash: '' };
// Android: the plugin's last words come AFTER stop()
const L = {}, fire = (e, d) => [...(L[e] || [])].forEach(f => f(d)); let starts = 0;
globalThis.Capacitor = { isNativePlatform: () => true, Plugins: { AlumaSpeech: {
  addListener: async (e, f) => { (L[e] = L[e] || new Set()).add(f); return { remove: () => L[e].delete(f) }; },
  start: async () => { starts++; }, stop: async () => { setTimeout(() => { fire('partial', { text: 'ישן' }); fire('final', { text: 'ישן' }); fire('end', {}); }, 60); } } } };
const V = await import('../js/voice.js');
const run = () => { const r = { t: [], end: 0 }; r.stop = V.start({ onText: t => r.t.push(t), onEnd: () => r.end++, onError: m => r.t.push('ERR ' + m) }); return r; };
const a = run(); await wait(10); fire('partial', { text: 'ישן' }); const n = a.t.length; a.stop(true);
ok(n === 1 && a.end === 1, 'phone: dropped – ends at once');
const b = run(); await wait(20); ok(starts === 1, 'a new recording waits for the old one to close'); await wait(120);
ok(a.t.length === n && a.end === 1, 'the old one adds nothing'); ok(starts === 2 && !b.t.length && !b.end, 'its last words do not land in the new one');
fire('partial', { text: 'חדש' }); b.stop(); await wait(100); ok(b.t[0] === 'חדש' && b.end === 1, 'a usual stop still gets the last words');
// the Windows app: recorded, Gemini writes it down
delete globalThis.Capacitor; globalThis.alumaMashov = {}; globalThis.confirm = () => true; let tracks = 0, asked = 0;
Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { userAgent: 'Electron', mediaDevices: { getUserMedia: async () => ({ getTracks: () => [{ stop: () => tracks++ }] }) } } });
globalThis.MediaRecorder = class { constructor() { this.state = 'inactive'; this.mimeType = 'audio/webm'; } static isTypeSupported() { return true; } start() { this.state = 'recording'; this.ondataavailable({ data: new Blob(['abc']) }); } stop() { this.state = 'inactive'; setTimeout(() => this.onstop(), 5); } };
globalThis.fetch = async () => { asked++; return { ok: false, status: 500, json: async () => ({}) }; };
const c = run(); await wait(30); c.stop(true); await wait(200);
ok(c.end === 1 && !c.t.length && tracks === 1 && !asked, 'PC: dropped – the microphone closes, nothing more is sent to be written down');
console.log(fails ? `${fails} FAILED` : 'ALL PASSED'); process.exit(fails ? 1 : 0);
