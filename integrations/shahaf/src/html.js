// A small HTML reader that runs the same in the phone app (WebView), the Windows app (Node) and the tests – no library.
// Enough for the school's Shahaf site pages (site.js): elements with attributes, text, <br>, entities, and the tags
// browsers close by themselves (li, option, td, tr, p). It is not a full HTML parser and does not need to be.
const VOID = new Set(['br', 'img', 'input', 'meta', 'link', 'hr', 'col', 'area', 'base', 'source', 'wbr']);
const RAW = new Set(['script', 'style', 'template', 'noscript']);
// opening one of these closes an open element of the listed kinds first – unless one of the "stop" containers comes
// between (a list inside a list item keeps its parent item open)
const AUTO = {
  li: [['li'], ['ul', 'ol']], option: [['option'], ['select']], tr: [['tr'], ['table', 'tbody', 'thead', 'tfoot']],
  td: [['td', 'th'], ['tr', 'table']], th: [['td', 'th'], ['tr', 'table']], p: [['p'], ['div', 'td', 'li', 'table']],
};
const ENT = { nbsp: ' ', amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", '#39': "'" };

export const decode = s => String(s).replace(/&(#x[0-9a-f]+|#\d+|[a-z]+\d*);/gi, (m, e) => {
  if (e[0] === '#') { const n = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : Number(e.slice(1)); return Number.isFinite(n) ? String.fromCodePoint(n) : m; }
  return ENT[e.toLowerCase()] ?? m;
});

export function parseHtml(html) {
  const root = { tag: '#root', attrs: {}, children: [], parent: null };
  let cur = root, i = 0;
  const s = String(html || '');
  const open = tag => { for (let n = cur; n && n !== root; n = n.parent) if (n.tag === tag) return n; return null; };
  while (i < s.length) {
    const lt = s.indexOf('<', i);
    if (lt < 0) { cur.children.push({ text: decode(s.slice(i)) }); break; }
    if (lt > i) cur.children.push({ text: decode(s.slice(i, lt)) });
    if (s.startsWith('<!--', lt)) { const e = s.indexOf('-->', lt + 4); i = e < 0 ? s.length : e + 3; continue; }
    if (s[lt + 1] === '!' || s[lt + 1] === '?') { const e = s.indexOf('>', lt); i = e < 0 ? s.length : e + 1; continue; }
    const m = /^<\/?([a-zA-Z][\w-]*)((?:[^>"']|"[^"]*"|'[^']*')*)>/.exec(s.slice(lt));
    if (!m) { cur.children.push({ text: '<' }); i = lt + 1; continue; }
    const tag = m[1].toLowerCase();
    i = lt + m[0].length;
    if (m[0][1] === '/') {                                   // a closing tag: close up to the matching open one
      const n = open(tag); if (n) cur = n.parent;
      continue;
    }
    if (AUTO[tag]) {
      const [close, stop] = AUTO[tag];
      for (let n = cur; n && n !== root; n = n.parent) {
        if (close.includes(n.tag)) { cur = n.parent; break; }
        if (stop.includes(n.tag)) break;
      }
    }
    const attrs = {};
    for (const a of m[2].matchAll(/([^\s=/]+)(?:\s*=\s*("[^"]*"|'[^']*'|[^\s"'>]+))?/g)) {
      attrs[a[1].toLowerCase()] = a[2] === undefined ? '' : decode(a[2].replace(/^["']|["']$/g, ''));
    }
    const el = { tag, attrs, children: [], parent: cur };
    cur.children.push(el);
    if (RAW.has(tag)) {                                      // script / style: their text is skipped
      const e = s.toLowerCase().indexOf(`</${tag}`, i); i = e < 0 ? s.length : s.indexOf('>', e) + 1;
      continue;
    }
    if (!VOID.has(tag) && !/\/\s*>$/.test(m[0])) cur = el;
  }
  return root;
}

// ---------- helpers ----------
export const isEl = n => !!(n && n.tag);
export const hasClass = (n, c) => isEl(n) && ` ${n.attrs.class || ''} `.replace(/\s+/g, ' ').includes(` ${c} `);
export function all(n, pred, out = []) {
  for (const c of (n && n.children) || []) { if (isEl(c)) { if (pred(c)) out.push(c); all(c, pred, out); } }
  return out;
}
export const first = (n, pred) => all(n, pred)[0] || null;
export const byClass = (n, c) => all(n, e => hasClass(e, c));
export const byTag = (n, t) => all(n, e => e.tag === t);
// an element's text; <br> and the ends of blocks become line breaks
const BLOCK = new Set(['div', 'p', 'li', 'tr', 'br', 'h1', 'h2', 'h3', 'h4', 'ul', 'ol', 'table']);
export function text(n) {
  if (!n) return '';
  if (n.text !== undefined) return n.text;
  if (n.tag === 'br') return '\n';
  const inner = n.children.map(text).join('');
  return BLOCK.has(n.tag) ? `${inner}\n` : inner;
}
export const collapse = s => String(s ?? '').replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();
export const lines = n => text(n).split('\n').map(collapse).filter(Boolean);
