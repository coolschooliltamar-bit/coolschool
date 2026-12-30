/* Cyber_OS – מעבדת אתגרים: קוד משותף
 * - שמירת XP והתקדמות ב-localStorage (בלי שרת)
 * - בדיקת תשובות לפי hash, כדי שלא יהיה אפשר פשוט לקרוא את התשובה בקוד
 * - פס עליון, טוסטים וטופס "דגל" לכל שאלה
 */
(function () {
  'use strict';

  var STORE_KEY = 'cyberos-lab';
  /* דף הבית של אתר Cyber_OS (האקדמיה יושבת בתיקייה challenges שבתוכו) */
  var SITE_HOME = window.CYBERLAB_HOME || '../index.html';

  /* כל האתגרים במעבדה. xp = סך הנקודות שאפשר להרוויח באתגר. */
  var CHALLENGES = [
    { id: 'inspect', module: 1, flags: 5,  file: 'inspect.html',  icon: '🕵️', title: 'בלש ה-Inspect',        skill: 'DevTools · HTML · CSS',     level: 1, xp: 125, desc: 'מילים סודיות מסתתרות בדף: שחור על שחור, בתוך הערות HTML, במאפיינים ובקוד ה-CSS. פתחו את כלי המפתחים ומצאו את כולן.' },
    { id: 'morse', module: 2, flags: 3,    file: 'morse.html',    icon: '📡', title: 'סונאר מורס',           skill: 'אותות · קידוד',             level: 1, xp: 120, desc: 'הסונאר קולט צפצופים קצרים וארוכים. תרגמו את הצלילים לקוד מורס ואת קוד המורס למילים.' },
    { id: 'ascii', module: 2, flags: 4,    file: 'ascii.html',    icon: '🔢', title: 'צופן ASCII',           skill: 'קריפטוגרפיה',               level: 1, xp: 140, desc: 'הודעות שהוצפנו בהזזת ASCII (‎+3, ‎−5 ועוד). פענחו אותן ולמדו למה צופן כזה נשבר בשניות.' },
    { id: 'phishing', module: 3, flags: 4, file: 'phishing.html', icon: '🎣', title: 'צייד הפישינג',         skill: 'הנדסה חברתית',              level: 1, xp: 150, desc: 'תיבת דואר מלאה במיילים. חלקם אמיתיים וחלקם ניסיונות פישינג. סמנו רק את המזויפים.' },
    { id: 'encoding', module: 1, flags: 4, file: 'encoding.html', icon: '🧬', title: 'מפענח הקידודים',       skill: 'Binary · Hex · Base64',     level: 2, xp: 140, desc: 'בינארי, הקסדצימלי, Base64 ושרשרת של כמה קידודים יחד. קידוד הוא לא הצפנה, וכאן תבינו למה.' },
    { id: 'storage', module: 4, flags: 4,  file: 'storage.html',  icon: '🍪', title: 'בלש העוגיות',          skill: 'Cookies · localStorage',    level: 2, xp: 150, desc: 'האתר שמר סודות בעוגיות ובאחסון של הדפדפן. מצאו אותם, ואז הפכו את עצמכם למנהלים.' },
    { id: 'password', module: 5, flags: 4, file: 'password.html', icon: '🔐', title: 'מעבדת הסיסמאות',       skill: 'אבטחת חשבונות',             level: 1, xp: 110, desc: 'כמה זמן ייקח לפרוץ את הסיסמה שלכם? בחנו סיסמאות, זהו את החזקה ביותר ובנו סיסמה שאי אפשר לנחש.' },
    { id: 'url', module: 3, flags: 2,      file: 'url.html',      icon: '🔗', title: 'מזהה הקישורים המזויפים', skill: 'URL · דומיינים',          level: 2, xp: 120, desc: 'g00gle, paypa1 ותתי-דומיינים מטעים. החליטו אילו קישורים בטוחים ואילו מזויפים.' },
    { id: 'console', module: 1, flags: 2,  file: 'console.html',  icon: '💻', title: 'פריצת הקונסולה',       skill: 'JavaScript · Console',      level: 2, xp: 130, desc: 'כספת דיגיטלית נעולה. הקוד שלה מוסתר בדף, והדרך היחידה לפתוח אותה עוברת דרך הקונסולה.' },
    { id: 'logs', module: 5, flags: 3,     file: 'logs.html',     icon: '📜', title: 'חוקר הלוגים',          skill: 'Blue Team · SOC',           level: 3, xp: 150, desc: 'מישהו פרץ לשרת הלילה. חפשו בלוג הגישה את כתובת התוקף, את המשתמש שנפרץ ואת שעת החדירה.' },
    { id: 'sqli', module: 4, flags: 2,     file: 'sqli.html',     icon: '💉', title: 'הזרקת SQL',            skill: 'אבטחת Web',                 level: 3, xp: 140, desc: 'מסך התחברות בסימולציה שבנוי לא נכון. עקפו אותו עם הזרקת SQL ולמדו איך מתקנים את זה.' },
    { id: 'stego', module: 2, flags: 3,    file: 'stego.html',    icon: '🖼️', title: 'מסרים נסתרים',         skill: 'סטגנוגרפיה',               level: 3, xp: 135, desc: 'אקרוסטיכון, אותיות גדולות שמסתתרות בטקסט ותמונה שמחביאה מילה בפיקסלים כמעט זהים.' },
    { id: 'terminal', module: 1, flags: 4, file: 'terminal.html', icon: '🐧', title: 'טרמינל לינוקס',         skill: 'Linux · Bash',              level: 1, xp: 140, desc: 'התחברתם לשרת לינוקס בלי עכבר ובלי חלונות. נווטו בפקודות, מצאו קבצים נסתרים, שנו הרשאות וחפשו בלוגים.' },
    { id: 'ports', module: 5,    flags: 3, file: 'ports.html',    icon: '🌐', title: 'סורק הפורטים',          skill: 'רשתות · nmap · Firewall',   level: 2, xp: 120, desc: 'סרקו שרת, גלו אילו "דלתות" פתוחות בו, ואז סגרו את המסוכנות בחומת האש.' },
    { id: 'hashing', module: 2,  flags: 3, file: 'hashing.html',  icon: '🧮', title: 'פיצוח גיבובים',         skill: 'Hash · SHA-256',            level: 3, xp: 120, desc: 'מאגר סיסמאות מגובבות דלף. הריצו התקפת מילון, גלו סיסמאות חלשות והבינו למה צריך מלח.' },
    { id: 'xss', module: 4,      flags: 3, file: 'xss.html',      icon: '🧨', title: 'מתקפת XSS',             skill: 'אבטחת Web · JavaScript',    level: 3, xp: 130, desc: 'לוח תגובות שמציג כל קלט כקוד. הזריקו HTML וסקריפט (בסימולציה), ואז תקנו את החולשה.' },
    { id: 'files', module: 3,    flags: 2, file: 'files.html',    icon: '📎', title: 'קבצים מתחזים',          skill: 'Malware · סיומות',          level: 2, xp: 120, desc: 'invoice.pdf.exe? תיקיית הורדות מלאה בקבצים. מחקו את התוכנות הזדוניות שמתחפשות למסמכים.' },
    { id: 'vishing', module: 3,  flags: 2, file: 'vishing.html',  icon: '📞', title: 'השיחה החשודה',          skill: 'הנדסה חברתית',              level: 1, xp: 120, desc: 'חבר מבקש קוד בוואטסאפ, "הבנק" מתקשר באמצע הלילה. בחרו מה לענות ואל תיפלו בפח.' }
  ];

  /* מודולי הלימוד – הסדר שבו מומלץ לעבור את האתגרים */
  var MODULES = [
    { n: 1, title: 'יסודות: איך המחשב והדפדפן עובדים', icon: '🧱', desc: 'Inspect, טרמינל, קידודים וקונסולה. הכלים שכל איש סייבר משתמש בהם כל יום.' },
    { n: 2, title: 'קריפטוגרפיה: סודות וצפנים', icon: '🔐', desc: 'ממורס וצופן קיסר ועד גיבובים וסטגנוגרפיה.' },
    { n: 3, title: 'הנדסה חברתית: לפרוץ לאנשים', icon: '🎭', desc: 'פישינג, קישורים מזויפים, קבצים מתחזים והונאות טלפון.' },
    { n: 4, title: 'אבטחת Web: לשבור ולתקן אתרים', icon: '🕸️', desc: 'עוגיות, הזרקת SQL ו-XSS: החולשות הנפוצות ביותר באינטרנט.' },
    { n: 5, title: 'הגנה ורשתות: Blue Team', icon: '🛡️', desc: 'סיסמאות, סריקת פורטים, חומת אש וחקירת לוגים כמו ב-SOC.' }
  ];

  var RANKS = [
    { xp: 0,    name: 'טירון' },
    { xp: 200,  name: 'צוער סייבר' },
    { xp: 500,  name: 'חוקר' },
    { xp: 900,  name: 'כובע לבן' },
    { xp: 1300, name: 'מגן רשת' },
    { xp: 1800, name: 'מומחה סייבר' },
    { xp: 2300, name: 'צייד באגים' },
    { xp: 3500, name: 'חוקר איומים' },
    { xp: 5000, name: 'מפצח צפנים' },
    { xp: 7500, name: 'אדריכל הגנה' },
    { xp: 10500, name: 'מאסטר CTF' },
    { xp: 14000, name: 'אגדת סייבר' }
  ];

  function load() {
    try {
      var s = JSON.parse(localStorage.getItem(STORE_KEY));
      if (s && typeof s === 'object') { s.xp = s.xp || 0; s.flags = s.flags || {}; s.hints = s.hints || {}; return s; }
    } catch (e) { /* storage unavailable */ }
    return { xp: 0, flags: {}, hints: {} };
  }
  var DAILY_GOAL = 50;
  function today() { var d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  /* רצף ימים ויעד יומי: נספר בכל פעם שמרוויחים XP */
  /* ===== חיבור לאתר Cyber_OS =====
   * כל XP שנצבר באקדמיה נוסף גם ל-XP של הסוכן באתר הראשי (cyber_agent_xp),
   * וההתקדמות מסומנת בעץ המיומנויות (cyber_os_skill_progress).
   */
  var MAIN_XP_KEY = 'cyber_agent_xp', SKILL_KEY = 'cyber_os_skill_progress';
  function addMainXp(gain) {
    try {
      var cur = parseInt(localStorage.getItem(MAIN_XP_KEY), 10) || 0;
      localStorage.setItem(MAIN_XP_KEY, cur + gain);
    } catch (e) { /* storage unavailable */ }
  }
  /* כשהתפריט המשותף של האתר טעון והסוכן מחובר, הוא כבר מציג "+XP", אז לא מציגים פעמיים */
  function sharedUiShowsXp() { return !!window.CyberUI && !!agentName(); }
  function agentName() { try { return localStorage.getItem('cyber_agent_name') || ''; } catch (e) { return ''; } }

  /* איזה שיעור בעץ המיומנויות מייצג כל אתגר וכל מסלול אימון.
   * אתגר: שיעור אחד (5 שלבים = שיעור + משימות). מסלול אימון: 10 שיעורים, כל 5 שלבי אימון = שיעור. */
  var SKILL_MAP = {
    terminal: ['node_1', 1], ports: ['node_1', 2], encoding: ['node_1', 3],
    phishing: ['node_3', 1], url: ['node_3', 2], vishing: ['node_3', 3], files: ['node_3', 4], password: ['node_3', 5], logs: ['node_3', 6], storage: ['node_3', 7],
    inspect: ['node_5', 1], console: ['node_5', 2],
    morse: ['node_6', 1], ascii: ['node_6', 2], hashing: ['node_6', 3], stego: ['node_6', 4],
    sqli: ['node_7', 1], xss: ['node_7', 2]
  };
  var TRACK_MAP = {
    bases: ['node_1', 11], ports: ['node_1', 21],
    url: ['node_3', 11], sender: ['node_3', 21], logs: ['node_3', 31],
    morse: ['node_6', 11], shift: ['node_6', 21], encoding: ['node_6', 31]
  };
  function syncSkillTree(s) {
    try {
      var tree = null, raw = localStorage.getItem(SKILL_KEY);
      try { tree = raw ? JSON.parse(raw) : null; } catch (e) { tree = null; }
      if (!tree || typeof tree !== 'object') tree = {};
      for (var n = 1; n <= 7; n++) {
        var id = 'node_' + n; tree[id] = tree[id] || {};
        for (var i = 1; i <= 130; i++) if (!Array.isArray(tree[id][i])) tree[id][i] = [false, false, false, false, false];
      }
      function mark(node, lesson, steps) {
        var arr = tree[node][lesson];
        for (var k = 0; k < Math.min(5, steps); k++) arr[k] = true;
      }
      CHALLENGES.forEach(function (c) {
        var m = SKILL_MAP[c.id]; if (!m) return;
        var got = 0; for (var f in s.flags) if (f.indexOf(c.id + ':') === 0) got++;
        var steps = (s.flags['lesson:' + c.id] ? 1 : 0) + Math.round(Math.min(got, c.flags) / c.flags * 4);
        mark(m[0], m[1], steps);
      });
      var pr = s.practice || {};
      Object.keys(TRACK_MAP).forEach(function (t) {
        var lv = pr[t] ? pr[t].level - 1 : 0, m = TRACK_MAP[t];
        for (var j = 0; j < 10; j++) mark(m[0], m[1] + j, Math.max(0, Math.min(5, lv - j * 5)));
      });
      localStorage.setItem(SKILL_KEY, JSON.stringify(tree));
    } catch (e) { /* storage unavailable */ }
  }

  function bump(s, gain) {
    addMainXp(gain);
    var t = today();
    s.daily = s.daily && s.daily.date === t ? s.daily : { date: t, xp: 0 };
    s.daily.xp += gain;
    s.streak = s.streak || { last: null, days: 0 };
    if (s.streak.last !== t) {
      var y = new Date(); y.setDate(y.getDate() - 1);
      var ys = y.getFullYear() + '-' + String(y.getMonth() + 1).padStart(2, '0') + '-' + String(y.getDate()).padStart(2, '0');
      s.streak.days = s.streak.last === ys ? s.streak.days + 1 : 1;
      s.streak.last = t;
    }
  }
  function streakOf(s) {
    s = s || load();
    var st = s.streak || { days: 0, last: null }, t = today();
    var y = new Date(); y.setDate(y.getDate() - 1);
    var ys = y.getFullYear() + '-' + String(y.getMonth() + 1).padStart(2, '0') + '-' + String(y.getDate()).padStart(2, '0');
    var alive = st.last === t || st.last === ys;
    return { days: alive ? st.days : 0, todayXp: s.daily && s.daily.date === t ? s.daily.xp : 0, goal: DAILY_GOAL };
  }
  /* XP שלא קשור לדגל (תרגול) */
  function gain(xp, msg) {
    var s = load();
    s.xp += xp; bump(s, xp); save(s); renderXp();
    if (msg !== false && !sharedUiShowsXp()) toast('+' + xp + ' XP' + (msg ? '  ' + msg : ''));
    return xp;
  }
  /* מודול נפתח לפי דרגה */
  var MODULE_RANK = { 1: 0, 2: 200, 3: 500, 4: 900, 5: 1300 };
  function moduleUnlocked(n, xp) { return (xp == null ? load().xp : xp) >= (MODULE_RANK[n] || 0); }

  function save(s) {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(s)); } catch (e) { /* storage unavailable */ }
    syncSkillTree(s);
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
    currentId = c ? c.id : null;
    var bar = el('header', { class: 'lab-top' });
    var hubHref = null;
    bar.innerHTML =
      '<a class="brand" href="' + (c ? 'index.html' : (hubHref || 'index.html')) + '">CYBER_OS://ACADEMY</a>' +
      (!c && hubHref ? '<a class="btn ghost" href="' + hubHref + '">← חזרה ל-Cyber_OS</a>' : '') +
      (c ? '<span class="crumb">/ ' + c.icon + ' ' + c.title + '</span>' : '') +
      '<span class="spacer"></span>' +
      (agentName() ? '<a class="btn ghost" href="' + SITE_HOME + '" title="חזרה לאתר Cyber_OS">🛰️ ' + agentName().replace(/[<>&"]/g, '') + '</a>' : '') +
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
    bump(s, gain);
    save(s);
    renderXp();
    toast(sharedUiShowsXp() ? '✔ דגל נלכד!' : '+' + gain + ' XP  ✔ ' + 'דגל נלכד!');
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


  /* ===== שיעור לפני המשימה =====
   * opts = { slides: [{ title, html }], check: { q, opts: [...], a, why } }
   * עד שהשיעור הושלם, המשימות מוסתרות. השלמת השיעור: +10 XP.
   */
  var LESSON_XP = 10;
  function lesson(challengeId, opts) {
    var c = byId(challengeId), lid = 'lesson:' + challengeId;
    var main = document.querySelector('main');
    if (c && !moduleUnlocked(c.module) && !progressOf(challengeId).flags) {
      var need = MODULE_RANK[c.module], rk = RANKS.filter(function (r) { return r.xp <= need; }).pop();
      document.body.classList.add('lesson-pending');
      var lockBox = el('section', { class: 'lesson-wrap locked-box' },
        '<p class="big">🔒</p><h2>המודול הזה עדיין נעול</h2><p>הוא נפתח בדרגה <b>' + rk.name + '</b> (' + need + ' XP). יש לכם כרגע ' + load().xp + ' XP.</p>' +
        '<p>אספו XP באתגרים של המודולים הקודמים או ב<a href="practice.html">זירת האימונים</a>.</p><a class="btn" href="index.html">חזרה לאקדמיה</a>');
      (main.querySelector('.lead') || main.querySelector('h1')).insertAdjacentElement('afterend', lockBox);
      return;
    }
    var wrap = el('section', { class: 'lesson-wrap', id: 'lesson' });
    var steps = el('nav', { class: 'steps-bar', 'aria-label': 'שלבי האתגר' },
      '<span data-step="1">📖 שיעור</span><i></i><span data-step="2">🎯 משימה</span><i></i><span data-step="3">🏆 סיכום</span>');
    var total = opts.slides.length + 1, idx = 0;
    wrap.innerHTML =
      '<div class="lesson-head"><span class="lesson-kicker">שיעור · ' + (c ? c.skill : '') + '</span>' +
      '<span class="lesson-count" aria-live="polite"></span></div>' +
      '<div class="lesson-track"></div>' +
      '<div class="lesson-nav">' +
      '<button class="btn ghost" type="button" data-prev>→ הקודם</button>' +
      '<span class="dots"></span>' +
      '<button class="btn" type="button" data-next>הבא ←</button></div>' +
      '<p class="lesson-skip small"><a href="#" data-skip>כבר מכירים? דלגו ישר למשימה</a> <span class="muted">(בלי ה-XP של השיעור)</span></p>';
    var track = wrap.querySelector('.lesson-track'), dots = wrap.querySelector('.dots');
    opts.slides.forEach(function (sl, i) {
      track.appendChild(el('article', { class: 'slide' }, '<h2>' + sl.title + '</h2>' + sl.html));
      dots.appendChild(el('i'));
    });
    var chk = opts.check;
    var last = el('article', { class: 'slide check' }, '<h2>✅ בדיקת הבנה</h2><p class="q">' + chk.q + '</p><div class="opts"></div><p class="why small"></p>');
    var optsBox = last.querySelector('.opts'), why = last.querySelector('.why');
    chk.opts.forEach(function (o, i) {
      var b = el('button', { class: 'opt', type: 'button' }); b.textContent = o;
      b.addEventListener('click', function () {
        if (i === chk.a) {
          b.classList.add('right');
          optsBox.querySelectorAll('.opt').forEach(function (x) { x.disabled = true; });
          why.innerHTML = '<span class="ok">✔ נכון!</span> ' + (chk.why || '');
          award(lid, LESSON_XP);
          unlock(true);
        } else { b.classList.add('wrong'); b.disabled = true; why.innerHTML = '<span class="no">✘ לא בדיוק. חזרו לשקופיות ונסו שוב.</span>'; }
      });
      optsBox.appendChild(b);
    });
    track.appendChild(last); dots.appendChild(el('i'));

    function go(i) {
      idx = Math.max(0, Math.min(total - 1, i));
      track.querySelectorAll('.slide').forEach(function (s, j) { s.classList.toggle('on', j === idx); });
      dots.querySelectorAll('i').forEach(function (d, j) { d.classList.toggle('on', j === idx); d.classList.toggle('seen', j < idx); });
      wrap.querySelector('.lesson-count').textContent = (idx + 1) + ' / ' + total;
      wrap.querySelector('[data-prev]').disabled = idx === 0;
      var nx = wrap.querySelector('[data-next]');
      nx.style.visibility = idx === total - 1 ? 'hidden' : '';
    }
    wrap.querySelector('[data-prev]').addEventListener('click', function () { go(idx - 1); });
    wrap.querySelector('[data-next]').addEventListener('click', function () { go(idx + 1); });
    wrap.addEventListener('keydown', function (e) {
      if (e.target.tagName === 'INPUT') return;
      if (e.key === 'ArrowLeft') go(idx + 1); else if (e.key === 'ArrowRight') go(idx - 1);
    });
    wrap.querySelector('[data-skip]').addEventListener('click', function (e) { e.preventDefault(); unlock(true); });

    function unlock(scroll) {
      document.body.classList.remove('lesson-pending');
      wrap.classList.add('done');
      setStep();
      if (scroll) {
        var first = document.querySelector('main .mission');
        if (first) setTimeout(function () { first.scrollIntoView({ behavior: 'smooth', block: 'start' }); }, 250);
      }
    }
    function setStep() {
      var pending = document.body.classList.contains('lesson-pending');
      var done = c && isDone(challengeId);
      steps.querySelectorAll('span').forEach(function (sp) {
        var n = +sp.dataset.step, cur = pending ? 1 : done ? 3 : 2;
        sp.classList.toggle('cur', n === cur); sp.classList.toggle('past', n < cur);
      });
    }
    window.addEventListener('cyberlab:xp', setStep);

    var h1 = main.querySelector('h1'), lead = main.querySelector('.lead');
    main.insertBefore(steps, h1);
    (lead || h1).insertAdjacentElement('afterend', wrap);
    wrap.insertAdjacentHTML('beforeend', '<button class="btn ghost small lesson-reopen" type="button">📖 לפתוח שוב את השיעור</button>');
    wrap.querySelector('.lesson-reopen').addEventListener('click', function () { wrap.classList.remove('done'); go(0); });

    var seen = load();
    if (seen.flags[lid] || seen.flags[challengeId + ':skip'] || (c && progressOf(challengeId).flags > 0)) { wrap.classList.add('done'); }
    else document.body.classList.add('lesson-pending');
    go(0);
    setStep();
  }

  /* כמה דגלים יש בדף הנוכחי – כדי להציג "האתגר הושלם" */
  var pageFlags = [], currentId = null;
  function setPageFlags(ids) { pageFlags = ids; checkComplete(); }
  function checkComplete() {
    var b = document.querySelector('.done-banner');
    if (!b || !pageFlags.length) return;
    var s = load();
    var all = pageFlags.every(function (id) { return s.flags[id]; });
    b.classList.toggle('show', all);
    if (all && currentId && !b.querySelector('.next-link')) {
      var order = [];
      MODULES.forEach(function (m) { CHALLENGES.filter(function (c) { return c.module === m.n; }).sort(function (x, y) { return x.level - y.level; }).forEach(function (c) { order.push(c); }); });
      var i = order.map(function (c) { return c.id; }).indexOf(currentId), nx = null;
      for (var k = 1; k <= order.length && !nx; k++) { var cand = order[(i + k) % order.length]; if (!isDone(cand.id)) nx = cand; }
      var links = el('div', { class: 'next-link' }, nx ? '<a class="btn" href="' + nx.file + '">לאתגר הבא: ' + nx.icon + ' ' + nx.title + ' ←</a>' : '<a class="btn" href="index.html">🏆 סיימתם הכול! חזרה לאקדמיה</a>');
      b.appendChild(links);
    }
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
    CHALLENGES: CHALLENGES, RANKS: RANKS, MODULES: MODULES,
    load: load, save: save, syncSkillTree: syncSkillTree, hash: hash, lesson: lesson, gain: gain, streakOf: streakOf, moduleUnlocked: moduleUnlocked, MODULE_RANK: MODULE_RANK, rankFor: rankFor, header: header, flag: flag, award: award,
    isSolved: isSolved, isDone: isDone, toast: toast, progressOf: progressOf, setPageFlags: setPageFlags,
    renderXp: renderXp, reset: reset, el: el
  };
})();
