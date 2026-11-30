// Charts in the chat: "תצייר לי גרף של הציונים", "גרף של הממוצעים לפי מקצוע", "גרף הציונים במתמטיקה", "גרף חיסורים".
// The numbers come from the same data tools as every answer (never from a language model), so a chart is always true.
// Form: one measure across subjects → horizontal bars (sorted); one subject over time → a line. One series, one hue
// (--chart, checked for contrast on both themes), text in the text inks, a tooltip on every mark and a table view.
import * as T from './tools.js';
import { subjectName, SUBJECTS } from './data.js';

export const CHART_RE = /(גרף|גרפים|תרשים|דיאגרמ|ויזואליזצי|תצייר|ציירי|צייר|לצייר|בציור)/;
export const isChartRequest = t => CHART_RE.test(String(t || ''));
const ATT_RE = /(נוכחות|חיסור|חיסורים|היעדר|נעדר|איחור)/;

const pct = g => (g.max ? Math.round(Number(g.score) / g.max * 100) : Number(g.score));
const loose = s => String(s || '').toLowerCase().replace(/[יו"'׳״\s\-–]/g, '');
const dm = d => { const x = new Date(d); return `${x.getDate()}.${x.getMonth() + 1}`; };
const name = s => subjectName(s);

// which of the student's subjects the text names (Mashov / Classroom names or the demo ids)
function subjectIn(text, subjects) {
  const words = String(text).replace(/[?!.,:;()]/g, ' ').split(/\s+/).flatMap(w => [w, w.replace(/^[ובהלמשכ]/, ''), w.replace(/^[ובהלמשכ]{2}/, '')]).map(loose).filter(w => w.length > 2);
  for (const s of subjects) {
    const forms = [name(s), ...(SUBJECTS.find(x => x.id === s) || { aliases: [] }).aliases].map(loose);
    if (forms.some(f => f.length > 2 && (words.includes(f) || loose(text).includes(f)))) return s;
  }
  return null;
}

// builds the answer, or null when the request is not about the student's data
export function chartAnswer(ctx, sid, text, { childName = '' } = {}) {
  const who = ctx.role === 'parent' && childName ? ` של ${childName}` : '';
  if (ATT_RE.test(text)) {
    const r = T.getAttendance(ctx, { studentId: sid, days: 60 });
    if (r.notConnected) return { text: 'נתוני הנוכחות לא מחוברים לחשבון הזה, אז אין ממה לצייר גרף נוכחות.', cards: [], chips: ['גרף ממוצעים לפי מקצוע'] };
    const by = {};
    r.data.forEach(a => { const k = a.subject || 'ללא מקצוע'; by[k] = by[k] || { abs: 0, late: 0 }; by[k][a.status === 'late' ? 'late' : 'abs']++; });
    const rows = Object.entries(by).map(([s, v]) => ({ label: name(s), value: v.abs, note: `${v.abs} היעדרויות · ${v.late} איחורים` })).filter(x => x.value > 0).sort((a, b) => b.value - a.value);
    if (!rows.length) return { text: `ב-60 הימים האחרונים אין היעדרויות${who}, אז אין מה לצייר.`, cards: [], chips: [] };
    return { text: `היעדרויות ב-60 הימים האחרונים${who}, לפי מקצוע:`, chips: ['גרף ממוצעים לפי מקצוע'],
      cards: [{ type: 'chart', studentId: sid, kind: 'bar', title: 'היעדרויות לפי מקצוע (60 ימים)', unit: 'היעדרויות', rows, max: Math.max(...rows.map(x => x.value)), source: r.source }] };
  }
  const all = T.getGrades(ctx, { studentId: sid, quiet: true });
  const real = T.graded(all.data), missing = all.data.filter(g => g.missing).length;   // a word grade ("טוב מאוד") is not missing, just not a number
  if (!real.length) return { text: 'עוד אין ציונים עם מספר, אז אין ממה לצייר גרף.', cards: [], chips: [] };
  const subjects = [...new Set(all.data.map(g => g.subject))];
  const sub = subjectIn(text, subjects);
  const missNote = n => (n ? `${n} ${n === 1 ? 'ציון חסר (רשום 0) לא מוצג' : 'ציונים חסרים (רשום 0) לא מוצגים'}` : '');
  if (sub) {
    const list = real.filter(g => g.subject === sub).sort((a, b) => new Date(a.date) - new Date(b.date)).slice(-12);
    const miss = all.data.filter(g => g.subject === sub && g.missing).length;
    if (list.length < 2) return { text: `ב${name(sub)} יש רק ${list.length ? 'ציון אחד' : 'ציונים חסרים'}, אז אין עדיין מגמה לצייר.`, cards: [], chips: ['גרף ממוצעים לפי מקצוע'] };
    const avg = Math.round(list.reduce((a, g) => a + pct(g), 0) / list.length);
    return { text: `הציונים${who} ב${name(sub)} לאורך זמן – ממוצע **${avg}**:`, chips: ['גרף ממוצעים לפי מקצוע'],
      cards: [{ type: 'chart', studentId: sid, kind: 'line', title: `${name(sub)} – ציונים לאורך זמן`, unit: 'ציון', rows: list.map(g => ({ label: dm(g.date), value: pct(g), note: g.title })), max: 100, avg, source: all.source, foot: missNote(miss) }] };
  }
  const by = {};
  real.forEach(g => (by[g.subject] = by[g.subject] || []).push(pct(g)));
  const rows = Object.entries(by).map(([s, a]) => ({ label: name(s), value: Math.round(a.reduce((x, y) => x + y, 0) / a.length), note: `${a.length} ציונים` }))
    .sort((a, b) => b.value - a.value);
  const top = rows[0], low = rows[rows.length - 1];
  return { text: rows.length > 1 ? `הממוצע${who} בכל מקצוע. הכי גבוה: **${top.label}** (${top.value}), הכי נמוך: **${low.label}** (${low.value}).` : `הממוצע${who} ב${top.label}: **${top.value}**.`,
    chips: rows.slice(-2).reverse().map(r => `גרף הציונים ב${r.label}`),
    cards: [{ type: 'chart', studentId: sid, kind: 'bar', title: 'ממוצע לפי מקצוע', unit: 'ממוצע', rows, max: 100, source: all.source, foot: missNote(missing) }] };
}

// ---------- drawing (SVG) ----------
const E = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function barSVG(c) {
  const W = 560, labelW = 150, valW = 44, rowH = 34, barH = 18, top = 6, n = c.rows.length, H = top + n * rowH + 22;
  const plotR = W - labelW - 12, plotL = valW, span = plotR - plotL, max = c.max || Math.max(...c.rows.map(r => r.value), 1);
  const x = v => plotR - (v / max) * span;          // RTL: bars grow from the right (the labels' side) to the left
  const ticks = max === 100 ? [0, 25, 50, 75, 100] : [0, Math.round(max / 2), max];
  let s = ticks.map(t => `<line class="ch-grid" x1="${x(t)}" x2="${x(t)}" y1="${top}" y2="${top + n * rowH}"/><text class="ch-axis" x="${x(t)}" y="${H - 6}" text-anchor="middle">${t}</text>`).join('');
  c.rows.forEach((r, i) => {
    const y = top + i * rowH + (rowH - barH) / 2, x0 = x(r.value), w = Math.max(plotR - x0, 2), tip = `${r.label}: ${r.value}${r.note ? ` (${r.note})` : ''}`;
    s += `<g class="ch-row" tabindex="0"><title>${E(tip)}</title>
      <rect class="ch-hit" x="0" y="${top + i * rowH}" width="${W}" height="${rowH}"/>
      <text class="ch-label" x="${W}" y="${y + barH / 2}" direction="rtl" text-anchor="start" dominant-baseline="central">${E(r.label.length > 18 ? r.label.slice(0, 17) + '…' : r.label)}</text>
      <rect class="ch-bar" x="${x0}" y="${y}" width="${w}" height="${barH}" rx="4"/><rect class="ch-bar" x="${x0 + Math.min(4, w / 2)}" y="${y}" width="${Math.max(w - 4, 0)}" height="${barH}"/>
      <text class="ch-val" x="${x0 - 6}" y="${y + barH / 2}" text-anchor="end" dominant-baseline="central">${r.value}</text></g>`;
  });
  return `<svg class="ch" viewBox="0 0 ${W} ${H}" role="img" aria-label="${E(c.title)}" dir="ltr">${s}</svg>`;
}

function lineSVG(c) {
  const W = 560, H = 230, L = 34, R = 14, top = 12, bottom = 28, n = c.rows.length;
  const max = c.max || 100, X = i => L + (n === 1 ? (W - L - R) / 2 : i * (W - L - R) / (n - 1)), Y = v => top + (1 - v / max) * (H - top - bottom);
  let s = [0, 25, 50, 75, 100].map(t => `<line class="ch-grid" x1="${L}" x2="${W - R}" y1="${Y(t)}" y2="${Y(t)}"/><text class="ch-axis" x="${L - 6}" y="${Y(t)}" text-anchor="end" dominant-baseline="central">${t}</text>`).join('');
  if (c.avg != null) s += `<line class="ch-avg" x1="${L}" x2="${W - R}" y1="${Y(c.avg)}" y2="${Y(c.avg)}"/><text class="ch-axis" x="${L + 6}" y="${Y(c.avg) + (c.avg > 85 ? 14 : -6)}" direction="rtl" text-anchor="end">ממוצע ${c.avg}</text>`;
  s += `<polyline class="ch-line" points="${c.rows.map((r, i) => `${X(i)},${Y(r.value)}`).join(' ')}"/>`;
  const every = Math.ceil(n / 6);
  c.rows.forEach((r, i) => {
    s += `<g class="ch-pt" tabindex="0"><title>${E(`${r.label} · ${r.note || ''}: ${r.value}`)}</title><circle class="ch-hit" cx="${X(i)}" cy="${Y(r.value)}" r="14"/><circle class="ch-dot" cx="${X(i)}" cy="${Y(r.value)}" r="4"/></g>`;
    if (i % every === 0 || i === n - 1) s += `<text class="ch-axis" x="${X(i)}" y="${H - 8}" text-anchor="middle">${E(r.label)}</text>`;
  });
  const last = c.rows[n - 1];
  s += `<text class="ch-val" x="${X(n - 1)}" y="${Y(last.value) - 12}" text-anchor="${n > 1 ? 'end' : 'middle'}">${last.value}</text>`;
  return `<svg class="ch" viewBox="0 0 ${W} ${H}" role="img" aria-label="${E(c.title)}" dir="ltr">${s}</svg>`;
}

export function chartHTML(c) {
  const svg = c.kind === 'line' ? lineSVG(c) : barSVG(c);
  const table = `<details class="ch-table"><summary>הצגה כטבלה</summary><table class="t"><thead><tr><th>${c.kind === 'line' ? 'תאריך' : 'מקצוע'}</th><th>${E(c.unit)}</th>${c.rows.some(r => r.note) ? '<th></th>' : ''}</tr></thead><tbody>${c.rows.map(r => `<tr><td>${E(r.label)}</td><td>${r.value}</td>${c.rows.some(x => x.note) ? `<td>${E(r.note || '')}</td>` : ''}</tr>`).join('')}</tbody></table></details>`;
  return `<div class="card chart"><div class="t">${E(c.title)}</div>${svg}${c.foot ? `<div class="m">${E(c.foot)}</div>` : ''}${table}<div class="src">מתוך ${E(c.source || '')}</div></div>`;
}
