// Reading group names from a screenshot of WhatsApp's home screen on Android (30.12, the user's request).
// Everything happens on the device: the picture is never sent anywhere and never kept (ocr/ = Tesseract, runs offline).
// Aluma knows how the screen is built, so she does not read "all the text":
//  1. the round pictures (all the same size, at equal distances, on one side) → the chats' rows, and right-to-left / left-to-right
//  2. in each row: the upper line without the time at its end = the name; the lower line = the beginning of the last message
//  3. a group = the "קבוצות" filter is chosen at the top, or the last message begins with who wrote it ("רותי: …")
// Every other chat is a person (or not sure): its name is not returned – only how many there were ("maybe" = a school-like name).
import { schoolish, cleanName, norm } from './wa-groups.js';

const med = a => [...a].sort((x, y) => x - y)[a.length >> 1];
// the runs of true in f(0..n-1); holes of up to `gap` are part of a run
export function runs(n, f, gap = 0) {
  const out = []; let s = -1, last = -1;
  for (let i = 0; i < n; i++) if (f(i)) { if (s < 0) s = i; else if (i - last > gap + 1) { out.push([s, last]); s = i; } last = i; }
  if (s >= 0) out.push([s, last]); return out;
}

// ---------- 1. where the rows are ----------
// img: { width, height, data: RGBA }. → { rtl, dp, rows: [center y], edge: x where the text begins } or null (not a chat list)
export function layout(img) {
  const { width: W, height: H, data: d } = img, at = (x, y) => (y * W + x) * 4;
  const hist = new Map();                                        // the background: the most common color
  for (let y = 0; y < H; y += 7) for (let x = 0; x < W; x += 7) { const i = at(x, y), k = (d[i] >> 2) << 12 | (d[i + 1] >> 2) << 6 | d[i + 2] >> 2; hist.set(k, (hist.get(k) || 0) + 1); }
  const k = [...hist].sort((a, b) => b[1] - a[1])[0][0], bg = [(k >> 12) * 4 + 2, (k >> 6 & 63) * 4 + 2, (k & 63) * 4 + 2];
  const ink = (x, y) => { const i = at(x, y); return Math.abs(d[i] - bg[0]) + Math.abs(d[i + 1] - bg[1]) + Math.abs(d[i + 2] - bg[2]) > 45; };
  const side = right => {
    const xs = []; for (let f = 0.055; f <= 0.15; f += 0.005) xs.push(Math.round(right ? W * (1 - f) : W * f));
    const all = runs(H, y => xs.reduce((n, x) => n + ink(x, y), 0) >= 3, Math.round(W * 0.012));
    // round: it also ends after about its own height – the search field and the filters go on across the screen
    const across = y => { let n = 0, miss = 0, x = right ? W - 1 : 0; while (n < W * 0.4) { if (ink(x, y)) miss = 0; else if (++miss > W * 0.03 && n > W * 0.1) break; n++; x += right ? -1 : 1; } return n - miss; };
    const round = all.filter(([a, b]) => b - a > W * 0.095 && b - a < W * 0.165 && across((a + b) >> 1) < W * 0.27); if (!round.length) return null;
    const size = med(round.map(([a, b]) => b - a)), good = round.filter(([a, b]) => Math.abs(b - a - size) < size * 0.12);
    return { right, size, good, all };
  };
  const sides = [side(true), side(false)].filter(Boolean).sort((a, b) => b.good.length - a.good.length);
  if (!sides.length || sides[0].good.length < 2) return null;
  const { right: rtl, size, good, all } = sides[0], c = good.map(([a, b]) => (a + b) / 2);
  const steps = c.slice(1).map((y, i) => y - c[i]).filter(s => s > size * 1.15 && s < size * 2.1); if (!steps.length) return null;
  const pitch = med(steps), rows = [c[0]];
  for (const y of c.slice(1)) {                                  // a white picture on a white screen is not seen: its place is known
    const from = rows[rows.length - 1], n = Math.round((y - from) / pitch); if (!n) continue;
    if (Math.abs((y - from) / pitch - n) > 0.2) { if (y - from > pitch * 0.8) rows.push(y); continue; }
    for (let j = 1; j <= n; j++) rows.push(from + (y - from) * j / n);
  }
  // a picture that is only partly seen, one row above / below
  const part = y => all.some(([a, b]) => Math.min(b, y + size / 2) - Math.max(a, y - size / 2) > size * 0.45 && b - a > size * 0.7 && b - a < size * 1.15 && Math.abs((a + b) / 2 - y) < size * 0.3);
  while (rows[0] - pitch > size / 2 && part(rows[0] - pitch)) rows.unshift(rows[0] - pitch);
  while (rows[rows.length - 1] + pitch < H - size / 2 && part(rows[rows.length - 1] + pitch)) rows.push(rows[rows.length - 1] + pitch);
  // the picture's inner edge: the widest place of a round one
  const inner = med(good.map(([a, b]) => { const y = Math.round((a + b) / 2); let x = rtl ? Math.round(W * 0.92) : Math.round(W * 0.08), miss = 0;
    for (let i = 0; i < W * 0.25 && miss < W * 0.012; i++) { x += rtl ? -1 : 1; miss = ink(x, y) ? 0 : miss + 1; } return x; }));
  return { rtl, bg, dp: size / 50, pitch, rows, edge: inner, ink, dark: bg[0] + bg[1] + bg[2] < 380 };
}

// ---------- 2. the two lines of a row ----------
// → { name: box, last: box } (box = [x0, y0, x1, y1]); the time at the far end of the upper line is cut off
export function rowBoxes(img, L, cy) {
  const { width: W, height: H } = img, { rtl, dp, ink, edge } = L, x = i => (rtl ? edge - i : edge + i);
  const len = Math.floor((rtl ? edge : W - edge) - 6 * dp), top = Math.max(0, Math.round(cy - L.pitch * 0.46)), bot = Math.min(H - 1, Math.round(cy + L.pitch * 0.46));
  const line = y => { let n = 0; for (let i = 0; i < len * 0.75; i += 2) n += ink(x(i), y); return n; };
  let cut = Math.round(cy), best = Infinity;                     // the emptiest place near the middle = between the two lines
  for (let y = Math.max(top, Math.round(cy - 9 * dp)); y <= Math.min(bot, cy + 9 * dp); y++) { const n = line(y) * 100 + Math.abs(y - cy); if (n < best) { best = n; cut = y; } }
  const box = (y0, y1, isName) => {
    const ys = runs(y1 - y0, i => line(y0 + i) > 0, Math.round(3 * dp)).filter(([a, b]) => b - a > 5 * dp); if (!ys.length) return null;
    const [a, b] = ys.sort((p, q) => (q[1] - q[0]) - (p[1] - p[0]))[0], ya = y0 + a, yb = y0 + b;
    const cols = runs(len, i => { for (let y = ya; y <= yb; y += 1) if (ink(x(i), y)) return true; return false; }, Math.round(1.5 * dp)); if (!cols.length) return null;
    let end = cols.length - 1;
    if (isName && cols.length > 1) { let wide = 0; for (let i = 1; i < cols.length; i++) { const g = cols[i][0] - cols[i - 1][1]; if (g > wide && g > 6.5 * dp && cols[i][0] > len * 0.45) { wide = g; end = i - 1; } } }
    if (!isName) { const far = len - 34 * dp; while (end > 0 && cols[end][0] > far) end--; }   // the unread badge, the pin
    const p = 5 * dp, s = x(cols[0][0] - p), e = x(cols[end][1] + p);
    return [Math.min(s, e), ya - p, Math.max(s, e), yb + p].map((v, i) => Math.round(Math.max(0, Math.min(i % 2 ? H : W, v))));
  };
  return { name: box(top, cut, true), last: box(cut + 1, bot, false) };
}

// the chosen filter above the list (a green pill): its box, or null
export function chosenFilter(img, L) {
  const { width: W, data: d } = img, dp = L.dp, y1 = Math.max(0, Math.round(L.rows[0] - L.pitch * 0.5)), y0 = Math.max(0, Math.round(y1 - 130 * dp));
  const green = (x, y) => { const i = (y * W + x) * 4; return d[i + 1] - (d[i] + d[i + 2]) / 2 > 13; };
  const wide = y => runs(W, x => green(x, y), Math.round(3 * dp)).sort((a, b) => (b[1] - b[0]) - (a[1] - a[0]))[0];
  const ys = runs(y1 - y0, i => { const r = wide(y0 + i); return !!r && r[1] - r[0] > 26 * dp; }, Math.round(2 * dp)).filter(([a, b]) => b - a > 18 * dp && b - a < 52 * dp);
  if (!ys.length) return null;
  const [a, b] = ys[ys.length - 1], xs = []; for (let y = y0 + a + 3; y < y0 + b - 2; y += 3) { const r = wide(y); if (r) xs.push(r); }
  return [Math.min(...xs.map(r => r[0])), y0 + a, Math.max(...xs.map(r => r[1])), y0 + b];
}

// ---------- 3. what the words say ----------
const tidy = s => fixHebrew(cleanName(s)).replace(/[|©®™•°«»=_\\]+/g, ' ').replace(/(\d|[א-ת])\s+([׳״'"])\s*(?=[\dא-ת])/g, '$1$2').replace(/\s+/g, ' ').trim();
export const cleanTitle = s => tidy(s).replace(/(?:\s*(?:…|\.{2,}))+$/, '').replace(/^[^\p{L}\p{N}(]+|[^\p{L}\p{N})!?״"׳'.]+$/gu, '').trim();
// "רותי: …", "~ Dana: …", "+972 50-…: …"; a name in the other direction can also be read at the end of the line ("בוקר טוב Noa:")
export const hasSender = s => {
  const t = tidy(s).replace(/^[^\p{L}\p{N}+]+/u, '');
  return [...t.matchAll(/[:;](?=\s|\p{L}|$)/gu)].some((m, i) => {
    const before = t.slice(0, m.index).trim(), after = t.slice(m.index + 1).replace(/[^\p{L}\p{N}]+/gu, '');
    if (!/\p{L}|\d{6}|\d{3}-\d{4}/u.test(before)) return false;
    return !i && before.length <= 28 && before.split(' ').length <= 4 || !after || /[\u0590-\u05ff].*\s[A-Za-z][A-Za-z. ]{1,24}$/.test(before);
  });
};
export const isGroupsFilter = s => /קבוצ|קבוצות|group/i.test(s);
// what the reader gets wrong again and again: a geresh / gershayim that looks like י ("טי2" = ט׳2, "תשפיז" = תשפ״ז, "יח'יל" = יח״ל)
export const fixHebrew = s => s.replace(/(^|[\s(])(יא|יב|[א-ט]|י)[י'׳`"״]{1,2}(\d{1,2})(?=$|[\s),.\-–])/g, '$1$2׳$3').replace(/תש([פצ])[י'׳"״]{1,3}([א-ט])(?![א-ת])/g, 'תש$1״$2').replace(/(^|\s)י[י'׳"״]{1,3}([אב])(?=$|[\s\d])/g, '$1י״$2').replace(/((?:הקבצה|כיתה|כתה|שכבה|שכבת|קבוצה) [א-ט])י(?=$|\s)/g, '$1׳').replace(/(^|\s)([יו]?[בהלמש]?)יח[י'׳"״]{1,3}ל(?![א-ת])/g, '$1$2יח״ל');
// a name that was read almost right → the exact name this device already knows (numbers and class letters must be the same)
export function knownName(read, known) {
  const key = s => norm(s).replace(/[^\p{L}\p{N}]+/gu, ''), nums = s => (key(s).match(/\d+/g) || []).join(), a = key(read); if (!a) return null;
  let best = null, dist = Infinity;
  for (const k of known) { const b = key(k), n = b === a ? 0 : nums(k) === nums(read) && Math.max(a.length, b.length) >= 6 ? lev(a, b) : Infinity; if (n < dist && n <= Math.max(a.length, b.length) * 0.15) { best = k; dist = n; } }
  return best;
}
function lev(a, b) {
  let p = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) { const c = [i]; for (let j = 1; j <= b.length; j++) c[j] = Math.min(p[j] + 1, c[j - 1] + 1, p[j - 1] + (a[i - 1] !== b[j - 1])); p = c; }
  return p[b.length];
}
// rows: [{ name, last }] as read. → { groups, maybe, people }
export function pickGroups(rows, { filter = false, known = [] } = {}) {
  const groups = [], maybe = []; let people = 0; const has = (l, n) => l.some(x => norm(x) === norm(n));
  for (const r of rows) {
    const t = cleanTitle(r.name); if ((t.match(/[\p{L}\p{N}]/gu) || []).length < 2) continue;
    const k = knownName(t, known), n = k || t;
    if (filter || k || hasSender(r.last)) { if (!has(groups, n)) groups.push(n); } else if (schoolish(t)) { if (!has(maybe, n)) maybe.push(n); } else people++;
  }
  return { groups, maybe, people };
}

// ---------- the reading itself (a page only) ----------
const HERE = new URL('../ocr/', import.meta.url).href;
let engine = null;
async function reader() {
  if (!engine) engine = (async () => {
    const T = (await import('../ocr/tesseract.esm.min.js')).default;
    const make = lang => T.createWorker(lang, 1, { workerPath: HERE + 'worker.min.js', corePath: HERE + 'tesseract-core-simd-lstm.wasm.js', langPath: HERE.replace(/\/$/, ''), gzip: false, cacheMethod: 'none', workerBlobURL: false, errorHandler: () => {} });
    const all = await Promise.all(['heb', ['heb', 'eng']].map(make));
    await Promise.all(all.map(w => w.setParameters({ tessedit_pageseg_mode: '7', user_defined_dpi: '300' }))); return all;
  })().catch(e => { engine = null; throw e; });
  return engine;
}
export async function stop() { const e = engine; engine = null; if (e) try { for (const w of await e) w.terminate(); } catch { /* already gone */ } }   // the memory goes back to the phone

// one line, black on white, without colors (emoji, blue ticks): big enough to read
function crop(img, L, [x0, y0, x1, y1], keepColor = false, tall = 64) {
  const w = x1 - x0, h = y1 - y0, { data: d, width: W } = img, c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d'), out = g.createImageData(w, h), lum = i => 0.3 * d[i] + 0.59 * d[i + 1] + 0.11 * d[i + 2];
  const base = keepColor ? lum(((y0 + 3) * W + ((x0 + x1) >> 1)) * 4) : 0.3 * L.bg[0] + 0.59 * L.bg[1] + 0.11 * L.bg[2]; let max = 40;
  const v = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = ((y + y0) * W + x + x0) * 4, sat = Math.max(d[i], d[i + 1], d[i + 2]) - Math.min(d[i], d[i + 1], d[i + 2]); const k = !keepColor && sat > 60 ? 0 : Math.abs(lum(i) - base); v[y * w + x] = k; if (k > max) max = k; }
  for (let i = 0; i < v.length; i++) { const k = 255 - Math.min(255, v[i] / max * 255); out.data.set([k, k, k, 255], i * 4); }
  g.putImageData(out, 0, 0);
  const s = Math.max(0.6, Math.min(4, tall / h)), m = 12, b = document.createElement('canvas'); b.width = w * s + 2 * m; b.height = h * s + 2 * m;
  const q = b.getContext('2d'); q.fillStyle = '#fff'; q.fillRect(0, 0, b.width, b.height); q.imageSmoothingQuality = 'high'; q.drawImage(c, m, m, w * s, h * s); return b;
}
export async function pixels(file) {
  const bmp = await createImageBitmap(file), s = Math.min(1, 1440 / bmp.width, Math.sqrt(12e6 / (bmp.width * bmp.height)));
  const c = document.createElement('canvas'); c.width = Math.round(bmp.width * s); c.height = Math.round(bmp.height * s);
  const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(bmp, 0, 0, c.width, c.height); bmp.close(); return g.getImageData(0, 0, c.width, c.height);
}
// does the picture look like a list of chats? (no reading – a fraction of a second). Such a picture is never sent to Gemini,
// whatever was written with it: round pictures at equal distances, and two lines of text next to most of them
export function isChatList(img) {
  const L = layout(img); if (!L || L.rows.length < 3) return false;
  const two = L.rows.filter(y => { const b = rowBoxes(img, L, y); return b.name && b.last; }).length;
  return two >= 3 && two >= L.rows.length * 0.6;
}
export async function looksLikeChats(file) { try { return isChatList(await pixels(file)); } catch { return false; } }
// file: the screenshot. known: the groups this device knows. onStep(done, all) → { groups, maybe, people, filter } ; not a chat list → null
export async function readScreen(file, { known = [], onStep = () => {} } = {}) {
  const img = await pixels(file), L = layout(img); if (!L) return null;
  // each line is read as Hebrew and as Hebrew + English; the second wins only when it is clearly surer (it tends to see
  // Latin letters inside Hebrew words)
  const ws = await reader(), text = async (b, color) => {
    if (!b || b[2] - b[0] < 6 || b[3] - b[1] < 6) return '';
    const c = crop(img, L, b, color), say = x => ({ t: x.data.text.replace(/\n+/g, ' ').trim(), c: x.data.confidence }), r = (await Promise.all(ws.map(w => w.recognize(c)))).map(say);
    const best = r[1].c > r[0].c + 8 ? 1 : 0; let one = r[best];
    if (one.c < 86) for (const tall of [48, 90]) { const again = say(await ws[best].recognize(crop(img, L, b, color, tall))); if (again.c > one.c) one = again; }   // not sure: once more in another size
    return one.t;
  };
  const pill = chosenFilter(img, L), filter = !!pill && isGroupsFilter(await text(pill, true)), rows = [];
  for (const [i, y] of L.rows.entries()) { onStep(i, L.rows.length); const b = rowBoxes(img, L, y); if (!b.name) continue; rows.push({ name: await text(b.name), last: filter ? '' : await text(b.last) }); }
  return { ...pickGroups(rows, { filter, known }), filter };
}
