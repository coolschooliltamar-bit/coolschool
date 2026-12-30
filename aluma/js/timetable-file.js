// A weekly timetable from a file the student uploads (settings → משוב → "מערכת שעות מקובץ") – for a school without Shahaf
// (22.12, the user's school). Excel (.xlsx) or CSV, read on the device: nothing is sent anywhere. No library – the xlsx is
// a zip of XML files, unzipped with the browser's own DecompressionStream (the phone's WebView and Node have it).
//
// The layout most timetables use: the days across the top (ראשון … שישי / א׳ … ו׳) and the periods down the side
// ("1", "שיעור 1", "1 08:00-08:45"), the subject in each cell and, on the next lines, the teacher and the room. Days down
// the side and periods across the top work too. The file's lessons replace Mashov's fixed timetable; a lesson with no
// time in the file gets the time Mashov gives that period. Shahaf, when connected, still comes first (it has each
// day's changes).

// ---------- a tiny zip reader (only what an .xlsx needs) ----------
async function inflate(bytes) {
  if (typeof DecompressionStream === 'undefined') throw new Error('המכשיר הזה לא יודע לפתוח קובצי Excel. אפשר לשמור את הקובץ כ-CSV ולהעלות אותו.');
  const ds = new DecompressionStream('deflate-raw');
  const out = new Response(new Blob([bytes]).stream().pipeThrough(ds));
  return new Uint8Array(await out.arrayBuffer());
}
export async function unzip(buf) {
  const b = new Uint8Array(buf), v = new DataView(b.buffer, b.byteOffset, b.byteLength), files = {};
  let e = -1;
  for (let i = b.length - 22; i >= Math.max(0, b.length - 65557); i--) if (v.getUint32(i, true) === 0x06054b50) { e = i; break; }
  if (e < 0) throw new Error('הקובץ לא נראה כמו קובץ Excel (xlsx).');
  let p = v.getUint32(e + 16, true);
  const n = v.getUint16(e + 10, true), dec = new TextDecoder();
  for (let k = 0; k < n; k++) {
    if (v.getUint32(p, true) !== 0x02014b50) break;
    const method = v.getUint16(p + 10, true), size = v.getUint32(p + 20, true), nameLen = v.getUint16(p + 28, true);
    const extra = v.getUint16(p + 30, true), comment = v.getUint16(p + 32, true), local = v.getUint32(p + 42, true);
    const name = dec.decode(b.subarray(p + 46, p + 46 + nameLen));
    const start = local + 30 + v.getUint16(local + 26, true) + v.getUint16(local + 28, true);
    files[name] = { method, data: b.subarray(start, start + size) };
    p += 46 + nameLen + extra + comment;
  }
  return { names: Object.keys(files), async text(name) {
    const f = files[name]; if (!f) return null;
    return dec.decode(f.method === 0 ? f.data : f.method === 8 ? await inflate(f.data) : (() => { throw new Error('קובץ Excel בפורמט לא מוכר'); })());
  } };
}

const unxml = s => String(s).replace(/&(lt|gt|quot|apos|amp|#\d+|#x[0-9a-f]+);/gi, (m, e) => ({ lt: '<', gt: '>', quot: '"', apos: "'", amp: '&' }[e.toLowerCase()]
  ?? String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : Number(e.slice(1)))));
const colOf = ref => { let n = 0; for (const ch of /^[A-Z]+/.exec(ref)[0]) n = n * 26 + ch.charCodeAt(0) - 64; return n - 1; };
// an Excel time (a fraction of a day) → "HH:MM"
const excelTime = x => { const m = Math.round(Number(x) * 24 * 60); return `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`; };

// the first sheet of an .xlsx → rows of cell texts
export async function xlsxRows(buf) {
  const z = await unzip(buf);
  const shared = [];
  const ss = await z.text('xl/sharedStrings.xml');
  if (ss) for (const si of ss.match(/<si>[\s\S]*?<\/si>/g) || []) shared.push(unxml((si.match(/<t[^>]*>[\s\S]*?<\/t>/g) || []).map(t => t.replace(/<[^>]+>/g, '')).join('')));
  const sheetName = z.names.includes('xl/worksheets/sheet1.xml') ? 'xl/worksheets/sheet1.xml' : z.names.filter(n => /^xl\/worksheets\/[^/]+\.xml$/.test(n)).sort()[0];
  if (!sheetName) throw new Error('לא נמצא גיליון בקובץ ה-Excel.');
  const xml = await z.text(sheetName), rows = [];
  for (const r of xml.match(/<row\b[\s\S]*?<\/row>/g) || []) {
    const ri = Number((/\br="(\d+)"/.exec(r) || [])[1]) - 1, row = [];
    for (const c of r.match(/<c\b[^>]*?(?:\/>|>[\s\S]*?<\/c>)/g) || []) {
      const ref = (/\br="([A-Z]+\d+)"/.exec(c) || [])[1]; if (!ref) continue;
      const t = (/\bt="(\w+)"/.exec(c) || [])[1], val = (/<v>([\s\S]*?)<\/v>/.exec(c) || [])[1];
      let s = '';
      if (t === 's') s = shared[Number(val)] ?? '';
      else if (t === 'inlineStr') s = unxml(((c.match(/<t[^>]*>[\s\S]*?<\/t>/g) || []).map(x => x.replace(/<[^>]+>/g, '')).join('')));
      else if (val != null) s = unxml(val);
      if (t !== 's' && t !== 'inlineStr' && t !== 'str' && /^0?\.\d+$/.test(s)) s = excelTime(s);   // a time cell (a fraction of a day)
      row[colOf(ref)] = s;
    }
    rows[ri >= 0 ? ri : rows.length] = row;
  }
  return Array.from(rows, r => Array.from(r || [], x => (x ?? '').trim()));
}

// CSV (also what Excel / Google Sheets save) → rows; quoted cells may hold commas and line breaks
export function csvRows(text) {
  const t = String(text).replace(/^\uFEFF/, ''), sep = (t.split('\n')[0].match(/;/g) || []).length > (t.split('\n')[0].match(/,/g) || []).length ? ';' : ',';
  const rows = []; let row = [], cell = '', q = false;
  for (let i = 0; i < t.length; i++) {
    const ch = t[i];
    if (q) { if (ch === '"' && t[i + 1] === '"') { cell += '"'; i++; } else if (ch === '"') q = false; else cell += ch; continue; }
    if (ch === '"') q = true;
    else if (ch === sep) { row.push(cell.trim()); cell = ''; }
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && t[i + 1] === '\n') i++; row.push(cell.trim()); rows.push(row); row = []; cell = ''; }
    else cell += ch;
  }
  if (cell || row.length) { row.push(cell.trim()); rows.push(row); }
  return rows;
}

// ---------- rows → the weekly plan ----------
const DAY_WORDS = [['ראשון', 'א', 'sunday', 'sun'], ['שני', 'ב', 'monday', 'mon'], ['שלישי', 'ג', 'tuesday', 'tue'], ['רביעי', 'ד', 'wednesday', 'wed'],
  ['חמישי', 'ה', 'thursday', 'thu'], ['שישי', 'ו', 'friday', 'fri']];
// "יום ראשון", "ראשון", "א׳", "א'", "יום א" → 0 … 5; anything else → -1
export function dayOf(s) {
  const t = String(s || '').toLowerCase().replace(/["'׳״`.:]/g, '').replace(/^\s*יום\s*/, '').trim();
  return DAY_WORDS.findIndex(w => w.includes(t));
}
const TIME = /(\d{1,2})[:.](\d{2})/g;
function label(s) {          // a period label: its number and times ("3", "שיעור 3", "3 09:50-10:35", "08:00")
  const t = String(s || ''), times = [...t.matchAll(TIME)].map(m => `${m[1].padStart(2, '0')}:${m[2]}`);
  const n = /(?:^|שי?עור\s*|\s)(\d{1,2})(?![:.\d])/.exec(t.replace(TIME, ' '));
  return { n: n ? Number(n[1]) : null, start: times[0] || null, end: times[1] || null };
}

// → { lessons: [{ day 0–5, lesson, start, end, subject, info }], days: [day indexes], note }
export function parseTimetable(rows) {
  rows = rows.map(r => (r || []).map(x => String(x ?? '').trim()));
  // days across the top: a row with 3+ day names; or down the side: a column with 3+
  let hr = rows.findIndex(r => r.filter(x => dayOf(x) >= 0).length >= 3);
  if (hr < 0) {
    const w = Math.max(0, ...rows.map(r => r.length)), cols = Array.from({ length: w }, (_, c) => rows.map(r => r[c] || ''));
    if (cols.some(c => c.filter(x => dayOf(x) >= 0).length >= 3)) return parseTimetable(cols);   // turned: days become the top row
    throw new Error('לא מצאתי בקובץ את ימי השבוע (ראשון, שני… או א׳, ב׳…) בשורה או בעמודה.');
  }
  const head = rows[hr], dayCols = head.map((x, c) => [c, dayOf(x)]).filter(([, d]) => d >= 0);
  const labelCol = head.findIndex((x, c) => dayOf(x) < 0 && c < dayCols[0][0]) >= 0 ? head.findIndex((x, c) => dayOf(x) < 0 && c < dayCols[0][0]) : -1;
  const lessons = [];
  let next = 1;
  for (const r of rows.slice(hr + 1)) {
    if (!r.some(Boolean)) continue;
    const lb = labelCol >= 0 ? label(r[labelCol]) : { n: null, start: null, end: null };
    if (labelCol >= 0 && lb.n === null && !lb.start && r[labelCol]) continue;   // a note row ("הפסקה", "הערות")
    const n = lb.n ?? next;
    next = n + 1;
    for (const [c, day] of dayCols) {
      const cell = r[c]; if (!cell) continue;
      const lines = cell.split(/\n|\s*\|\s*/).map(x => x.trim()).filter(Boolean);
      if (!lines.length || /^[-–—]+$/.test(lines[0])) continue;
      lessons.push({ day, lesson: n, start: lb.start, end: lb.end, subject: lines[0], info: lines.slice(1).join(' · ') });
    }
  }
  if (!lessons.length) throw new Error('מצאתי את ימי השבוע, אבל לא שיעורים מתחתם.');
  return { lessons, days: [...new Set(lessons.map(l => l.day))].sort() };
}

export async function readTimetableFile(file) {
  const name = (file.name || '').toLowerCase();
  const head = new Uint8Array(await file.slice(0, 2).arrayBuffer());
  const rows = head[0] === 0x50 && head[1] === 0x4B ? await xlsxRows(await file.arrayBuffer())
    : /\.xls$/.test(name) ? (() => { throw new Error('זה קובץ Excel ישן (xls). פותחים אותו ב-Excel ושומרים כ-xlsx או כ-CSV.'); })()
    : csvRows(await file.text());
  return { name: file.name || 'מערכת שעות', at: new Date().toISOString(), ...parseTimetable(rows) };
}

// ---------- kept on this device, per account ----------
const KEY = sub => `aluma-timetable-file:${sub}`;
export function saved(sub) { try { return JSON.parse(localStorage.getItem(KEY(sub)) || 'null'); } catch { return null; } }
export function save(sub, t) { try { localStorage.setItem(KEY(sub), JSON.stringify(t)); return true; } catch { return false; } }
export function remove(sub) { try { localStorage.removeItem(KEY(sub)); } catch { /* ignore */ } }

// the plan → dated lessons for the next days, in the shape of Aluma's events; times from the file, else Mashov's
const at = (date, hhmm) => { const [h, m] = hhmm.split(':').map(Number); const d = new Date(date); d.setHours(h, m, 0, 0); return d.toISOString(); };
export function toEvents(plan, { now = new Date(), days = 14, mashovEvents = [] } = {}) {
  const bell = {};                                     // Mashov's time of each period (lesson number → start/end)
  for (const e of mashovEvents) if (e.lesson != null && e.start && !e.allDay) {
    const s = new Date(e.start), en = e.end ? new Date(e.end) : null;
    bell[e.lesson] = bell[e.lesson] || { start: `${String(s.getHours()).padStart(2, '0')}:${String(s.getMinutes()).padStart(2, '0')}`, end: en ? `${String(en.getHours()).padStart(2, '0')}:${String(en.getMinutes()).padStart(2, '0')}` : null };
  }
  const today = new Date(now); today.setHours(0, 0, 0, 0);
  const out = [];
  for (let k = 0; k < days; k++) {
    const d = new Date(today.getTime() + k * 864e5);
    for (const l of plan.lessons.filter(x => x.day === d.getDay())) {
      const start = l.start || (bell[l.lesson] && bell[l.lesson].start), end = l.end || (bell[l.lesson] && bell[l.lesson].end);
      out.push({ title: l.subject, start: start ? at(d, start) : d.toISOString(), end: end ? at(d, end) : null, allDay: !start,
        location: /חדר|מעבדה|אולם/.test(l.info) ? l.info : '', lesson: l.lesson, teacher: null, details: l.info, source: 'קובץ' });
    }
  }
  return out.sort((a, b) => a.start.localeCompare(b.start));
}

// ---------- the class's timetable, uploaded by a teacher / developer / admin (22.12) – kept here too, for offline ----------
const CKEY = sub => `aluma-timetable-class:${sub}`, SKEY = sub => `aluma-timetable-source:${sub}`;
export function classSaved(sub) { try { return JSON.parse(localStorage.getItem(CKEY(sub)) || 'null'); } catch { return null; } }
export function setClass(sub, v) { try { if (v && v.plan) localStorage.setItem(CKEY(sub), JSON.stringify(v)); else localStorage.removeItem(CKEY(sub)); } catch { /* ignore */ } }
// the student's choice: 'auto' (the default) | 'class' | 'file' | 'mashov'
export const SOURCES = { auto: 'אוטומטי (מומלץ)', class: 'המערכת שבית הספר העלה לכיתה', file: 'הקובץ שלי', mashov: 'המערכת הקבועה של משוב' };
export function source(sub) { try { const v = localStorage.getItem(SKEY(sub)); return SOURCES[v] ? v : 'auto'; } catch { return 'auto'; } }
export function setSource(sub, v) { try { if (v && v !== 'auto' && SOURCES[v]) localStorage.setItem(SKEY(sub), v); else localStorage.removeItem(SKEY(sub)); } catch { /* ignore */ } }

// which timetable is used: automatically Shahaf (it has each day's changes) → the student's own file → the school's
// class timetable → Mashov's fixed one (22.12, the user's order); a choice in the settings goes first when it exists
export function chosen(d) {
  const sub = d && d.profile && d.profile.sub; if (!sub) return { kind: 'mashov' };
  const file = saved(sub), cls = classSaved(sub), pick = source(sub), shahaf = /^שחף/.test(d.calSource || '');
  if (pick === 'class' && cls) return { kind: 'class', plan: cls.plan, cls };
  if (pick === 'file' && file) return { kind: 'file', plan: file };
  if (pick === 'mashov') return { kind: shahaf ? 'shahaf' : 'mashov' };
  if (shahaf) return { kind: 'shahaf' };
  if (file) return { kind: 'file', plan: file };
  if (cls) return { kind: 'class', plan: cls.plan, cls };
  return { kind: 'mashov' };
}

// Mashov's live data with the chosen timetable instead of Mashov's fixed one (Shahaf is left as it is)
export function applyTo(d) {
  const c = chosen(d);
  if (!c.plan || !c.plan.lessons || !c.plan.lessons.length) return d;
  const mashovLessons = (d.events || []).filter(e => !e.source && !e.kind && e.lesson != null);
  const others = (d.events || []).filter(e => !mashovLessons.includes(e) && e.source !== 'שחף');
  const label = c.kind === 'file' ? `מערכת שעות מקובץ (${c.plan.name})` : `המערכת שבית הספר העלה לכיתה ${c.cls.cls || ''}`.trim();
  return { ...d, events: [...others, ...toEvents(c.plan, { mashovEvents: mashovLessons }).map(e => ({ ...e, source: c.kind === 'file' ? 'קובץ' : 'בית הספר' }))].sort((a, b) => a.start.localeCompare(b.start)),
    calSource: label };
}
