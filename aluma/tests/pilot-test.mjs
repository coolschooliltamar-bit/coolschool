// The pilot's numbers (29.12): js/pilot.js on the device + the real apps-script.gs on a pretend sheet.
// Usage: node aluma/tests/pilot-test.mjs
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
const store = {}; globalThis.localStorage = { getItem: k => store[k] ?? null, setItem: (k, v) => { store[k] = String(v); }, removeItem: k => { delete store[k]; } };
let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
const P = await import('../js/pilot.js');
const URL_ = 'https://script.google.com/macros/s/AKfycbx_test-123/exec';
P.count('entries'); P.entered(); P.question(); P.tokens({ promptTokenCount: 5 });
let hits = 0; await P.send({ url: URL_, fetchImpl: async () => { hits++; } });
ok(!P.active() && P.showButtons() && !Object.keys(store).length && !hits, 'not a pilot build: nothing counted, stored or sent; the buttons stay');
globalThis.ALUMA_VARIANT = 'B'; ok(!P.showButtons(), 'version B: no opening buttons'); globalThis.ALUMA_VARIANT = 'A'; ok(P.showButtons(), 'version A: with them');
// one app for everyone: the device draws once and keeps it
globalThis.ALUMA_VARIANT = 'R'; const v1 = P.variant();
ok(/^[AB]$/.test(v1) && store['aluma-pilot-v'] === v1 && P.active() && P.showButtons() === (v1 === 'A'), 'the pilot app draws a version and keeps it (' + v1 + ')');
P.setOn(false); P.setOn(true); ok(Array.from({ length: 50 }, () => P.variant()).every(x => x === v1), 'the same version every time, also after turning the numbers off and on');
store['aluma-pilot-v'] = v1 === 'A' ? 'B' : 'A'; ok(P.variant() !== v1, 'what the device kept decides, not a new draw');
let a = 0; for (let i = 0; i < 400; i++) { delete store['aluma-pilot-v']; const Q = await import('../js/pilot.js?n=' + i); if (Q.variant() === 'A') a++; }
ok(a > 140 && a < 260, `400 new devices: about half and half (${a} with buttons)`);
Object.keys(store).forEach(k => delete store[k]); globalThis.ALUMA_VARIANT = 'A';
const t0 = Date.now();
P.entered(t0); P.entered(t0 + 60e3); P.left(t0 + 120e3); P.entered(t0 + 180e3); P.entered(t0 + 180e3 + 5 * 60e3);
P.question({ from: 'b2', topic: 'grades', warm: true }); P.question({ from: '', gemini: true }); P.question({ from: 'chip', topic: 'safety' }); P.question({ topic: 'constructor', unknown: true }); P.count('notit'); P.count('nope');
P.tokens({ model: 'gemini-9-flash', promptTokenCount: 1000, candidatesTokenCount: 200, thoughtsTokenCount: 50 }); P.tokens({ promptTokenCount: 100, candidatesTokenCount: 'x' });
const d = P.build(), n = d.days[0].n;
ok(n.entries === 2, 'back within 5 minutes = the same entry; after 5 = a new one');
ok(n.questions === 4 && n.b2 === 1 && n.chips === 1 && n.typed === 2 && n.gemini === 1 && n.warm === 1 && n.unknown === 1 && n.notit === 1 && !('nope' in n), 'questions: by button / suggestion / typed, Gemini or not, "לא מה ששאלתי"');
ok(n.calls === 2 && n.tok_in === 1100 && d.days[0].model === 'gemini-9-flash', 'Gemini calls and tokens in');
ok(n.tok_out === 250, 'tokens out: with the thinking; a broken number is ignored (' + n.tok_out + ')');
ok(JSON.stringify(d.days[0].topics) === '{"ציונים":1}' && !/safety/.test(JSON.stringify(d)), 'a safety question leaves no mark');
ok(/^d[a-z0-9]{10}$/.test(d.id) && JSON.stringify(Object.keys(d).sort()) === '["days","id","platform","token","version"]', 'only a random code, version, device kind and numbers');
let sent = null; ok(await P.send({ url: URL_, fetchImpl: async (u, o) => { sent = o; } }) && sent.mode === 'no-cors', 'sent to the web app');
ok(await P.send({ url: URL_, fetchImpl: async () => { throw new TypeError('x'); } }) === false && P.build().days[0].n.questions === 4, 'no internet: the numbers stay for the next time');

// the real script on a pretend sheet
class Sheet { constructor(name) { this.name = name; this.c = []; } getName() { return this.name; } getLastRow() { return this.c.length; }
  setFrozenRows() {} setRightToLeft() {} hideColumns() {} setColumnWidth() {} setColumnWidths() {} appendRow(r) { this.c.push(r); }
  getRange(a, col, h = 1, w = 1) { const s = this; let r = a;
    if (typeof a === 'string') { const m = a.match(/^([A-Z])(\d+):[A-Z](\d+)$/); if (!m) return { setNumberFormat() {} }; r = +m[2]; col = m[1].charCodeAt(0) - 64; h = m[3] - m[2] + 1; }
    const o = { getValues: () => Array.from({ length: h }, (_, i) => Array.from({ length: w }, (_, j) => (s.c[r - 1 + i] || [])[col - 1 + j] ?? '')),
      setValues: v => { if (v.length !== h || v.some(x => x.length !== w)) throw new Error('size'); v.forEach((x, i) => x.forEach((y, j) => { (s.c[r - 1 + i] = s.c[r - 1 + i] || [])[col - 1 + j] = y; })); return o; }, setFontWeight: () => o, setFontWeights: () => o }; return o; } }
const sheets = [new Sheet('באגים')]; let menu = 0, shown = ''; const props = {};
const ss = { getSheets: () => sheets, getSheetByName: x => sheets.find(s => s.name === x) || null, insertSheet: (x, i) => { const s = new Sheet(x); sheets.splice(i, 0, s); return s; } };
const G = vm.createContext({ SpreadsheetApp: { getActiveSpreadsheet: () => ss, flush() {}, getUi: () => ({ createMenu: () => ({ addItem() { menu++; return this; }, addToUi() {} }), alert: (t, m) => { shown = m; }, ButtonSet: {} }) },
  PropertiesService: { getScriptProperties: () => ({ getProperty: k => props[k] ?? null, setProperty: (k, v) => { props[k] = v; } }) }, Utilities: { getUuid: () => crypto.randomUUID() },
  LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) }, ContentService: { MimeType: {}, createTextOutput: t => ({ setMimeType: () => JSON.parse(t) }) } });
vm.runInContext(readFileSync(new URL('../../integrations/bugs/apps-script.gs', import.meta.url), 'utf8'), G);
const post = x => G.doPost({ postData: { contents: typeof x === 'string' ? x : JSON.stringify(x) } }).ok;
ok(post(sent.body) && post(sent.body) && sheets[1].name === 'נתוני שימוש' && sheets[1].c.length === 2, 'the sheet: a new tab after the bugs; the same send twice = one row');
P.question({ from: 'b1' }); post(P.build()); post(sent.body);
ok(sheets[1].c.length === 2 && sheets[1].c[1][7] === 5, 'a later send updates the row, an old one that arrives late does not lower it');
ok(post({ token: 'aluma-bugs-1', id: 'x', text: '=1+1' }) && sheets[0].c.length === 1 && sheets[0].c[0][6] === "'=1+1", 'bug reports still go to the first tab');
const other = (id, variant, x) => ({ token: P.TOKEN, id, version: 'v', platform: 'p', days: x.map(([day, n]) => ({ day, variant, n, topics: {} })) });
post(other('dbbbbbbbbbb', 'B', [['2027-01-03', { entries: 1, questions: 4, gemini: 1, calls: 1, tok_in: 9000, tok_out: 1000 }], ['2027-01-04', { entries: 1 }]])); post(other('dccccccccc1', 'B', [['2027-01-03', { login_fail: 2 }]]));
post(other('deeeeeeeee1', 'B', [['2027-01-03', { entries: 1, questions: 1, tok_in: 500 }], ['2027-01-04', { entries: 1, questions: 1, tok_in: 300 }]]));   // 2 questions on two days: fewer than 3
post(other('dfffffffff1', 'A', [['2027-01-03', { entries: 1, questions: 2, tok_in: 50 }], ['2027-01-04', { entries: 1, questions: 1 }]]));   // 3 over two days: counted
const rows = sheets[1].c.length;
ok(!post({ ...other('=evil', 'B', []) }) && post(other('dddddddddd1', 'C', [['2027-01-03', {}]])) && post(other('dddddddddd1', 'A', [['=1+1', {}]])) && sheets[1].c.length === rows && !post('{') && !post({ token: 'no' }), 'junk is refused');
G.onOpen(); const S = sheets[2], get = x => S.c.find(r => r[0] === x);
ok(S.name === 'סיכום' && menu === 3 && get('מכשירים שהתחברו').slice(1).join() === '2,2,4' && get('מכשירים שפתחו את אלומה').slice(1).join() === '2,3,5', 'the summary: A, B, together');
ok(get('חזרו ביום נוסף')[2] === '100%' && get('לחיצות על הכפתורים')[1] === 2 && get('לחיצות על "לא מה ששאלתי"')[1] === 1, 'coming back, buttons, "לא מה ששאלתי"');
ok(get('שאלות ש-Gemini ענה').slice(1).join() === '1,1,2' && get('שאלות שאלומה ענתה לבד').slice(1).join() === '7,5,12', 'Gemini against Aluma alone');
ok(get('תלמידים ששאלו 3 שאלות או יותר').slice(1).join() === '2,1,3' && get('תלמידים ששאלו פחות מ-3 שאלות').slice(1).join() === '0,1,1', 'fewer than 3 questions in the whole pilot, not in one day');
ok(get('שאלות בממוצע לתלמיד (כל מי שהתחבר)')[3] === 3.5 && get('שאלות בממוצע לתלמיד (מי ששאל 3 או יותר)')[3] === 4, 'average questions: everyone who logged in / 3 or more');
ok(get('טוקנים בממוצע לתלמיד (מי ששאל 3 או יותר)')[3] === Math.round((1350 + 10000 + 50) / 3) && get('הכי הרבה טוקנים לתלמיד אחד')[3] === 10000, 'tokens: average per student and the highest');
ok(get('עלות משוערת (דולר)')[3] === '', 'no price written → no cost shown'); S.c[0][6] = 1; S.c[1][6] = 2; G.updateSummary();
ok(get('עלות משוערת (דולר)')[2] === 0.0118 && S.c[0][6] === 1, 'with prices: the cost; the prices are kept');
// the admin page's daily summary
const read = key => G.doPost({ postData: { contents: JSON.stringify({ token: 'aluma-read-1', key }) } });
ok(read(undefined).why === 'key' && !read(undefined).all, 'the summary is not given before a code was made'); G.showKey(); const key = shown.match(/^[0-9a-f]{64}/)[0];
ok(read('x').why === 'key' && read('').why === 'key', 'nor with a wrong code'); const R = read(key), day = x => R.days.find(d => d.day === x).rows, of = (l, x) => l.find(r => r[0] === x);
ok(JSON.stringify(R.all) === JSON.stringify(S.c.slice(0, R.all.length).map(r => r.slice(0, 4))), 'the whole pilot = exactly the sheet\'s summary');
ok(of(day('2027-01-03'), 'שאלות').slice(1).join() === '2,5,7' && of(day('2027-01-04'), 'שאלות').slice(1).join() === '1,1,2', 'one day: only that day\'s numbers');
ok(of(day('2027-01-04'), 'מתוכם: השתמשו גם ביום קודם').slice(1).join() === '1,2,3' && of(day('2027-01-03'), 'מתוכם: השתמשו גם ביום קודם')[3] === 0 && !of(day('2027-01-04'), 'חזרו ביום נוסף'), 'who was here on an earlier day');
ok(R.days[0].day > R.days.at(-1).day && !/d[a-z]{9,10}1?\b/.test(JSON.stringify(R).replace(/"days"/, '')) && !JSON.stringify(R).includes(P.build().id), 'newest first; no device code leaves the sheet');
G.newKey(); ok(read(key).why === 'key', 'a new code: the old one stops working'); globalThis.READ = R;
P.setOn(false); P.question(); ok(!P.isOn() && !store['aluma-pilot'], 'turned off: what was kept is deleted and nothing is counted'); P.setOn(true); ok(P.isOn(), 'and on again');
console.log(fails ? `${fails} FAILED` : 'ALL PASSED'); process.exit(fails ? 1 : 0);
