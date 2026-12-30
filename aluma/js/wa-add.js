// The screens for adding WhatsApp groups (30.12): one "which groups?" box used in the settings, in the chat and after
// "share → Aluma"; the offers; and sharing the group names (a class / PC → phone) as a link + QR code.
// The rules are in wa-groups.js, the storage and the phone in whatsapp-live.js. A group is added only when the user confirms.
import * as WA from './whatsapp-live.js';
import * as WG from './wa-groups.js';
import { readScreen, stop } from './wa-screen.js';

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const count = n => (n === 1 ? 'קבוצה אחת' : `${n} קבוצות`);
export const pickRow = (name, on, note = '') => `<label class="pick inline"><input type="checkbox" value="${esc(name)}" ${on ? 'checked' : ''}> <span dir="auto">${esc(name)}</span>${note ? `<small>${note}</small>` : ''}</label>`;
const WAITS = 'עוד לא ראיתי אותה – אתחיל לקרוא כשתגיע ממנה הודעה';

// what happened, in one sentence
export function resultText(r) {
  const q = list => list.map(g => `"${g}"`).join(', '), out = [];
  if (r.added.length) out.push(`✓ ${r.added.length === 1 ? 'נוספה הקבוצה' : 'נוספו הקבוצות'} ${q(r.added)}.`);
  if (r.already.length) out.push(`${q(r.already)} – כבר ברשימה.`);
  if (r.full.length) out.push(`${q(r.full)} – לא נוספו: אפשר עד ${WG.MAX_GROUPS} קבוצות.`);
  return out.join(' ');
}

// ---------- screenshots of WhatsApp's home screen → what to confirm (read on this device only, wa-screen.js) ----------
// → { found, note } ; found.rows carry read: true (the name can be corrected) and maybe: true (not sure it is a group)
export async function fromScreens(ctx, files, onStep = () => {}) {
  const known = await WA.joined(ctx), groups = [], maybe = []; let people = 0, lists = 0, filter = true, broken = 0;
  const add = (l, n) => { if (![...groups, ...(l === maybe ? maybe : [])].some(x => WG.norm(x) === WG.norm(n))) l.push(n); };
  try {
    for (const [i, f] of files.slice(0, 8).entries()) {
      let r = null; try { r = await limited(readScreen(f, { known, onStep: (a, b) => onStep(files.length > 1 ? `צילום ${i + 1} מתוך ${files.length}: שורה ${a + 1} מתוך ${b}` : `קוראת שורה ${a + 1} מתוך ${b}`) }), 90e3); } catch (e) { console.warn('screenshot', e && e.message); broken++; continue; }
      if (!r) continue; lists++; people += r.people; filter = filter && r.filter; r.groups.forEach(g => add(groups, g)); r.maybe.forEach(g => add(maybe, g));
    }
  } finally { stop(); }
  const unsure = maybe.filter(m => !groups.some(g => WG.norm(g) === WG.norm(m)));
  const a = await WA.lookUp(ctx, { names: groups }), b = await WA.lookUp(ctx, { names: unsure });
  const found = { dead: 0, rows: [...a.rows.map(r => ({ ...r, read: true })), ...b.rows.map(r => ({ ...r, read: true, maybe: true }))] };
  const tip = ' בוואטסאפ, בחרו למעלה את הסינון "קבוצות" וצלמו שוב – אז אדע בוודאות שהכול קבוצות.';
  const note = !lists ? (broken ? 'לא הצלחתי לקרוא את התמונה במכשיר הזה. אפשר לכתוב את השמות.' : 'לא זיהיתי בתמונה את רשימת הצ\'אטים של וואטסאפ. צלמו את מסך הבית של וואטסאפ, בלי לחתוך את הצדדים.')
    : !found.rows.length ? `לא מצאתי קבוצות בצילום.${tip}`
    : `קראתי את הצילום כאן במכשיר – הוא לא נשלח לשום מקום ולא נשמר.${people ? ` ${people === 1 ? "צ'אט אחד לא נראה כמו קבוצה" : `${people} צ'אטים לא נראים כמו קבוצות`}, אז דילגתי.${tip}` : ''}`;
  return { found, note };
}
const limited = (p, ms) => Promise.race([p, new Promise((_, no) => setTimeout(() => no(new Error('timeout')), ms))]);

// ---------- the box: rows to confirm + a field for a name or a link ----------
// found: from WA.lookUp ({ rows, dead }). browse: also show the groups this device knows. onDone(result) after adding.
export function mountAdd(root, ctx, { found = { rows: [], dead: 0 }, browse = false, onDone, onCancel, title = '' } = {}) {
  const rows = []; let dead = 0, note = '';
  const take = f => { dead += f.dead; for (const r of f.rows) if (!rows.some(x => WG.norm(x.want) === WG.norm(r.want))) rows.push({ ...r, on: new Set(r.maybe ? [] : r.state === 'similar' ? r.options.slice(0, 1) : r.state === 'already' ? [] : [r.name]) }); };
  take(found);
  const rowHTML = (r, i) => r.state === 'already' ? `<p class="hint">✓ <b dir="auto">${esc(r.want)}</b> כבר ברשימה</p>`
    : r.state === 'similar' ? `<div class="wadd-q"><p class="hint">לא מצאתי בדיוק "<b dir="auto">${esc(r.want)}</b>". התכוונת ל:</p><div class="wa-pick" data-row="${i}">${r.options.map(o => pickRow(o, r.on.has(o))).join('')}${pickRow(r.want, r.on.has(r.want), 'בדיוק כך')}</div></div>`
    : r.read && r.state === 'new' ? `<div class="wa-pick" data-row="${i}"><span class="pick inline wa-read"><input type="checkbox" value="${esc(r.name)}" aria-label="להוסיף את ${esc(r.name)}" ${r.on.has(r.name) ? 'checked' : ''}><input type="text" dir="auto" maxlength="${WG.MAX_NAME}" value="${esc(r.name)}" aria-label="שם הקבוצה – אפשר לתקן"></span></div>`
    : `<div class="wa-pick" data-row="${i}">${pickRow(r.name, r.on.has(r.name), r.state === 'new' && WA.mode() === 'notifications' ? WAITS : '')}</div>`;
  const draw = async () => {
    const listed = rows.flatMap(r => [r.want, r.name, ...r.options]).map(WG.norm);
    const more = browse ? WG.schoolFirst((await WA.suggestable(ctx)).filter(g => !listed.includes(WG.norm(g)))).slice(0, 12) : [];
    root.innerHTML = `<div class="wadd">${title ? `<b class="wadd-t">${esc(title)}</b>` : ''}
      ${rows.some(r => r.read && r.state === 'new' && !r.maybe) ? '<p class="hint">בדקו את השמות, במיוחד את מספר הכיתה. אפשר לתקן כאן – השם צריך להיות כמו בוואטסאפ.</p>' : ''}
      ${rows.map((r, i) => (r.maybe ? '' : rowHTML(r, i))).join('')}
      ${rows.some(r => r.maybe) ? `<p class="hint">לא בטוחה שאלה קבוצות. סמנו רק את מה שכן:</p>${rows.map((r, i) => (r.maybe ? rowHTML(r, i) : '')).join('')}` : ''}
      ${dead ? `<p class="err">${dead === 1 ? 'לא הצלחתי לקרוא מהקישור את שם הקבוצה' : `לא הצלחתי לקרוא את השם מ־${dead} קישורים`} – אולי הקישור בוטל או שאין אינטרנט. אפשר לכתוב כאן את השם:</p>` : ''}
      ${more.length ? `<p class="hint">קבוצות שאני מכירה מהמכשיר הזה:</p><div class="wa-pick" data-more>${more.map(g => pickRow(g, false)).join('')}</div>` : ''}
      <form class="formrow wadd-f"><input type="text" dir="auto" aria-label="שם קבוצה או קישור" placeholder="עוד קבוצה: שם (בערך) או קישור" autocomplete="off"><button class="btn" type="submit">חיפוש</button></form>
      <div class="btns"><button class="btn primary" type="button" data-wadd>הוספה</button>${onCancel ? '<button class="btn ghost" type="button" data-wcancel>ביטול</button>' : ''}</div>
      <div class="wadd-m" aria-live="polite">${note}</div></div>`;
    note = '';
    const go = root.querySelector('[data-wadd]'), picks = () => [...root.querySelectorAll('.wa-pick input:checked')].map(i => i.value);
    const sync = () => { const n = picks().length; go.disabled = !n; go.textContent = n > 1 ? `הוספת ${count(n)}` : 'הוספה'; };
    root.querySelectorAll('.wa-read input[type=text]').forEach(t => t.oninput = () => {   // a corrected name
      const box = t.previousElementSibling, r = rows[+t.closest('[data-row]').dataset.row], n = WG.cleanName(t.value);
      box.checked = !!n; box.value = r.name = n; r.on = new Set(n ? [n] : []); sync(); });
    root.querySelectorAll('.wa-pick input[type=checkbox]').forEach(i => i.onchange = () => { const b = i.closest('[data-row]'); if (b) { const on = rows[+b.dataset.row].on; if (i.checked) on.add(i.value); else on.delete(i.value); } sync(); });
    sync();
    const f = root.querySelector('.wadd-f');
    if (f) f.onsubmit = async e => {
      e.preventDefault(); const inp = f.querySelector('input'), t = inp.value.trim(); if (!t) return;
      const kept = [...root.querySelectorAll('[data-more] input:checked')].map(i => i.value);   // ticked in the list: stays ticked
      f.querySelector('button').disabled = true; f.querySelector('button').textContent = 'בודקת…';
      dead = 0; if (kept.length) take(await WA.lookUp(ctx, { names: kept }));
      take(await WA.lookUp(ctx, WG.readInput(t))); await draw();
      const again = root.querySelector('.wadd-f input'); if (again) again.focus();
    };
    go.onclick = async () => { const list = picks(); if (!list.length) return; go.disabled = true; const r = await WA.addGroups(ctx, list); if (onDone) onDone(r); };
    const c = root.querySelector('[data-wcancel]'); if (c) c.onclick = onCancel;
  };
  return draw();
}

// ---------- the offers: "is this the group?" / "new school groups" ----------
// fresh: false = only "is this the group?" (in the settings the new groups are in the list right below)
export function mountOffer(root, ctx, onChange, { fresh = true } = {}) {
  const all = WA.offer(ctx), o = all && { ...all, fresh: fresh ? all.fresh : [] }; if (!o || !o.match.length && !o.fresh.length) { root.innerHTML = ''; return; }
  root.innerHTML = `<div class="shahaf-ask wa-offer" role="region" aria-label="הצעה להוספת קבוצות וואטסאפ">
    ${o.match.map((m, i) => `<div class="wadd-q" data-m="${i}"><span>ביקשת לקרוא את "<b dir="auto">${esc(m.want)}</b>". ראיתי את הקבוצה "<b dir="auto">${esc(m.found)}</b>". <b>זו הקבוצה?</b></span>
      <div class="btns"><button class="btn primary" type="button" data-myes>כן, זו הקבוצה</button><button class="btn ghost" type="button" data-mno>לא</button></div></div>`).join('')}
    ${o.fresh.length ? `<div class="wadd-q"><span>${o.fresh.length === 1 ? 'ראיתי בוואטסאפ קבוצה שנראית קשורה לבית הספר. להוסיף אותה?' : `ראיתי בוואטסאפ ${o.fresh.length} קבוצות שנראות קשורות לבית הספר. אילו להוסיף?`}</span>
      <div class="wa-pick">${o.fresh.map(g => pickRow(g, o.fresh.length === 1)).join('')}</div><small class="hint">אני רואה רק את השם. את ההודעות אקרא רק אחרי שתוסיפו.</small>
      <div class="btns"><button class="btn primary" type="button" data-fyes>הוספה</button><button class="btn ghost" type="button" data-fno>לא, תודה</button><button class="btn link" type="button" data-fdel>מחיקה מההצעות</button></div></div>` : ''}</div>`;
  root.querySelectorAll('[data-m]').forEach(el => { const m = o.match[+el.dataset.m];
    el.querySelector('[data-myes]').onclick = async () => { await WA.replaceGroup(ctx, m.want, m.found); onChange(`✓ מעכשיו אני קוראת את "${m.found}".`); };
    el.querySelector('[data-mno]').onclick = async () => { await WA.refuse(ctx, [[m.want, m.found]]); onChange(''); }; });
  const yes = root.querySelector('[data-fyes]'); if (!yes) return;
  const boxes = [...yes.closest('.wadd-q').querySelectorAll('input')], sync = () => { yes.disabled = !boxes.some(b => b.checked); };
  boxes.forEach(b => b.onchange = sync); sync();
  yes.onclick = async () => { yes.disabled = true; const r = await WA.addGroups(ctx, boxes.filter(b => b.checked).map(b => b.value)); await WA.refuse(ctx, boxes.filter(b => !b.checked).map(b => b.value)); onChange(resultText(r)); };   // what was left unticked is not offered again
  root.querySelector('[data-fdel]').onclick = () => deleteScreen(ctx, o.fresh, onChange, true);
  root.querySelector('[data-fno]').onclick = async () => { await WA.refuse(ctx, o.fresh); onChange(''); };
}

// ---------- the delete screen: which groups to take off the suggestions + "לא להציע לי שוב" ----------
export function deleteScreen(ctx, list, onDone, all = false) {
  let dlg = document.getElementById('wadel');
  if (!dlg) { dlg = document.createElement('dialog'); dlg.id = 'wadel'; dlg.className = 'weekdlg wadel'; dlg.setAttribute('aria-labelledby', 'wadelt'); document.body.append(dlg); dlg.addEventListener('click', e => { if (e.target === dlg) dlg.close(); }); }
  dlg.innerHTML = `<h3 id="wadelt">מחיקת קבוצות מההצעות</h3><p class="hint">הקבוצות נמחקות רק מהרשימה של אלומה. בוואטסאפ לא משתנה כלום.</p>
    <div class="wa-pick">${list.map(g => pickRow(g, all)).join('')}</div>
    <label class="chk"><input type="checkbox" id="wadelno" checked><span>לא להציע לי שוב <small>(בלי הסימון, הקבוצה תוצע שוב בפתיחה הבאה של אלומה)</small></span></label>
    <div class="btns"><button class="btn primary" type="button" id="wadelgo">מחיקה</button><button class="btn ghost" type="button" id="wadelx">ביטול</button></div>`;
  const go = dlg.querySelector('#wadelgo'), picks = () => [...dlg.querySelectorAll('.wa-pick input:checked')].map(i => i.value), sync = () => { const n = picks().length; go.disabled = !n; go.textContent = n > 1 ? `מחיקת ${count(n)}` : 'מחיקה'; };
  dlg.querySelectorAll('.wa-pick input').forEach(i => i.onchange = sync); sync();
  dlg.querySelector('#wadelx').onclick = () => dlg.close();
  go.onclick = async () => { const n = picks(); go.disabled = true; await WA.hide(ctx, n, dlg.querySelector('#wadelno').checked); dlg.close(); onDone(n.length === 1 ? `"${n[0]}" נמחקה מההצעות.` : `${count(n.length)} נמחקו מההצעות.`); };
  dlg.showModal();
}

// ---------- sharing the names: a class, or from the PC to the phone ----------
export async function mountShare(root, ctx) {
  const mine = WA.chosen(ctx), on = new Set(mine);
  if (!mine.length) { root.innerHTML = '<p class="hint">קודם בוחרים ושומרים קבוצות, ואז אפשר לשתף אותן.</p>'; return; }
  const qrcode = (await import('./qrcode.js')).default;
  root.innerHTML = `<p class="hint">סמנו אילו קבוצות לשתף. עוברים רק <b>שמות הקבוצות</b> – בלי הודעות, בלי אנשי קשר ובלי הקישור להצטרפות. מי שמקבל רואה את הרשימה ומאשר בעצמו.</p>
    <div class="wa-pick">${mine.map(g => pickRow(g, true)).join('')}</div><div class="wa-qr"></div>
    <div class="btns">${WA.canShare() ? '<button class="btn primary" type="button" data-send>שליחת הקישור</button>' : ''}<button class="btn" type="button" data-copy>העתקת הקישור</button></div><div class="wadd-m" aria-live="polite"></div>`;
  const msg = (t, c = 'hint') => { root.querySelector('.wadd-m').innerHTML = `<p class="${c}">${t}</p>`; }, link = () => WG.shareLink(mine.filter(g => on.has(g)));
  const text = () => `הקבוצות של הכיתה לאלומה – פותחים את הקישור בטלפון ומאשרים: ${link()}`;
  const draw = () => {
    const box = root.querySelector('.wa-qr'), btns = root.querySelectorAll('[data-send],[data-copy]'); btns.forEach(b => { b.disabled = !on.size; });
    if (!on.size) { box.innerHTML = ''; return; }
    const url = link();
    if (url.length > 900) { box.innerHTML = '<p class="hint">יש יותר מדי קבוצות לברקוד אחד – שלחו את הקישור, או סמנו פחות קבוצות.</p>'; return; }   // a denser code is hard to scan from a screen
    const q = qrcode(0, 'L'); q.addData(url, 'Byte'); q.make();
    box.innerHTML = `${q.createSvgTag({ cellSize: 4, margin: 16, scalable: true })}<p class="hint">סורקים במצלמה של הטלפון ← "פתיחה באלומה".</p>`;
    const svg = box.querySelector('svg'); svg.setAttribute('role', 'img'); svg.setAttribute('aria-label', 'ברקוד עם שמות הקבוצות');
  };
  root.querySelectorAll('.wa-pick input').forEach(i => i.onchange = () => { if (i.checked) on.add(i.value); else on.delete(i.value); draw(); });
  const send = root.querySelector('[data-send]'); if (send) send.onclick = async () => { try { await WA.shareText(text()); } catch (e) { msg(esc(e.message || 'השיתוף לא נפתח.'), 'err'); } };
  root.querySelector('[data-copy]').onclick = async () => { try { await navigator.clipboard.writeText(text()); msg('הועתק ✓ אפשר להדביק בקבוצה של הכיתה.', 'sent'); } catch { msg(`העתיקו מכאן:<br><textarea readonly rows="3" dir="ltr">${esc(link())}</textarea>`); } };
  draw();
}
