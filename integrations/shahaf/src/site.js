// The school's Shahaf site, `https://<school>.shahaf.site` – read WITHOUT any login.
// Most students log in to Shahaf with the Ministry of Education's login (הזדהות אחידה), which Aluma cannot use. But
// every school's Shahaf site shows the class timetable (with the week's changes), the changes list, exams, events and
// messages to anyone, and Mashov names the site (/api/shahaf/coolSite). So Aluma needs no Shahaf login at all.
//
// The page structure and its traps come from SederYom (pelegba1/sederyom-app, MIT, © 2026 Peleg Bahat:
// server/src/adapters/shahaf/parser.ts and shared/src/logic/shahaf-site.ts), checked there against real sites of
// several schools in 2026; this is a port to plain JS (html.js instead of cheerio), returning the same week shape as
// parse.js so everything after it (shahaf.js, live.js) works unchanged.
//   class picker  select[name=cls] > option[value]   (the value is the id – never the position)
//   timetable     ?cls=<id>&tab=changestable&week=<offset from this week>: table.TTTable, headers td.CTitle[data-day]
//                 ("יום ראשון 30.08"), row label td.CName (period + two span.hour-time), cells td.TTCell[data-day]
//                 holding .TTLesson (<b>subject</b> teacher) and .TTChange (the change, coloured Table*Change)
//   lists         tab=changes|exams|events: li.ChangesInfo "02.09.2026, שיעור 1, …"; tab=messages: .MsgCell;
//                 .EmptyList when empty; every page ends with .UpdateDate "מעודכן ל: 11.08.2026, שעה: 22:52"
import { ShahafError } from './client.js';
import { parseHtml, all, first, byClass, hasClass, lines, collapse, text, isEl } from './html.js';
import { addDays, sunday, weekday, ilDay, daysBetween } from './time.js';

// ---------- the site's address: https://<school>.shahaf.site and nothing else (Aluma fetches it) ----------
export function normalizeShahafUrl(input) {
  const m = /^\s*(?:https?:\/\/)?([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)\.shahaf\.site\/?\s*$/i.exec(String(input || ''));
  if (!m) return null;
  const sub = m[1].toLowerCase();
  return sub === 'www' ? null : `https://${sub}.shahaf.site`;
}
// what a student pasted or Mashov answered: only the site, before any path / query / anchor
export function shahafSiteOf(input) {
  const t = String(input || '').replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '').trim();
  const m = /^(?:https?:\/\/)?([^/?#\s]+)(?:[/?#]\S*)?$/i.exec(t);
  return m ? normalizeShahafUrl(m[1]) : null;
}

// ---------- reading the pages ----------
const pad = n => String(n).padStart(2, '0');
const valid = (y, m, d) => { const t = new Date(Date.UTC(y, m - 1, d)); return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d; };
// "30.08" / "30.08.2026" / "30/08/26" → 'YYYY-MM-DD'; with no year, the one nearest the reference day
export function looseDate(s, ref) {
  const m = /(\d{1,2})[./](\d{1,2})(?:[./](\d{2,4}))?/.exec(String(s || ''));
  if (!m) return null;
  const d = Number(m[1]), mo = Number(m[2]);
  if (mo < 1 || mo > 12) return null;
  if (m[3]) { const y = Number(m[3].length === 2 ? '20' + m[3] : m[3]); return valid(y, mo, d) ? `${y}-${pad(mo)}-${pad(d)}` : null; }
  const y0 = Number(ref.slice(0, 4)), at = Date.parse(ref + 'T00:00:00Z');
  const c = [y0 - 1, y0, y0 + 1].filter(y => valid(y, mo, d)).map(y => `${y}-${pad(mo)}-${pad(d)}`);
  return c.sort((a, b) => Math.abs(Date.parse(a + 'T00:00:00Z') - at) - Math.abs(Date.parse(b + 'T00:00:00Z') - at))[0] || null;
}
const LEADING_DATE = /^\s*\d{1,2}[./]\d{1,2}(?:[./]\d{2,4})?\s*,?\s*/;

export function classOptions(doc) {
  const sel = all(doc, e => e.tag === 'select' && e.attrs.name === 'cls')[0];
  return all(sel || doc, e => e.tag === 'option' && sel != null)
    .map(o => ({ id: String(o.attrs.value ?? '').trim(), name: collapse(text(o)) })).filter(c => c.id && c.name);
}
export function updatedAt(doc) {
  const m = /(\d{1,2})\.(\d{1,2})\.(\d{4})\D+(\d{1,2}):(\d{2})/.exec(collapse(text(byClass(doc, 'UpdateDate')[0])));
  return m ? `${m[3]}-${pad(m[2])}-${pad(m[1])} ${pad(m[4])}:${m[5]}` : null;
}
const isEmptyList = doc => byClass(doc, 'EmptyList').length > 0;
const timetableTable = doc => all(doc, e => e.tag === 'table' && hasClass(e, 'TTTable'))[0] || null;
// the site asks for a login (the Ministry's) instead of showing the page
export const needsLogin = (doc, html) => !timetableTable(doc) && !classOptions(doc).length
  && (/\/Account\/SignIn/i.test(html) && /type=["']?password|הזדהות|כניסה למערכת/i.test(html));

// a change's kind: the written verb first, the colour only when no verb (a moved lesson is painted like a substitute)
const VERBS = [
  [/ביטול|מבוטל|בוטל|שוחרר|חופשי|הביתה/, 'cancelled'], [/הזזת|הזזה|הועבר|העברה|נדחה|מוקדם/, 'moved'],
  [/ממלא\s*מקום|מילוי\s*מקום|מחליף|מ["״'׳]מ/, 'substitution'], [/מרחוק|זום/, 'remote'], [/מבחן|בוחן/, 'exam'], [/אירוע|טיול|טקס/, 'event'],
];
const COLOURS = { TableFreeChange: 'cancelled', TableFillChange: 'substitution', TableRemoteChange: 'remote', TableExamChange: 'exam', TableEventChange: 'event' };
const kindOf = (t, cls = '') => { for (const [re, k] of VERBS) if (re.test(t)) return k; for (const c of cls.split(/\s+/)) if (COLOURS[c]) return COLOURS[c]; return 'other'; };
export const CHANGE_WORD = { cancelled: 'בוטל', moved: 'הוזז', substitution: 'מילוי מקום', remote: 'מרחוק', exam: 'מבחן', event: 'אירוע', other: 'שינוי' };

// "<verb> <subject>, <teacher>[ לשעה N]" – a changed cell often has no lesson of its own, only this sentence
function changeText(t, cls) {
  const kind = kindOf(t, cls);
  let rest = t.replace(/^\s*(ביטול|הזזת|הזזה|הועבר|מ["״'׳]מ|ממלא\s*מקום)\s*:?\s*/, '');
  let target = null;
  const m = /\s*ל(?:שעה|שיעור)\s*(\d{1,2})\s*$/.exec(rest);
  if (m) { target = Number(m[1]); rest = rest.slice(0, m.index); }
  const c = rest.indexOf(',');
  return { kind, subject: collapse(c >= 0 ? rest.slice(0, c) : rest) || null, teacher: c >= 0 ? collapse(rest.slice(c + 1)) || null : null, target };
}
const ARROW = /^(.+?)\s*(?:<-|->|←|→)\s*(.*)$/;

// a .TTLesson as [subject, teacher, …]: "<b>אזרחות</b>&nbsp;(יב2)נחמיאס משה" (no line break) is split after the group
function lessonLines(block) {
  const ls = lines(block);
  const b = block.children.find(c => isEl(c) && c.tag === 'b');
  if (ls.length !== 1 || !b) return ls;
  const head = collapse(text(b));
  if (!head || !ls[0].startsWith(head)) return ls;
  const tail = collapse(ls[0].slice(head.length)), group = (/^\([^)]*\)/.exec(tail) || [''])[0];
  const teacher = collapse(tail.slice(group.length)), subject = collapse(`${head} ${group}`);
  return teacher ? [subject, teacher] : [subject];
}
const key = s => collapse(s).replace(/["״'׳]/g, '');

function cellLessons(cell, date, slot) {
  if (!collapse(text(cell))) return [];
  const blocks = all(cell, e => hasClass(e, 'TTLesson') || hasClass(e, 'TTChange'));
  const make = (ls, change = null) => (ls[0] ? { lesson: slot.n, start: slot.start, end: slot.end, subject: ls[0], subjects: [ls[0]], info: ls.slice(1), date, change } : null);
  if (!blocks.length) { const l = make(lines(cell)); return l ? [l] : []; }
  const bases = [], extra = [];
  for (const b of blocks) {
    if (!hasClass(b, 'TTChange')) { const l = make(lessonLines(b)); if (l) bases.push(l); continue; }
    const t = lines(b).join(' · '), cls = `${b.attrs.class || ''} ${cell.attrs.class || ''}`;
    const arrow = ARROW.exec(collapse(t));
    if (arrow) {                                             // "<teacher> <- <substitute> <room>": the lesson of that teacher
      const who = key(arrow[1]);
      const target = bases.find(l => l.info.some(x => key(x) === who)) || (bases.length === 1 ? bases[0] : null);
      const change = { kind: /^חדר\s*:/.test(collapse(arrow[2])) ? 'other' : 'substitution', text: t };
      if (target) target.change = change; else extra.push(make([collapse(arrow[1])], change));
      continue;
    }
    const c = changeText(t, cls);
    const target = (c.teacher && bases.filter(l => l.info.some(x => key(x) === key(c.teacher))).length === 1 ? bases.find(l => l.info.some(x => key(x) === key(c.teacher))) : null)
      || (c.subject && bases.filter(l => key(l.subject).includes(key(c.subject)) || key(c.subject).includes(key(l.subject))).length === 1
        ? bases.find(l => key(l.subject).includes(key(c.subject)) || key(c.subject).includes(key(l.subject))) : null)
      || (bases.length === 1 ? bases[0] : null);
    if (target) { target.change = { kind: c.kind, text: t }; continue; }
    if (c.subject) extra.push(make([c.subject, ...(c.teacher ? [c.teacher] : [])], { kind: c.kind, text: c.target && c.target !== slot.n ? `${t} (הועבר לשעה ${c.target})` : t }));
  }
  return [...bases, ...extra].filter(Boolean);
}

// tab=changestable → { weekStart, days: [{ date, weekday, lessons }], updatedAt } (the parse.js shape)
export function siteTimetable(html, anchorSunday) {
  const doc = parseHtml(html);
  const table = timetableTable(doc);
  if (!table) throw new ShahafError(needsLogin(doc, html) ? 'אתר שחף של בית הספר דורש התחברות' : 'לא נמצאה מערכת שעות באתר שחף של בית הספר', { status: 502, code: needsLogin(doc, html) ? 'SITE_LOGIN' : 'SITE_FORMAT' });
  const days = [];
  for (const h of all(table, e => e.tag === 'td' && hasClass(e, 'CTitle') && e.attrs['data-day'] != null)) {
    const i = Number(h.attrs['data-day']); if (!Number.isInteger(i)) continue;
    const expected = addDays(anchorSunday, i);
    const m = /(\d{1,2})\.(\d{1,2})/.exec(collapse(text(h)));
    let date = expected;
    if (m && !(Number(expected.slice(8)) === Number(m[1]) && Number(expected.slice(5, 7)) === Number(m[2]))) date = looseDate(`${m[1]}.${m[2]}`, expected) || expected;   // the header wins
    days[i] = date;
  }
  const lessons = {};
  for (const row of all(table, e => e.tag === 'tr')) {
    const label = all(row, e => e.tag === 'td' && hasClass(e, 'CName'))[0];
    if (!label) continue;
    const times = all(label, e => hasClass(e, 'hour-time')).map(e => collapse(text(e))).filter(t => /^\d{1,2}:\d{2}$/.test(t)).map(t => t.padStart(5, '0'));
    const n = /(\d+)/.exec(collapse(text(label)).replace(/\d{1,2}:\d{2}/g, ''));
    if (!n) continue;
    const slot = { n: Number(n[1]), start: times[0] || null, end: times[1] || null };
    for (const cell of all(row, e => e.tag === 'td' && hasClass(e, 'TTCell') && e.attrs['data-day'] != null)) {
      const date = days[Number(cell.attrs['data-day'])]; if (!date) continue;
      (lessons[date] = lessons[date] || []).push(...cellLessons(cell, date, slot));
    }
  }
  const dates = days.filter(Boolean).sort();
  if (!dates.length) throw new ShahafError('לא נמצאו ימים במערכת השעות של אתר שחף', { status: 502, code: 'SITE_FORMAT' });
  return { weekStart: sunday(dates[0]), days: dates.map(d => ({ date: d, weekday: weekday(d), lessons: (lessons[d] || []).sort((a, b) => a.lesson - b.lesson) })), updatedAt: updatedAt(doc) };
}

// tab=changes / exams / events: a flat list, the date leading each line (exams/events: the title in bold)
export function siteList(html, ref, kind) {
  const doc = parseHtml(html);
  if (isEmptyList(doc) || timetableTable(doc)) return [];
  const out = [], seen = new Map();
  for (const li of byClass(doc, 'ChangesInfo')) {
    const t = collapse(text(li)), date = looseDate(t, ref);
    if (!date) continue;
    const body = collapse(t.replace(LEADING_DATE, ''));
    if (kind === 'changes') {
      const h = /שיעור\s*(\d{1,2})/.exec(body);
      out.push({ date, heading: h ? `שיעור ${h[1]}` : '', ...(h ? { lesson: Number(h[1]) } : {}), text: body, kind: kindOf(body, li.attrs.class || '') });
      continue;
    }
    const bold = collapse(text(first(li, e => e.tag === 'b')));
    const title = bold || body;
    if (!title) continue;
    const after = bold ? collapse(t.slice(t.indexOf(bold) + bold.length).replace(/^[\s,·:]+/, '')) : '';
    const k = `${date}|${title}`;
    if (seen.has(k)) { const x = seen.get(k); if (after && !x.text.split('\n').includes(after)) x.text += `\n${after}`; continue; }   // one exam, a line per group
    const item = { date, heading: title, text: after ? `${title}\n${after}` : title };
    seen.set(k, item); out.push(item);
  }
  if (!out.length) {                                         // other shapes seen on some sites: a date heading, or a table
    for (const h of byClass(doc, 'ChangesDate')) {
      const date = looseDate(text(h), ref);
      const sib = h.parent.children.filter(isEl); const i = sib.indexOf(h);
      for (let j = i + 1; j < sib.length && !hasClass(sib[j], 'ChangesDate'); j++) {
        const t = collapse(text(sib[j])); if (t) out.push({ date, heading: '', text: t, ...(kind === 'changes' ? { kind: kindOf(t, sib[j].attrs.class || '') } : {}) });
      }
    }
  }
  return out;
}
export function siteMessages(html, ref) {
  const doc = parseHtml(html);
  if (isEmptyList(doc) || timetableTable(doc)) return [];   // one site answers this tab with its timetable
  return byClass(doc, 'MsgCell').map(m => {
    const t = lines(m).join('\n');
    return t ? { date: null, heading: t.split(/[.\n]/)[0].trim(), text: t, view: 'הודעות' } : null;
  }).filter(Boolean);
}

// ---------- the client: the same interface as ShahafClient (client.js), so AuthManager and shahaf.js use it as is ----------
const LIST_TTL_MS = 5 * 60 * 1000;
export class SiteClient {
  constructor({ site, fetchImpl = globalThis.fetch, timeoutMs = 30000, now = () => new Date() } = {}) {
    this.site = shahafSiteOf(site);
    this.fetch = (...a) => fetchImpl(...a);
    this.timeoutMs = timeoutMs; this.now = now;
    this.session = null; this.lists = new Map();
  }

  // no login: read the class list from the site's front page
  async login({ site } = {}) {
    if (site) this.site = shahafSiteOf(site);
    if (!this.site) throw Object.assign(new ShahafError('כתובת אתר שחף לא תקינה (צריכה להיות בצורה school.shahaf.site)', { status: 400 }), { missing: ['site'] });
    const html = await this.page({});
    const doc = parseHtml(html);
    const classes = classOptions(doc);
    if (!classes.length) throw new ShahafError(needsLogin(doc, html) ? 'אתר שחף של בית הספר דורש התחברות' : 'לא נמצאה רשימת כיתות באתר שחף של בית הספר', { status: 502, code: needsLogin(doc, html) ? 'SITE_LOGIN' : 'SITE_FORMAT' });
    const title = collapse(text(all(doc, e => e.tag === 'title')[0])).replace(/\s*[-|–]\s*שחף.*$/, '');
    this.session = { site: this.site, schoolId: this.site.replace(/^https:\/\//, ''), schoolName: title || this.site.replace(/^https:\/\//, ''), classes, at: Date.now() };
    return { schoolName: this.session.schoolName, campuses: 1 };
  }
  logout() { this.session = null; this.lists.clear(); }
  async classes() { if (!this.session) throw new ShahafError('אין חיבור לאתר שחף', { status: 401 }); return this.session.classes.map(c => ({ id: c.id, name: c.name })); }

  // one week: the timetable with its changes (tab=changestable, the week as an offset from this week) + the lists
  async week(classId, day) {
    if (!this.session) throw new ShahafError('אין חיבור לאתר שחף', { status: 401 });
    const want = sunday(day), now = sunday(ilDay(this.now()));
    let offset = Math.round(daysBetween(now, want) / 7);
    let w = siteTimetable(await this.page({ cls: classId, tab: 'changestable', week: offset }), want);
    if (w.weekStart !== want) {                              // the site counts weeks from another one (a weekend): ask once more
      offset -= Math.round(daysBetween(want, w.weekStart) / 7);
      w = siteTimetable(await this.page({ cls: classId, tab: 'changestable', week: offset }), want);
      if (w.weekStart !== want) throw new ShahafError('אתר שחף החזיר שבוע אחר מזה שביקשנו', { status: 502 });
    }
    return { parsedWeek: { ...w, ...(await this.listsOf(classId)), updatedAt: w.updatedAt } };
  }

  // changes, exams, events and messages are not per week: read once every few minutes (a tab that fails is left empty)
  async listsOf(classId) {
    const k = String(classId), hit = this.lists.get(k);
    if (hit && Date.now() - hit.at < LIST_TTL_MS) return hit.v;
    const ref = ilDay(this.now());
    const get = tab => this.page({ cls: classId, tab }).catch(() => '');
    const [ch, ex, ev, ms] = await Promise.all(['changes', 'exams', 'events', 'messages'].map(get));
    const v = { changes: siteList(ch, ref, 'changes'), exams: siteList(ex, ref, 'exams'), events: siteList(ev, ref, 'events'), notices: siteMessages(ms, ref) };
    this.lists.set(k, { at: Date.now(), v });
    return v;
  }

  async page(params) {
    const url = new URL('/', this.site);
    for (const [k, v] of Object.entries(params)) if (v !== undefined && !(k === 'week' && v === 0)) url.searchParams.set(k, String(v));
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), this.timeoutMs);
    const late = new Promise((_, no) => ctrl.signal.addEventListener('abort', () => no(Object.assign(new Error('timeout'), { name: 'AbortError' }))));
    try {
      const res = await Promise.race([this.fetch(url.toString(), { headers: { Accept: 'text/html' }, signal: ctrl.signal }), late]);
      if (/\/Account\/SignIn/i.test(res.url || '') || res.status === 401 || res.status === 403) throw new ShahafError('אתר שחף של בית הספר דורש התחברות', { status: 502, code: 'SITE_LOGIN' });
      if (res.status !== 200) throw new ShahafError(`אתר שחף החזיר שגיאה ${res.status}`, { status: 502 });
      return await Promise.race([res.text(), late]);
    } catch (e) {
      if (e instanceof ShahafError) throw e;
      throw new ShahafError(e.name === 'AbortError' ? 'אתר שחף לא ענה בזמן' : 'אין חיבור לאתר שחף של בית הספר', { status: 502 });
    } finally { clearTimeout(t); }
  }
}
