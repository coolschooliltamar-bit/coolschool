/* Cyber_OS · Skill tree lesson content.
   SkillLessons.build(nodeId, lessonIndex 1..130, part 0..4) → { title, kicker, xp, hearts, exercises }
   Lessons 1–10 are the named topics of each branch. Lessons 11–130 revisit the same 10 topics
   at a higher level (level = ceil(i / 10)): bigger numbers, longer simulations, more questions.
   Security content stays defensive / conceptual on purpose. */
(function () {
  'use strict';

  /* ---------- helpers ---------- */
  function ri(a, b) { return a + Math.floor(Math.random() * (b - a + 1)); }
  function pick(a) { return a[Math.floor(Math.random() * a.length)]; }
  function shuffle(a) { a = a.slice(); for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t; } return a; }
  function uniqNums(correct, extra) { var out = [correct]; extra.forEach(function (x) { if (out.indexOf(x) < 0) out.push(x); }); var k = 1; while (out.length < 4) { if (out.indexOf(correct + k) < 0) out.push(correct + k); k++; } return out.slice(0, 4); }
  function mc(q, options, a, why, code) { return { type: 'mc', q: q, options: options, a: a, why: why, code: code }; }
  function tf(q, a, why, code) { return { type: 'tf', q: q, a: a, why: why, code: code }; }
  function card(title, text, code, emoji, tip) { return { type: 'card', title: title, text: text, code: code, emoji: emoji, tip: tip }; }
  function tiles(q, answer, extra, why, code) { return { type: 'tiles', q: q, answer: answer, extra: extra, why: why, code: code }; }
  function fill(q, a, why, code, ph) { return { type: 'fill', q: q, a: a, why: why, code: code, ph: ph }; }
  function order(q, items, why, mono) { return { type: 'order', q: q, items: items, why: why, mono: mono }; }
  function sim(kind, q, o) { o = o || {}; o.type = 'sim'; o.kind = kind; o.q = q; return o; }
  // numeric multiple choice: the answer is always option 0, the player shuffles the order
  function num(q, correct, distract, why, code) { return mc(q, uniqNums(correct, distract).map(String), 0, why, code); }

  /* ---------- reusable generators (level-aware) ---------- */
  var G = {
    binToDec: function (L) { var n = ri(5, L > 2 ? 255 : 63); return fill('מה הערך העשרוני של המספר הבינארי?', String(n), 'כל ביט שווה חזקה של 2: מימין לשמאל 1, 2, 4, 8, 16…', n.toString(2).padStart(8, '0'), 'מספר'); },
    decToHex: function (L) { var n = ri(16, L > 2 ? 255 : 127); return fill('כתוב את ' + n + ' בבסיס הקסדצימלי (בלי 0x)', [n.toString(16), n.toString(16).toUpperCase()], 'מחלקים ב-16: ' + Math.floor(n / 16) + ' שארית ' + (n % 16) + '.', null, 'למשל 1f'); },
    hosts: function (L) { var p = pick([24, 25, 26, 27, 28, 29]); var h = Math.pow(2, 32 - p) - 2; return num('כמה כתובות מארח שמישות יש ברשת /' + p + '?', h, [h + 2, Math.pow(2, 32 - p), h / 2 | 0], '2 בחזקת (32−' + p + ') פחות כתובת הרשת וכתובת השידור.'); },
    chmodOct: function () { var t = pick(['rwxr-xr-x|755', 'rw-r--r--|644', 'rw-------|600', 'rwx------|700', 'rwxr-x---|750', 'rw-r-----|640']).split('|'); return fill('מה הייצוג האוקטלי של ההרשאות?', t[1], 'r=4, w=2, x=1. מחברים לכל אחת מהקבוצות user, group, other.', t[0], 'שלוש ספרות'); },
    shellTiles: function () { return pick([
      tiles('בנה פקודה שמציגה את כל הקבצים כולל נסתרים, עם פרטים', ['ls', '-la', '/etc'], ['rm', '-rf'], '‎-l מציג פרטים, ‎-a כולל קבצים שמתחילים בנקודה.'),
      tiles('בנה פקודה שנותנת לבעלים הכול ולשאר קריאה והרצה', ['chmod', '755', 'deploy.sh'], ['777', 'chown'], '755 = rwx לבעלים, r-x לקבוצה ולאחרים. 777 מסוכן.'),
      tiles('חפש את המילה ERROR בקובץ הלוג', ['grep', 'ERROR', '/var/log/syslog'], ['cat', 'find'], 'grep מחפש תבנית בתוך קובץ.'),
      tiles('הצג את התהליכים שרצים כרגע', ['ps', 'aux'], ['kill', '-9'], 'ps aux מציג את כל התהליכים של כל המשתמשים.')]); },
    pyOut: function (L) {
      var a = ri(2, 9), b = ri(2, 9), n = ri(4, 6 + L), k = ri(3, 5 + L);
      var m = a * 10 + b; if (m % 4 === 0) m += 1;
      return pick([
        num('מה ידפיס הקוד?', n * (n - 1) / 2, [n * (n + 1) / 2, n, n * n], 'range(' + n + ') הוא 0 עד ' + (n - 1) + ', לא כולל את ' + n + '.', 'print(sum(range(' + n + ')))'),
        num('מה ידפיס הקוד?', (k - 1) * (k - 1), [k * k, k - 1, (k - 2) * (k - 2)], 'האיבר האחרון הוא עבור i = ' + (k - 1) + '.', 'x = [i * i for i in range(' + k + ')]\nprint(x[-1])'),
        mc('מה ידפיס הקוד?', [Math.floor(m / 4) + ' ' + (m % 4), (m / 4) + ' ' + (m % 4), Math.floor(m / 4) + ' 0', '4 ' + m], 0, '// חילוק שלם, % שארית.', 'n = ' + m + '\nprint(n // 4, n % 4)'),
        mc('מה ידפיס הקוד?', ['[' + b + ', ' + (a + b) + ']', '[' + a + ', ' + b + ']', '[' + b + ', ' + (a + b) + ', ' + (a * b) + ']', '[' + a + ']'], 0, 'חיתוך [1:3] כולל את אינדקס 1 ולא כולל את 3.', 'nums = [' + a + ', ' + b + ', ' + (a + b) + ', ' + (a * b) + ']\nprint(nums[1:3])'),
        mc('מה ידפיס הקוד?', ['cyber', 'CYBER', 'Cyber', 'שגיאה'], 0, 'lower() מחזירה עותק באותיות קטנות.', 'name = "CyBeR"\nprint(name.lower())')
      ]);
    },
    jsOut: function (L) {
      var k = ri(2, 4 + L);
      return pick([
        mc('מה יודפס?', ['"object"', '"null"', '"undefined"', 'שגיאה'], 0, 'באג היסטורי מפורסם של JS: typeof null מחזיר "object".', 'console.log(typeof null)'),
        mc('מה יודפס?', ['"53"', '8', '2', 'NaN'], 0, 'פלוס עם מחרוזת מחבר מחרוזות (concatenation).', "console.log('5' + 3)"),
        mc('מה יודפס?', ['2', '"53"', '8', 'NaN'], 0, 'מינוס ממיר את המחרוזת למספר.', "console.log('5' - 3)"),
        mc('מה יודפס?', ['false', 'true', '0.3', 'שגיאה'], 0, 'מספרים עשרוניים בייצוג בינארי לא מדויקים: 0.1+0.2 = 0.30000000000000004.', 'console.log(0.1 + 0.2 === 0.3)'),
        mc('מה יודפס?', ['[' + [1, 2, 3].map(function (x) { return x * k; }).join(', ') + ']', '[1, 2, 3]', '[' + k + ']', '6'], 0, 'map מחזירה מערך חדש שבו כל איבר עבר את הפונקציה.', 'console.log([1, 2, 3].map(x => x * ' + k + '))'),
        num('מה יודפס?', [3, 8, 1, k + 5].filter(function (x) { return x > 2; }).length, [4, 1, 0], 'filter משאירה רק איברים שהתנאי עליהם true.', 'console.log([3, 8, 1, ' + (k + 5) + '].filter(x => x > 2).length)')
      ]);
    },
    eventLoop: function () { return order('באיזה סדר יודפסו האותיות?', ['A', 'D', 'C', 'B'], 'קוד סינכרוני קודם (A, D), אחר כך Microtasks כמו Promise (C), ורק אז Macrotasks כמו setTimeout (B).', true); },
    trace: function (L, py) {
      var N = 3 + Math.min(L, 3), K = ri(1, 3 + L), s = 0, rows = [];
      for (var i = 1; i <= N; i++) { s += i * K; rows.push({ label: 'i = ' + i, value: String(s) }); }
      var code = py ? 's = 0\nfor i in range(1, ' + (N + 1) + '):\n    s += i * ' + K : 'let s = 0;\nfor (let i = 1; i <= ' + N + '; i++) {\n  s += i * ' + K + ';\n}';
      return sim('trace', 'עקוב אחרי הלולאה: מה הערך של s בסוף כל סיבוב?', { code: code, iterLabel: 'סיבוב', varName: 's', rows: rows, why: 'בכל סיבוב מוסיפים i × ' + K + ' לסכום הקודם.' });
    },
    bits: function (L) { return sim('bits', 'הדלק את הביטים הנכונים כדי ליצור את המספר', { target: ri(L > 2 ? 64 : 5, L > 2 ? 255 : 63), why: 'כל ביט דלוק מוסיף את הערך שלו: 128, 64, 32, 16, 8, 4, 2, 1.' }); },
    chmod: function () { var t = pick(['644', '755', '600', '700', '750', '640', '711']); return sim('chmod', 'הגדר את ההרשאות ' + t + ' לקובץ', { target: t, why: 'r=4, w=2, x=1. כל ספרה היא סכום ההרשאות של user, group, other.' }); },
    sorter: function (L) { var n = 4 + Math.min(L, 4), v = []; while (v.length < n) { var x = ri(1, 30); if (v.indexOf(x) < 0) v.push(x); } return sim('sorter', 'מיין את העמודות מהקטנה לגדולה. לחץ על שתי עמודות כדי להחליף ביניהן', { values: v, why: 'כמו Selection Sort: בכל פעם מביאים את הקטן ביותר שנשאר למקום הבא.' }); },
    firewall: function (L) {
      var srcs = ['10.0.0.12', '10.0.4.7', '185.22.14.9', '91.200.3.77', '172.16.0.5'], ports = [[443, 'HTTPS'], [80, 'HTTP'], [22, 'SSH'], [3306, 'MySQL'], [23, 'Telnet']], pk = [], seen = {};
      while (pk.length < 4 + Math.min(L, 3)) {
        var s = pick(srcs), p = pick(ports), key = s + p[0]; if (seen[key]) continue; seen[key] = 1;
        var allow = p[0] === 443 || p[0] === 80 || (p[0] === 22 && s.indexOf('10.') === 0);
        pk.push({ text: s + ' → :' + p[0] + ' (' + p[1] + ')', allow: allow });
      }
      return sim('firewall', 'אתה חומת האש. אשר או חסום כל חבילה לפי המדיניות', { policy: 'מדיניות: HTTP ו-HTTPS (80, 443) פתוחים לכולם. SSH (22) רק מהרשת הפנימית 10.0.0.0/8. כל השאר נחסם.', packets: pk, why: 'Default deny: מה שלא אושר במפורש, נחסם.' });
    },
    caesar: function () { var w = pick(['HELLO', 'CYBER', 'SECURE', 'AGENT', 'PYTHON', 'KERNEL', 'PACKET', 'SHIELD']), k = ri(1, 25); var c = w.replace(/[A-Z]/g, function (ch) { return String.fromCharCode((ch.charCodeAt(0) - 65 + k) % 26 + 65); }); return sim('caesar', 'פענח את ההודעה: מצא את ההזזה הנכונה', { cipher: c, plain: w, key: k, why: 'בצופן קיסר יש רק 25 מפתחות אפשריים, לכן אפשר לנסות את כולם. זו הסיבה שהוא לא מאובטח.' }); },
    hash: function () { return sim('hash', 'מצא nonce כך שה-SHA-256 של הבלוק יתחיל ב-0 (כמו כרייה בבלוקצ\'יין)', { prefix: '0', start: 'block:' + ri(100, 999) + '|nonce:0', why: 'שינוי קטן בקלט משנה את כל הגיבוב. אין קיצור דרך, רק לנסות שוב ושוב (Proof of Work).' }); },
    portscan: function () {
      var all = [{ port: 443, service: 'https', close: false }, { port: 80, service: 'http', close: false }, { port: 23, service: 'telnet', close: true }, { port: 21, service: 'ftp', close: true }, { port: 3306, service: 'mysql', close: true }, { port: 3389, service: 'ms-wbt-server (RDP)', close: true }, { port: 445, service: 'microsoft-ds (SMB)', close: true }];
      var ports = all.slice(0, 2).concat(shuffle(all.slice(2)).slice(0, ri(2, 3)));
      return sim('portscan', 'בדיקת חשיפה לשרת ה-Web של הארגון שלך', { host: 'web01.myorg.local', ports: ports.sort(function (a, b) { return a.port - b.port; }), ask: 'שרת Web צריך לחשוף לאינטרנט רק 80 ו-443. סמן את הפורטים שצריך לסגור:', why: 'כל שירות חשוף הוא עוד דלת. מסדי נתונים, Telnet, RDP ו-SMB לא אמורים להיות פתוחים לאינטרנט.' });
    },
    sqlfix: function () { return sim('sqlfix', 'נסה קלט עם גרש, ואז תקן את הקוד', { input: "admin' --", why: 'Prepared Statements מפרידים בין הקוד לנתונים. זו ההגנה העיקרית מפני SQL Injection.' }); },
    jsrun: function (L, name) {
      var T = {
        sumArray: { starter: 'function sumArray(arr) {\n  // החזר את סכום כל המספרים במערך\n  \n}', tests: [{ args: [[1, 2, 3]], expect: 6 }, { args: [[]], expect: 0 }, { args: [[10, -4]], expect: 6 }], solution: 'return arr.reduce((a, b) => a + b, 0);' },
        reverseStr: { starter: 'function reverseStr(s) {\n  // החזר את המחרוזת הפוכה\n  \n}', tests: [{ args: ['abc'], expect: 'cba' }, { args: ['cyber'], expect: 'rebyc' }, { args: [''], expect: '' }], solution: "return s.split('').reverse().join('');" },
        maxOf: { starter: 'function maxOf(arr) {\n  // החזר את המספר הגדול ביותר\n  \n}', tests: [{ args: [[3, 9, 2]], expect: 9 }, { args: [[-5, -1]], expect: -1 }, { args: [[7]], expect: 7 }], solution: 'return Math.max(...arr);' },
        isValidPort: { starter: 'function isValidPort(p) {\n  // פורט תקין: מספר שלם בין 1 ל-65535\n  \n}', tests: [{ args: [443], expect: true }, { args: [0], expect: false }, { args: [70000], expect: false }, { args: [22.5], expect: false }], solution: 'return Number.isInteger(p) && p >= 1 && p <= 65535;' },
        isStrong: { starter: 'function isStrong(pw) {\n  // לפחות 8 תווים, אות גדולה אחת וספרה אחת\n  \n}', tests: [{ args: ['Secret123'], expect: true }, { args: ['short1A'], expect: false }, { args: ['alllowercase1'], expect: false }, { args: ['NoDigitsHere'], expect: false }], solution: 'return pw.length >= 8 && /[A-Z]/.test(pw) && /\\d/.test(pw);' },
        countVowels: { starter: 'function countVowels(s) {\n  // ספור כמה תנועות (a e i o u) יש במחרוזת\n  \n}', tests: [{ args: ['hello'], expect: 2 }, { args: ['xyz'], expect: 0 }, { args: ['AEIOU'], expect: 5 }], solution: 'return (s.match(/[aeiou]/gi) || []).length;' },
        uniq: { starter: 'function uniq(arr) {\n  // החזר מערך בלי כפילויות, באותו סדר\n  \n}', tests: [{ args: [[1, 1, 2, 3, 2]], expect: [1, 2, 3] }, { args: [[]], expect: [] }], solution: 'return [...new Set(arr)];' },
        binarySearch: { starter: 'function binarySearch(arr, x) {\n  // arr ממוין. החזר את האינדקס של x או -1\n  let lo = 0, hi = arr.length - 1;\n  \n  return -1;\n}', tests: [{ args: [[1, 3, 5, 7, 9], 7], expect: 3 }, { args: [[1, 3, 5], 4], expect: -1 }, { args: [[2], 2], expect: 0 }], solution: 'while (lo <= hi) { const m = (lo + hi) >> 1; if (arr[m] === x) return m; if (arr[m] < x) lo = m + 1; else hi = m - 1; }' },
        escapeHtml: { starter: 'function escapeHtml(s) {\n  // החלף & < > בישויות HTML כדי למנוע XSS\n  \n}', tests: [{ args: ['<b>'], expect: '&lt;b&gt;' }, { args: ['a & b'], expect: 'a &amp; b' }, { args: ['safe'], expect: 'safe' }], solution: "return s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');" },
        compose: { starter: 'function compose(f, g) {\n  // החזר פונקציה שמחשבת f(g(x))\n  \n}', fnWrap: true, tests: [], solution: 'return x => f(g(x));' }
      };
      var keys = ['sumArray', 'reverseStr', 'maxOf', 'countVowels', 'isValidPort', 'uniq', 'isStrong', 'binarySearch', 'escapeHtml'];
      var key = name && T[name] && !T[name].fnWrap ? name : keys[Math.min(keys.length - 1, ri(0, 2 + L))];
      var t = T[key];
      return sim('jsrun', 'כתוב את הפונקציה ' + key + ' ולחץ "הרץ בדיקות"', { starter: t.starter, fn: key, tests: t.tests, solution: t.solution, why: 'קוד טוב נבדק מול כמה מקרים, כולל מקרי קצה כמו מערך ריק.' });
    }
  };

  /* ---------- ordering exercises used in labs ---------- */
  var ORD = {
    osi: order('סדר את שכבות OSI מלמטה (1) למעלה (7)', ['Physical', 'Data Link', 'Network', 'Transport', 'Session', 'Presentation', 'Application'], 'טיפ לזכור: Please Do Not Throw Sausage Pizza Away.', true),
    tcp: order('סדר את לחיצת היד המשולשת של TCP', ['SYN', 'SYN-ACK', 'ACK'], 'הלקוח שולח SYN, השרת עונה SYN-ACK, והלקוח מאשר ב-ACK.', true),
    dns: order('סדר את שלבי פענוח השם www.example.com', ['מטמון מקומי', 'שרת Resolver', 'שרת Root', 'שרת TLD (.com)', 'שרת Authoritative'], 'הבקשה יורדת בעץ השמות מהשורש ועד השרת שאחראי על הדומיין.'),
    tls: order('סדר את שלבי לחיצת היד של TLS 1.3', ['ClientHello', 'ServerHello + Certificate', 'אימות התעודה', 'הסכמה על מפתח משותף', 'תעבורה מוצפנת'], 'קודם מסכימים על פרמטרים ומאמתים את השרת, ורק אז מצפינים את המידע.'),
    cicd: order('סדר את שלבי ה-Pipeline', ['Commit', 'Build', 'Test', 'Deploy to Staging', 'Deploy to Production'], 'כל שלב הוא שער: אם הבדיקות נכשלות, הקוד לא מגיע לייצור.', true),
    pentest: order('סדר את שלבי בדיקת חדירות מקצועית', ['חתימה על הרשאה והגדרת Scope', 'איסוף מידע', 'סריקה ומיפוי', 'ניתוח חולשות', 'כתיבת דוח והמלצות תיקון'], 'בלי הרשאה כתובה זו לא בדיקה, זו עבירה. והדוח הוא המוצר שהלקוח מקבל.'),
    ir: order('סדר את שלבי הטיפול באירוע סייבר', ['זיהוי', 'הכלה (Containment)', 'הסרה (Eradication)', 'התאוששות', 'הפקת לקחים'], 'קודם עוצרים את ההתפשטות, ורק אז מנקים ומחזירים לשגרה.'),
    fetch: order('סדר את מחזור הפקודה של המעבד', ['Fetch', 'Decode', 'Execute', 'Write-back'], 'המעבד מביא פקודה מהזיכרון, מפענח, מבצע וכותב את התוצאה.', true),
    report: order('סדר את חלקי דוח בדיקת החדירות', ['תקציר מנהלים', 'היקף ומתודולוגיה', 'ממצאים לפי חומרה', 'המלצות תיקון', 'נספחים טכניים'], 'ההנהלה קוראת את העמוד הראשון. הצוות הטכני צריך את הפרטים והנספחים.')
  };

  /* ---------- topic content ----------
     c: two explanation cards [title, text, code?]
     q: quick-check questions
     s: real-world scenario question
     tip: expert tip
     lab: simulator / exercise for part 3 (function of level)
     code: optional topic-specific practice items for part 2 (function of level) */
  var TOPICS = {
    node_1: [
      { c: [['מה זה CPU?', 'המעבד הוא ה"מוח" של המחשב. הוא מבצע פקודות אחת אחרי השנייה במחזור של <b>Fetch → Decode → Execute</b>.'], ['רגיסטרים', 'רגיסטרים הם תאי זיכרון זעירים בתוך המעבד, המהירים ביותר שיש. למשל <code>RIP</code> שומר את כתובת הפקודה הבאה ו-<code>RSP</code> את ראש המחסנית.', 'mov rax, 5   ; rax = 5\nadd rax, 3   ; rax = 8']],
        q: [mc('איזה רגיסטר מצביע על הפקודה הבאה לביצוע?', ['RIP (Instruction Pointer)', 'RAX', 'RSP', 'RBX'], 0, 'RIP הוא ה-Instruction Pointer.'), tf('רגיסטרים מהירים יותר מזיכרון ה-RAM', true, 'הם יושבים בתוך המעבד עצמו.'), num('מה הערך של rax בסוף?', 8, [5, 3, 15], 'קודם 5, ואז מוסיפים 3.', 'mov rax, 5\nadd rax, 3')],
        s: mc('המחשב של הצוות איטי מאוד כשהוא מריץ 40 לשוניות. מה הכי סביר שעוזר?', ['להוסיף RAM', 'להחליף מקלדת', 'להגדיל את המסך', 'להתקין עוד דפדפן'], 0, 'כשנגמר ה-RAM המחשב עובר לדיסק (Swap) שהוא איטי פי מאות.'),
        tip: 'כשמנתחים קריסה, הערך של RIP ברגע הקריסה מראה בדיוק איזו פקודה נכשלה.', lab: function (L) { return [ORD.fetch, G.bits(L)]; } },
      { c: [['זיכרון וירטואלי', 'כל תוכנה רואה מרחב כתובות משלה, כאילו כל הזיכרון שלה. מערכת ההפעלה ממפה אותו לזיכרון הפיזי.'], ['Paging', 'הזיכרון מחולק לדפים (בדרך כלל 4KB). טבלת הדפים ממפה דף וירטואלי למסגרת פיזית. דף שלא בזיכרון גורם ל-<b>Page Fault</b>.']],
        q: [mc('מה הגודל הנפוץ של דף זיכרון?', ['4KB', '1MB', '512 בתים', '1GB'], 0, '4096 בתים הוא ברירת המחדל ברוב המערכות.'), tf('Page Fault תמיד אומר שיש באג בתוכנה', false, 'רוב ה-Page Faults נורמליים: המערכת פשוט טוענת את הדף מהדיסק.'), mc('למה כל תהליך מקבל מרחב כתובות נפרד?', ['כדי שתהליך אחד לא יוכל לקרוא או לדרוס זיכרון של תהליך אחר', 'כדי לחסוך חשמל', 'כדי שהמסך יהיה מהיר', 'אין לזה סיבה'], 0, 'בידוד זיכרון הוא בסיס לאבטחה וליציבות.')],
        s: mc('שרת מראה הרבה Swap וביצועים נופלים. מה הצעד הראשון?', ['לבדוק איזה תהליך צורך הכי הרבה זיכרון', 'לכבות את חומת האש', 'למחוק את הלוגים', 'להגדיל את גודל הדף'], 0, 'קודם מאבחנים: top / htop מראים מי צורך זיכרון.'),
        tip: 'ASLR מערבב את כתובות הזיכרון בכל הרצה, וכך מקשה על ניצול חולשות זיכרון.', code: function (L) { return [num('כמה דפים של 4KB צריך עבור 20KB?', 5, [4, 6, 20], '20 ÷ 4 = 5.')]; }, lab: function (L) { return [G.bits(L)]; } },
      { c: [['TCP/IP', 'IP אחראי להעביר חבילות מכתובת לכתובת. TCP מוסיף מעליו אמינות: סדר, אישורי קבלה ושליחה חוזרת.'], ['TCP מול UDP', 'TCP אמין אבל איטי יותר (גלישה, מייל). UDP מהיר בלי אישורים (משחקים, שיחות וידאו, DNS).']],
        q: [mc('איזה פרוטוקול מתאים לשיחת וידאו בזמן אמת?', ['UDP', 'TCP', 'FTP', 'SMTP'], 0, 'עדיף לאבד פריים מאשר לחכות לשליחה חוזרת.'), tf('TCP מבטיח שהחבילות יגיעו בסדר הנכון', true, 'מספרי Sequence מאפשרים לסדר אותן מחדש.'), mc('מה ההודעה הראשונה בפתיחת חיבור TCP?', ['SYN', 'ACK', 'FIN', 'RST'], 0, 'SYN = Synchronize.')],
        s: mc('אתר נטען אבל לאט מאוד, ויש הרבה Retransmissions. מה זה מרמז?', ['איבוד חבילות ברשת', 'בעיה בגופן', 'סיסמה חלשה', 'מעבד חזק מדי'], 0, 'TCP שולח מחדש חבילות שאבדו, וזה מאט.'),
        tip: 'Wireshark עם הפילטר tcp.analysis.retransmission מראה מיד בעיות רשת.', code: function (L) { return [G.hosts(L)]; }, lab: function (L) { return [ORD.tcp, G.firewall(L)]; } },
      { c: [['הכול הוא קובץ', 'בלינוקס כמעט הכול קובץ, גם התקנים. הכול מתחיל מהשורש <code>/</code>.'], ['תיקיות חשובות', '<code>/etc</code> הגדרות, <code>/home</code> משתמשים, <code>/var/log</code> לוגים, <code>/tmp</code> קבצים זמניים, <code>/bin</code> תוכנות בסיס.']],
        q: [mc('איפה נמצאים רוב קבצי הלוג?', ['/var/log', '/etc', '/home', '/boot'], 0, 'var = variable data.'), mc('איפה נמצאים קבצי ההגדרות של המערכת?', ['/etc', '/tmp', '/usr/share', '/dev'], 0, ''), tf('/tmp הוא מקום טוב לשמור סיסמאות', false, 'כל המשתמשים יכולים לכתוב ל-/tmp, ולפעמים הוא נמחק באתחול.')],
        s: mc('הדיסק בשרת התמלא פתאום. איפה כדאי לחפש קודם?', ['/var/log (לוגים שגדלו)', '/etc', '/bin', '/proc'], 0, 'לוגים בלי סבב (logrotate) הם הסיבה הנפוצה ביותר.'),
        tip: 'הפקודה du -sh /var/log/* מראה מי תופס הכי הרבה מקום.', code: function () { return [G.shellTiles()]; }, lab: function (L) { return [G.chmod()]; } },
      { c: [['אסמבלי', 'שפת אסמבלי היא שכבה דקה מעל קוד המכונה. כל שורה היא פקודה אחת למעבד.', 'mov eax, 10\nsub eax, 4\ncmp eax, 6\nje equal'], ['קפיצות ותנאים', '<code>cmp</code> משווה ומעדכן דגלים. <code>je</code> קופץ אם שווה, <code>jne</code> אם שונה, <code>jmp</code> קופץ תמיד.']],
        q: [mc('מה עושה הפקודה jmp?', ['קופצת תמיד לכתובת', 'קופצת רק אם שווה', 'משווה שני ערכים', 'מוחקת רגיסטר'], 0, ''), num('מה הערך של eax?', 6, [10, 4, 14], '10 פחות 4.', 'mov eax, 10\nsub eax, 4'), tf('בקוד למעלה הקפיצה je תתבצע', true, '‏eax שווה 6, וההשוואה היא ל-6.', 'mov eax, 10\nsub eax, 4\ncmp eax, 6\nje equal')],
        s: mc('חוקר נוזקות רואה בקוד xor eax, eax. מה המטרה הסבירה?', ['לאפס את eax בצורה יעילה', 'להצפין קובץ', 'לפתוח חיבור רשת', 'למחוק את הדיסק'], 0, 'XOR של ערך עם עצמו תמיד 0. מהדרים משתמשים בזה הרבה.'),
        tip: 'כלים כמו Ghidra הופכים קוד מכונה לקוד קריא יותר. ככה מנתחים נוזקות.', lab: function (L) { return [G.trace(L), G.bits(L)]; } },
      { c: [['DNS', 'DNS הוא ספר הטלפונים של האינטרנט: מתרגם שם כמו <code>example.com</code> לכתובת IP.'], ['רשומות', '<b>A</b> כתובת IPv4, <b>AAAA</b> כתובת IPv6, <b>MX</b> שרת דואר, <b>CNAME</b> כינוי לשם אחר, <b>TXT</b> טקסט חופשי (למשל SPF).']],
        q: [mc('איזו רשומה מגדירה את שרת הדואר?', ['MX', 'A', 'CNAME', 'TXT'], 0, 'Mail eXchange.'), mc('איזו רשומה מחזירה כתובת IPv4?', ['A', 'AAAA', 'MX', 'NS'], 0, ''), tf('DNS משתמש בדרך כלל בפורט 53', true, '')],
        s: mc('עובדים מגיעים לאתר מזויף כשהם מקלידים את כתובת הבנק. מה הכי סביר?', ['הרעלת DNS או קובץ hosts שהשתנה', 'המסך מקולקל', 'יותר מדי RAM', 'מקלדת באנגלית'], 0, 'DNSSEC ובדיקת קובץ hosts עוזרים לזהות ולמנוע.'),
        tip: 'dig example.com +trace מראה את כל המסלול של שאילתת DNS.', lab: function (L) { return [ORD.dns, G.firewall(L)]; } },
      { c: [['תהליך מול Thread', 'תהליך הוא תוכנה שרצה, עם זיכרון משלה. Thread הוא מסלול ביצוע בתוך תהליך, וחולק את הזיכרון עם ה-Threads האחרים.'], ['Race Condition', 'כששני Threads משנים את אותו משתנה בלי תיאום, התוצאה תלויה בתזמון. פותרים עם נעילות (Mutex).']],
        q: [tf('Threads של אותו תהליך חולקים זיכרון', true, ''), mc('מה פותר Race Condition?', ['נעילה (Mutex)', 'עוד RAM', 'מסך גדול יותר', 'מחיקת הלוגים'], 0, ''), mc('איזו פקודה מציגה תהליכים בלינוקס?', ['ps', 'ls', 'cd', 'mkdir'], 0, '')],
        s: mc('תהליך לא מוכר צורך 100% מעבד בשרת בלילה. מה הסבירות הגבוהה?', ['כורה מטבעות זדוני, צריך לחקור', 'עדכון גופנים', 'המסך דולק', 'הכול תקין'], 0, 'Cryptominers הם נוזקה נפוצה מאוד בשרתים.'),
        tip: 'ב-Incident Response לא הורגים מיד תהליך חשוד: קודם שומרים ראיות (זיכרון, חיבורים).', lab: function (L) { return [ORD.ir, G.trace(L)]; } },
      { c: [['מודל OSI', '7 שכבות שמתארות איך מידע עובר ברשת: מהכבל הפיזי (1) ועד האפליקציה (7).'], ['איפה כל דבר?', 'Switch בשכבה 2, Router בשכבה 3, TCP/UDP בשכבה 4, HTTP בשכבה 7.']],
        q: [mc('באיזו שכבה פועל Router?', ['3 - Network', '2 - Data Link', '4 - Transport', '7 - Application'], 0, 'נתבים עובדים עם כתובות IP.'), mc('באיזו שכבה נמצא TCP?', ['4 - Transport', '3 - Network', '7 - Application', '1 - Physical'], 0, ''), tf('כתובת MAC שייכת לשכבה 2', true, '')],
        s: mc('המחשב מקבל IP אבל לא מגיע לאף אתר, וגם ping ל-8.8.8.8 נכשל. איפה כנראה הבעיה?', ['שכבה 3: ניתוב או Default Gateway', 'שכבה 7: הדפדפן', 'שכבה 6: הגופן', 'אין בעיה'], 0, 'ping לכתובת IP לא תלוי ב-DNS, אז הבעיה בניתוב.'),
        tip: 'פותרים בעיות רשת מלמטה למעלה: כבל, IP, ניתוב, DNS, אפליקציה.', lab: function (L) { return [ORD.osi]; } },
      { c: [['הרשאות', 'לכל קובץ יש בעלים (user), קבוצה (group) ושאר העולם (other). לכל אחד: קריאה r, כתיבה w, הרצה x.', '-rwxr-xr-- 1 dana devs 1200 deploy.sh'], ['ייצוג מספרי', 'r=4, w=2, x=1. לכן <code>rwx</code>=7, <code>r-x</code>=5, <code>r--</code>=4. בדוגמה: 754.']],
        q: [mc('מה המשמעות של 777?', ['כולם יכולים לקרוא, לכתוב ולהריץ', 'רק הבעלים יכול הכול', 'אף אחד לא יכול כלום', 'רק root'], 0, 'כמעט אף פעם לא רוצים 777.'), tf('עקרון ה-Least Privilege אומר לתת לכל משתמש רק את מה שהוא צריך', true, ''), mc('איזו פקודה משנה בעלות על קובץ?', ['chown', 'chmod', 'ls', 'cat'], 0, '')],
        s: mc('בקובץ ההגדרות עם סיסמת מסד הנתונים יש הרשאות 644. מה הבעיה?', ['כל משתמש במערכת יכול לקרוא את הסיסמה', 'אי אפשר לקרוא אותו בכלל', 'הוא ימחק את עצמו', 'אין בעיה'], 0, 'עדיף 600 או 640 עם קבוצה מתאימה.'),
        tip: 'find / -perm -4000 מוצא קבצי SUID. כדאי לבדוק אותם באופן קבוע.', code: function () { return [G.chmodOct()]; }, lab: function (L) { return [G.chmod()]; } },
      { c: [['זיכרון מטמון (Cache)', 'Cache הוא זיכרון קטן ומהיר ליד המעבד (L1, L2, L3) ששומר מידע שהשתמשו בו לאחרונה.'], ['Hit ו-Miss', 'Cache Hit: המידע נמצא, מהיר. Cache Miss: צריך להביא מה-RAM, איטי בהרבה.']],
        q: [mc('איזה Cache הכי מהיר?', ['L1', 'L2', 'L3', 'RAM'], 0, 'L1 הכי קטן והכי קרוב לליבה.'), tf('Cache Miss מהיר יותר מ-Cache Hit', false, ''), mc('למה מעבר על מערך לפי הסדר מהיר יותר?', ['כי איברים סמוכים נטענים יחד ל-Cache', 'כי המסך מתעדכן', 'כי זה צורך פחות חשמל לדיסק', 'זה לא מהיר יותר'], 0, 'Spatial Locality.')],
        s: mc('חולשות כמו Spectre ניצלו הבדלי זמן בגישה ל-Cache. איך קוראים לסוג המתקפה?', ['Side-channel (ערוץ צד)', 'Phishing', 'DDoS', 'Brute force'], 0, 'מודדים זמנים כדי להסיק מידע סודי.'),
        tip: 'ביצועים: מבני נתונים רציפים (מערכים) לרוב מהירים יותר מרשימות מקושרות בגלל ה-Cache.', lab: function (L) { return [G.bits(L), G.trace(L)]; } }
    ],
    node_2: [
      { c: [['קוד נקי', 'קוד נכתב פעם אחת ונקרא מאות פעמים. שמות ברורים, פונקציות קצרות שעושות דבר אחד.'], ['SOLID', '<b>S</b>ingle responsibility, <b>O</b>pen/closed, <b>L</b>iskov, <b>I</b>nterface segregation, <b>D</b>ependency inversion.']],
        q: [mc('מה אומר עקרון ה-S ב-SOLID?', ['לכל מחלקה אחריות אחת', 'להשתמש רק במחרוזות', 'לכתוב הכול בקובץ אחד', 'לא לכתוב בדיקות'], 0, ''), mc('איזה שם משתנה הכי ברור?', ['failedLoginCount', 'x', 'data2', 'tmp'], 0, ''), tf('Open/Closed: פתוח להרחבה, סגור לשינוי', true, 'מוסיפים התנהגות בלי לשבור קוד קיים.')],
        s: mc('פונקציה של 400 שורות מטפלת בהתחברות, שליחת מייל וכתיבה ללוג. מה לעשות?', ['לפצל לפונקציות קטנות עם אחריות אחת', 'להוסיף עוד הערות', 'לשנות את שם הקובץ', 'להשאיר כמו שזה'], 0, 'Refactoring לפי Single Responsibility.'),
        tip: 'אם קשה לתת שם לפונקציה, כנראה שהיא עושה יותר מדבר אחד.', lab: function (L) { return [G.jsrun(L, 'isValidPort')]; } },
      { c: [['מבני נתונים', 'מערך: גישה מהירה לפי אינדקס. Hash Map: חיפוש לפי מפתח ב-O(1) בממוצע. מחסנית (LIFO) ותור (FIFO).'], ['עצים וגרפים', 'עץ בינארי מאוזן מאפשר חיפוש ב-O(log n). גרף מייצג קשרים, למשל רשת מחשבים.']],
        q: [mc('איזה מבנה עובד לפי LIFO?', ['מחסנית (Stack)', 'תור (Queue)', 'Hash Map', 'גרף'], 0, 'Last In First Out.'), mc('מה סיבוכיות החיפוש הממוצעת ב-Hash Map?', ['O(1)', 'O(n)', 'O(n²)', 'O(log n)'], 0, ''), tf('בתור (Queue) מי שנכנס ראשון יוצא ראשון', true, '')],
        s: mc('צריך לבדוק מהר אם כתובת IP נמצאת ברשימה שחורה של מיליון כתובות. מה הכי מתאים?', ['Set / Hash', 'מערך עם חיפוש לינארי', 'רשימה מקושרת', 'קובץ טקסט שקוראים כל פעם'], 0, 'חיפוש ב-O(1) במקום O(n).'),
        tip: 'Bloom Filter חוסך זיכרון ענק לבדיקת "האם ראיתי את זה" עם סיכוי קטן לטעות.', lab: function (L) { return [G.jsrun(L, 'uniq')]; } },
      { c: [['חיפוש', 'חיפוש לינארי עובר על הכול: O(n). חיפוש בינארי על מערך ממוין חוצה כל פעם לשניים: O(log n).'], ['מיון', 'Bubble ו-Selection הם O(n²). Merge ו-Quick הם O(n log n) בממוצע.']],
        q: [num('כמה צעדים לכל היותר צריך חיפוש בינארי על 1024 איברים?', 10, [1024, 512, 32], '2 בחזקת 10 = 1024.'), mc('מה התנאי לחיפוש בינארי?', ['המערך ממוין', 'המערך קטן', 'המערך מכיל מחרוזות', 'אין תנאי'], 0, ''), tf('Merge Sort הוא O(n log n)', true, '')],
        s: mc('דוח לוגים של 10 מיליון שורות ממוין לפי זמן. צריך למצוא אירוע בשעה מסוימת. מה הכי מהיר?', ['חיפוש בינארי לפי זמן', 'לעבור שורה שורה', 'למיין שוב', 'לחפש ידנית'], 0, ''),
        tip: 'בפועל משתמשים במיון המובנה של השפה (Timsort ב-Python), שמותאם לנתונים אמיתיים.', lab: function (L) { return [G.sorter(L), G.jsrun(L, 'binarySearch')]; } },
      { c: [['Design Patterns', 'פתרונות מוכרים לבעיות שחוזרות. לא קוד להעתקה, אלא שפה משותפת בין מפתחים.'], ['דוגמאות', '<b>Singleton</b>: מופע יחיד. <b>Observer</b>: מנויים מקבלים עדכון. <b>Factory</b>: יצירת אובייקטים בלי לדעת את המחלקה המדויקת.']],
        q: [mc('איזה Pattern מתאים למערכת התראות שכל מי שנרשם מקבל הודעה?', ['Observer', 'Singleton', 'Factory', 'Adapter'], 0, ''), mc('איזה Pattern מבטיח מופע יחיד?', ['Singleton', 'Observer', 'Decorator', 'Strategy'], 0, ''), tf('Adapter מתאים בין שני ממשקים שלא מתאימים זה לזה', true, '')],
        s: mc('צריך לתמוך בכמה שיטות הצפנה ולבחור אחת בזמן ריצה. איזה Pattern מתאים?', ['Strategy', 'Singleton', 'Observer', 'Iterator'], 0, 'כל אלגוריתם הוא Strategy שאפשר להחליף.'),
        tip: 'אל תכפה Pattern. קודם תכתוב קוד פשוט, ותזהה את ה-Pattern כשהבעיה חוזרת.', lab: function (L) { return [G.jsrun(L)]; } },
      { c: [['קוד אסינכרוני', 'פעולות איטיות (רשת, דיסק) לא חוסמות את התוכנה. מבקשים, ממשיכים, ומקבלים תשובה אחר כך.'], ['Promise ו-async/await', 'Promise מייצג תוצאה עתידית. <code>await</code> מחכה לה בצורה שנראית סינכרונית.', 'async function load() {\n  const res = await fetch("/api/user");\n  return res.json();\n}']],
        q: [mc('מה מחזירה פונקציה שמוגדרת async?', ['Promise', 'מחרוזת', 'undefined תמיד', 'מספר'], 0, ''), tf('await אפשר להשתמש בו רק בתוך פונקציה async (או ב-top-level של module)', true, ''), mc('איך תופסים שגיאה ב-await?', ['try / catch', 'if / else', 'for', 'switch'], 0, '')],
        s: mc('הדף קופא כשמחכים לתשובה מהשרת. מה התיקון?', ['לבצע את הבקשה בצורה אסינכרונית', 'לקנות מחשב חזק', 'למחוק את ה-CSS', 'להוסיף לולאה'], 0, ''),
        tip: 'Promise.all מריץ כמה בקשות במקביל וחוסך הרבה זמן לעומת await אחד אחרי השני.', code: function () { return [G.eventLoop()]; }, lab: function (L) { return [G.eventLoop(), G.trace(L)]; } },
      { c: [['SQL', 'מסד טבלאי עם סכמה קבועה וקשרים בין טבלאות. מצוין לנתונים מובנים ולעסקאות (בנק).', 'SELECT name FROM users WHERE age > 18;'], ['NoSQL', 'מסמכים, מפתח-ערך או גרפים. גמיש וקל להתרחב, למשל MongoDB או Redis.']],
        q: [mc('איזו פקודה מביאה נתונים ב-SQL?', ['SELECT', 'INSERT', 'DELETE', 'DROP'], 0, ''), tf('Redis הוא מסד מפתח-ערך שנמצא בזיכרון', true, ''), mc('מה מתאים יותר להעברות כספים?', ['SQL עם טרנזקציות ACID', 'קובץ טקסט', 'Cache בלבד', 'אין הבדל'], 0, '')],
        s: mc('אפליקציה בונה שאילתה עם שרשור הקלט של המשתמש. מה הסיכון?', ['SQL Injection', 'המסך יהיה כהה', 'הקוד ירוץ מהר מדי', 'אין סיכון'], 0, 'תמיד משתמשים בשאילתות עם פרמטרים.'),
        tip: 'אינדקס על עמודה שמחפשים לפיה יכול להפוך שאילתה של דקות לשאילתה של מילישניות.', code: function () { return [tiles('בנה שאילתה שמביאה את שמות המשתמשים הפעילים', ['SELECT', 'name', 'FROM', 'users', 'WHERE', 'active', '=', '1'], ['DROP', 'TABLE'], '')]; }, lab: function (L) { return [G.sqlfix()]; } },
      { c: [['Monolith מול Microservices', 'Monolith: אפליקציה אחת גדולה. Microservices: שירותים קטנים ועצמאיים שמדברים דרך API.'], ['יתרונות וחסרונות', 'כל שירות אפשר לפרוס ולהגדיל בנפרד, אבל יש יותר תקשורת, ניטור ותקלות רשת.']],
        q: [tf('ב-Microservices כל שירות יכול להיפרס בנפרד', true, ''), mc('מה בדרך כלל עומד בכניסה ומנתב בקשות לשירותים?', ['API Gateway', 'מקלדת', 'קובץ CSS', 'Cache L1'], 0, ''), mc('מה החיסרון העיקרי?', ['מורכבות תפעול ותקשורת', 'אי אפשר לכתוב בדיקות', 'רק שפה אחת', 'אין חסרונות'], 0, '')],
        s: mc('סטארט-אפ עם 3 מפתחים ומוצר חדש. מה ההמלצה?', ['להתחיל ב-Monolith מסודר', '30 Microservices מהיום הראשון', 'בלי ארכיטקטורה', 'לכתוב הכול ב-Assembly'], 0, 'מפצלים כשיש סיבה אמיתית.'),
        tip: 'בין שירותים משתמשים ב-mTLS כדי שכל שירות יאמת את מי שמדבר איתו.', lab: function (L) { return [G.firewall(L)]; } },
      { c: [['ניהול זיכרון ידני', 'ב-C מקצים עם <code>malloc</code> ומשחררים עם <code>free</code>. שכחה גורמת לדליפה, שחרור כפול גורם לקריסה ולחולשות.'], ['Garbage Collector', 'ב-Java, Python ו-JS ה-GC משחרר אוטומטית זיכרון שאין אליו יותר הפניות.']],
        q: [mc('מה קורה כששוכחים free?', ['דליפת זיכרון', 'המחשב נכבה', 'הקוד רץ מהר יותר', 'כלום'], 0, ''), tf('ב-Python צריך לקרוא ל-free ידנית', false, ''), mc('איזו שפה מודרנית בטוחה לזיכרון בלי GC?', ['Rust', 'C', 'Assembly', 'Basic'], 0, 'Rust בודקת בעלות על זיכרון בזמן הידור.')],
        s: mc('שרת C קורס מדי פעם עם "double free". מה החשש?', ['באג שיכול להפוך לחולשת אבטחה', 'בעיה בעיצוב', 'בעיית רשת', 'הכול בסדר'], 0, ''),
        tip: 'כלים כמו Valgrind ו-AddressSanitizer מוצאים דליפות וגישות לא חוקיות.', lab: function (L) { return [G.trace(L)]; } },
      { c: [['REST', 'משאבים בכתובות, ופעולות לפי HTTP: GET קריאה, POST יצירה, PUT עדכון, DELETE מחיקה.'], ['GraphQL', 'נקודת קצה אחת. הלקוח מבקש בדיוק את השדות שהוא צריך.']],
        q: [mc('איזו מתודה יוצרת משאב חדש ב-REST?', ['POST', 'GET', 'DELETE', 'HEAD'], 0, ''), mc('מה פירוש קוד 404?', ['לא נמצא', 'הצלחה', 'שגיאת שרת', 'אין הרשאה'], 0, ''), mc('מה פירוש קוד 401?', ['לא מאומת', 'לא נמצא', 'הצלחה', 'הפניה'], 0, '')],
        s: mc('API מחזיר את כל פרטי המשתמש כולל hash הסיסמה, והלקוח מציג רק שם. מה הבעיה?', ['חשיפת מידע מיותר', 'האתר יהיה יפה מדי', 'אין בעיה', 'רק בעיית ביצועים'], 0, 'מחזירים רק את השדות הנחוצים.'),
        tip: 'תמיד מגבילים קצב (Rate limit) על API ציבורי כדי למנוע ניצול לרעה.', code: function () { return [tiles('בנה בקשה שמוחקת את המשתמש 42', ['DELETE', '/api/users/42'], ['GET', 'POST', '/api/users'], '')]; }, lab: function (L) { return [G.jsrun(L, 'isValidPort')]; } },
      { c: [['CI', 'Continuous Integration: כל שינוי עובר Build ובדיקות אוטומטיות מיד כשהוא נדחף.'], ['CD', 'Continuous Delivery/Deployment: קוד שעבר בדיקות נפרס אוטומטית לסביבות.']],
        q: [tf('בדיקות אוטומטיות רצות בכל Push ב-CI', true, ''), mc('מה עושים כשבדיקה נכשלת ב-Pipeline?', ['עוצרים ומתקנים לפני שממשיכים', 'מדלגים על הבדיקה', 'מוחקים את הבדיקה', 'פורסים בכל זאת'], 0, ''), mc('איפה שומרים סיסמאות של ה-Pipeline?', ['ב-Secrets מוצפנים של מערכת ה-CI', 'בקוד', 'ב-README', 'בשם הקובץ'], 0, '')],
        s: mc('מפתח העלה בטעות מפתח API ל-Git. מה עושים קודם?', ['מבטלים את המפתח ומנפיקים חדש', 'מוחקים את השורה וזהו', 'מתעלמים', 'משנים את שם הקובץ'], 0, 'המפתח כבר בהיסטוריה. רק ביטול באמת מגן.'),
        tip: 'סריקת סודות (Secret scanning) ב-Pipeline תופסת מפתחות לפני שהם יוצאים.', lab: function (L) { return [ORD.cicd]; } }
    ],
    node_3: [
      { c: [['Man-in-the-Middle', 'תוקף שמתיישב בין שני צדדים, קורא ואולי משנה את התעבורה. למשל ברשת Wi-Fi ציבורית.'], ['הגנה', 'הצפנה מקצה לקצה (HTTPS/TLS), אימות תעודות, HSTS ו-VPN ברשתות לא מוכרות.']],
        q: [mc('מה מגן הכי טוב מפני MITM בגלישה?', ['HTTPS עם תעודה תקינה', 'מסך גדול', 'סיסמה ארוכה למחשב', 'כיבוי המקלדת'], 0, ''), tf('אזהרת תעודה בדפדפן אפשר תמיד להתעלם ממנה', false, 'זה בדיוק מה שתוקף MITM רוצה.'), mc('מה HSTS עושה?', ['מכריח את הדפדפן להשתמש רק ב-HTTPS', 'מאיץ את האתר', 'חוסם פרסומות', 'מוחק עוגיות'], 0, '')],
        s: mc('בבית קפה הדפדפן מזהיר שהתעודה של אתר הבנק לא תקינה. מה עושים?', ['לא נכנסים, ומתחברים ממקום אחר או דרך VPN', 'לוחצים "המשך בכל זאת"', 'מכבים את האנטי-וירוס', 'מנסים סיסמה אחרת'], 0, ''),
        tip: 'Certificate Pinning באפליקציות מונע מתוקף להשתמש בתעודה מזויפת.', lab: function (L) { return [ORD.tls]; } },
      { c: [['Buffer Overflow', 'כתיבה של יותר מידע ממה שמקום הזיכרון מחזיק דורסת נתונים סמוכים, לפעמים גם את כתובת החזרה.', 'char buf[8];\nstrcpy(buf, input); // אין בדיקת אורך!'], ['הגנות', 'פונקציות עם בדיקת אורך, Stack Canaries, ASLR, DEP/NX ושפות בטוחות לזיכרון.']],
        q: [mc('מה הבעיה בקוד?', ['אין בדיקה שהקלט קטן מ-8 תווים', 'המשתנה נקרא buf', 'חסרה הערה', 'אין בעיה'], 0, '', 'char buf[8];\nstrcpy(buf, input);'), tf('ASLR מקשה לנחש כתובות בזיכרון', true, ''), mc('מה עושה Stack Canary?', ['ערך שמור שבודקים אם נדרס לפני חזרה מפונקציה', 'מאיץ את המעבד', 'מצפין קבצים', 'מוחק לוגים'], 0, '')],
        s: mc('בסקירת קוד מוצאים gets(buffer). מה ההמלצה?', ['להחליף ל-fgets עם גודל מוגבל', 'להשאיר', 'להוסיף הערה', 'להגדיל את החלון'], 0, 'gets הוסרה מהתקן בגלל שהיא תמיד מסוכנת.'),
        tip: 'מהדרים מודרניים מוסיפים הגנות כמו ‎-fstack-protector. לא מכבים אותן.', code: function () { return [fill('איזו פונקציה בטוחה יותר מ-strcpy כי היא מקבלת גודל?', ['strncpy', 'strlcpy', 'snprintf'], 'מגבילים את מספר התווים שמועתקים.')]; }, lab: function (L) { return [G.bits(L)]; } },
      { c: [['SIEM', 'מערכת שאוספת לוגים מכל הארגון למקום אחד, מנרמלת אותם ומתריעה על דפוסים חשודים.'], ['מה מחפשים?', 'הרבה התחברויות כושלות, התחברות משעה או ממדינה חריגה, שינוי הרשאות, תעבורה החוצה בכמות גדולה.', '09:14 LOGIN OK  dana   10.0.0.7\n03:02 LOGIN FAIL admin 91.200.3.77\n03:02 LOGIN FAIL admin 91.200.3.77\n03:03 LOGIN OK  admin 91.200.3.77']],
        q: [mc('מה החשוד בלוג?', ['כמה כישלונות ואז הצלחה של admin מכתובת חיצונית בלילה', 'דנה התחברה בבוקר', 'יש שעות בלוג', 'אין שום דבר חשוד'], 0, 'דפוס קלאסי של ניחוש סיסמה שהצליח.', '09:14 LOGIN OK  dana   10.0.0.7\n03:02 LOGIN FAIL admin 91.200.3.77\n03:02 LOGIN FAIL admin 91.200.3.77\n03:03 LOGIN OK  admin 91.200.3.77'), tf('SIEM אוסף לוגים ממקורות רבים למקום אחד', true, ''), mc('מה עושים קודם כשיש התראה אמיתית?', ['מאמתים ומתחילים תהליך Incident Response', 'מוחקים את הלוגים', 'מכבים את ה-SIEM', 'מחכים שבוע'], 0, '')],
        s: mc('יש 5,000 התראות ביום ורובן שווא. מה הפתרון?', ['לכוונן את החוקים ולתעדף לפי חומרה', 'לכבות את כל ההתראות', 'להתעלם', 'להעסיק 100 אנשים'], 0, 'עייפות התראות (Alert fatigue) מסוכנת בעצמה.'),
        tip: 'סנכרון שעונים (NTP) בכל המערכות חיוני. בלי זה אי אפשר לשחזר ציר זמן.', lab: function (L) { return [ORD.ir, G.firewall(L)]; } },
      { c: [['הנדסה חברתית', 'במקום לפרוץ מחשב, מרמים בן אדם: לחץ זמן, התחזות לסמכות, פיתוי.'], ['סימני פישינג', 'כתובת שולח מוזרה, דחיפות ("החשבון ייחסם!"), קישור שמוביל לדומיין אחר, בקשה לסיסמה או לקוד.']],
        q: [mc('מה הסימן הכי חשוד במייל?', ['קישור ל-paypa1-secure.com', 'ברכת שלום', 'לוגו', 'חתימה'], 0, 'אות 1 במקום l: דומיין מזויף.'), tf('בנק אמיתי יבקש ממך את הסיסמה במייל', false, ''), mc('מה עושים עם מייל חשוד?', ['מדווחים לצוות האבטחה ולא לוחצים', 'עונים ושואלים אם זה אמיתי', 'מעבירים לחברים', 'לוחצים כדי לבדוק'], 0, '')],
        s: mc('"המנכ"ל" שולח הודעה דחופה: תעביר 50,000 ₪ לספק חדש, אל תספר לאף אחד. מה עושים?', ['מאמתים בטלפון למספר מוכר', 'מעבירים מהר', 'עונים למייל ושואלים', 'מתעלמים בלי לדווח'], 0, 'BEC (Business Email Compromise). אימות בערוץ אחר.'),
        tip: 'MFA עמיד לפישינג (מפתחות FIDO2) מונע גניבת חשבון גם אם הסיסמה דלפה.', lab: function (L) { return [G.jsrun(L, 'isStrong')]; } },
      { c: [['OWASP Top 10', 'רשימת סיכוני האבטחה הנפוצים ביותר באפליקציות Web, מתעדכנת כל כמה שנים.'], ['הבולטים', 'Broken Access Control, כשלים קריפטוגרפיים, Injection, תצורה לא מאובטחת ורכיבים פגיעים.']],
        q: [mc('מה זה Broken Access Control?', ['משתמש מגיע למידע או פעולה שאסור לו', 'האתר איטי', 'שגיאת כתיב', 'אין אינטרנט'], 0, ''), tf('שימוש בספריות ישנות עם חולשות ידועות הוא סיכון ב-OWASP', true, ''), mc('איך מונעים Injection?', ['שאילתות עם פרמטרים ואימות קלט', 'צבע כהה', 'יותר RAM', 'שם קובץ ארוך'], 0, '')],
        s: mc('משתמש משנה בכתובת ‎/invoice/1001 ל-‎/invoice/1002 ורואה חשבונית של מישהו אחר. מה החולשה?', ['IDOR (Broken Access Control)', 'XSS', 'DDoS', 'MITM'], 0, 'בשרת חייבים לבדוק שהמשאב שייך למשתמש.'),
        tip: 'אף פעם לא סומכים על בדיקות בצד הלקוח. השרת חייב לבדוק הכול שוב.', lab: function (L) { return [G.sqlfix()]; } },
      { c: [['חומת אש', 'מסננת תעבורה לפי חוקים: מקור, יעד, פורט, פרוטוקול. Stateful זוכרת חיבורים פתוחים.'], ['Default Deny', 'החוק האחרון: חסום הכול. מאשרים רק את מה שצריך באמת.', 'allow tcp any -> web:443\nallow tcp 10.0.0.0/8 -> web:22\ndeny  any any']],
        q: [tf('סדר החוקים בחומת אש חשוב', true, 'בדרך כלל החוק הראשון שמתאים קובע.'), mc('מה העיקרון הנכון?', ['לחסום הכול ולאשר רק מה שצריך', 'לאשר הכול ולחסום מה שמסוכן', 'בלי חוקים', 'לחסום רק בלילה'], 0, ''), mc('איזה פורט צריך להיות פתוח לאתר HTTPS?', ['443', '23', '3389', '21'], 0, '')],
        s: mc('צריך לאפשר לאנשי IT גישת SSH לשרת. מה הכי נכון?', ['לפתוח 22 רק מכתובות ה-VPN הפנימיות', 'לפתוח 22 לכל העולם', 'לכבות את חומת האש', 'לפתוח את כל הפורטים'], 0, ''),
        tip: 'WAF (Web Application Firewall) מבין HTTP ויכול לחסום ניסיונות Injection, בנוסף לחומת האש הרגילה.', lab: function (L) { return [G.firewall(L), G.portscan()]; } },
      { c: [['ניתוח נוזקות', 'ניתוח סטטי: בודקים את הקובץ בלי להריץ (מחרוזות, ייבואים). ניתוח דינמי: מריצים בסביבה מבודדת ומתעדים.'], ['IOC', 'Indicators of Compromise: hash של קובץ, כתובות IP, דומיינים ומפתחות Registry שמעידים על הדבקה.']],
        q: [mc('איפה מריצים נוזקה לניתוח?', ['במכונה וירטואלית מבודדת (Sandbox)', 'במחשב של ההנהלה', 'בשרת הייצור', 'בטלפון האישי'], 0, ''), tf('Hash של קובץ יכול לשמש כ-IOC', true, ''), mc('מה זה Ransomware?', ['נוזקה שמצפינה קבצים ודורשת כופר', 'אנטי-וירוס', 'דפדפן', 'סוג של מקלדת'], 0, '')],
        s: mc('קבצים בשרת הקבצים הופכים ל-‎.locked אחד אחרי השני. מה עושים מיד?', ['מנתקים את השרת מהרשת כדי לעצור התפשטות', 'משלמים כופר', 'מוחקים את הגיבויים', 'מחכים'], 0, 'הכלה (Containment) קודם. גיבויים לא מקוונים מצילים.'),
        tip: 'כלל 3-2-1 לגיבויים: 3 עותקים, 2 סוגי מדיה, 1 מחוץ לאתר (ולא מחובר).', lab: function (L) { return [G.hash(), ORD.ir]; } },
      { c: [['DDoS', 'הצפת שירות בתעבורה מהרבה מקורות (Botnet) עד שהוא לא זמין למשתמשים אמיתיים.'], ['הפחתה', 'CDN ושירותי Scrubbing, הגבלת קצב, Anycast, וקיבולת עודפת. אין פתרון של מכונה אחת.']],
        q: [mc('מה ה-D הראשון ב-DDoS?', ['Distributed (מבוזר)', 'Direct', 'Digital', 'Data'], 0, ''), tf('Rate limiting עוזר מול מתקפות בשכבת האפליקציה', true, ''), mc('מה מבזר עומס בין שרתים בעולם?', ['CDN', 'USB', 'BIOS', 'IDE'], 0, '')],
        s: mc('האתר קורס בכל שעה בדיוק מאלפי כתובות שונות. מה הצעד הנכון?', ['להפעיל הגנת DDoS אצל ספק ה-CDN/ענן', 'לחסום כתובות ידנית אחת אחת', 'למחוק את האתר', 'לכבות את ה-DNS'], 0, ''),
        tip: 'מכינים Runbook מראש: מי מתקשר לספק, איך מפעילים הגנה ומה מודיעים ללקוחות.', lab: function (L) { return [G.firewall(L)]; } },
      { c: [['אבטחת Wi-Fi', 'WEP ו-WPA הישנים שבורים. היום משתמשים ב-WPA2 עם סיסמה חזקה, ועדיף WPA3.'], ['רשת ארגונית', 'WPA2/3-Enterprise עם 802.1X: כל משתמש מתחבר עם זהות משלו ולא עם סיסמה משותפת.']],
        q: [mc('איזה תקן הכי מאובטח?', ['WPA3', 'WEP', 'WPA', 'רשת פתוחה'], 0, ''), tf('רשת אורחים צריכה להיות מופרדת מהרשת הפנימית', true, ''), mc('מה זה Evil Twin?', ['נקודת גישה מזויפת עם אותו שם', 'נתב כפול', 'סוג כבל', 'גיבוי'], 0, '')],
        s: mc('בלובי של המשרד יש רשת "Office-Free-WiFi" שאף אחד לא הקים. מה זה כנראה?', ['Rogue AP / Evil Twin, צריך לדווח', 'שדרוג של הספק', 'רשת רגילה', 'באג בטלפון'], 0, ''),
        tip: 'WPS מאפשר לנחש PIN בקלות. מכבים אותו בנתב.', lab: function (L) { return [G.jsrun(L, 'isStrong')]; } },
      { c: [['IAM', 'Identity and Access Management: מי אתה (אימות) ומה מותר לך (הרשאה).'], ['עקרונות', 'Least Privilege, MFA, הפרדת תפקידים, וסקירת הרשאות קבועה. עובד שעזב, החשבון נסגר באותו יום.']],
        q: [mc('מה ההבדל בין Authentication ל-Authorization?', ['אימות = מי אתה, הרשאה = מה מותר לך', 'אותו דבר', 'הרשאה = מי אתה', 'אין הבדל'], 0, ''), tf('MFA מוסיף שכבת הגנה גם אם הסיסמה דלפה', true, ''), mc('מה זה RBAC?', ['הרשאות לפי תפקיד', 'סוג הצפנה', 'כבל רשת', 'סוג Cache'], 0, 'Role-Based Access Control.')],
        s: mc('מתכנת צריך גישה זמנית למסד הייצור לתיקון תקלה. מה הכי נכון?', ['גישה זמנית ומתועדת שפגה מעצמה', 'לתת לו סיסמת admin לתמיד', 'לשלוח סיסמה בצ\'אט', 'לכבות את ההרשאות'], 0, 'Just-in-Time access.'),
        tip: 'חשבונות שירות הם מטרה מועדפת. לתת להם הרשאות מינימליות ולסובב סודות.', lab: function (L) { return [G.chmod()]; } }
    ],
    node_4: [
      { c: [['דקורטורים', 'דקורטור הוא פונקציה שעוטפת פונקציה אחרת ומוסיפה לה התנהגות בלי לשנות אותה.', 'def log(fn):\n    def wrapper(*a):\n        print("calling", fn.__name__)\n        return fn(*a)\n    return wrapper\n\n@log\ndef hi(): return "hi"'], ['שימושים', 'מדידת זמן, Cache (‎@lru_cache), בדיקת הרשאות בשרתי Web.']],
        q: [mc('מה יודפס כשקוראים ל-hi()?', ['calling hi', 'hi', 'wrapper', 'כלום'], 0, 'ה-wrapper מדפיס לפני הקריאה.', '@log\ndef hi(): return "hi"\n\nhi()'), tf('‎@lru_cache שומר תוצאות של קריאות קודמות', true, ''), mc('מה מחזיר דקורטור?', ['פונקציה חדשה', 'מספר', 'מחרוזת תמיד', 'None תמיד'], 0, '')],
        s: mc('ב-API צריך לבדוק הרשאת admin ב-20 פונקציות. מה הכי נקי?', ['דקורטור ‎@require_admin', 'להעתיק את הבדיקה 20 פעם', 'לא לבדוק', 'משתנה גלובלי'], 0, ''),
        tip: 'השתמש ב-functools.wraps בתוך דקורטור כדי לשמור על השם והתיעוד של הפונקציה המקורית.', code: function () { return [tiles('הוסף Cache לפונקציה', ['@lru_cache', 'def', 'fib(n):'], ['@log', 'class'], '')]; }, lab: function (L) { return [G.trace(L, true)]; } },
      { c: [['requests', 'הספרייה הנפוצה לשליחת בקשות HTTP בפייתון.', 'import requests\nr = requests.get("https://api.example.com/status", timeout=5)\nprint(r.status_code)'], ['עבודה נכונה', 'תמיד timeout, בדיקת status_code, ואימות תעודות (verify=True, ברירת המחדל).']],
        q: [mc('מה בודק אם הבקשה הצליחה?', ['r.status_code', 'r.color', 'r.size', 'r.name'], 0, ''), tf('verify=False בטוח לשימוש בייצור', false, 'זה מבטל אימות תעודה וחושף ל-MITM.'), mc('למה חשוב timeout?', ['כדי שהתוכנה לא תיתקע לנצח', 'כדי להצפין', 'כדי לחסוך דיסק', 'לא חשוב'], 0, '')],
        s: mc('סקריפט שבודק 500 אתרים נתקע לשעות. מה התיקון הראשון?', ['להוסיף timeout לכל בקשה', 'לקנות שרת', 'למחוק את הסקריפט', 'להוסיף print'], 0, ''),
        tip: 'requests.Session() משתמש מחדש בחיבורים, וזה הרבה יותר מהיר בהרבה בקשות.', code: function () { return [tiles('שלח בקשת GET עם timeout', ['requests.get(url,', 'timeout=5)'], ['verify=False)', 'requests.delete(url,'], '')]; }, lab: function (L) { return [G.jsrun(L, 'isValidPort')]; } },
      { c: [['os ו-subprocess', 'המודולים os ו-pathlib עובדים עם קבצים ותיקיות. subprocess מריץ פקודות.', 'from pathlib import Path\nfor f in Path("/var/log").glob("*.log"):\n    print(f.name, f.stat().st_size)'], ['זהירות', 'לא מעבירים קלט של משתמש ל-shell=True. מעבירים רשימת ארגומנטים.']],
        q: [mc('מה הדרך הבטוחה להריץ פקודה?', ['subprocess.run(["ls", path])', 'os.system("ls " + path)', 'eval(path)', 'exec(path)'], 0, 'רשימה מונעת Command Injection.'), tf('shell=True עם קלט משתמש מסוכן', true, ''), mc('מה עושה Path("/tmp").glob("*.txt")?', ['מוצא את כל קבצי ה-txt בתיקייה', 'מוחק אותם', 'יוצר קובץ', 'מצפין'], 0, '')],
        s: mc('סקריפט ניקוי מוחק קבצים ישנים. מה חשוב לבדוק לפני שמריצים בייצור?', ['להריץ קודם במצב dry-run שרק מדפיס', 'להריץ ישר כ-root', 'לא לבדוק', 'למחוק הכול'], 0, ''),
        tip: 'שימוש ב-shlex.quote אם חייבים לבנות מחרוזת פקודה.', code: function (L) { return [G.pyOut(L)]; }, lab: function (L) { return [G.chmod(), G.trace(L, true)]; } },
      { c: [['Pandas', 'ספרייה לניתוח נתונים בטבלאות (DataFrame), כמו Excel בקוד.', 'import pandas as pd\ndf = pd.read_csv("logins.csv")\nprint(df[df.status == "FAIL"].groupby("ip").size())'], ['למה זה שימושי באבטחה?', 'מסננים ומקבצים מיליוני שורות לוג בשניות, למשל לספור כישלונות לפי IP.']],
        q: [mc('מה עושה groupby("ip").size()?', ['סופר שורות לכל IP', 'מוחק כתובות', 'ממיין לפי שם', 'מצפין'], 0, ''), tf('DataFrame הוא טבלה עם עמודות ושורות', true, ''), mc('איך קוראים קובץ CSV?', ['pd.read_csv', 'pd.open', 'pd.load_text', 'pd.csv()'], 0, '')],
        s: mc('צריך למצוא את 10 הכתובות עם הכי הרבה התחברויות כושלות. מה מתאים?', ['groupby + size + nlargest(10)', 'לולאה ידנית שורה שורה', 'לפתוח ב-Notepad', 'אי אפשר'], 0, ''),
        tip: 'df.describe() נותן סטטיסטיקה מהירה על כל העמודות המספריות.', code: function (L) { return [G.pyOut(L)]; }, lab: function (L) { return [G.sorter(L)]; } },
      { c: [['FastAPI', 'Framework מהיר לבניית API בפייתון, עם בדיקת סוגים ותיעוד אוטומטי.', 'from fastapi import FastAPI\napp = FastAPI()\n\n@app.get("/health")\ndef health():\n    return {"ok": True}'], ['אבטחה', 'Pydantic מאמת קלט. מוסיפים אימות (OAuth2/JWT), CORS מוגבל והגבלת קצב.']],
        q: [mc('מה מגדיר ‎@app.get("/health")?', ['נתיב GET בכתובת ‎/health', 'משתנה גלובלי', 'מחלקה', 'בדיקה'], 0, ''), tf('Pydantic עוזר לאמת קלט', true, ''), mc('איפה התיעוד האוטומטי של FastAPI?', ['‎/docs', '‎/admin', '‎/root', '‎/secret'], 0, '')],
        s: mc('API פנימי פתוח לאינטרנט בלי אימות. מה עושים?', ['מוסיפים אימות ומגבילים גישה', 'משנים את הפורט', 'מוחקים את /docs בלבד', 'כלום'], 0, 'Security through obscurity לא מספיק.'),
        tip: 'Depends() ב-FastAPI הוא דרך נקייה להוסיף בדיקת הרשאות לכל נתיב.', code: function () { return [tiles('הגדר נתיב POST', ['@app.post("/login")', 'def', 'login(body):'], ['@app.get', 'class'], '')]; }, lab: function (L) { return [G.jsrun(L, 'isValidPort')]; } },
      { c: [['Multiprocessing', 'בגלל ה-GIL, Threads בפייתון לא מריצים קוד פייתון במקביל באמת. multiprocessing פותח תהליכים נפרדים.'], ['מתי מה?', 'עבודה על רשת/דיסק (I/O): Threads או asyncio. חישוב כבד (CPU): multiprocessing.']],
        q: [mc('מה מתאים לחישוב hash של מיליון קבצים?', ['multiprocessing', 'Thread יחיד', 'time.sleep', 'print'], 0, 'עבודת CPU.'), tf('ה-GIL מונע משני Threads להריץ קוד פייתון באותו רגע', true, ''), mc('מה מתאים להורדת 1,000 דפים?', ['asyncio או Threads', 'multiprocessing בלבד', 'לולאה רגילה', 'אף אחד'], 0, 'עבודת I/O.')],
        s: mc('סקריפט חישובי משתמש רק בליבה אחת מתוך 16. מה לעשות?', ['Pool של תהליכים', 'עוד Threads', 'להחליף מסך', 'להוסיף RAM'], 0, ''),
        tip: 'concurrent.futures נותן ממשק אחיד גם ל-Threads וגם לתהליכים.', code: function (L) { return [G.pyOut(L)]; }, lab: function (L) { return [G.trace(L, true)]; } },
      { c: [['סורק פורטים', 'סורק מנסה להתחבר לכל פורט. אם החיבור מצליח, הפורט פתוח.', 'import socket\ns = socket.socket()\ns.settimeout(0.5)\nopen_ = s.connect_ex(("127.0.0.1", 22)) == 0'], ['אתיקה', 'סורקים רק מערכות שלך או שיש לך הרשאה כתובה לבדוק. סריקה של אחרים יכולה להיות עבירה.']],
        q: [mc('מה מחזיר connect_ex כשהחיבור מצליח?', ['0', '1', 'True', '-1'], 0, ''), tf('מותר לסרוק כל שרת באינטרנט', false, 'צריך הרשאה.'), mc('למה settimeout?', ['כדי לא לחכות הרבה לפורט סגור', 'כדי להצפין', 'כדי לפתוח פורט', 'לא צריך'], 0, '')],
        s: mc('מנהל רשת רוצה לדעת אילו שירותים חשופים בשרתים של הארגון. מה הכי נכון?', ['סריקה מתוזמנת ומאושרת והשוואה לרשימה המותרת', 'לנחש', 'לחכות לתקיפה', 'לשאול בפורום'], 0, ''),
        tip: 'הדרך הנכונה: Inventory של מה אמור להיות פתוח, והתראה על כל שינוי.', code: function () { return [G.hosts(1)]; }, lab: function (L) { return [G.portscan()]; } },
      { c: [['bytes ו-struct', 'bytes הוא רצף בתים. struct ממיר בין מספרים לבתים בפורמט קבוע, כמו בכותרות של פרוטוקולים.', 'import struct\nstruct.pack(">H", 443)  # b"\\x01\\xbb"'], ['פעולות ביטים', '<code>&</code> AND, <code>|</code> OR, <code>^</code> XOR, <code>&lt;&lt;</code> הזזה שמאלה.']],
        q: [num('מה התוצאה של 6 & 3?', 2, [7, 5, 1], '110 AND 011 = 010.'), num('מה התוצאה של 6 ^ 3?', 5, [7, 2, 1], '110 XOR 011 = 101.'), num('מה התוצאה של 1 << 4?', 16, [4, 8, 5], 'הזזה של 4 = כפל ב-16.')],
        s: mc('צריך לפענח כותרת של פרוטוקול רשת בינארי. מה הכי מתאים?', ['struct.unpack', 'split(",")', 'regex על טקסט', 'eval'], 0, ''),
        tip: '‎">"‎ ב-struct זה Big-Endian, סדר הבתים המקובל ברשת (Network byte order).', code: function (L) { return [G.binToDec(L), G.decToHex(L)]; }, lab: function (L) { return [G.bits(L)]; } },
      { c: [['סביבות וירטואליות', 'venv יוצר סביבה נפרדת לכל פרויקט, עם גרסאות ספריות משלו.', 'python -m venv .venv\nsource .venv/bin/activate\npip install -r requirements.txt'], ['שרשרת אספקה', 'נועלים גרסאות (requirements / lock), בודקים חבילות לפני התקנה, וסורקים חולשות ידועות.']],
        q: [mc('איך יוצרים סביבה?', ['python -m venv .venv', 'pip make env', 'venv start', 'python env'], 0, ''), tf('Typosquatting זה חבילה זדונית עם שם דומה לחבילה מוכרת', true, 'למשל reqeusts במקום requests.'), mc('מה עושה pip install -r requirements.txt?', ['מתקין את כל הספריות מהרשימה', 'מוחק ספריות', 'מעדכן את פייתון', 'יוצר venv'], 0, '')],
        s: mc('מפתח רוצה להתקין חבילה לא מוכרת עם 3 הורדות. מה לעשות?', ['לבדוק את הקוד והמקור לפני התקנה', 'להתקין כ-root', 'להתקין בייצור', 'לא משנה'], 0, ''),
        tip: 'pip-audit בודק את החבילות שלך מול מאגר חולשות ידועות.', code: function () { return [tiles('צור והפעל סביבה וירטואלית', ['python', '-m', 'venv', '.venv'], ['pip', 'install'], '')]; }, lab: function (L) { return [ORD.cicd]; } },
      { c: [['איטרטורים', 'אובייקט שמחזיר ערך אחד בכל פעם עם next(). לולאת for משתמשת בזה מאחורי הקלעים.'], ['גנרטורים', 'פונקציה עם yield מייצרת ערכים לפי דרישה, בלי לטעון הכול לזיכרון. מושלם לקבצי לוג ענקיים.', 'def lines(path):\n    with open(path) as f:\n        for line in f:\n            yield line.strip()']],
        q: [mc('מה היתרון של גנרטור לקובץ של 50GB?', ['קורא שורה אחת בכל פעם וחוסך זיכרון', 'מהיר פי 1000 תמיד', 'מצפין את הקובץ', 'אין יתרון'], 0, ''), num('מה ידפיס הקוד?', 2, [1, 3, 0], 'כל next מתקדם ל-yield הבא.', 'def g():\n    yield 1\n    yield 2\n    yield 3\nit = g()\nnext(it)\nprint(next(it))'), tf('אפשר לעבור על גנרטור פעמיים מההתחלה בלי ליצור אותו מחדש', false, 'הוא נגמר אחרי מעבר אחד.')],
        s: mc('סקריפט שקורא לוג ענק עם readlines() קורס על חוסר זיכרון. מה התיקון?', ['לעבור על הקובץ שורה שורה / גנרטור', 'להוסיף RAM', 'לפצל ידנית', 'לדחוס'], 0, ''),
        tip: 'Generator expression בסוגריים עגולים (x for x in ...) חוסך זיכרון לעומת list comprehension.', code: function (L) { return [G.pyOut(L)]; }, lab: function (L) { return [G.trace(L, true)]; } }
    ],
    node_5: [
      { c: [['Event Loop', 'JS רצה ב-Thread אחד. ה-Event Loop מריץ קוד סינכרוני, אחר כך Microtasks (Promises), ואז Macrotasks (setTimeout).'], ['V8', 'המנוע של Chrome ו-Node. מהדר JS לקוד מכונה בזמן ריצה (JIT).', "console.log('A');\nsetTimeout(() => console.log('B'));\nPromise.resolve().then(() => console.log('C'));\nconsole.log('D');"]],
        q: [tf('setTimeout עם 0 רץ לפני Promise.then', false, 'Microtasks קודמים.'), mc('כמה Threads מריצים את קוד ה-JS שלך בדפדפן (בלי Workers)?', ['1', '2', '4', 'כמספר הליבות'], 0, ''), mc('מה חוסם את ה-Event Loop?', ['לולאה סינכרונית ארוכה', 'await fetch', 'setTimeout', 'Promise'], 0, '')],
        s: mc('שרת Node מפסיק לענות כשמישהו מעלה קובץ JSON ענק. למה?', ['JSON.parse סינכרוני חוסם את ה-Event Loop', 'הדיסק מלא', 'בעיית DNS', 'אין סיבה'], 0, 'מגבילים גודל גוף בקשה ומעבירים עבודה כבדה ל-Worker.'),
        tip: 'Worker Threads מאפשרים חישוב כבד בלי לחסום את השרת.', code: function () { return [G.eventLoop()]; }, lab: function (L) { return [G.eventLoop(), G.jsrun(L, 'sumArray')]; } },
      { c: [['שרת Node מאובטח', 'Helmet מוסיף כותרות אבטחה, מגבילים גודל בקשות וקצב, ולא חושפים stack trace למשתמש.'], ['סודות', 'סיסמאות ומפתחות במשתני סביבה או ב-Secrets Manager, לא בקוד.', 'app.use(helmet());\napp.use(express.json({ limit: "100kb" }));']],
        q: [mc('מה עושה helmet()?', ['מוסיף כותרות HTTP של אבטחה', 'מצפין את מסד הנתונים', 'מאיץ את השרת', 'יוצר משתמשים'], 0, ''), tf('מותר להחזיר למשתמש את ה-stack trace המלא בשגיאה', false, 'זה חושף מבנה פנימי.'), mc('איפה שומרים מפתח API?', ['משתנה סביבה', 'בקוד', 'בקובץ ציבורי', 'בתגובה ל-API'], 0, '')],
        s: mc('npm audit מראה חולשה קריטית בספרייה. מה עושים?', ['מעדכנים לגרסה מתוקנת ובודקים', 'מתעלמים', 'מוחקים את package.json', 'מכבים את השרת לתמיד'], 0, ''),
        tip: 'הרץ את Node כמשתמש לא-root, ועדיף בתוך קונטיינר עם הרשאות מינימליות.', lab: function (L) { return [G.jsrun(L, 'isValidPort'), G.firewall(L)]; } },
      { c: [['WebSockets', 'חיבור דו-כיווני קבוע בין דפדפן לשרת. מושלם לצ\'אט, משחקים והתראות חיות.', 'const ws = new WebSocket("wss://chat.example.com");\nws.onmessage = e => show(e.data);'], ['אבטחה', 'תמיד wss (מוצפן), אימות בהתחברות, בדיקת Origin, ואימות כל הודעה נכנסת.']],
        q: [mc('מה ההבדל בין ws ל-wss?', ['wss מוצפן ב-TLS', 'wss מהיר יותר', 'ws חדש יותר', 'אין הבדל'], 0, ''), tf('WebSocket מאפשר לשרת לשלוח הודעה בלי שהלקוח ביקש', true, ''), mc('מה מתאים לצ\'אט בזמן אמת?', ['WebSocket', 'מייל', 'FTP', 'קובץ CSV'], 0, '')],
        s: mc('הודעות מהצ\'אט מוצגות עם innerHTML, ומישהו שלח תגית script. מה הבעיה?', ['XSS. צריך להציג כטקסט (textContent)', 'אין בעיה', 'בעיית רשת', 'הגופן'], 0, ''),
        tip: 'מוסיפים Heartbeat (ping/pong) כדי לזהות חיבורים מתים.', lab: function (L) { return [G.jsrun(L, 'escapeHtml')]; } },
      { c: [['JWT', 'אסימון חתום בשלושה חלקים: header.payload.signature. השרת בודק את החתימה ולא צריך לשמור Session.'], ['זהירות', 'ה-payload רק מקודד (Base64), לא מוצפן! לא שמים בו סודות. בודקים חתימה, תוקף (exp) ואלגוריתם.']],
        q: [tf('אפשר לקרוא את ה-payload של JWT בלי המפתח', true, 'הוא רק Base64.'), mc('מה מונע מהמשתמש לשנות את ה-JWT?', ['החתימה', 'ה-Base64', 'אורך האסימון', 'שם השדה'], 0, ''), mc('איפה בטוח יותר לשמור Session בדפדפן?', ['עוגייה HttpOnly + Secure', 'localStorage', 'בכתובת ה-URL', 'בשם החלון'], 0, 'JS לא יכול לקרוא HttpOnly, וזה מגן מ-XSS.')],
        s: mc('ספרייה מקבלת JWT עם alg: "none". מה הבעיה?', ['אפשר לזייף אסימון בלי חתימה', 'זה איטי', 'אין בעיה', 'זה רק עיצוב'], 0, 'תמיד מגדירים במפורש אילו אלגוריתמים מותרים.'),
        tip: 'אסימון גישה קצר-מועד + Refresh Token מאפשר לבטל גישה מהר.', code: function () { return [num('מכמה חלקים (מופרדים בנקודה) מורכב JWT?', 3, [2, 4, 5], 'header.payload.signature')]; }, lab: function (L) { return [G.hash()]; } },
      { c: [['DOM', 'ה-DOM הוא העץ של האלמנטים בדף. JS יכול לקרוא ולשנות אותו.', 'const el = document.querySelector("#msg");\nel.textContent = userInput; // בטוח'], ['React', 'React מנהל את ה-DOM בשבילך, ומקודד טקסט אוטומטית. dangerouslySetInnerHTML עוקף את ההגנה.']],
        q: [mc('מה בטוח להצגת קלט של משתמש?', ['textContent', 'innerHTML', 'document.write', 'eval'], 0, ''), tf('React מקודד טקסט אוטומטית ב-JSX', true, ''), mc('מה עושה querySelector?', ['מוצא את האלמנט הראשון שמתאים לבורר', 'מוחק אלמנט', 'יוצר CSS', 'שולח בקשה'], 0, '')],
        s: mc('מפתח משתמש ב-dangerouslySetInnerHTML להציג תגובות של משתמשים. מה ההמלצה?', ['לנקות עם ספרייה כמו DOMPurify או להציג כטקסט', 'להשאיר', 'להוסיף CSS', 'לשנות שם'], 0, ''),
        tip: 'Content Security Policy (CSP) היא שכבת הגנה נוספת שחוסמת סקריפטים לא מורשים.', code: function (L) { return [G.jsOut(L)]; }, lab: function (L) { return [G.jsrun(L, 'escapeHtml')]; } },
      { c: [['חבילת NPM', 'package.json מגדיר שם, גרסה, תלויות וסקריפטים. מפרסמים עם npm publish.'], ['Semantic Versioning', 'MAJOR.MINOR.PATCH: שינוי שובר, תכונה חדשה, תיקון באג. ‎^1.2.3 מאפשר עדכוני MINOR ו-PATCH.']],
        q: [mc('מעבר מ-2.4.1 ל-3.0.0 אומר…', ['שינוי שובר תאימות', 'תיקון באג', 'שינוי בתיעוד בלבד', 'כלום'], 0, ''), tf('סקריפט postinstall רץ אוטומטית בהתקנה', true, 'ולכן חבילה זדונית יכולה להריץ קוד.'), mc('מה נועל גרסאות מדויקות?', ['package-lock.json', 'README', '.gitignore', 'index.js'], 0, '')],
        s: mc('חבילה פופולרית קיבלה גרסה חדשה שמגנבת משתני סביבה. מה מגן?', ['קובץ Lock, בדיקת שינויים ו-npm ci', 'npm install בלי Lock', 'להריץ כ-root', 'כלום'], 0, 'Supply chain attack.'),
        tip: 'npm ci מתקין בדיוק לפי ה-Lock. מתאים ל-CI.', lab: function (L) { return [G.jsrun(L, 'uniq')]; } },
      { c: [['כלי תקשורת פנימיים', 'בוטים ל-Slack, Webhooks ו-Dashboards מחברים מערכות ומתריעים לצוות.'], ['אבטחת Webhook', 'מאמתים חתימה (HMAC) של כל בקשה נכנסת, כדי לוודא שהיא באמת מהשירות.']],
        q: [mc('איך מוודאים ש-Webhook באמת נשלח מהשירות?', ['בדיקת חתימת HMAC', 'בדיקת צבע', 'בדיקת אורך', 'לא בודקים'], 0, ''), tf('כתובת Webhook סודית מספיקה כהגנה יחידה', false, ''), mc('מה עושה Webhook?', ['שולח בקשת HTTP כשקורה אירוע', 'מוחק קבצים', 'מצפין דיסק', 'מנקה Cache'], 0, '')],
        s: mc('טוקן של בוט Slack נמצא במאגר ציבורי. מה עושים?', ['מבטלים ומנפיקים טוקן חדש מיד', 'מוחקים את המאגר וזהו', 'מחכים', 'משנים את שם הבוט'], 0, ''),
        tip: 'משווים חתימות עם השוואה בזמן קבוע (timingSafeEqual) ולא עם ===.', lab: function (L) { return [G.hash()]; } },
      { c: [['תכנות פונקציונלי', 'פונקציות טהורות (אותו קלט, אותו פלט, בלי תופעות לוואי) וללא שינוי נתונים (Immutability).'], ['map, filter, reduce', 'הכלים הבסיסיים לעבודה עם מערכים בלי לולאות ידניות.', 'const total = [5, 10, 20]\n  .filter(x => x > 5)\n  .reduce((a, b) => a + b, 0); // 30']],
        q: [num('מה הערך של total?', 30, [35, 20, 10], 'filter משאיר 10 ו-20, ו-reduce מחבר.', 'const total = [5, 10, 20]\n  .filter(x => x > 5)\n  .reduce((a, b) => a + b, 0);'), tf('פונקציה טהורה יכולה לשנות משתנה גלובלי', false, ''), mc('מה מחזירה map?', ['מערך חדש באותו אורך', 'מספר', 'את המערך המקורי משונה', 'undefined'], 0, '')],
        s: mc('באג מוזר: פונקציה משנה מערך שהועבר אליה וזה שובר מקום אחר. מה הפתרון?', ['להחזיר עותק חדש במקום לשנות', 'להוסיף setTimeout', 'להשתמש ב-var', 'אין פתרון'], 0, ''),
        tip: 'structuredClone() יוצר עותק עמוק של אובייקט.', code: function (L) { return [G.jsOut(L)]; }, lab: function (L) { return [G.jsrun(L, 'sumArray')]; } },
      { c: [['דליפות זיכרון', 'זיכרון שלא משתחרר כי עדיין יש אליו הפניה: Event listeners שלא הוסרו, טיימרים, Cache שגדל בלי גבול.'], ['איתור', 'בכלי המפתחים: לשונית Memory, Heap snapshot, והשוואה בין שתי תמונות.']],
        q: [mc('מה גורם לדליפה נפוצה?', ['addEventListener בלי removeEventListener', 'const', 'console.log אחד', 'CSS'], 0, ''), tf('Garbage Collector משחרר אובייקט שעדיין יש אליו הפניה', false, ''), mc('איזה כלי מראה את צריכת הזיכרון?', ['DevTools → Memory', 'Notepad', 'ping', 'DNS'], 0, '')],
        s: mc('אפליקציה עמוד-יחיד מאטה אחרי שעה של שימוש. מה לבדוק?', ['Heap snapshots ו-listeners שלא נוקו', 'את הגופן', 'את ה-DNS', 'את הכבל'], 0, ''),
        tip: 'WeakMap מאפשר לשמור מידע על אובייקט בלי למנוע ממנו להשתחרר.', lab: function (L) { return [G.trace(L)]; } },
      { c: [['HTTP/2', 'Multiplexing: הרבה בקשות על חיבור אחד, דחיסת כותרות.'], ['HTTP/3', 'רץ מעל QUIC (UDP). חיבור מהיר יותר, ואיבוד חבילה לא עוצר את כל הזרמים.']],
        q: [mc('על איזה פרוטוקול רץ HTTP/3?', ['QUIC מעל UDP', 'TCP', 'FTP', 'SMTP'], 0, ''), tf('HTTP/3 מוצפן תמיד', true, 'QUIC כולל TLS 1.3.'), mc('מה זה Head-of-line blocking?', ['חבילה אבודה מעכבת את כל מה שאחריה', 'שרת כבוי', 'DNS איטי', 'מסך שחור'], 0, '')],
        s: mc('משתמשים בסלולר מתלוננים על אתר איטי ברשת לא יציבה. מה עשוי לעזור?', ['להפעיל HTTP/3 ב-CDN', 'להגדיל תמונות', 'לבטל HTTPS', 'להוסיף פונטים'], 0, ''),
        tip: 'בכלי המפתחים, עמודת Protocol בלשונית Network מראה h2 או h3.', lab: function (L) { return [ORD.tls]; } }
    ],
    node_6: [
      { c: [['הצפנה סימטרית', 'אותו מפתח מצפין ומפענח. AES הוא התקן העולמי, ו-AES-256 משתמש במפתח של 256 ביט.'], ['מצבי פעולה', 'ECB לא בטוח (בלוקים זהים → פלט זהה). משתמשים ב-GCM שגם מצפין וגם מאמת.']],
        q: [mc('איזה מצב AES מומלץ?', ['GCM', 'ECB', 'בלי מצב', 'ROT13'], 0, ''), tf('בהצפנה סימטרית אותו מפתח מצפין ומפענח', true, ''), num('כמה בתים יש במפתח של 256 ביט?', 32, [256, 16, 64], '256 ÷ 8.')],
        s: mc('מפתח AES שמור בקוד של אפליקציית המובייל. מה הבעיה?', ['כל מי שיפרק את האפליקציה ימצא אותו', 'אין בעיה', 'זה איטי', 'זה גדול מדי'], 0, ''),
        tip: 'אל תמציא הצפנה. השתמש בספריות מוכרות כמו libsodium.', code: function (L) { return [G.decToHex(L)]; }, lab: function (L) { return [G.caesar(), G.bits(L)]; } },
      { c: [['הצפנה אסימטרית', 'זוג מפתחות: ציבורי (משתפים עם כולם) ופרטי (שומרים בסוד). מה שהוצפן בציבורי נפתח רק בפרטי.'], ['RSA', 'מבוסס על הקושי לפרק מכפלה של שני ראשוניים גדולים. מפתחות של 2048 ביט ומעלה.']],
        q: [mc('עם איזה מפתח מצפינים הודעה לדנה?', ['המפתח הציבורי של דנה', 'המפתח הפרטי של דנה', 'המפתח הפרטי שלי', 'בלי מפתח'], 0, ''), tf('את המפתח הפרטי שולחים לכולם', false, ''), mc('מה גודל מפתח RSA מינימלי מומלץ היום?', ['2048 ביט', '512 ביט', '64 ביט', '8 ביט'], 0, '')],
        s: mc('למה מצפינים קובץ גדול ב-AES ורק את מפתח ה-AES ב-RSA?', ['RSA איטי מאוד לכמויות גדולות', 'RSA לא עובד על קבצים', 'אין סיבה', 'AES ציבורי'], 0, 'זו הצפנה היברידית.'),
        tip: 'Ed25519 / ECC נותנים אבטחה דומה עם מפתחות קצרים בהרבה.', code: function () { return [num('אם p=3 ו-q=11, מה n = p × q?', 33, [14, 30, 36], 'ב-RSA n הוא מכפלת שני הראשוניים.')]; }, lab: function (L) { return [G.caesar()]; } },
      { c: [['Hash', 'פונקציה חד-כיוונית: כל קלט → טביעת אצבע באורך קבוע. שינוי ביט אחד משנה הכול.', 'sha256("hello") = 2cf24dba…\nsha256("hellp") = 3f6b8b…'], ['חתימה דיגיטלית', 'חותמים על ה-Hash עם המפתח הפרטי. כל אחד מאמת עם הציבורי. זה מוכיח מקור ושלמות.']],
        q: [tf('אפשר לשחזר את הקלט מתוך ה-Hash', false, ''), mc('עם מה מאמתים חתימה דיגיטלית?', ['המפתח הציבורי של החותם', 'המפתח הפרטי', 'סיסמה', 'ה-Hash בלבד'], 0, ''), mc('איך שומרים סיסמאות?', ['Hash איטי עם Salt (bcrypt/Argon2)', 'טקסט רגיל', 'MD5 בלי Salt', 'Base64'], 0, '')],
        s: mc('מורידים קובץ התקנה, והאתר מפרסם את ה-SHA-256 שלו. למה?', ['כדי לוודא שהקובץ לא שונה בדרך', 'כדי להאיץ את ההורדה', 'לעיצוב', 'אין סיבה'], 0, ''),
        tip: 'MD5 ו-SHA-1 שבורים להתנגשויות. משתמשים ב-SHA-256 ומעלה.', lab: function (L) { return [G.hash()]; } },
      { c: [['Diffie-Hellman', 'שני צדדים מסכימים על מפתח סודי משותף דרך ערוץ פתוח, בלי לשלוח את המפתח עצמו.'], ['איך?', 'מספרים ציבוריים g ו-p. כל צד בוחר סוד, שולח g^סוד mod p, ושניהם מגיעים לאותו מפתח.', 'g = 5, p = 23\nAlice: a = 6 → A = 5^6 mod 23 = 8\nBob:   b = 15 → B = 5^15 mod 23 = 19\nKey = B^a mod 23 = A^b mod 23 = 2']],
        q: [tf('ב-DH המפתח הסודי עצמו נשלח ברשת', false, ''), num('מה 5^2 mod 23?', 2, [25, 10, 3], '25 פחות 23.'), mc('ממה DH לבד לא מגן?', ['MITM בלי אימות זהות', 'האזנה פסיבית', 'אין לו חולשות', 'Cache'], 0, 'לכן משלבים אותו עם תעודות או חתימות.')],
        s: mc('למה TLS משתמש ב-DH זמני (Ephemeral) בכל חיבור?', ['Forward Secrecy: דליפת מפתח עתידית לא חושפת תעבורה ישנה', 'זה מהיר יותר', 'אין סיבה', 'עיצוב'], 0, ''),
        tip: 'X25519 היא הגרסה המודרנית של DH על עקומים אליפטיים.', code: function (L) { var g = 3, p = 7, a = ri(2, 5), A = Math.pow(g, a) % p; return [num('g=3, p=7, a=' + a + '. מה A = g^a mod p?', A, [Math.pow(g, a), a * g % p, (A + 1) % p], '3^' + a + ' = ' + Math.pow(g, a) + ', ושארית החלוקה ב-7 היא ' + A + '.')]; }, lab: function (L) { return [G.bits(L)]; } },
      { c: [['TLS', 'הפרוטוקול שמאחורי ה-S ב-HTTPS. מספק הצפנה, שלמות ואימות של השרת.'], ['תעודות', 'רשות אישורים (CA) חותמת על תעודה שמקשרת דומיין למפתח ציבורי. הדפדפן סומך על רשימת CA מובנית.']],
        q: [mc('מה מאמת התעודה?', ['שהשרת באמת שייך לדומיין', 'מהירות האתר', 'את הסיסמה שלך', 'את הגופן'], 0, ''), tf('TLS 1.0 עדיין מומלץ', false, 'משתמשים ב-1.2 ו-1.3.'), mc('מי חותם על תעודות?', ['CA - רשות אישורים', 'הדפדפן', 'המשתמש', 'ה-DNS'], 0, '')],
        s: mc('התעודה של האתר פגה בלילה והאתר מציג אזהרה. מה מונע את זה בעתיד?', ['חידוש אוטומטי (למשל ACME / Let\'s Encrypt) והתראה', 'לבטל HTTPS', 'להגיד למשתמשים להתעלם', 'כלום'], 0, ''),
        tip: 'בודקים תצורת TLS עם כלים כמו SSL Labs.', lab: function (L) { return [ORD.tls]; } },
      { c: [['כשלי מפתחות', 'רוב הפריצות להצפנה לא שוברות את המתמטיקה, אלא את ניהול המפתחות: מפתח בקוד, ב-Git, אקראיות חלשה.'], ['ניהול נכון', 'KMS / HSM, הרשאות מינימליות, סיבוב מפתחות קבוע, ואקראיות קריפטוגרפית (crypto.getRandomValues).']],
        q: [mc('מה מתאים ליצירת מפתח?', ['crypto.getRandomValues', 'Math.random', 'תאריך היום', 'שם המשתמש'], 0, ''), tf('מפתח שנמחק מהקוד אחרי commit כבר לא חשוף', false, 'הוא נשאר בהיסטוריית Git.'), mc('מה זה Key Rotation?', ['החלפת מפתחות באופן קבוע', 'סיבוב השרת', 'דחיסת מפתח', 'מחיקת לוגים'], 0, '')],
        s: mc('מפתח הצפנה של המסד נמצא בגיבוי שדלף. מה עושים?', ['מסובבים מפתח ומצפינים מחדש', 'מתעלמים', 'משנים שם לקובץ', 'מוחקים את הגיבוי בלבד'], 0, ''),
        tip: 'Envelope encryption: מפתח נתונים מוצפן במפתח ראשי שלא עוזב את ה-KMS.', lab: function (L) { return [G.caesar()]; } },
      { c: [['בלוקצ\'יין', 'רשימה של בלוקים, שכל אחד מכיל את ה-Hash של הקודם. שינוי בבלוק ישן שובר את כל השרשרת.'], ['Proof of Work', 'כדי להוסיף בלוק צריך למצוא nonce שנותן Hash עם תחילית מסוימת. קשה למצוא, קל לבדוק.']],
        q: [tf('שינוי בלוק ישן משנה את ה-Hash של כל הבלוקים שאחריו', true, ''), mc('מה הופך את PoW לקשה?', ['צריך לנסות הרבה nonces', 'צריך סיסמה', 'צריך מסך גדול', 'צריך אישור'], 0, ''), mc('מה המשמעות של "מבוזר"?', ['אין שרת מרכזי אחד', 'הכול בשרת אחד', 'מוצפן', 'מהיר'], 0, '')],
        s: mc('לקוח רוצה "בלוקצ\'יין" לרשימת עובדים פנימית. מה השאלה הראשונה?', ['האם באמת אין צד מרכזי שסומכים עליו? אם יש, מסד רגיל עדיף', 'כמה ביטקוין', 'איזה צבע', 'איזה מסך'], 0, ''),
        tip: 'Smart contracts הם קוד שאי אפשר לתקן אחרי פריסה. ביקורת קוד חיונית.', lab: function (L) { return [G.hash()]; } },
      { c: [['הצפנה הומומורפית', 'מאפשרת לחשב על נתונים מוצפנים בלי לפענח אותם. התוצאה, אחרי פענוח, נכונה.'], ['שימושים', 'ניתוח נתונים רפואיים בענן בלי שהענן יראה אותם. עדיין איטי מאוד לעומת חישוב רגיל.']],
        q: [tf('בהצפנה הומומורפית אפשר לחבר מספרים מוצפנים', true, ''), mc('מה החיסרון העיקרי?', ['ביצועים איטיים', 'לא בטוח', 'אין שימוש', 'צריך מקלדת'], 0, ''), mc('למי זה עוזר?', ['למי שרוצה לעבד מידע רגיש אצל צד שלישי', 'למשחקים', 'ל-DNS', 'לגופנים'], 0, '')],
        s: mc('בית חולים רוצה מודל ML בענן בלי לחשוף נתוני מטופלים. מה רלוונטי?', ['הצפנה הומומורפית או Confidential Computing', 'לשלוח הכול ב-CSV', 'לבטל הצפנה', 'Base64'], 0, ''),
        tip: 'RSA הבסיסי הוא הומומורפי לכפל. זו גם חולשה אם לא משתמשים ב-padding.', lab: function (L) { return [G.bits(L)]; } },
      { c: [['Zero-Knowledge Proof', 'להוכיח שאתה יודע סוד בלי לחשוף אותו. למשל, להוכיח שאתה מעל 18 בלי לחשוף תאריך לידה.'], ['תכונות', 'שלמות (מוכיח כן מצליח), נאותות (רמאי נכשל), אפס ידיעה (המאמת לא לומד את הסוד).']],
        q: [tf('ב-ZKP המאמת לומד את הסוד', false, ''), mc('איזה שימוש מתאים ל-ZKP?', ['הוכחת גיל בלי לחשוף ת.ז.', 'הצגת תמונה', 'שליחת מייל', 'מחיקת קובץ'], 0, ''), mc('מה זה Soundness?', ['רמאי לא יכול לשכנע שהוא יודע', 'הכול מהיר', 'אין שגיאות', 'צליל'], 0, '')],
        s: mc('אפליקציית הצבעה רוצה להוכיח שכל קול נספר בלי לחשוף מי הצביע למה. מה מתאים?', ['ZKP', 'גיליון Excel', 'MD5', 'שליחת שמות'], 0, ''),
        tip: 'zk-SNARKs משמשים היום בבלוקצ\'יינים לפרטיות והרחבה.', lab: function (L) { return [G.hash()]; } },
      { c: [['מחשב קוונטי', 'אלגוריתם Shor על מחשב קוונטי גדול יוכל לשבור RSA ו-ECC. AES פחות מושפע (מכפילים את אורך המפתח).'], ['PQC', 'אלגוריתמים חדשים שעמידים לקוונטים. NIST תקנן את ML-KEM (Kyber) ו-ML-DSA (Dilithium).']],
        q: [mc('מה מאיים על RSA?', ['אלגוריתם Shor', 'אלגוריתם Dijkstra', 'Bubble Sort', 'DNS'], 0, ''), tf('Harvest now, decrypt later: אוספים היום תעבורה מוצפנת כדי לפענח בעתיד', true, ''), mc('איזה אלגוריתם PQC נבחר להחלפת מפתחות?', ['ML-KEM (Kyber)', 'MD5', 'DES', 'ROT13'], 0, '')],
        s: mc('ארגון שומר מידע שצריך להישאר סודי 20 שנה. מה כדאי לתכנן?', ['מעבר הדרגתי ל-PQC והצפנה היברידית', 'לחכות', 'לבטל הצפנה', 'MD5'], 0, ''),
        tip: 'Crypto agility: לבנות מערכת שאפשר להחליף בה אלגוריתם בלי לכתוב הכול מחדש.', lab: function (L) { return [G.caesar()]; } }
    ],
    node_7: [
      { c: [['סריקות רשת', 'סריקה ממפה אילו מחשבים, פורטים ושירותים קיימים ברשת שלך. זה הצעד הראשון בכל בדיקת הגנה.'], ['מצבי פורט', '<b>open</b>: שירות מאזין. <b>closed</b>: אין שירות. <b>filtered</b>: חומת אש חוסמת. סורקים רק ברשתות שיש לך הרשאה עליהן.']],
        q: [mc('מה פירוש filtered?', ['חומת אש חוסמת ולא ברור אם יש שירות', 'השירות פתוח', 'אין מחשב', 'הסריקה נכשלה'], 0, ''), tf('מותר לסרוק את השרתים של חברה אחרת בלי אישור', false, ''), mc('מה עושה ‎-sV?', ['מזהה גרסאות של שירותים', 'מוחק קבצים', 'מצפין', 'מכבה שרת'], 0, '')],
        s: mc('סריקה פנימית מגלה שרת שאף אחד לא מכיר עם RDP פתוח. מה עושים?', ['מאתרים בעלים, סוגרים או מאבטחים ומתעדים', 'מתעלמים', 'מוחקים אותו מרחוק', 'מפרסמים ברשת'], 0, 'Shadow IT הוא סיכון נפוץ.'),
        tip: 'סריקה קבועה של הרשת שלך והשוואה לרשימת נכסים מגלה שינויים לפני שהתוקפים מגלים.', lab: function (L) { return [G.portscan(), ORD.pentest]; } },
      { c: [['Framework לבדיקות', 'כלים כמו Metasploit מרכזים מידע על חולשות ידועות ומשמשים בודקי חדירות מורשים להדגים סיכון.'], ['הצד המגן', 'רוב החולשות בכלים האלה כבר מתוקנות. ניהול עדכונים (Patch management) סוגר את רובן.']],
        q: [mc('מה ההגנה הכי יעילה מחולשות ידועות?', ['עדכוני אבטחה בזמן', 'מסך כהה', 'סיסמה למסך', 'כיבוי רשת'], 0, ''), tf('CVE הוא מזהה ציבורי לחולשה ידועה', true, ''), mc('מה מדד CVSS?', ['ציון חומרה של חולשה (0-10)', 'מהירות רשת', 'גודל קובץ', 'גרסת מערכת'], 0, '')],
        s: mc('יצאה חולשה קריטית (CVSS 9.8) במערכת שחשופה לאינטרנט. מה סדר העדיפויות?', ['לעדכן או לבודד מיד', 'לחכות לחלון עדכונים בעוד חודש', 'להתעלם', 'להוריד את הציון'], 0, ''),
        tip: 'רשימת KEV של CISA מראה חולשות שמנוצלות בפועל. מתחילים מהן.', code: function () { return [order('סדר לפי חומרה, מהגבוהה לנמוכה', ['Critical 9.8', 'High 7.5', 'Medium 5.3', 'Low 2.1'], 'CVSS: 9-10 קריטי, 7-8.9 גבוה, 4-6.9 בינוני.', true)]; }, lab: function (L) { return [ORD.pentest, G.portscan()]; } },
      { c: [['SQL Injection', 'כשקלט של משתמש מודבק ישר לשאילתה, הוא יכול לשנות את משמעות השאילתה.', "query = \"SELECT * FROM users WHERE name = '\" + name + \"'\""], ['התיקון', 'שאילתות עם פרמטרים (Prepared Statements). הקלט תמיד נשאר נתון ולא הופך לקוד.', 'db.query("SELECT * FROM users WHERE name = ?", [name])']],
        q: [mc('מה ההגנה העיקרית מ-SQLi?', ['Prepared Statements', 'הסתרת שם הטבלה', 'סיסמה ארוכה', 'HTTPS'], 0, ''), tf('ORM מודרני עם פרמטרים מגן מרוב מקרי SQLi', true, ''), mc('איזו הרשאה צריך משתמש המסד של אפליקציית Web?', ['רק מה שהאפליקציה צריכה', 'DBA מלא', 'root', 'הכול'], 0, 'Least privilege מקטין נזק.')],
        s: mc('קוד ישן בונה שאילתות בשרשור במאה מקומות. מה התוכנית?', ['להחליף לפרמטרים, להתחיל מהנקודות החשופות, ולהוסיף WAF בינתיים', 'להתעלם', 'למחוק את המסד', 'לשנות שם לטבלאות'], 0, ''),
        tip: 'כלי SAST בסריקת קוד מזהים שרשור שאילתות אוטומטית.', code: function () { return [tiles('בנה שאילתה בטוחה', ['db.query(', '"SELECT * FROM users WHERE id = ?",', '[id])'], ['" + id + "', 'eval('], '')]; }, lab: function (L) { return [G.sqlfix()]; } },
      { c: [['XSS', 'Cross-Site Scripting: קלט של משתמש מוצג בדף כקוד HTML/JS, ורץ בדפדפן של משתמשים אחרים.'], ['הגנה', 'קידוד פלט (Output encoding), textContent במקום innerHTML, CSP, ועוגיות HttpOnly.']],
        q: [mc('מה מונע XSS בהצגת טקסט?', ['קידוד &lt; ו-&gt; לישויות HTML', 'הגדלת גופן', 'דחיסה', 'Base64'], 0, ''), tf('עוגייה עם HttpOnly לא נגישה ל-JavaScript', true, ''), mc('מה עושה CSP?', ['מגביל מאיפה מותר לטעון ולהריץ סקריפטים', 'מאיץ את הדף', 'מצפין סיסמאות', 'חוסם פרסומות בלבד'], 0, '')],
        s: mc('בתיבת חיפוש, המילה שחיפשת מוצגת בדף בלי קידוד. מה ההמלצה לצוות?', ['לקודד את הפלט ולהוסיף CSP', 'למחוק את החיפוש', 'להתעלם', 'להוסיף captcha'], 0, ''),
        tip: 'Frameworks מודרניים מקודדים אוטומטית. רוב ה-XSS היום מגיע מעקיפה מכוונת של ההגנה.', lab: function (L) { return [G.jsrun(L, 'escapeHtml')]; } },
      { c: [['איך אנטי-וירוס מזהה', 'חתימות (Hash ודפוסים ידועים), היוריסטיקה, וניטור התנהגות (EDR) של מה שהתוכנה עושה בפועל.'], ['הגנה בשכבות', 'כי כל מנגנון לבד אפשר לעקוף, משלבים: EDR, רשימת אפליקציות מותרות, הרשאות מינימליות וניטור.']],
        q: [mc('מה מזהה נוזקה חדשה שאין לה חתימה?', ['ניטור התנהגות (EDR)', 'רק חתימות', 'חומת אש בלבד', 'גופן'], 0, ''), tf('שינוי ביט אחד בקובץ משנה את ה-Hash שלו', true, 'ולכן חתימות Hash לבד לא מספיקות.'), mc('מה זה Application Allowlisting?', ['רק תוכנות מאושרות מורשות לרוץ', 'רשימת אתרים', 'רשימת סיסמאות', 'רשימת משתמשים'], 0, '')],
        s: mc('EDR מתריע ש-Word פתח PowerShell שמוריד קובץ. מה זה כנראה?', ['מסמך זדוני. מבודדים את המחשב וחוקרים', 'עדכון רגיל', 'באג בגופן', 'כלום'], 0, ''),
        tip: 'חסימת מאקרו ממסמכים שהגיעו מהאינטרנט עוצרת חלק גדול מהדבקות.', lab: function (L) { return [G.hash()]; } },
      { c: [['העלאת הרשאות', 'משתמש רגיל שמשיג הרשאות admin/root בגלל טעות בתצורה: קבצי SUID, sudo מתירני, שירותים שרצים כ-root.'], ['הקשחה', 'Least privilege, סקירת sudoers, עדכונים, והרשאות קבצים נכונות.', '$ sudo -l\n(ALL) NOPASSWD: /usr/bin/vim']],
        q: [mc('למה sudo על vim בלי סיסמה מסוכן?', ['אפשר לפתוח ממנו shell כ-root', 'vim איטי', 'אין סכנה', 'זה רק עיצוב'], 0, 'עורכים ותוכנות רבות מאפשרים הרצת פקודות.'), tf('שירותים צריכים לרוץ עם המשתמש הכי מוגבל שאפשר', true, ''), mc('איזו פקודה מציגה מה מותר לך עם sudo?', ['sudo -l', 'ls -l', 'whoami', 'pwd'], 0, '')],
        s: mc('בבדיקה נמצא סקריפט גיבוי שרץ כ-root וכל משתמש יכול לערוך אותו. מה ההמלצה?', ['לשנות הרשאות ל-root בלבד (750/700)', 'להשאיר', 'למחוק את הגיבוי', 'להפוך ל-777'], 0, ''),
        tip: 'כלים כמו Lynis עושים ביקורת הקשחה אוטומטית ללינוקס.', code: function () { return [G.chmodOct()]; }, lab: function (L) { return [G.chmod()]; } },
      { c: [['דוח מקצועי', 'הדוח הוא המוצר. בלי דוח ברור, הבדיקה לא שווה כלום.'], ['מה כולל ממצא טוב?', 'כותרת, חומרה, השפעה עסקית, צעדים לשחזור, ראיות, והמלצת תיקון ברורה.']],
        q: [mc('מי הקהל של תקציר המנהלים?', ['הנהלה לא טכנית', 'רק מפתחים', 'התוקף', 'אף אחד'], 0, ''), tf('ממצא בלי המלצת תיקון הוא ממצא שלם', false, ''), mc('מה חשוב בשחזור ממצא?', ['צעדים מדויקים שאפשר לחזור עליהם', 'סיפור ארוך', 'מילים קשות', 'צילום של המשרד'], 0, '')],
        s: mc('נמצאה חולשה קריטית באמצע הבדיקה. מה עושים?', ['מדווחים מיד לאיש הקשר, לא מחכים לדוח', 'מחכים לסוף', 'מנצלים עוד', 'מפרסמים'], 0, ''),
        tip: 'כתוב כל ממצא כך שמפתח שלא היה בבדיקה יוכל לתקן אותו.', lab: function (L) { return [ORD.report]; } },
      { c: [['Active Directory', 'השירות שמנהל משתמשים, מחשבים והרשאות ברוב הארגונים. תוקף שהשיג מחשב אחד מנסה לנוע לרוחב (Lateral movement).'], ['הגנה', 'סגמנטציה של הרשת, מודל Tiering (חשבונות admin לא נכנסים למחשבים רגילים), LAPS וניטור.']],
        q: [mc('מה מטרת Tiering?', ['שחשבונות רגישים לא ייחשפו במחשבים פחות מוגנים', 'למיין קבצים', 'להאיץ רשת', 'לחסוך חשמל'], 0, ''), tf('סגמנטציה מקשה על תנועה בין חלקי הרשת', true, ''), mc('מה LAPS עושה?', ['סיסמת admin מקומית ייחודית לכל מחשב', 'מצפין דיסק', 'מנקה לוגים', 'מעדכן Windows'], 0, '')],
        s: mc('לכל המחשבים בארגון אותה סיסמת admin מקומית. מה הסיכון?', ['פריצה למחשב אחד = גישה לכולם', 'אין סיכון', 'רק בעיית נוחות', 'המחשבים יאטו'], 0, ''),
        tip: 'BloodHound משמש גם מגינים: הוא מראה מסלולי הרשאות מסוכנים שכדאי לסגור.', lab: function (L) { return [G.firewall(L)]; } },
      { c: [['Kerberos', 'פרוטוקול האימות של Windows: מקבלים כרטיס (TGT) מה-KDC, ואיתו כרטיסי שירות. הסיסמה לא עוברת ברשת.'], ['סיכונים והגנות', 'סיסמאות חלשות לחשבונות שירות ניתנות לניחוש מחוץ לרשת. הגנה: סיסמאות ארוכות (gMSA), AES, וניטור בקשות כרטיסים חריגות.']],
        q: [mc('מה זה TGT?', ['כרטיס ראשי שמקבלים אחרי התחברות', 'סוג חומת אש', 'קובץ לוג', 'שם מחשב'], 0, 'Ticket Granting Ticket.'), tf('ב-Kerberos הסיסמה נשלחת בטקסט גלוי', false, ''), mc('מה מגן על חשבונות שירות?', ['gMSA עם סיסמאות ארוכות שמתחלפות', 'סיסמה 123456', 'שם ארוך', 'כלום'], 0, '')],
        s: mc('ה-SIEM מראה משתמש אחד שביקש מאות כרטיסי שירות בדקה. מה זה מרמז?', ['ניסיון Kerberoasting, צריך לחקור', 'עבודה רגילה', 'באג במדפסת', 'כלום'], 0, ''),
        tip: 'שעון מסונכרן קריטי ל-Kerberos: הפרש של יותר מ-5 דקות שובר אימות.', lab: function (L) { return [G.jsrun(L, 'isStrong')]; } },
      { c: [['אבטחת מובייל', 'OWASP MASVS הוא התקן לבדיקת אפליקציות. בודקים אחסון, תקשורת, אימות וקוד.'], ['טעויות נפוצות', 'סודות בתוך האפליקציה, מידע רגיש שנשמר בלי הצפנה, ותקשורת בלי אימות תעודה.']],
        q: [mc('איפה לשמור טוקן באפליקציה?', ['Keychain / Keystore', 'קובץ טקסט', 'SharedPreferences בלי הצפנה', 'בשם האפליקציה'], 0, ''), tf('אפשר לפרק אפליקציה ולקרוא מחרוזות שבתוכה', true, 'לכן לא שמים בה סודות.'), mc('מה זה Certificate Pinning?', ['האפליקציה סומכת רק על תעודה מסוימת', 'הצמדת אייקון', 'נעילת מסך', 'גיבוי'], 0, '')],
        s: mc('אפליקציה שומרת את מספר כרטיס האשראי בקובץ לא מוצפן בטלפון. מה ההמלצה?', ['לא לשמור, או לשמור מוצפן ב-Keystore', 'להשאיר', 'לשנות שם לקובץ', 'Base64'], 0, ''),
        tip: 'בודקים אפליקציה גם בצד השרת. רוב הבעיות האמיתיות ב-API.', lab: function (L) { return [G.portscan()]; } }
    ]
  };

  /* extra real-world questions per branch (part 4 / test) */
  var REAL = {
    node_1: [mc('מחשב לא מקבל כתובת IP ברשת. מה השירות שאחראי לחלק כתובות?', ['DHCP', 'DNS', 'FTP', 'SSH'], 0, '')],
    node_2: [mc('מה עושה git revert?', ['יוצר commit חדש שמבטל commit קודם', 'מוחק את המאגר', 'משנה סיסמה', 'מעלה גרסה'], 0, '')],
    node_3: [mc('מהו הצעד הראשון בתוכנית Incident Response?', ['הכנה: תוכנית, אנשי קשר וכלים לפני שקורה משהו', 'לשלם כופר', 'לפטר עובדים', 'לכבות הכול'], 0, '')],
    node_4: [mc('מה עושה with open(...) as f?', ['סוגר את הקובץ אוטומטית בסוף הבלוק', 'מוחק את הקובץ', 'מצפין', 'יוצר תיקייה'], 0, '')],
    node_5: [mc('מה עושה === לעומת ==?', ['משווה גם סוג וגם ערך, בלי המרות', 'אותו דבר', 'משווה רק סוג', 'משנה ערך'], 0, '')],
    node_6: [mc('מה ההבדל בין קידוד (Base64) להצפנה?', ['קידוד הפיך בלי מפתח, הצפנה דורשת מפתח', 'אין הבדל', 'Base64 בטוח יותר', 'הצפנה לא הפיכה'], 0, '')],
    node_7: [mc('מה זה Bug Bounty?', ['תוכנית שבה ארגון מתגמל חוקרים על דיווח אחראי של חולשות', 'סוג וירוס', 'מתקפת DDoS', 'כלי סריקה'], 0, '')]
  };

  var CODEPOOL = {
    node_1: function (L) { return pick([G.binToDec, G.decToHex, G.hosts, G.chmodOct, G.shellTiles])(L); },
    node_2: function (L) { return pick([G.jsOut, G.jsOut, G.eventLoop])(L); },
    node_3: function (L) { return pick([G.chmodOct, G.hosts, G.shellTiles])(L); },
    node_4: function (L) { return G.pyOut(L); },
    node_5: function (L) { return pick([G.jsOut, G.jsOut, G.eventLoop])(L); },
    node_6: function (L) { return pick([G.binToDec, G.decToHex, function () { var a = ri(1, 15), b = ri(1, 15); return num('מה התוצאה של ' + a + ' XOR ' + b + '?', a ^ b, [a | b, a & b, a + b], a.toString(2).padStart(4, '0') + ' XOR ' + b.toString(2).padStart(4, '0') + ' = ' + (a ^ b).toString(2).padStart(4, '0')); }])(L); },
    node_7: function (L) { return pick([G.chmodOct, G.hosts, G.shellTiles])(L); }
  };
  var SIMPOOL = {
    node_1: [G.bits, G.chmod, G.trace], node_2: [G.sorter, G.jsrun, G.trace], node_3: [G.firewall, G.portscan, G.sqlfix],
    node_4: [function (L) { return G.trace(L, true); }, G.bits, G.sorter], node_5: [G.jsrun, G.trace], node_6: [G.caesar, G.hash, G.bits], node_7: [G.portscan, G.sqlfix, G.firewall]
  };

  var PARTS = [
    { name: 'הסבר תיאורטי', icon: 'menu_book' },
    { name: 'תרגול קוד', icon: 'code' },
    { name: 'מעבדה וסימולטור', icon: 'biotech' },
    { name: 'מהשטח', icon: 'lightbulb' },
    { name: 'מבחן מסכם', icon: 'quiz' }
  ];

  function clone(x) { return JSON.parse(JSON.stringify(x)); }

  function build(nodeId, lesson, part) {
    var list = TOPICS[nodeId]; if (!list) return null;
    var ti = (lesson - 1) % 10, L = Math.ceil(lesson / 10), t = list[ti], ex = [];
    var codeFor = function () { var c = t.code ? t.code(L) : []; return c; };
    var extra = Math.min(3, Math.floor((L - 1) / 3)); // later levels: more questions
    if (part === 0) {
      ex.push(card(t.c[0][0], t.c[0][1], t.c[0][2], '💡'), clone(t.q[0]), card(t.c[1][0], t.c[1][1], t.c[1][2], '🧠'), clone(t.q[1]), clone(t.q[2]));
      for (var i = 0; i < extra; i++) ex.push(CODEPOOL[nodeId](L));
    } else if (part === 1) {
      var own = codeFor();
      ex = own.concat([CODEPOOL[nodeId](L), CODEPOOL[nodeId](L), CODEPOOL[nodeId](L)]).slice(0, 3 + extra + (own.length ? 1 : 0));
      if (t.c[1][2]) ex.unshift(card('קוד לדוגמה', 'קרא את הקוד הזה לפני שמתחילים לתרגל.', t.c[1][2], '⌨️'));
    } else if (part === 2) {
      ex = t.lab(L);
      if (L > 1 || ex.length < 2) ex.push(pick(SIMPOOL[nodeId])(L));
      ex.push(clone(pick(t.q)));
    } else if (part === 3) {
      ex = [card('טיפ של מומחה', t.tip, null, '🛡️'), clone(t.s), clone(pick(REAL[nodeId])), clone(t.q[ri(0, 2)])];
      if (L > 1) ex.push(CODEPOOL[nodeId](L));
    } else {
      ex = shuffle(t.q.map(clone).concat([clone(t.s), CODEPOOL[nodeId](L), CODEPOOL[nodeId](L)]));
      for (var j = 0; j < extra; j++) ex.push(CODEPOOL[nodeId](L));
    }
    return { exercises: ex, level: L, topic: ti, part: PARTS[part], hearts: part === 4 ? 3 : (part === 2 ? 4 : 3) };
  }

  window.SkillLessons = { build: build, PARTS: PARTS, levelOf: function (i) { return Math.ceil(i / 10); } };
})();
