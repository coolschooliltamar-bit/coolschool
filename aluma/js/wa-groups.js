// Adding WhatsApp groups the easy way (30.12, the user's choice): pure functions only – no page, no network, no storage.
//  - an invite link (chat.whatsapp.com/…) → the group's name, from the invite page's title. Aluma never joins a group.
//  - "about right" names: "הורי ט2" finds "הורי כיתה ט׳2"
//  - which groups look like school groups (shown first / offered)
//  - the class code: a list of group NAMES in a link / QR code (a class shares it; the PC hands it to the phone)
//  - "תוסיפי את הקבוצה …" in the chat
// The screens are in wa-add.js. Nothing here is ever sent to an AI.
export const MAX_GROUPS = 30, MAX_NAME = 120;
export const SHARE_PAGE = 'https://coolschooliltamar-bit.github.io/coolschool/aluma/groups.html';

// the same rule as nrm in whatsapp-live.js, norm in WaNotificationService.java and in integrations/mashov/src/whatsapp.js
export const norm = s => String(s || '').normalize('NFC').replace(/[\u00ad\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g, '').replace(/[״"׳']/g, '').replace(/\s+/g, ' ').trim().toLowerCase();
export const cleanName = s => String(s || '').replace(/[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g, ' ').replace(/\s+/g, ' ').trim();
// the phone's reader drops a "(3 הודעות)" ending from a notification's title, so a name ending in "(2027)" is kept there without it
export const phoneName = s => cleanName(s).replace(/\s*\(\d+[^)]*\)\s*$/, '') || cleanName(s);
const uniq = list => { const seen = new Set(); return list.filter(x => { const k = norm(x); if (!k || seen.has(k)) return false; seen.add(k); return true; }); };

// ---------- invite links ----------
const LINK = /(?:https?:\/\/)?chat\.whatsapp\.com\/(?:invite\/)?([A-Za-z0-9_-]{10,40})[^\s]*/gi;
export const inviteCodes = text => [...new Set([...String(text || '').matchAll(LINK)].map(m => m[1]))].slice(0, 10);
export const hideLinks = text => String(text || '').replace(LINK, '[קישור לקבוצת וואטסאפ]');   // a link lets anyone join: it is not kept in the chat history
const decode = s => s.replace(/&#x([0-9a-f]+);/gi, (_, h) => cp(parseInt(h, 16))).replace(/&#(\d+);/g, (_, n) => cp(+n)).replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&');
const cp = n => { try { return String.fromCodePoint(n); } catch { return ''; } };
// the invite page's title is the group's name; a link that was reset has only WhatsApp's own title → null
export function inviteTitle(html) {
  for (const [tag] of String(html || '').matchAll(/<meta\b(?:"[^"]*"|'[^']*'|[^>"'])*>/gi)) {
    if (!/\b(?:property|name)\s*=\s*["']?og:title["'\s/>]/i.test(tag)) continue;
    const m = tag.match(/\bcontent\s*=\s*(?:"([^"]*)"|'([^']*)')/i); if (!m) continue;
    const name = cleanName(decode(m[1] ?? m[2]));
    return name && name.length <= MAX_NAME && !/^(join )?(my )?whatsapp( group| community)?( chat)?( invite| invitation)?$/i.test(name) ? name : null;
  }
  return null;
}

// ---------- names that are about right ----------
const words = s => norm(s).replace(/[^\p{L}\p{N}]+/gu, ' ').replace(/(^| )([א-ת]{1,2}) (\d{1,2})(?= |$)/g, '$1$2$3').trim().split(' ').filter(Boolean);
const GRADE = /^(א|ב|ג|ד|ה|ו|ז|ח|ט|י|יא|יב)(\d{1,2})$/;
const bare = w => (w.length > 3 ? w.replace(/^[הבלמוש]/, '') : w);
function near(a, b) {                                            // one letter typed wrong / missing / extra
  if (a === b) return true;
  if (Math.min(a.length, b.length) < 4 || Math.abs(a.length - b.length) > 1 || /\d/.test(a + b)) return false;
  let i = 0; while (i < a.length && a[i] === b[i]) i++;
  let j = 0; while (j < Math.min(a.length, b.length) - i && a[a.length - 1 - j] === b[b.length - 1 - j]) j++;
  return Math.max(a.length, b.length) - i - j <= 1;
}
const sameWord = (a, b) => a === b || bare(a) === bare(b) || near(a, b) || (Math.min(a.length, b.length) >= 3 && !/\d/.test(a + b) && (a.startsWith(b) || b.startsWith(a)));
// 1 = every word that was typed is in the name; another class (ט2 / ט3) is never similar
export function similarity(typed, name) {
  if (norm(typed) === norm(name)) return 2;
  const a = words(typed), b = words(name); if (!a.length || !b.length) return 0;
  const ga = a.filter(w => GRADE.test(w)), gb = b.filter(w => GRADE.test(w));
  if (ga.length && gb.length && !ga.some(w => gb.includes(w))) return 0;
  const hit = a.filter(w => b.some(x => sameWord(w, x))).length;
  return hit / a.length - 0.01 * Math.max(0, b.length - hit);     // the shorter name first
}
export const similar = (typed, names, min = 0.6) => names.map(n => [similarity(typed, n), n]).filter(([s]) => s >= min).sort((x, y) => y[0] - x[0]).map(([, n]) => n);
export const filterNames = (typed, names) => { const q = norm(typed); return q ? names.filter(n => norm(n).includes(q) || similarity(typed, n) >= 0.6) : names; };

// ---------- school groups ----------
const SCHOOL = /(כיתה|כיתת|כתה|כיתתי|שכבה|שכבת|שכבתי|הורים|הורי|מורים|מורי|מורה|מחנכת|מחנך|בית ספר|ביהס|תיכון|חטיבה|חטיבת|ועד|מגמה|מגמת|תלמידים|תלמידי|תלמידות|שיעורי|שיעורים|מבחנים|בגרות|בגרויות|הקבצה|מתמטיקה|מתמט|אנגלית|לשון|ספרות|תנך|היסטוריה|אזרחות|פיזיקה|כימיה|ביולוגיה|מדעים|גיאוגרפיה|ערבית|צרפתית|מחשבים|סייבר|חנג|class|grade|school|homework|math|english|teachers?|parents)/;
export function schoolish(name) {
  const w = words(name);
  return w.some(x => GRADE.test(x)) || w.some(x => { const m = x.match(SCHOOL); return !!m && (m.index === 0 || m.index === 1) && x.length - m[0].length <= 2; }) || /בית ספר/.test(norm(name));
}
export const schoolFirst = names => [...names.filter(schoolish), ...names.filter(n => !schoolish(n))];

// ---------- the class code: group names in a link ----------
const b64 = s => btoa(String.fromCharCode(...new TextEncoder().encode(s))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64 = s => new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0)));
export const shareLink = names => `${SHARE_PAGE}#d=${b64(JSON.stringify({ v: 1, g: uniq(names.map(cleanName)).slice(0, MAX_GROUPS) }))}`;   // after the #: a browser never sends that part to the site
export function sharedNames(text) {
  const m = String(text || '').match(/groups(?:\.html)?\/?[?#]d=([A-Za-z0-9_-]{8,12000})/); if (!m) return null;
  try { const o = JSON.parse(unb64(m[1])); if (o.v !== 1 || !Array.isArray(o.g)) return null;
    const g = uniq(o.g.filter(x => typeof x === 'string').map(cleanName).filter(x => x && x.length <= MAX_NAME)).slice(0, MAX_GROUPS); return g.length ? g : null;
  } catch { return null; }
}

// ---------- what was typed / shared → what to look for ----------
// → { codes: [invite codes], names: [names], shared: names from a class code }
export function readInput(text) {
  const t = String(text || '').slice(0, 20000), shared = sharedNames(t), codes = inviteCodes(t);
  if (shared || codes.length) return { codes, names: shared || [], shared: !!shared };
  return { codes, names: uniq(t.split(/[\n,;]+/).map(cleanName).filter(n => n && n.length <= MAX_NAME)).slice(0, MAX_GROUPS), shared: false };
}
// each wanted name against the groups this device knows
export function matchNames(names, known, chosen) {
  const has = n => chosen.some(c => norm(c) === norm(n));
  return names.map(want => {
    const exact = known.find(k => norm(k) === norm(want));
    if (exact || has(want)) return { want, name: exact || want, state: has(want) ? 'already' : 'known', options: [] };
    const options = similar(want, known.filter(k => !has(k))).slice(0, 4);
    return { want, name: want, state: options.length ? 'similar' : 'new', options };
  });
}

// ---------- "תוסיפי את הקבוצה הורי ט2" in the chat ----------
const WB = '(?:^|[\\s,.])', WE = '(?=$|[\\s,.:!?])';
const VERB = '(?:ו?תוסיפ[יו]|ו?תוסיף|ו?הוסיפ[יו]|ו?הוסף|להוסיף|אוסיף|נוסיף|מוסיפים|מוסיפה|מוסיף|הוספת|הוספה של|לצרף|ו?תצרפ[יו]|ו?תצרף|לחבר|ו?תחבר[יו]|ו?תעקב[יו]|לעקוב)';
const NOT = /(תזכורת|אירוע|פגישה|ליומן|ביומן|משימה|כרטיסי|מסלול|תרגיל|קבוצת לימוד|קבוצות לימוד)/;
const NEAR = new RegExp(`${WB}${VERB}(?:\\s+[^\\s]+){0,3}?\\s+(?:אחרי\\s+)?ה?קבוצ(?:ה|ת|ות)${WE}`);
const READ = new RegExp(`${WB}ו?(?:תקרא[יו]?|לקרוא|תתחבר[יו]?|להתחבר)\\s+(?:גם\\s+)?(?:את\\s+|מ|ל)?ה?קבוצ(?:ה|ת|ות)${WE}`);
const INTO = new RegExp(`${WB}${VERB}\\s+(?:לי\\s+)?(?:גם\\s+)?(?:את\\s+)?(.{2,80}?)\\s+ל(?:רשימת\\s+)?ה?קבוצות(?:\\s+(?:שלי|שאת\\s+קוראת|של\\s+ה?וואטסאפ|בוואטסאפ))?\\s*[.!]?$`);
// a screenshot was attached: "תוסיפי את כולם", "תצרפי את כל הקבוצות", "אלה הקבוצות שלי בוואטסאפ"
const ALL = new RegExp(`${WB}${VERB}(?:\\s+[^\\s]+){0,3}?\\s+(?:כולם|כולן|הכו?ל|כל|אותם|אותן|אלה|אלו|האלה|מהתמונה|מהצילום|מצילום|מה?צילום|ה?קבוצ(?:ה|ת|ות))${WE}`);
export const isScreenRequest = text => { const t = String(text || '').trim(); return t.length <= 300 && !NOT.test(t) && (ALL.test(t) || /קבוצ/.test(t) && /(וו?אטסאפ|ווטסאפ|ואצאפ)/.test(t)); };
const EMPTY = /^(?:ה?חדש(?:ה|ות)|נוספ(?:ת|ות)|אחת|עוד|כמה|וואטסאפ|ווטסאפ|מ?ה?וואטסאפ|ב?וואטסאפ|לאלומה|לפה|לכאן|מהצ.?אט|מכאן|דרך הצ.?אט|לפי קישור|עם קישור|בקישור|מקישור|שלי|לוואטסאפ|הזאת|הזו|את זה)$/;
const trimAsk = s => cleanName(s).replace(/^[:\-–\s]+/, '').replace(/(?:\s*[.!?]+|\s+(?:בבקשה|תודה|פליז|לאלומה|לרשימה|לרשימת הקבוצות|מהוואטסאפ|מוואטסאפ|בוואטסאפ|לוואטסאפ))+\s*$/g, '').trim();
export function addRequest(text) {
  const t = String(text || '').trim(), codes = inviteCodes(t), shared = sharedNames(t);
  if (codes.length || shared) return { codes, names: shared || [], shared: !!shared };
  if (!t || t.length > 300 || NOT.test(t)) return null;
  const into = t.match(INTO), near = NEAR.test(t) || READ.test(t);
  if (!into && !near) return null;
  let rest = into && !near ? into[1] : (t.match(/ה?קבוצ(?:ה|ת|ות)(?=$|[\s,.:!?])\s*([\s\S]*)$/) || [])[1] || '';
  rest = rest.replace(/^(?:(?:ש?ל|בשם|שנקראת|שנקראות|ששמה|שקוראים לה|הבאות|הבאה|האלה|של)(?:\s+|:\s*))+/, '');
  const quoted = [...rest.matchAll(/(?:^|[\s,])["״“”]([^"״“”\n]{2,100})["״“”](?=$|[\s,.!?])/g)].map(m => m[1]);
  const parts = quoted.length ? quoted : rest.split(/\n|,|;|\s+וגם\s+(?:את\s+)?|\s+ואת\s+/);
  return { codes, shared: false, names: uniq(parts.map(p => trimAsk(p).replace(/^(?:את\s+)?(?:ה?קבוצ(?:ה|ת|ות)\s+)?(?:של\s+)?/, '')).filter(p => p.length >= 2 && !EMPTY.test(p))).slice(0, 10) };
}
