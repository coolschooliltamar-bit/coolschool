// The trainer's screen: the night (start / stop / progress), the morning (approve lessons, decide special cases, send to
// Aluma) and the settings (Gemini key, pairing with Aluma's server, hours). Everything goes through window.trainer (preload).
const T = window.trainer;
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const NAMES = { grades: 'ציונים', average: 'ממוצע', assignments: 'מטלות', attendance: 'נוכחות', announcements: 'הודעות', schedule: 'מערכת שעות', teachers: 'מורים', ai: 'לא שאלה על נתונים (רגש / עצה / הסבר)' };
const TOPICS = ['grades', 'average', 'assignments', 'attendance', 'announcements', 'schedule', 'teachers'];
const KIND = {
  safety: ['בטיחות', 'bad', 'נשמע כמו מצוקה או סכנה. לא מלמדים את זה – אלומה עונה על זה בתשובת בטיחות קבועה.'],
  wrong: ['נושא לא נכון', 'bad', 'אלומה ענתה מהר – אבל על נושא אחר. זה תיקון בקוד, לא לימוד מילה.'],
  breaks: ['מקלקל משהו', 'warn', 'הלימוד היה גורם לשאלות שכבר עבדו להיענות לא נכון.'],
  ambiguous: ['מילה עם כמה משמעויות', 'warn', 'מילה כמו "סגור" / "אש" / "מת" – כדאי שאדם יחליט.'],
  unsure: ['Gemini לא בטוח', 'warn', 'Gemini לא בטוח על איזה נושא השאלה.'],
};
const REASON = { max: 'הגיע למספר השאלות שנקבע', time: 'הגיעה שעת הסיום', stopped: 'נעצר', 'bad-key': 'מפתח Gemini לא תקין', gemini: 'Gemini לא ענה 10 פעמים ברצף', 'no-new': 'לא נמצאו שאלות חדשות',
  budget: 'נוצלו כל הבקשות ל-Gemini שנקבעו ללילה', quota: 'Google הגביל את Gemini שעה ברצף', 'quota-day': 'נגמרה המכסה היומית של Gemini (Google) – היא מתאפסת בערך ב-10:00 בבוקר, אפשר להריץ שוב אחרי זה' };
// why questions were not learned (19.12: a night showed only "0 נלמדו" – now each reason is counted)
const WHY = { ai: 'Gemini: שאלת עצה/רגש (לא לומדים)', 'other-topic': 'Gemini חשב שזה נושא אחר', unsure: 'Gemini לא בטוח', nothing: 'אין מילה חדשה ללמוד', 'no-help': 'עדיין לא מובנת אחרי הלימוד', breaks: 'היה שובר שאלות אחרות', ambiguous: 'מילה דו-משמעית' };
const whyLine = c => { const w = c && c.why; if (!w || !Object.keys(w).length) return ''; return `<p class="hint">למה לא נלמד: ${Object.entries(w).sort((a, b) => b[1] - a[1]).map(([k, n]) => `${esc(WHY[k] || k)} ${n}`).join(' · ')}</p>`; };
const limitText = (max, endAt) => `עד ${endAt ? new Date(endAt).toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit' }) : hh(S.settings.endHour)}${max ? ` או ${max} שאלות` : ' · בלי הגבלה של שאלות'}`;
let untilSel = null;   // the hour picked next to "להתחיל עכשיו" (kept while the screen redraws)
const untilPicker = () => `<label class="hint">עד <select id="until">${[...Array(24).keys()].map(h => `<option value="${h}" ${h === (untilSel ?? S.settings.endHour) ? 'selected' : ''}>${hh(h)}</option>`).join('')}</select></label>`;
const dt = iso => { const d = new Date(iso); return isNaN(d) ? '' : d.toLocaleString('he-IL', { weekday: 'short', day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' }); };
const hh = h => String(h).padStart(2, '0') + ':00';
let S = null, tab = 'night', morningSig = '', flash = {};

document.querySelectorAll('nav [data-tab]').forEach(b => b.onclick = () => { tab = b.dataset.tab; morningSig = ''; draw(true); });
function draw(all) {
  document.querySelectorAll('nav [data-tab]').forEach(b => b.setAttribute('aria-selected', String(b.dataset.tab === tab)));
  for (const t of ['night', 'morning', 'settings']) $(t).hidden = t !== tab;
  if (!S) return;
  $('ver').textContent = 'גרסה ' + S.version;
  $('mode').textContent = S.hasGemini ? 'עם Gemini' : 'בלי Gemini (תבניות)';
  const n = S.view.lessons.filter(l => l.status === 'new').length + S.view.specials.filter(s => s.status === 'open').length;
  $('nbadge').hidden = !n; $('nbadge').textContent = n;
  if (tab === 'night') drawNight();
  if (tab === 'morning') { const sig = JSON.stringify([S.view.lessons.map(l => l.id + l.status), S.view.specials.map(s => s.id + s.status), S.view.uploadedCount, flash.m, S.phone && S.phone.at, S.paired, (S.view.missing || []).length]); if (all || sig !== morningSig) { morningSig = sig; drawMorning(); } }
  if (tab === 'settings' && all) drawSettings();
}

// ---------- the night ----------
function drawNight() {
  const c = S.view.current, l = S.last && S.last.cur, live = S.running ? (l || c) : null;
  const stat = (v, t) => `<div class="stat"><b>${esc(v)}</b><span>${esc(t)}</span></div>`;
  let h = '';
  const RI = S.runInfo || {};
  if (S.running && live) h += `<div class="msg ok">🌙 האימון רץ${RI.from === 'phone' ? ' (הופעל מהטלפון)' : ''}. אפשר להשאיר את המחשב – הוא לא ירדם עד הסוף (המסך יכול לכבות).</div>
    ${whyLine(live)}
    <div class="stats">${stat(RI.max ? `${live.asked} / ${RI.max}` : live.asked, 'שאלות')}${stat(live.asked ? Math.round(100 * live.ok / live.asked) + '%' : '–', 'הבינה מיד')}${stat(live.learned, 'נלמדו')}${stat(live.specials, 'מקרים מיוחדים')}${S.hasGemini && RI.budget ? stat(`${live.requests || 0} / ${RI.budget}`, 'בקשות Gemini') : ''}</div>
    ${S.last && S.last.type === 'wait' ? `<div class="msg warn">${S.last.quota ? `Google הגביל את Gemini (יותר מדי בקשות בדקה) – מחכה ${Math.round((S.last.waitMs || 60000) / 1000)} שניות וממשיך לבד (${S.last.fails}/12).${S.last.quotaId ? ` <small dir="ltr">${esc(S.last.quotaId)}</small>` : ''}` : `Gemini לא ענה (${esc(S.last.why)}) – מחכה ומנסה שוב (${S.last.fails}/10).`}</div>` : ''}
    <div class="row"><button class="b" id="stop">⏹ לעצור</button><span class="hint">${esc(limitText(RI.max, RI.endAt))}${S.hasGemini && RI.budget ? ' · השאלות מתפזרות לאורך הזמן' : ''}</span></div>`;
  else if (S.running) h += `<div class="msg ok">🌙 מתחילה…</div><div class="row"><button class="b" id="stop">⏹ לעצור</button></div>`;
  else if (S.waitUntil) h += `<div class="msg ok">⏰ האימון יתחיל ב-${esc(dt(new Date(S.waitUntil).toISOString()))}. המחשב לא ירדם עד אז.</div>
    <div class="row"><button class="b pri" id="now">להתחיל עכשיו</button>${untilPicker()}<button class="b" id="stop">${S.settings.auto ? 'לדלג על הלילה הזה' : 'לבטל'}</button></div>`;
  else {
    if (c) h += `<div class="msg warn">אימון קודם נעצר באמצע (${c.asked} שאלות). "להתחיל" ימשיך אותו.</div>`;
    h += `<p>המאמן שואל את אלומה שאלות מומצאות בחשבונות דמו, מוצא מה היא לא מבינה ומלמד אותה. מה שנלמד מחכה לאישור שלך בבוקר – שום דבר לא מגיע למשתמשים לפני זה.</p>
      <div class="row"><button class="b pri" id="tonight">🌙 להתחיל הלילה ב-${hh(S.settings.startHour)}</button><button class="b" id="now">▶ להתחיל עכשיו</button>${untilPicker()}</div>
      <p class="hint">"הלילה": ${esc(limitText(S.settings.max))}. "עכשיו": עד השעה שנבחרה, בלי הגבלה של שאלות. מחשב נייד: לחבר לחשמל ולהשאיר את המכסה פתוח. החלון צריך להישאר פתוח (אפשר למזער).</p>
      ${S.hasGemini ? '' : '<div class="msg warn">אין מפתח Gemini – המאמן ישתמש רק בתבניות מובנות (פחות ניסוחים חדשים). אפשר להוסיף מפתח בהגדרות.</div>'}`;
  }
  if (S.paired) h += `<p class="hint">📱 ${S.remote && S.remote.ok ? `מחובר לטלפון: אפשר להפעיל ולעצור מאלומה (דף ניהול ← "המאמן במחשב").${S.settings.awake ? ' המחשב נשאר ער כל עוד המאמן פתוח.' : ' <b>שימו לב: "להשאיר את המחשב ער" כבוי – אם המחשב ירדם, הטלפון לא יוכל להפעיל אותו.</b>'}` : S.remote && S.remote.at ? `אין חיבור לשרת כרגע (${esc(S.remote.why || '')}) – מנסה שוב כל דקה.` : 'מתחבר לשרת…'}</p>`;
  if (S.settings.auto) h += `<div class="msg ok">🔁 כל לילה אוטומטית: ${hh(S.settings.startHour)}–${hh(S.settings.endHour)}. המאמן נפתח לבד עם Windows, והמחשב לא ירדם כל עוד הוא פתוח. ${S.paired ? 'בסוף כל לילה התוצאות נשלחות לטלפון לאישור (אלומה → דף ניהול).' : '<b>כדי לאשר מהטלפון צריך לחבר את המאמן לשרת (הגדרות).</b>'} לכבות: הגדרות → "כל לילה".</div>`;
  const last = S.view.nights[S.view.nights.length - 1];
  if (last && !S.running) h += `<h2>הלילה האחרון</h2><div class="card"><div>${esc(dt(last.start))} – ${esc(dt(last.end))} · ${esc(REASON[last.reason] || last.reason || '')}</div>
    ${whyLine(last)}
    <div class="stats">${stat(last.asked, 'שאלות')}${stat(last.endRate + '%', `הבנה אחרי הלימוד (לפני: ${last.startRate}%)`)}${stat(last.learned, 'נלמדו')}${stat(last.specials, 'מקרים מיוחדים')}</div>
    <button class="b pri" id="gomorning">לאישור בבוקר ←</button></div>`;
  for (const x of (S.notes || []).slice(-3)) h += `<div class="msg warn">${esc(x.text)}</div>`;
  $('night').innerHTML = h;
  const on = (id, fn) => { const b = $(id); if (b) b.onclick = fn; };
  if ($('until')) $('until').onchange = () => { untilSel = +$('until').value; };
  on('tonight', () => T.start('tonight')); on('now', () => T.start('now', $('until') ? +$('until').value : undefined)); on('stop', () => T.stop());
  on('gomorning', () => { tab = 'morning'; draw(true); });
}

// ---------- the morning ----------
function drawMorning() {
  const L = S.view.lessons.filter(l => l.status === 'new'), A = S.view.lessons.filter(l => l.status === 'approved'), SP = S.view.specials.filter(s => s.status === 'open');
  const words = keys => keys.filter(k => !k.startsWith('~')).join(', ') || keys.map(k => k.slice(1)).join(', ');
  let h = flash.m ? `<div class="msg ${flash.k || 'ok'}">${esc(flash.m)}</div>` : '';
  // the phone: the same results wait in Aluma (דף ניהול → לימודים מהמאמן); what is decided there comes back here
  const P = S.phone || {};
  if (S.paired) h += `<div class="card row"><span>📱 ${P.ok ? `אפשר לאשר גם בטלפון: אלומה → דף ניהול → "לימודים מהמאמן". מה שמאשרים שם עולה לאלומה מיד ומופיע כאן.${P.at ? ` <span class="hint">(נבדק ${esc(dt(new Date(P.at).toISOString()))}${P.why === 'full' ? ' · יש בטלפון יותר מדי ממתינים – כדאי לאשר קודם' : ''})</span>` : ''}` : P.at ? `לא הצלחתי לדבר עם השרת: ${esc(P.why)}` : 'מתחברת לשרת…'}</span>
    <button class="b" id="psync">🔄 לבדוק עכשיו</button></div>`;
  h += `<h2>מה נלמד (${L.length} מחכים)</h2><p class="hint">כל שורה: שאלה שאלומה לא הבינה, והמילים שהמאמן לימד אותה לנושא. ✅ = לשלוח לאלומה, ❌ = לזרוק.</p>`;
  h += L.length ? `<div class="row"><button class="b ok" id="all">✅ לאשר את כולם</button></div>` + L.map(l => `<div class="item"><div><q>${esc(l.q)}</q> → <span class="pill">${esc(NAMES[l.intent])}</span>
      <div class="words">${l.keys.length ? `מילים: ${esc(words(l.keys))}` : ''}${l.common && l.common.length ? `${l.keys.length ? ' · ' : ''}מילים כלליות (בלי נושא): ${esc(l.common.join(', '))}` : ''}${l.phone ? ' · 📱 מחכה גם בטלפון' : ''}</div></div><div class="row"><button class="b ok" data-yes="${l.id}" aria-label="לאשר">✅</button><button class="b no" data-no="${l.id}" aria-label="לזרוק">❌</button></div></div>`).join('')
    : '<div class="empty">אין לימודים שמחכים.</div>';
  h += `<div class="card row"><b>${A.length} מאושרים</b><span class="hint">עוד לא נשלחו לאלומה${S.view.uploadedCount ? ` · כבר אצל אלומה: ${S.view.uploadedCount} מילים` : ''}</span>
      <button class="b pri" id="up" ${A.length ? '' : 'disabled'}>📤 לשלוח לאלומה</button></div>`;
  const MW = S.view.missing || [];
  if (MW.length) h += `<h2>מילים כלליות שאלומה לא מכירה (${MW.length})</h2><p class="hint">מילים שבגללן שאלות לא הובנו, אבל הן לא מילים של נושא מסוים – לכן המאמן לא מלמד אותן. מקומן בקוד של אלומה, אחרי בדיקה של אדם (נכנסות לקובץ "לשמור לקובץ").</p>
    <div class="words">${MW.map(x => `<span class="pill" title="${esc(x.ex)}">${esc(x.w)} ×${x.n}</span>`).join(' ')}</div>`;
  h += `<h2>מקרים מיוחדים (${SP.length})</h2><p class="hint">דברים שהמאמן לא לימד לבד. אפשר ללמד כנושא מסוים, להתעלם, או לשמור לקובץ ולתת למי שמתקן את הקוד.</p>`;
  h += SP.length || MW.length ? `<div class="row"><button class="b" id="exp">💾 לשמור לקובץ</button></div>` + SP.map(s => { const [name, cls, why] = KIND[s.kind] || [s.kind, 'warn', ''];
      const canTeach = s.kind !== 'safety' && s.kind !== 'wrong';
      return `<div class="item"><div><q>${esc(s.q)}</q> <span class="pill ${cls}">${esc(name)}</span>
        <div class="words">${esc(why)}${s.want ? ` · נשאלה כ: ${esc(NAMES[s.want] || s.want)}` : ''}${s.got ? ` · אלומה הבינה: ${esc(NAMES[s.got] || s.got)}` : ''}${s.label && s.label !== 'unsure' ? ` · Gemini חושב: ${esc(NAMES[s.label] || s.label)}` : ''}${s.keys ? ` · מילים: ${esc(words(s.keys))}` : ''}</div>
        ${s.bad ? `<div class="words">היה מקלקל: ${s.bad.map(b => esc(b.q)).join(' · ')}</div>` : ''}</div>
        <div class="row">${canTeach ? `<select data-topic="${s.id}" aria-label="נושא"><option value="">ללמד כ…</option>${TOPICS.map(t => `<option value="${t}" ${t === s.want ? 'selected' : ''}>${NAMES[t]}</option>`).join('')}</select><button class="b ok" data-teach="${s.id}">ללמד</button>` : ''}<button class="b" data-ign="${s.id}">להתעלם</button></div></div>`; }).join('')
    : '<div class="empty">אין מקרים מיוחדים.</div>';
  $('morning').innerHTML = h;
  const say = (m, k) => { flash = { m, k }; morningSig = ''; draw(); setTimeout(() => { if (flash.m === m) { flash = {}; morningSig = ''; draw(); } }, 6000); };
  document.querySelectorAll('[data-yes]').forEach(b => b.onclick = () => T.approve(b.dataset.yes, true));
  document.querySelectorAll('[data-no]').forEach(b => b.onclick = () => T.approve(b.dataset.no, false));
  document.querySelectorAll('[data-ign]').forEach(b => b.onclick = () => T.decide(b.dataset.ign, null));
  document.querySelectorAll('[data-teach]').forEach(b => b.onclick = async () => {
    const it = document.querySelector(`[data-topic="${b.dataset.teach}"]`).value; if (!it) return say('בחרו נושא קודם.', 'warn');
    const r = await T.decide(b.dataset.teach, it);
    say(r.ok ? `נלמד כ${NAMES[it]} ומאושר (מילים: ${[words(r.keys), ...(r.common || [])].filter(Boolean).join(', ')}).` : r.why === 'breaks' ? 'לא נלמד: זה היה מקלקל שאלות שכבר עבדו.' : r.why === 'nothing' ? 'אין כאן מילה חדשה ללמוד.' : 'לא נלמד: גם אחרי הלימוד אלומה לא מבינה את השאלה.', r.ok ? 'ok' : 'warn');
  });
  const on = (id, fn) => { const b = $(id); if (b) b.onclick = fn; };
  on('all', () => T.approveAll());
  on('psync', async () => { const r = await T.syncPhone(); say(r.ok ? (r.decided ? `עודכן מהטלפון: ${r.decided} החלטות.` : 'אין חדש מהטלפון.') : r.why === 'not-paired' ? 'המאמן לא מחובר לשרת.' : `לא הצלחתי: ${r.why}`, r.ok ? 'ok' : 'bad'); });
  on('up', async () => { $('up').disabled = true; const r = await T.upload(); say(r.ok ? `נשלח לאלומה ✓ (${r.sent} מילים). המשתמשים יקבלו את זה תוך כמה דקות.` : r.why, r.ok ? 'ok' : 'bad'); });
  on('exp', async () => { const r = await T.exportSpecials(); if (r.ok) say(`נשמר קובץ עם ${r.n} מקרים.`); });
}

// ---------- the settings ----------
function drawSettings() {
  const s = S.settings;
  $('settings').innerHTML = `<h2>Gemini</h2>
    <p class="hint">Gemini ממציא שאלות חדשות בסגנון של תלמידים ובודק נושאים. מפתח בחינם: Google AI Studio → Get API key. נשמר מוצפן במחשב הזה בלבד. בלי מפתח המאמן עובד עם תבניות מובנות.</p>
    <div class="row"><input id="gk" type="password" placeholder="${S.hasGemini ? 'יש מפתח שמור ✓ – להחלפה מדביקים חדש' : 'מדביקים כאן את המפתח'}" style="min-width:340px" autocomplete="off">
      <button class="b pri" id="gks">שמירה ובדיקה</button>${S.hasGemini ? '<button class="b" id="gkd">למחוק</button>' : ''}</div><div id="gkm"></div>
    <h2>חיבור לשרת של אלומה</h2>
    <p class="hint">פעם אחת: סיסמת הניהול של אלומה מוכיחה לשרת שזה את/ה, והשרת נותן למאמן מפתח משלו (נשמר מוצפן). הסיסמה עצמה לא נשמרת. חיבור חדש מבטל את המפתח הקודם.</p>
    <div class="row">${S.paired ? '<span class="pill ok">מחובר ✓</span>' : '<span class="pill warn">לא מחובר</span>'}
      <input id="pw" type="password" placeholder="סיסמת הניהול של אלומה" autocomplete="off"><button class="b pri" id="pws">${S.paired ? 'לחבר מחדש' : 'לחבר'}</button></div><div id="pwm"></div>
    <h2>הלילה</h2>
    <div class="row"><label>מתחיל ב-<select id="sh">${[...Array(24).keys()].map(h => `<option value="${h}" ${h === s.startHour ? 'selected' : ''}>${hh(h)}</option>`).join('')}</select></label>
      <label>נגמר ב-<select id="eh">${[...Array(24).keys()].map(h => `<option value="${h}" ${h === s.endHour ? 'selected' : ''}>${hh(h)}</option>`).join('')}</select></label>
      <label>עד כמה שאלות <input id="mx" type="number" min="20" max="100000" step="10" value="${s.max || 2000}" style="width:100px" ${s.max ? '' : 'disabled'}></label>
      <label><input type="checkbox" id="nomax" ${s.max ? '' : 'checked'}> בלי הגבלה – רק עד שעת הסיום</label></div>
    <div class="row"><label>בקשות ל-Gemini בלילה <input id="bud" type="number" min="50" max="50000" step="50" value="${s.budget}" style="width:100px"></label>
      <span class="hint">כל 20 שאלות = 2 בקשות. המאמן מפזר אותן לאורך הלילה, כדי לא להיתקע במגבלה היומית של Google (בחשבון חינמי בערך 1,000 ביום). 900 ≈ 9,000 שאלות.</span></div>
    <label class="row"><input type="checkbox" id="awake" ${s.awake ? 'checked' : ''}> <b>להשאיר את המחשב ער</b> כל עוד המאמן פתוח – כדי שאפשר יהיה להפעיל אותו מהטלפון (אלומה ← דף ניהול ← "המאמן במחשב"). המסך יכול לכבות.</label>
    <label class="row"><input type="checkbox" id="auto" ${s.auto ? 'checked' : ''}> <b>כל לילה אוטומטית</b> – המאמן נפתח לבד כשנכנסים ל-Windows ומתחיל בשעה שנבחרה, בלי ללחוץ כלום.</label>
    <p class="hint">המחשב צריך להישאר דלוק (לא כבוי) ומחובר לחשמל. כל עוד המאמן פתוח המחשב לא נרדם – גם ביום. אם Windows עשה הפעלה מחדש, המאמן חוזר רק אחרי שנכנסים למשתמש.</p>

    <button class="b pri" id="ss">שמירה</button> <span id="ssm"></span>
    <h2>כללים קבועים</h2>
    <ul class="hint"><li>רק חשבונות דמו ושאלות מומצאות – אף פעם לא תלמידים אמיתיים, משוב או וואטסאפ.</li><li>לימוד נשמר רק אם הוא עוזר ולא מקלקל שום שאלה שכבר עבדה.</li>
      <li>שום דבר לא מגיע לאלומה בלי אישור שלך בבוקר.</li><li>בטיחות, נושא לא נכון ומילים עם כמה משמעויות – תמיד לאישור אדם.</li></ul>`;
  const msg = (id, t, k) => { $(id).innerHTML = t ? `<div class="msg ${k}">${esc(t)}</div>` : ''; };
  $('gks').onclick = async () => { const v = $('gk').value.trim(); if (!v) return; msg('gkm', 'בודקת…', 'warn'); const r = await T.saveGemini(v); $('gk').value = ''; msg('gkm', r.ok ? `נשמר ✓ (מודל: ${String(r.model || '').replace('models/', '')})` : `לא נשמר: ${r.why}`, r.ok ? 'ok' : 'bad'); };
  $('nomax').onchange = () => { $('mx').disabled = $('nomax').checked; };
  if ($('gkd')) $('gkd').onclick = async () => { await T.saveGemini(''); draw(true); };
  $('pws').onclick = async () => { const v = $('pw').value; if (!v) return; msg('pwm', 'מתחברת…', 'warn'); const r = await T.pair(v); $('pw').value = ''; msg('pwm', r.ok ? 'מחובר ✓ – המאמן יכול לשלוח לימודים לאלומה.' : `לא התחבר: ${r.why}`, r.ok ? 'ok' : 'bad'); };
  $('ss').onclick = async () => { await T.saveSettings({ startHour: +$('sh').value, endHour: +$('eh').value, max: $('nomax').checked ? 0 : +$('mx').value, auto: $('auto').checked, budget: +$('bud').value, awake: $('awake').checked }); $('ssm').textContent = 'נשמר ✓'; setTimeout(() => { if ($('ssm')) $('ssm').textContent = ''; }, 3000); };
}

T.onStatus(s => { S = s; draw(false); });
T.status().then(s => { S = s; draw(true); });
