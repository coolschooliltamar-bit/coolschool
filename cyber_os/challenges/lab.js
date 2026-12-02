/* Cyber_OS – מעבדת אתגרים: קוד משותף
 * - שמירת XP והתקדמות ב-localStorage (בלי שרת)
 * - בדיקת תשובות לפי hash, כדי שלא יהיה אפשר פשוט לקרוא את התשובה בקוד
 * - פס עליון, טוסטים וטופס "דגל" לכל שאלה
 */
(function () {
  'use strict';

  var STORE_KEY = 'cyberos-lab';

  /* כל האתגרים במעבדה. xp = סך הנקודות שאפשר להרוויח באתגר. */
  var CHALLENGES = [
    { id: 'inspect', flags: 5,  file: 'inspect.html',  icon: '🕵️', title: 'בלש ה-Inspect',        skill: 'DevTools · HTML · CSS',     level: 1, xp: 125, desc: 'מילים סודיות מסתתרות בדף: שחור על שחור, בתוך הערות HTML, במאפיינים ובקוד ה-CSS. פתחו את כלי המפתחים ומצאו את כולן.' },
    { id: 'morse', flags: 3,    file: 'morse.html',    icon: '📡', title: 'סונאר מורס',           skill: 'אותות · קידוד',             level: 1, xp: 120, desc: 'הסונאר קולט צפצופים קצרים וארוכים. תרגמו את הצלילים לקוד מורס ואת קוד המורס למילים.' },
    { id: 'ascii', flags: 4,    file: 'ascii.html',    icon: '🔢', title: 'צופן ASCII',           skill: 'קריפטוגרפיה',               level: 1, xp: 140, desc: 'הודעות שהוצפנו בהזזת ASCII (‎+3, ‎−5 ועוד). פענחו אותן ולמדו למה צופן כזה נשבר בשניות.' },
    { id: 'phishing', flags: 4, file: 'phishing.html', icon: '🎣', title: 'צייד הפישינג',         skill: 'הנדסה חברתית',              level: 1, xp: 150, desc: 'תיבת דואר מלאה במיילים. חלקם אמיתיים וחלקם ניסיונות פישינג. סמנו רק את המזויפים.' },
    { id: 'encoding', flags: 4, file: 'encoding.html', icon: '🧬', title: 'מפענח הקידודים',       skill: 'Binary · Hex · Base64',     level: 2, xp: 140, desc: 'בינארי, הקסדצימלי, Base64 ושרשרת של כמה קידודים יחד. קידוד הוא לא הצפנה, וכאן תבינו למה.' },
    { id: 'storage', flags: 4,  file: 'storage.html',  icon: '🍪', title: 'בלש העוגיות',          skill: 'Cookies · localStorage',    level: 2, xp: 150, desc: 'האתר שמר סודות בעוגיות ובאחסון של הדפדפן. מצאו אותם, ואז הפכו את עצמכם למנהלים.' },
    { id: 'password', flags: 4, file: 'password.html', icon: '🔐', title: 'מעבדת הסיסמאות',       skill: 'אבטחת חשבונות',             level: 1, xp: 110, desc: 'כמה זמן ייקח לפרוץ את הסיסמה שלכם? בחנו סיסמאות, זהו את החזקה ביותר ובנו סיסמה שאי אפשר לנחש.' },
    { id: 'url', flags: 2,      file: 'url.html',      icon: '🔗', title: 'מזהה הקישורים המזויפים', skill: 'URL · דומיינים',          level: 2, xp: 120, desc: 'g00gle, paypa1 ותתי-דומיינים מטעים. החליטו אילו קישורים בטוחים ואילו מזויפים.' },
    { id: 'console', flags: 2,  file: 'console.html',  icon: '💻', title: 'פריצת הקונסולה',       skill: 'JavaScript · Console',      level: 2, xp: 130, desc: 'כספת דיגיטלית נעולה. הקוד שלה מוסתר בדף, והדרך היחידה לפתוח אותה עוברת דרך הקונסולה.' },
    { id: 'logs', flags: 3,     file: 'logs.html',     icon: '📜', title: 'חוקר הלוגים',          skill: 'Blue Team · SOC',           level: 3, xp: 150, desc: 'מישהו פרץ לשרת הלילה. חפשו בלוג הגישה את כתובת התוקף, את המשתמש שנפרץ ואת שעת החדירה.' },
    { id: 'sqli', flags: 2,     file: 'sqli.html',     icon: '💉', title: 'הזרקת SQL',            skill: 'אבטחת Web',                 level: 3, xp: 140, desc: 'מסך התחברות בסימולציה שבנוי לא נכון. עקפו אותו עם הזרקת SQL ולמדו איך מתקנים את זה.' },
    { id: 'stego', flags: 3,    file: 'stego.html',    icon: '🖼️', title: 'מסרים נסתרים',         skill: 'סטגנוגרפיה',               level: 3, xp: 135, desc: 'אקרוסטיכון, אותיות גדולות שמסתתרות בטקסט ותמונה שמחביאה מילה בפיקסלים כמעט זהים.' }
  ];

  var RANKS = [
    { xp: 0,    name: 'טירון' },
    { xp: 150,  name: 'צוער סייבר' },
    { xp: 400,  name: 'חוקר' },
    { xp: 700,  name: 'כובע לבן' },
    { xp: 1000, name: 'מגן רשת' },
    { xp: 1350, name: 'מומחה סייבר' },
    { xp: 1600, name: 'אגדת סייבר' }
  ];

  function load() {
    try {
      var s = JSON.parse(localStorage.getItem(STORE_KEY));
      if (s && typeof s === 'object') { s.xp = s.xp || 0; s.flags = s.flags || {}; s.hints = s.hints || {}; return s; }
    } catch (e) { /* storage unavailable */ }
    return { xp: 0, flags: {}, hints: {} };
  }
  function save(s) {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(s)); } catch (e) { /* storage unavailable */ }
    window.dispatchEvent(new CustomEvent('cyberlab:xp', { detail: { xp: s.xp } }));
  }

  /* hash פשוט (cyrb53) – מספיק כדי שהתשובות לא יופיעו בקוד כטקסט גלוי */
  function cyrb53(str) {
    var h1 = 0xdeadbeef ^ 0x51, h2 = 0x41c6ce57 ^ 0x51;
    for (var i = 0, ch; i < str.length; i++) {
      ch = str.charCodeAt(i);
      h1 = Math.imul(h1 ^ ch, 2654435761);
      h2 = Math.imul(h2 ^ ch, 1597334677);
    }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
  }
  function normalize(s) {
    return String(s || '').toLowerCase().replace(/[\s‎‏"'`]/g, '');
  }
  function hash(s) { return cyrb53(normalize(s)); }

  function rankFor(xp) {
    var cur = RANKS[0], next = null;
    for (var i = 0; i < RANKS.length; i++) {
      if (xp >= RANKS[i].xp) { cur = RANKS[i]; next = RANKS[i + 1] || null; }
    }
    return { name: cur.name, level: RANKS.indexOf(cur) + 1, from: cur.xp, to: next ? next.xp : cur.xp, next: next };
  }

  function el(tag, attrs, html) {
    var e = document.createElement(tag);
    if (attrs) for (var k in attrs) { if (k === 'class') e.className = attrs[k]; else e.setAttribute(k, attrs[k]); }
    if (html != null) e.innerHTML = html;
    return e;
  }

  var toastTimer;
  function toast(msg, isErr) {
    var t = document.getElementById('lab-toast');
    if (!t) { t = el('div', { id: 'lab-toast', role: 'status', 'aria-live': 'polite' }); document.body.appendChild(t); }
    t.textContent = msg;
    t.classList.toggle('err', !!isErr);
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.remove('show'); }, 2600);
  }

  function renderXp() {
    var s = load(), r = rankFor(s.xp);
    var pct = r.next ? Math.round((s.xp - r.from) / (r.to - r.from) * 100) : 100;
    document.querySelectorAll('[data-lab-xp]').forEach(function (n) {
      n.innerHTML = '<span class="rank">' + r.name + '</span><span>' + s.xp + ' XP</span>' +
        '<span class="xp-bar" title="' + (r.next ? 'עוד ' + (r.to - s.xp) + ' XP לדרגה ' + r.next.name : 'דרגה מקסימלית') + '"><i style="width:' + pct + '%"></i></span>';
    });
  }

  /* פס עליון. בדף אתגר מציג גם את שם האתגר. */
  function header(challengeId) {
    var c = byId(challengeId);
    var bar = el('header', { class: 'lab-top' });
    var hubHref = c ? 'index.html' : (window.CYBERLAB_HOME || null);
    bar.innerHTML =
      '<a class="brand" href="' + (c ? 'index.html' : (hubHref || 'index.html')) + '">CYBER_OS://LAB</a>' +
      (!c && hubHref ? '<a class="btn ghost" href="' + hubHref + '">← חזרה ל-Cyber_OS</a>' : '') +
      (c ? '<span class="crumb">/ ' + c.icon + ' ' + c.title + '</span>' : '') +
      '<span class="spacer"></span>' +
      '<span class="xp-chip" data-lab-xp></span>' +
      (c ? '<a class="btn ghost" href="index.html">כל האתגרים</a>' : '');
    document.body.insertBefore(bar, document.body.firstChild);
    renderXp();
  }

  function byId(id) { for (var i = 0; i < CHALLENGES.length; i++) if (CHALLENGES[i].id === id) return CHALLENGES[i]; return null; }

  function isSolved(flagId) { return !!load().flags[flagId]; }

  /* מעניק XP פעם אחת לכל דגל. מחזיר את כמות ה-XP שהתקבלה. */
  function award(flagId, xp) {
    var s = load();
    if (s.flags[flagId]) return 0;
    var gain = s.hints[flagId] ? Math.ceil(xp / 2) : xp;
    s.flags[flagId] = { at: Date.now(), xp: gain };
    s.xp += gain;
    save(s);
    renderXp();
    toast('+' + gain + ' XP  ✔ ' + 'דגל נלכד!');
    checkComplete();
    return gain;
  }

  /* טופס דגל: opts = { id, hash, xp, label, placeholder, hint, onSolve } */
  function flag(container, opts) {
    var box = el('div', { class: 'flag' });
    var inputId = 'f-' + opts.id.replace(/[^a-z0-9]/gi, '-');
    box.innerHTML =
      '<label for="' + inputId + '">' + (opts.label || 'הקלידו את התשובה:') + '</label>' +
      '<input type="text" dir="auto" id="' + inputId + '" autocomplete="off" spellcheck="false" placeholder="' + (opts.placeholder || 'FLAG') + '">' +
      '<button class="btn" type="button">שליחה</button>' +
      (opts.hint ? '<button class="btn ghost" type="button" data-hint>💡 רמז</button>' : '') +
      '<span class="xp">+' + opts.xp + ' XP</span>' +
      '<div class="msg" aria-live="polite"></div>';
    var input = box.querySelector('input'), msg = box.querySelector('.msg');
    function markSolved() {
      box.classList.add('solved');
      input.disabled = true;
      box.querySelector('.btn').disabled = true;
      var h = box.querySelector('[data-hint]'); if (h) h.disabled = true;
      var got = load().flags[opts.id];
      msg.innerHTML = '<span class="ok">✔ נפתר' + (got ? ' (+' + got.xp + ' XP)' : '') + '</span>';
    }
    function submit() {
      if (!input.value.trim()) return;
      var stripped = input.value.replace(/^\s*flag\s*#?\s*\d*\s*[=:]\s*/i, '');
      if (hash(input.value) === opts.hash || hash(stripped) === opts.hash) {
        award(opts.id, opts.xp);
        markSolved();
        if (opts.onSolve) opts.onSolve();
      } else {
        msg.innerHTML = '<span class="no">✘ לא נכון. נסו שוב.</span>';
        toast('גישה נדחתה', true);
      }
    }
    box.querySelector('.btn').addEventListener('click', submit);
    input.addEventListener('keydown', function (e) { if (e.key === 'Enter') submit(); });
    var hb = box.querySelector('[data-hint]');
    if (hb) hb.addEventListener('click', function () {
      var s = load();
      if (!s.hints[opts.id]) {
        s.hints[opts.id] = true; save(s);
      }
      hb.remove();
      var hint = el('div', { class: 'hint-box' }, '💡 ' + opts.hint + ' <span class="muted small">(רמז: הדגל שווה עכשיו חצי XP)</span>');
      box.insertBefore(hint, msg);
    });
    if (load().hints[opts.id] && opts.hint && !isSolved(opts.id)) { hb && hb.click(); }
    if (isSolved(opts.id)) { input.value = '••••••'; markSolved(); }
    (typeof container === 'string' ? document.querySelector(container) : container).appendChild(box);
    return box;
  }

  /* כמה דגלים יש בדף הנוכחי – כדי להציג "האתגר הושלם" */
  var pageFlags = [];
  function setPageFlags(ids) { pageFlags = ids; checkComplete(); }
  function checkComplete() {
    var b = document.querySelector('.done-banner');
    if (!b || !pageFlags.length) return;
    var s = load();
    var all = pageFlags.every(function (id) { return s.flags[id]; });
    b.classList.toggle('show', all);
  }

  function isDone(challengeId) {
    var c = byId(challengeId);
    return !!c && progressOf(challengeId).flags >= c.flags;
  }

  function progressOf(challengeId) {
    var s = load(), got = 0, n = 0;
    for (var k in s.flags) if (k.indexOf(challengeId + ':') === 0) { got += s.flags[k].xp; n++; }
    return { xp: got, flags: n };
  }

  function reset() { try { localStorage.removeItem(STORE_KEY); } catch (e) { /* ignore */ } renderXp(); }

  window.addEventListener('storage', function (e) { if (e.key === STORE_KEY) renderXp(); });

  window.CyberLab = {
    CHALLENGES: CHALLENGES, RANKS: RANKS,
    load: load, hash: hash, rankFor: rankFor, header: header, flag: flag, award: award,
    isSolved: isSolved, isDone: isDone, toast: toast, progressOf: progressOf, setPageFlags: setPageFlags,
    renderXp: renderXp, reset: reset, el: el
  };
})();
