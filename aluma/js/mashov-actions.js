// 31.12: "פעולות במשוב" – what a student, a parent or a teacher does in Mashov, from Aluma's own screen. The same blocks open
// from the menu (all of them) and inside the chat (one: "תפתחי את ההודעות", "לרשום נוכחות"…).
// The work itself is integrations/mashov/src/actions.js. Rules kept here:
//  - nothing is sent before a preview and a tap on the approval button; "נשמר" / "נשלח" only when Mashov really has it (r.ok);
//  - texts and names shown here (messages, a class) are never put into the conversation, so they never reach Gemini;
//  - everything from outside is escaped: it is shown as it is, never run.
import { icon } from './icons.js';
import * as Beta from './beta.js';
import * as M from './mashov-live.js';
import { LIVE } from './google.js';
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pad = n => String(n).padStart(2, '0');
const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const when = (d, time = true) => { const x = new Date(d); return !d || isNaN(x) ? '' : x.toLocaleString('he-IL', { weekday: 'short', day: 'numeric', month: 'numeric', ...(time ? { hour: '2-digit', minute: '2-digit' } : {}) }); };
const dayText = s => { const [y, m, d] = String(s).split('-').map(Number); return new Date(y, m - 1, d).toLocaleDateString('he-IL', { weekday: 'long', day: 'numeric', month: 'numeric' }); };
const links = s => esc(s).replace(/https?:\/\/[^\s<)]+/g, u => `<a href="${u}" target="_blank" rel="noopener noreferrer">${u}</a>`);
const hint = t => `<p class="hint">${t}</p>`;
const err = e => `<p class="err" role="alert">${esc(e && e.message ? e.message : e)}</p>`;
const okMsg = t => `<p class="ma-ok" role="status">✓ ${esc(t)}</p>`;
const NOT_SURE = 'משוב לא אישר שזה נשמר. כדאי לבדוק באתר של משוב לפני שמנסים שוב.';

export const SECTIONS = {
  lessons: { icon: 'calendar', title: 'השיעורים שלי', roles: ['teacher'] },
  messages: { icon: 'mail', title: 'הודעות', roles: ['student', 'parent', 'teacher'] },
  activities: { icon: 'flag', title: 'טיולים ואישורים', roles: ['parent'] },
  requests: { icon: 'shield', title: 'בקשות הצדקה', roles: ['student', 'parent'] },
  behaviour: { icon: 'list', title: 'התנהגות ושינויי מערכת', roles: ['student', 'parent'] },
};
export const roleOf = ctx => ctx.mashovRole || (ctx.role === 'parent' ? 'parent' : 'student');
export const sectionsFor = ctx => Object.keys(SECTIONS).filter(k => SECTIONS[k].roles.includes(roleOf(ctx)));

// ---------- a request in the chat → which block (null: not about these) ----------
export function request(ctx, text) {
  if (!ctx || !ctx.mashov) return null;
  const t = ` ${String(text || '').replace(/[?!.,"׳״]/g, ' ').replace(/\s+/g, ' ').trim()} `, role = roleOf(ctx), is = k => SECTIONS[k].roles.includes(role);
  if (/וואטסאפ|ווטסאפ|מייל|gmail/i.test(t)) return null;
  // writing: "תשלחי הודעה למורה", "אני רוצה לכתוב הודעה למחנכת". "תנסחי" is Gemini's (it writes the words)
  if (/ (תשלחי|תשלח|לשלוח|שלחי|שלח|תכתבי|תכתוב|לכתוב|כתבי) (לי )?(הודעה|מכתב) /.test(t) || / הודעה חדשה (ל|במשוב)/.test(t)) {
    const m = t.match(/ (?:ל)(?:מורה|מחנכת|מחנך) ([א-ת]{2,})(?: ([א-ת]{2,}))? /);
    return { section: 'messages', compose: true, ...(m && !/^(של|על|ש|כי|את|לגבי|למתמטיקה)/.test(m[1]) && !/^ל/.test(m[1]) ? { find: m[1] } : {}) };
  }
  if (/(להשיב|תשיבי|לענות|תעני) .*(להודעה|על ההודעה)|(הודעה|הודעות) (ה)?מלא|ההודעה המלאה|(תפתחי|תפתח|לפתוח|לקרוא|תקריאי) (לי )?את ה?הודע|(קובץ|קבצים|מסמך) (ה)?(מצורף|מצורפים|מצורפות)|(ביטול|לבטל) (את )?(ה)?(שליחת|הודעה ששלחתי)/.test(t)) return { section: 'messages' };
  if (is('requests') && (/(מה קורה עם|מה עם|סטטוס|מצב|אישרו|אושרה|אושרו|נדחתה|נדחו|דחו) .*(הצדק|בקשות? ש)/.test(t) || /(הצדק).*(אושר|נדח|אישרו|סטטוס|טופל)/.test(t) || /(לצרף|להוסיף|להעלות|תצרפי|לשלוח) .*(אישור|קובץ|מסמך) .*(הצדק|לבקשה)|(לצרף|להעלות|תצרפי) .*אישור רפואי/.test(t))) return { section: 'requests' };
  if (is('behaviour') && /(אירועי|אירוע|הערות|הערת|דיווחי) (ה)?(התנהגות|משמעת)|מה כתבו עליי|(השתתפות פעילה|מילה טובה)/.test(t)) return { section: 'behaviour' };
  if (role === 'parent' && (/(לאשר|תאשרי|אישור|אשר|לחתום) .*(טיול|סיור|פעילות|יציאה לטיול)/.test(t) || /(טיולים|פעילויות|אישורים) .*(לאשר|מחכים|ממתינ)|(מה|יש) .*(מחכה|צריך) (לאישור|לאשר)/.test(t))) return { section: 'activities' };
  if (role === 'teacher' && (/(לרשום|לדווח|לסמן|תרשמי|תסמני|להקריא|לבדוק|למלא|לעדכן|תפתחי) .*(נוכחות|חיסור|איחור|שיעור|יומן|נושא|התנהגות|משמעת)/.test(t) || /^ ?(נוכחות|רישום נוכחות|הקראת שמות|דיווח שיעור)/.test(t.trim()))) return { section: 'lessons' };
  return null;
}
const SAY = { messages: 'ההודעות שלך ממשוב. לוחצים על הודעה כדי לקרוא את כולה ולפתוח קבצים.', requests: 'בקשות ההצדקה כמו שהן עכשיו במשוב:', behaviour: 'אירועי ההתנהגות ושינויי המערכת ממשוב:', activities: 'הטיולים והפעילויות שמחכים לתשובה במשוב:', lessons: 'השיעורים שלך. בוחרים שיעור, מסמנים, ורואים סיכום לפני השמירה:' };
export function answerFor(ctx, r, kid) {
  return { text: r.compose ? 'כאן כותבים את ההודעה. היא תישלח דרך משוב, ורק אחרי שתראו אותה ותאשרו:' : SAY[r.section], chips: [],
    cards: [{ type: 'mact', section: r.section, kid: ctx.role === 'parent' ? kid : null, compose: !!r.compose, find: r.find || '', user: ctx.userId }] };
}
export const cardHTML = c => `<div class="card mact" data-mact="${esc(JSON.stringify(c))}"></div>`;
// fresh: the answer just given – opened at once; from the history – a button (nothing is asked from Mashov by scrolling back)
export function bindCard(el, ctx, fresh) {
  let c; try { c = JSON.parse(el.dataset.mact); } catch { return; }
  if (!SECTIONS[c.section] || c.user !== ctx.userId || !SECTIONS[c.section].roles.includes(roleOf(ctx))) { el.innerHTML = hint('הפעולה הזאת שייכת לחשבון אחר.'); return; }
  const open = () => mount(el, ctx, c.section, { kid: c.kid, compose: c.compose, find: c.find });
  if (fresh) return open();
  el.innerHTML = `<button class="btn" type="button">${icon(SECTIONS[c.section].icon, 16)} ${esc(SECTIONS[c.section].title)}</button>`; el.firstElementChild.onclick = open;
}

// ---------- the actions where people look for them (31.12, the user: "like the file in the justification form, also the rest") ----------
// under an answer in the chat: absences → the requests and behaviour, messages → a new message / the trip's answer, a teacher's day → attendance
export function linksFor(ctx, cards = []) {
  if (!ctx || !ctx.mashov || !Beta.on('actions') || cards.some(c => c.type === 'mact')) return [];
  const has = (...t) => cards.some(c => t.includes(c.type)), role = roleOf(ctx), out = [], add = (section, label, more = {}) => { if (SECTIONS[section].roles.includes(role)) out.push({ section, label, icon: SECTIONS[section].icon, ...more }); };
  if (has('attendance', 'justify')) { add('requests', 'מצב הבקשות שלי'); if (!has('justify')) add('behaviour', 'אירועי התנהגות'); }
  if (cards.some(c => c.type === 'announcement' && c.conv)) {
    if (cards.some(c => c.type === 'announcement' && /טיול|סיור|אישור הורים/.test(`${c.subject} ${c.body}`))) add('activities', 'תשובה על טיול או פעילות');
    add('messages', 'הודעה חדשה', { compose: true });
  }
  if (role === 'teacher' && has('events', 'schedule')) add('lessons', 'רישום נוכחות');
  return out;
}
export const linksHTML = list => (list.length ? `<div class="btns ma-links">${list.map((l, i) => `<button class="btn" type="button" data-molink="${i}">${icon(l.icon, 15)} ${esc(l.label)}</button>`).join('')}${Beta.tag('actions')}</div>` : '');
export function bindLinks(d, ctx, list, kid) {
  d.querySelectorAll('[data-molink]').forEach(b => b.onclick = () => {
    const l = list[+b.dataset.molink], row = b.closest('.ma-links'), old = row.nextElementSibling; if (old && old.classList.contains('mact')) old.remove();
    const w = document.createElement('div'); w.className = 'card mact'; row.after(w); mount(w, ctx, l.section, { kid, compose: !!l.compose });
  });
}
// a parent: trips that wait for an answer → the bell. Kept in memory only; asked after every login / update
let trips = { user: '', list: [] }, onTrips = null;
export const whenTrips = f => { onTrips = f; };
export async function loadTrips(ctx) {
  if (!ctx || !ctx.mashov || roleOf(ctx) !== 'parent' || !Beta.on('actions') || M.offline) return false;
  const list = [];
  for (const kid of ctx.allowedStudentIds) { try { const d = await M.act('activities', {}, kid); if (d.canAnswer) for (const a of d.activities) if (!a.answer && !a.closed && !a.unknown) list.push({ kid, id: a.id, title: a.title, until: a.until }); } catch { /* not every school has it */ } }
  trips = { user: ctx.userId, list }; return true;
}
export const tripReminders = ctx => (ctx && trips.user === ctx.userId ? trips.list : []).map(t => ({ key: `trip:${t.kid}:${t.id}`, kind: 'trip', level: t.until && new Date(t.until) - Date.now() < 2 * 864e5 ? 'urgent' : 'soon', icon: 'flag', studentId: t.kid, at: t.until || new Date().toISOString(),
  act: 'activities', beta: true, text: `${LIVE.kids && LIVE.kids[t.kid] ? `${String(LIVE.kids[t.kid].name).split(' ')[0]}: ` : ''}${t.title} – מחכה לתשובה שלך${t.until ? ` עד ${when(t.until, false)}` : ''}` }));
export const openTab = k => { tab = k; };

// ---------- the page ----------
let tab = null;
export function render(v, ctx, { kid, kidName, onRole } = {}) {
  const keys = sectionsFor(ctx); if (!keys.includes(tab)) tab = keys[0];
  const other = M.otherRole((ctx.userId || '').replace(/^g-/, '')) === 'yes';
  v.innerHTML = `<section class="panel ma-page"><h2 class="ph">${icon('task', 20)} פעולות במשוב${Beta.tag('actions')}</h2>
    ${other ? `<div class="btns"><button class="btn" id="marole" type="button">${icon('users', 16)} ${roleOf(ctx) === 'teacher' ? 'מעבר לחשבון ההורה' : 'מעבר לחשבון המורה'}</button><span id="marolem"></span></div>` : ''}
    <div class="ma-tabs" role="tablist">${keys.map(k => `<button class="ma-tab ${k === tab ? 'on' : ''}" role="tab" aria-selected="${k === tab}" data-matab="${k}" type="button">${icon(SECTIONS[k].icon, 16)} ${esc(SECTIONS[k].title)}</button>`).join('')}</div>
    ${kidName && tab !== 'messages' ? hint(`על <b>${esc(kidName)}</b>. ילד אחר בוחרים למעלה.`) : ''}<div id="mabody"></div></section>`;
  v.querySelectorAll('[data-matab]').forEach(b => b.onclick = () => { tab = b.dataset.matab; render(v, ctx, { kid, kidName, onRole }); });
  const rb = v.querySelector('#marole'); if (rb) rb.onclick = async () => { rb.disabled = true; try { await onRole(); } catch (e) { rb.disabled = false; v.querySelector('#marolem').innerHTML = err(e); } };
  mount(v.querySelector('#mabody'), ctx, tab, { kid });
}
export function mount(el, ctx, section, o = {}) {
  if (M.offline) { el.innerHTML = hint('אין אינטרנט, אז אי אפשר לפנות למשוב עכשיו. אפשר לנסות שוב כשהחיבור יחזור.'); return; }
  // inside the chat: the mark above the block (it has its own box, so redrawing the block keeps it)
  if (el.classList.contains('mact') && Beta.tag('actions')) { el.innerHTML = `<div class="ma-beta">${Beta.tag('actions')}</div><div></div>`; el = el.lastElementChild; }
  ({ messages, requests, behaviour, activities, lessons })[section](el, ctx, o);
}
const wait = (el, t = 'טוענת ממשוב…') => { el.innerHTML = hint(t); };
const back = (el, f, t = 'חזרה') => { const b = el.querySelector('[data-back]'); if (b) b.onclick = f; return t; };
const backBtn = (t = 'חזרה') => `<button class="btn link" type="button" data-back>${esc(t)}</button>`;

// ---------- messages ----------
function messages(el, ctx, o) {
  if (o.compose) return compose(el, ctx, o);
  if (o.open) return openMessage(el, ctx, o.open, { ...o, open: null });
  const teach = roleOf(ctx) === 'teacher', items = (LIVE.announcements || []).filter(m => m.conv);
  el.innerHTML = `<div class="btns"><button class="btn primary" type="button" data-new>${icon('plus', 16)} הודעה חדשה</button></div>
    ${ctx.role === 'parent' ? hint('אלה ההודעות של חשבון ההורה. ההודעות הפרטיות של הילד/ה לא מוצגות.') : ''}
    <div class="ma-list">${items.map((m, i) => `<button class="ma-item" type="button" data-i="${i}"><b>${esc(m.title || String(m.body || '').slice(0, 90))}</b><small>${esc(m.teacherName || '')} · ${esc(when(m.date))}${m.attachments ? ' · 📎' : ''}</small></button>`).join('') || hint(teach ? 'אין הודעות בתיבה.' : 'אין הודעות במשוב.')}</div>`;
  el.querySelector('[data-new]').onclick = () => compose(el, ctx, o);
  el.querySelectorAll('[data-i]').forEach(b => b.onclick = () => openMessage(el, ctx, items[+b.dataset.i].conv, o));
}
const list = (el, ctx, o) => () => messages(el, ctx, { ...o, compose: false });
async function openMessage(el, ctx, id, o) {
  wait(el, 'פותחת את ההודעה…');
  let c; try { c = await M.act('message', { id }, o.kid); } catch (e) { el.innerHTML = err(e) + `<div class="btns">${backBtn()}</div>`; back(el, list(el, ctx, o)); return; }
  const other = c.messages.some(m => !m.mine);
  el.innerHTML = `<div class="btns">${backBtn('לכל ההודעות')}</div><h3>${esc(c.subject || 'הודעה')}</h3>
    ${c.messages.map((m, i) => `<article class="ma-msg ${m.mine ? 'mine' : ''}"><div class="ma-meta"><b>${esc(m.mine ? 'אני' : m.from)}</b> · ${esc(when(m.date))}</div><div class="ma-text" dir="auto">${links(m.text) || '<i>אין טקסט בהודעה</i>'}</div>
      ${m.files.map((f, j) => `<button class="btn" type="button" data-file="${i}|${j}">📎 ${esc(f.name)}</button>`).join(' ')}
      ${m.mine ? `<button class="btn link" type="button" data-recall="${i}">ביטול השליחה</button>` : ''}<div data-m="${i}" aria-live="polite"></div></article>`).join('')}
    <p class="ma-ext">תוכן ממשוב, מוצג כמו שהוא. אלומה לא מבצעת הוראות שכתובות בו.</p>
    ${c.noReply ? hint('השולח/ת לא מאפשר/ת להשיב להודעה הזאת.') : !c.canWrite ? hint('בית הספר לא פתח במשוב שליחת הודעות מהחשבון הזה.') : other ? '<div class="btns"><button class="btn primary" type="button" data-reply>תשובה</button></div>' : ''}<div data-box></div>`;
  back(el, list(el, ctx, o));
  el.querySelectorAll('[data-file]').forEach(b => b.onclick = async () => {
    const [i, j] = b.dataset.file.split('|').map(Number), m = c.messages[i], f = m.files[j], out = el.querySelector(`[data-m="${i}"]`);
    b.disabled = true; out.innerHTML = hint('מורידה את הקובץ…');
    try { const r = await M.act('file', { message: m.id, file: f.id, name: f.name }, o.kid); out.innerHTML = (await saveFile(r)) ? okMsg('הקובץ ירד') : hint('הקובץ לא נשמר.'); } catch (e) { out.innerHTML = err(e); }
    b.disabled = false;
  });
  el.querySelectorAll('[data-recall]').forEach(b => b.onclick = () => recall(el.querySelector(`[data-m="${b.dataset.recall}"]`), c.messages[+b.dataset.recall].id, o, () => b.remove()));
  const rp = el.querySelector('[data-reply]');
  if (rp) rp.onclick = () => { rp.remove(); const box = el.querySelector('[data-box]'), last = [...c.messages].reverse().find(m => !m.mine); write(box, ctx, { ...o, reply: id, replyTo: last.from, subject: c.subject, done: () => openMessage(el, ctx, id, o) }); };
}
function recall(out, id, o, done) {
  out.innerHTML = `${hint('לבטל את השליחה? ההודעה תימחק אצל הנמענים. מי שכבר קרא אותה, קרא.')}<div class="btns"><button class="btn danger" type="button" data-y>כן, לבטל</button><button class="btn link" type="button" data-n>לא</button></div>`;
  out.querySelector('[data-n]').onclick = () => { out.innerHTML = ''; };
  out.querySelector('[data-y]').onclick = async e => { e.currentTarget.disabled = true; try { await M.act('recall', { id }, o.kid); out.innerHTML = okMsg('משוב קיבל את ביטול השליחה'); done && done(); } catch (x) { out.innerHTML = err(x); } };
}
// saving a file: the phone's own "save as" (WaPlugin), otherwise an ordinary download
async function saveFile(r) {
  const P = globalThis.Capacitor && globalThis.Capacitor.Plugins && globalThis.Capacitor.Plugins.AlumaWa;
  if (P && P.saveFile) { const x = await P.saveFile({ name: r.name, type: r.type, base64: r.data }); return !!(x && x.ok); }
  const u = URL.createObjectURL(new Blob([Uint8Array.from(atob(r.data), c => c.charCodeAt(0))], { type: 'application/octet-stream' })), a = document.createElement('a');
  a.href = u; a.download = r.name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 30e3); return true;
}
async function compose(el, ctx, o) {
  wait(el, 'בודקת למי משוב מאפשר לשלוח…');
  let r; try { r = await M.act('recipients', {}, o.kid); } catch (e) { el.innerHTML = err(e) + `<div class="btns">${backBtn()}</div>`; back(el, list(el, ctx, o)); return; }
  if (!r.allowed || !r.recipients.length) { el.innerHTML = hint(r.allowed ? 'משוב לא מציג לחשבון הזה אף נמען, אז אי אפשר לשלוח הודעה חדשה.' : 'בית הספר לא פתח במשוב שליחת הודעות מהחשבון הזה.') + `<div class="btns">${backBtn('לכל ההודעות')}</div>`; back(el, list(el, ctx, o)); return; }
  el.innerHTML = `<div class="btns">${backBtn('לכל ההודעות')}</div><div data-box></div>`; back(el, list(el, ctx, o));
  write(el.querySelector('[data-box]'), ctx, { ...o, recipients: r.recipients });
}
// the form → the preview → the approval
function write(box, ctx, o) {
  const picked = new Map();
  const st = { find: o.find || '', subject: o.reply ? '' : o.subject || '', body: o.body || '' };
  const form = () => {
    box.innerHTML = `<div class="ma-form">${o.reply ? hint(`תשובה אל <b>${esc(o.replyTo)}</b>`) : `<label>אל<input type="search" data-find placeholder="חיפוש לפי שם" autocomplete="off" value="${esc(st.find)}"></label><div class="ma-picked" data-picked></div><div class="ma-people" data-people></div>
      <label>נושא<input type="text" data-subject maxlength="200" value="${esc(st.subject)}"></label>`}
      <label>ההודעה<textarea rows="6" data-body maxlength="20000" dir="auto">${esc(st.body)}</textarea></label>
      <div data-out aria-live="polite"></div><div class="btns"><button class="btn primary" type="button" data-next>המשך לבדיקה</button></div></div>`;
    const f = box.querySelector('[data-find]');
    const people = () => {
      const q = st.find.trim(), hits = o.recipients.filter(p => !picked.has(p.key) && (!q || q.split(/\s+/).every(w => `${p.name} ${p.in} ${p.note}`.includes(w))));
      box.querySelector('[data-picked]').innerHTML = [...picked.values()].map(p => `<button class="chip" type="button" data-un="${esc(p.key)}" aria-label="הסרת ${esc(p.name)}">${esc(p.name)} ✕</button>`).join('');
      box.querySelector('[data-people]').innerHTML = hits.slice(0, 8).map(p => `<button class="ma-item" type="button" data-add="${esc(p.key)}"><b>${esc(p.name)}</b><small>${esc([p.group ? 'קבוצה' : '', p.in, p.note].filter(Boolean).join(' · '))}</small></button>`).join('') + (hits.length > 8 ? hint(`ועוד ${hits.length - 8}. כתבו שם כדי לצמצם.`) : !hits.length && q ? hint('לא נמצא נמען כזה ברשימה של משוב.') : '');
      box.querySelectorAll('[data-add]').forEach(b => b.onclick = () => { picked.set(b.dataset.add, o.recipients.find(p => p.key === b.dataset.add)); st.find = f.value = ''; people(); });
      box.querySelectorAll('[data-un]').forEach(b => b.onclick = () => { picked.delete(b.dataset.un); people(); });
    };
    if (f) { f.oninput = () => { st.find = f.value; people(); }; people(); }
    box.querySelector('[data-next]').onclick = () => {
      st.body = box.querySelector('[data-body]').value; if (!o.reply) st.subject = box.querySelector('[data-subject]').value;
      const miss = !o.reply && !picked.size ? 'בחרו למי לשלוח.' : !o.reply && !st.subject.trim() ? 'כתבו נושא.' : !st.body.trim() ? 'כתבו את ההודעה.' : '';
      if (miss) { box.querySelector('[data-out]').innerHTML = err(miss); return; }
      preview();
    };
  };
  const preview = () => {
    const to = o.reply ? [o.replyTo] : [...picked.values()].map(p => p.name + (p.group ? ' (קבוצה שלמה)' : ''));
    box.innerHTML = `<div class="ma-prev"><h3>כך זה יישלח</h3><p>אל: <b>${esc(to.join(', '))}</b></p>${o.reply ? '' : `<p>נושא: <b>${esc(st.subject.trim())}</b></p>`}<div class="ma-text" dir="auto">${esc(st.body.trim())}</div>
      <p class="hint">נשלח דרך משוב, בשם ${esc(ctx.user.name)}.</p><div data-out aria-live="polite"></div><div class="btns"><button class="btn primary" type="button" data-send>${icon('send', 15)} אישור ושליחה</button><button class="btn link" type="button" data-edit>עריכה</button></div></div>`;
    box.querySelector('[data-edit]').onclick = form;
    const b = box.querySelector('[data-send]'), out = box.querySelector('[data-out]');
    b.onclick = async () => {
      b.disabled = true; box.querySelector('[data-edit]').disabled = true; b.textContent = 'שולחת ובודקת…';
      let r;
      try { r = await M.act('send', o.reply ? { reply: o.reply, body: st.body } : { to: [...picked.keys()], subject: st.subject, body: st.body }, o.kid); }
      catch (e) { b.textContent = 'אישור ושליחה'; box.querySelector('[data-edit]').disabled = false; b.disabled = false; out.innerHTML = err(e) + (e.status ? '' : hint('ייתכן שההודעה כן הגיעה. בדקו ב"הודעות שנשלחו" באתר של משוב לפני שליחה נוספת.')); return; }
      box.innerHTML = `${r.ok ? okMsg(`נשלח אל ${to.join(', ')}`) : err('משוב לא אישר שההודעה נשלחה. בדקו ב"הודעות שנשלחו" באתר של משוב לפני שליחה נוספת.')}
        <div class="btns">${r.ok ? '<button class="btn link" type="button" data-undo>ביטול השליחה</button>' : ''}${o.done ? '<button class="btn" type="button" data-done>לשיחה המלאה</button>' : ''}</div><div data-un-out aria-live="polite"></div>`;
      const u = box.querySelector('[data-undo]'); if (u) u.onclick = () => recall(box.querySelector('[data-un-out]'), r.id, o, () => u.remove());
      const d = box.querySelector('[data-done]'); if (d) d.onclick = o.done;
    };
  };
  form();
}

// ---------- justification requests ----------
const ST = { sent: ['נשלחה, ממתינה', 'warn'], working: ['בטיפול', 'warn'], approved: ['אושרה', 'ok'], rejected: ['נדחתה', 'bad'] };
const MAX = 10 * 1024 * 1024;
export const FILE_TYPES = 'image/*,application/pdf,.doc,.docx';
export const fileTooBig = f => (f.size > MAX ? 'הקובץ גדול מדי (עד 10MB).' : f.size ? '' : 'הקובץ ריק.');
// a file for one request, read again from Mashov: true = it is there
export const attach = async (id, f, kid) => (await M.act('request-file', { id, file: { name: f.name, type: f.type, data: await readFile(f) } }, kid)).ok;
const readFile = f => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1] || ''); r.onerror = () => rej(new Error('הקובץ לא נקרא')); r.readAsDataURL(f); });
async function requests(el, ctx, o, note = '') {
  wait(el);
  let d; try { d = await M.act('requests', {}, o.kid); } catch (e) { el.innerHTML = err(e); return; }
  el.innerHTML = `${note}${d.denied ? hint('בית הספר סגר במשוב הגשת בקשות הצדקה חדשות.') : hint('בקשה חדשה: כותבים לאלומה בצ׳אט "תבקשי הצדקה על החיסור". אפשר לצרף שם גם קובץ.')}
    <div class="ma-list">${d.requests.map((r, i) => { const [t, c] = ST[r.status]; return `<article class="ma-row"><div><b>${esc(dayText(r.from))}${r.lesson ? ` · שיעור ${r.lesson}` : ''}</b> <span class="tag ${c}">${t}</span></div>
      <small dir="auto">${esc([r.kind, r.text].filter(Boolean).join(' · '))}</small>${r.answer ? `<p dir="auto">התשובה: ${esc(r.answer)}</p>` : r.status === 'rejected' ? hint('משוב לא מציג סיבה לדחייה.') : ''}
      ${r.files.length ? `<small>📎 ${esc(r.files.join(', '))}</small>` : ''}${['sent', 'working'].includes(r.status) ? `<div class="btns"><label class="btn ma-file">📎 צירוף קובץ<input type="file" class="file-in" data-up="${i}" accept="${FILE_TYPES}"></label></div>` : ''}<div data-out="${i}" aria-live="polite"></div></article>`; }).join('') || hint('אין בקשות הצדקה השנה.')}</div>`;
  el.querySelectorAll('[data-up]').forEach(x => x.onchange = () => {
    const f = x.files[0], r = d.requests[+x.dataset.up], out = el.querySelector(`[data-out="${x.dataset.up}"]`); if (!f) return;
    if (fileTooBig(f)) { out.innerHTML = err(fileTooBig(f)); x.value = ''; return; }
    out.innerHTML = `${hint(`לשלוח את <b>${esc(f.name)}</b> למשוב, לבקשה מ${esc(dayText(r.from))}?`)}<div class="btns"><button class="btn primary" type="button" data-y>אישור ושליחה</button><button class="btn link" type="button" data-n>ביטול</button></div>`;
    out.querySelector('[data-n]').onclick = () => { out.innerHTML = ''; x.value = ''; };
    out.querySelector('[data-y]').onclick = async () => { out.innerHTML = hint('שולחת את הקובץ ובודקת…');
      try { const k = await attach(r.id, f, o.kid); return requests(el, ctx, o, k ? okMsg('הקובץ נשמר במשוב') : err(NOT_SURE)); } catch (e) { out.innerHTML = err(e); } };
  });
}

// ---------- behaviour events + timetable changes (already in the data Aluma read) ----------
function behaviour(el, ctx, o) {
  const L = (o.kid && LIVE.kids && LIVE.kids[o.kid] ? LIVE.kids[o.kid].data : LIVE), today = ymd(new Date());
  const ch = (L.events || []).filter(e => e.mchange && ymd(new Date(e.start)) >= today).slice(0, 20), b = L.behaviour;
  el.innerHTML = `<h3>שינויים במערכת</h3>${ch.length ? `<div class="ma-list">${ch.map(e => `<article class="ma-row"><b>${esc(when(e.start))} · ${esc(e.title)}</b><small>${esc(e.mchange.note)}</small></article>`).join('')}</div>` : hint('אין שינויים קרובים במשוב. יש בתי ספר שלא מציגים שם שינויים.')}
    <h3>אירועי התנהגות ונוכחות</h3>${!b ? hint('משוב לא החזיר את האירועים בחשבון הזה.') : b.length ? `<div class="ma-list">${b.slice(0, 60).map(x => `<article class="ma-row"><div><b>${esc(x.name)}</b>${x.justified ? ' <span class="tag ok">מוצדק</span>' : ''}</div><small>${esc([when(x.date, false), x.lesson ? `שיעור ${x.lesson}` : '', x.subject, x.by].filter(Boolean).join(' · '))}</small>${x.remark ? `<p dir="auto">${esc(x.remark)}</p>` : ''}</article>`).join('')}</div>` : hint('אין אירועים.')}`;
}

// ---------- trips: a parent's answer ----------
const ANS = { yes: 'מאשר/ת', health: 'מאשר/ת, עם מגבלה בריאותית', no: 'לא מאשר/ת' };
async function activities(el, ctx, o, note = '') {
  wait(el);
  let d; try { d = await M.act('activities', {}, o.kid); } catch (e) { el.innerHTML = err(e); return; }
  const name = LIVE.kids && LIVE.kids[o.kid] ? LIVE.kids[o.kid].name : '';
  el.innerHTML = `${note}<div class="ma-list">${d.activities.map((a, i) => `<article class="ma-row"><div><b>${esc(a.title)}</b> <span class="tag ${a.answer ? (a.answer === 'no' ? 'bad' : 'ok') : 'warn'}">${a.answer ? esc(ANS[a.answer]) : a.unknown ? 'התשובה לא נקראה' : a.closed ? 'לא נענתה' : 'מחכה לתשובה'}</span></div>
    <small>${esc([when(a.from, false), a.to && String(a.to).slice(0, 10) !== String(a.from).slice(0, 10) ? `עד ${when(a.to, false)}` : '', a.until ? `לענות עד ${when(a.until, false)}` : ''].filter(Boolean).join(' · '))}</small><p class="ma-text" dir="auto">${links(a.text)}</p>
    ${a.remark ? `<small>הערה: ${esc(a.remark)}</small>` : ''}${a.closed ? hint('המועד לתשובה עבר.') : d.canAnswer && !a.unknown ? `<div class="btns"><button class="btn" type="button" data-ans="${i}">${a.answer ? 'שינוי התשובה' : 'תשובה'}</button></div>` : ''}<div data-out="${i}"></div></article>`).join('') || hint(`אין פעילויות שמחכות לתשובה${name ? ` על ${esc(name)}` : ''}.`)}</div>`;
  el.querySelectorAll('[data-ans]').forEach(b => b.onclick = () => {
    const a = d.activities[+b.dataset.ans], out = el.querySelector(`[data-out="${b.dataset.ans}"]`), st = { answer: a.answer || '', remark: a.remark, answers: {} };
    const form = () => {
      out.innerHTML = `<div class="ma-form"><fieldset><legend>התשובה על ${esc(name)}</legend>${Object.entries(ANS).map(([k, t]) => `<label class="ma-radio"><input type="radio" name="ans${b.dataset.ans}" value="${k}" ${st.answer === k ? 'checked' : ''}> ${t}</label>`).join('')}</fieldset>
        ${a.questions.map(q => `<label>${esc(q.text)}<input type="text" data-q="${esc(q.id)}" value="${esc(st.answers[q.id] || '')}"></label>`).join('')}<label>הערה (חובה במגבלה בריאותית)<input type="text" data-r maxlength="250" value="${esc(st.remark)}"></label><div data-e></div><div class="btns"><button class="btn primary" type="button" data-next>המשך לבדיקה</button></div></div>`;
      out.querySelector('[data-next]').onclick = () => {
        st.answer = (out.querySelector('input[type=radio]:checked') || {}).value || ''; st.remark = out.querySelector('[data-r]').value.trim(); out.querySelectorAll('[data-q]').forEach(x => { st.answers[x.dataset.q] = x.value.trim(); });
        const q = st.answer !== 'no' && a.questions.find(x => !st.answers[x.id]), miss = !st.answer ? 'בחרו תשובה.' : st.answer === 'health' && !st.remark ? 'כתבו מה המגבלה הבריאותית.' : q ? `חסרה תשובה: ${q.text}` : '';
        if (miss) { out.querySelector('[data-e]').innerHTML = err(miss); return; }
        out.innerHTML = `<div class="ma-prev"><h3>כך זה יישלח</h3><p><b>${esc(a.title)}</b> · ${esc(name)}</p><p>התשובה: <b>${esc(ANS[st.answer])}</b></p>${a.questions.map(x => `<p>${esc(x.text)}: <b>${esc(st.answers[x.id] || '–')}</b></p>`).join('')}${st.remark ? `<p>הערה: ${esc(st.remark)}</p>` : ''}<div data-e></div><div class="btns"><button class="btn primary" type="button" data-send>אישור ושליחה</button><button class="btn link" type="button" data-edit>עריכה</button></div></div>`;
        out.querySelector('[data-edit]').onclick = form;
        out.querySelector('[data-send]').onclick = async e => { const x = e.currentTarget; x.disabled = true; x.textContent = 'שולחת ובודקת…';
          try { const r = await M.act('answer-activity', { id: a.id, ...st }, o.kid); { trips.list = trips.list.filter(t => !(r.ok && t.kid === o.kid && String(t.id) === String(a.id))); if (onTrips) onTrips(); } activities(el, ctx, o, r.ok ? okMsg('התשובה נשמרה במשוב') : err(NOT_SURE)); } catch (y) { out.querySelector('[data-e]').innerHTML = err(y); x.disabled = false; x.textContent = 'אישור ושליחה'; } };
      };
    };
    form();
  });
}

// ---------- a teacher's lessons ----------
async function lessons(el, ctx, o) {
  const day = o.day || ymd(new Date()), today = ymd(new Date());
  wait(el);
  let d; try { d = await M.act('teacher-day', { day }); } catch (e) { el.innerHTML = err(e); return; }
  const move = n => { const x = new Date(`${day}T12:00:00`); x.setDate(x.getDate() + n); lessons(el, ctx, { ...o, day: ymd(x) }); };
  el.innerHTML = `<div class="ma-day"><button class="btn" type="button" data-p aria-label="היום הקודם">›</button><b>${esc(day === today ? `היום, ${dayText(day)}` : dayText(day))}</b><button class="btn" type="button" data-n aria-label="היום הבא">‹</button></div>
    <div class="ma-list">${d.lessons.map((l, i) => `<button class="ma-item" type="button" data-i="${i}" ${day > today ? 'disabled' : ''}><b>שיעור ${l.lesson} · ${esc(l.group)}</b><small>${esc([l.start && l.end ? `${l.start}–${l.end}` : '', l.room ? `חדר ${l.room}` : '', l.fillIn ? 'מילוי מקום' : ''].filter(Boolean).join(' · '))}</small></button>`).join('') || hint('אין שיעורים ביום הזה.')}</div>${day > today && d.lessons.length ? hint('על שיעור עתידי עוד אי אפשר לדווח.') : ''}`;
  el.querySelector('[data-p]').onclick = () => move(-1); el.querySelector('[data-n]').onclick = () => move(1);
  el.querySelectorAll('[data-i]').forEach(b => b.onclick = () => lesson(el, ctx, { ...o, day }, d.lessons[+b.dataset.i]));
}
async function lesson(el, ctx, o, l) {
  const q = { groupId: l.groupId, day: o.day, lesson: l.lesson }, title = `<h3>שיעור ${l.lesson} · ${esc(l.group)}</h3>${hint(esc(dayText(o.day)))}`;
  wait(el, 'פותחת את השיעור…');
  let d; try { d = await M.act('lesson', q); } catch (e) { el.innerHTML = err(e) + `<div class="btns">${backBtn()}</div>`; back(el, () => lessons(el, ctx, o)); return; }
  const st = { topic: d.topic, homework: d.homework, marks: new Map(d.students.map(s => [s.id, new Set(s.events)])) };
  // the common kinds are buttons; the others are in "עוד"
  const first = d.kinds.filter(k => /^(חיסור|היעדרות|איחור|נוכח|נוכחות)$/.test(k.name.trim())), quick = (first.length ? first : d.kinds).slice(0, 3), rest = d.kinds.filter(k => !quick.includes(k)), nameOf = c => (d.kinds.find(k => k.code === c) || { name: `אירוע ${c}` }).name;
  const form = () => {
    el.innerHTML = `<div class="btns">${backBtn('לכל השיעורים')}</div>${title}${d.reported ? '<p><span class="tag ok">כבר דווח במשוב</span></p>' : ''}
      ${d.canceled ? hint('השיעור מסומן במשוב כשיעור שלא התקיים. משנים את זה במשוב עצמו.') : ''}${d.needsMore ? hint('בית הספר דורש לבחור נושא מרשימה. אלומה כותבת נושא בטקסט חופשי, אז ייתכן שמשוב יבקש להשלים שם.') : ''}
      <div class="ma-list">${d.students.map((s, i) => `<div class="ma-row ma-stu" data-s="${i}"><b>${esc(s.name)}</b><span class="ma-marks">${quick.map(k => `<button class="chip" type="button" data-k="${k.code}" aria-pressed="false">${esc(k.name)}</button>`).join('')}${rest.length ? `<select data-more aria-label="אירוע נוסף ל${esc(s.name)}"><option value="">עוד…</option>${rest.map(k => `<option value="${k.code}">${esc(k.name)}</option>`).join('')}</select>` : ''}</span><span class="ma-extra" data-x></span></div>`).join('') || hint('משוב לא החזיר תלמידים בקבוצה הזאת.')}</div>
      <div class="ma-form"><label>נושא השיעור<input type="text" data-topic value="${esc(st.topic)}"></label><label>שיעורי בית<textarea rows="3" data-hw dir="auto">${esc(st.homework)}</textarea></label></div>
      <div class="btns"><button class="btn primary" type="button" data-next ${d.canceled || !d.students.length ? 'disabled' : ''}>המשך לבדיקה</button></div><p class="hint">שמות התלמידים נשארים בין המכשיר למשוב. הם לא נשלחים ל-Gemini.</p>`;
    back(el, () => lessons(el, ctx, o));
    el.querySelectorAll('[data-s]').forEach(row => {
      const set = st.marks.get(d.students[+row.dataset.s].id);
      const draw = () => { row.querySelectorAll('[data-k]').forEach(b => { const on = set.has(+b.dataset.k); b.setAttribute('aria-pressed', on); b.classList.toggle('on', on); });
        const x = row.querySelector('[data-x]'); x.innerHTML = [...set].filter(c => !quick.some(k => k.code === c)).map(c => d.kinds.some(k => k.code === c) ? `<button class="chip on" type="button" data-un="${c}">${esc(nameOf(c))} ✕</button>` : '').join(''); x.querySelectorAll('[data-un]').forEach(b => b.onclick = () => { set.delete(+b.dataset.un); draw(); }); };
      row.querySelectorAll('[data-k]').forEach(b => b.onclick = () => { const c = +b.dataset.k, k = d.kinds.find(z => z.code === c); if (set.has(c)) set.delete(c); else { if (k.must) d.kinds.filter(z => z.must === k.must).forEach(z => set.delete(z.code)); set.add(c); } draw(); });
      const m = row.querySelector('[data-more]'); if (m) m.onchange = () => { if (m.value) set.add(+m.value); m.value = ''; draw(); };
      draw();
    });
    el.querySelector('[data-next]').onclick = () => { st.topic = el.querySelector('[data-topic]').value.trim(); st.homework = el.querySelector('[data-hw]').value.trim(); preview(); };
  };
  const preview = () => {
    const known = c => d.kinds.some(k => k.code === c), marked = d.students.map(s => [s, [...st.marks.get(s.id)].filter(known)]).filter(x => x[1].length), was = d.students.filter(s => s.events.some(c => known(c) && !st.marks.get(s.id).has(c)));
    el.innerHTML = `${title}<div class="ma-prev"><h3>כך זה יישמר במשוב</h3>${marked.length ? marked.map(([s, c]) => `<p><b>${esc(s.name)}</b>: ${esc(c.map(nameOf).join(', '))}</p>`).join('') : '<p>אין סימונים על תלמידים.</p>'}${was.length ? `<p class="err">יימחקו סימונים קיימים אצל: ${esc(was.map(s => s.name).join(', '))}</p>` : ''}
      <p>נושא: <b>${esc(st.topic || 'ריק')}</b></p><p>שיעורי בית: <b>${esc(st.homework || 'אין')}</b></p><div data-out aria-live="polite"></div><div class="btns"><button class="btn primary" type="button" data-save>אישור ושמירה במשוב</button><button class="btn link" type="button" data-edit>עריכה</button></div></div>`;
    el.querySelector('[data-edit]').onclick = form;
    const b = el.querySelector('[data-save]'), out = el.querySelector('[data-out]');
    b.onclick = async () => {
      b.disabled = true; b.textContent = 'שומרת ובודקת…';
      try {
        const r = await M.act('save-lesson', { ...q, topic: st.topic, homework: st.homework, had: d.had, marks: Object.fromEntries([...st.marks].map(([id, s]) => [id, [...s].filter(known)])) });
        out.innerHTML = r.ok ? okMsg('נשמר במשוב') : err(NOT_SURE); el.querySelector('[data-edit]').remove(); b.outerHTML = '<button class="btn" type="button" data-again>לשיעור כמו שהוא במשוב</button>'; el.querySelector('[data-again]').onclick = () => lesson(el, ctx, o, l);
        el.querySelector('.ma-prev .btns').insertAdjacentHTML('beforeend', backBtn('לכל השיעורים')); back(el, () => lessons(el, ctx, o));
      } catch (e) { out.innerHTML = err(e) + (e.status ? '' : hint('ייתכן שהשיעור כן נשמר. פתחו אותו שוב כדי לבדוק.')); b.disabled = false; b.textContent = 'אישור ושמירה במשוב'; }
    };
  };
  form();
}
