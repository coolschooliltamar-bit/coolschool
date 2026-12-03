/* Cyber_OS – מסלולי תרגול אינסופיים
 * לכל מסלול 50 שלבים. כל תרגיל נוצר מחדש באקראי, כך שאפשר לתרגל בלי סוף.
 * גנרטור מחזיר: { html, kind: 'text' | 'choice', choices, check(input) | correct, explain, setup(el) }
 */
(function () {
  'use strict';
  var R = Math.random;
  function ri(a, b) { return a + Math.floor(R() * (b - a + 1)); }
  function pick(a) { return a[Math.floor(R() * a.length)]; }
  function shuffle(a) { a = a.slice(); for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(R() * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t; } return a; }
  function esc(s) { return String(s).replace(/[<>&"]/g, function (c) { return { '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[c]; }); }
  function norm(s) { return String(s || '').toLowerCase().replace(/\s+/g, ' ').trim(); }

  var WORDS = {
    3: ['key', 'bug', 'web', 'log', 'hex', 'bit', 'net', 'ram', 'cpu', 'dns', 'ssh', 'app', 'zip', 'api', 'tcp', 'udp', 'vpn', 'url'],
    4: ['code', 'hack', 'byte', 'root', 'port', 'scan', 'safe', 'data', 'host', 'file', 'node', 'link', 'mail', 'wifi', 'leak', 'lock', 'user', 'ping', 'spam', 'worm'],
    5: ['cyber', 'virus', 'patch', 'token', 'proxy', 'shell', 'admin', 'login', 'phish', 'trust', 'agent', 'alert', 'crypt', 'linux', 'cloud', 'debug', 'input', 'query', 'stack'],
    6: ['shield', 'cipher', 'packet', 'server', 'router', 'secret', 'domain', 'binary', 'kernel', 'hacker', 'script', 'access', 'backup', 'signal', 'botnet', 'cookie', 'tunnel'],
    7: ['malware', 'network', 'payload', 'exploit', 'defense', 'decrypt', 'encrypt', 'monitor', 'session', 'browser', 'website', 'console', 'trojans', 'spyware', 'privacy'],
    8: ['firewall', 'password', 'security', 'database', 'phishing', 'terminal', 'protocol', 'internet', 'software', 'keylogger', 'analysis', 'incident'],
    9: ['algorithm', 'blueteam', 'forensics', 'injection', 'detection', 'operation', 'sandboxed', 'antivirus', 'honeypots'],
    10: ['ransomware', 'encryption', 'monitoring', 'deployment', 'credential', 'protection', 'mitigation', 'pentesters']
  };
  function word(len) { len = Math.max(3, Math.min(10, len)); return pick(WORDS[len]); }
  var PHRASES = ['stay safe online', 'trust no link', 'patch your system', 'use strong passwords', 'the server is down', 'meet at the lab', 'open the firewall', 'agent seven ready', 'mission complete', 'code red alert', 'enable two factor', 'check the logs', 'scan all ports', 'backup every day', 'think before you click'];

  /* ===== 1. מורס ===== */
  var MORSE = { a: '.-', b: '-...', c: '-.-.', d: '-..', e: '.', f: '..-.', g: '--.', h: '....', i: '..', j: '.---', k: '-.-', l: '.-..', m: '--', n: '-.', o: '---', p: '.--.', q: '--.-', r: '.-.', s: '...', t: '-', u: '..-', v: '...-', w: '.--', x: '-..-', y: '-.--', z: '--..' };
  var actx = null;
  function playMorse(code, unit, blip) {
    try { actx = actx || new (window.AudioContext || window.webkitAudioContext)(); if (actx.state === 'suspended') actx.resume(); } catch (e) { actx = null; }
    var t = 0.2;
    code.split('').forEach(function (sym) {
      if (sym === ' ') { t += unit * 2 / 1000; return; }
      if (sym === '/') { t += unit * 4 / 1000; return; }
      var len = (sym === '.' ? unit : unit * 3) / 1000;
      if (actx) {
        var o = actx.createOscillator(), g = actx.createGain(), n = actx.currentTime;
        o.frequency.value = 700; g.gain.setValueAtTime(0, n + t); g.gain.linearRampToValueAtTime(.25, n + t + .005);
        g.gain.setValueAtTime(.25, n + t + len - .005); g.gain.linearRampToValueAtTime(0, n + t + len);
        o.connect(g).connect(actx.destination); o.start(n + t); o.stop(n + t + len + .02);
      }
      if (blip) {
        (function (a, b) { setTimeout(function () { blip.classList.add('on'); }, a); setTimeout(function () { blip.classList.remove('on'); }, b); })(t * 1000, (t + len) * 1000);
      }
      t += len + unit / 1000;
    });
  }
  function genMorse(L) {
    var w = L >= 30 ? word(ri(3, 5)) + ' ' + word(ri(3, 6)) : word(3 + Math.floor(L / 6));
    var code = w.split(' ').map(function (x) { return x.split('').map(function (c) { return MORSE[c]; }).join(' '); }).join(' / ');
    var unit = Math.max(55, 125 - L * 1.4), light = L <= 10, showText = L <= 5;
    return {
      kind: 'text', placeholder: 'word',
      html: '<p>הסונאר קלט שידור' + (L >= 30 ? ' של <b>שתי מילים</b>' : '') + '. מה נאמר?</p>' +
        '<div class="row"><button class="btn alt" type="button" data-play>▶ השמעה</button>' + (light ? '<span class="blip" aria-hidden="true"></span>' : '') + '<span class="muted small">מהירות: ' + Math.round(1200 / unit) + ' מילים לדקה</span></div>' +
        (showText ? '<div class="cipher" style="margin-top:.6rem">' + code + '</div>' : '') +
        '<details class="small" style="margin-top:.6rem"><summary>📖 טבלת מורס</summary><div class="mini-table">' + Object.keys(MORSE).map(function (k) { return '<span><b>' + k.toUpperCase() + '</b> ' + MORSE[k] + '</span>'; }).join('') + '</div></details>',
      setup: function (el) {
        el.querySelector('[data-play]').addEventListener('click', function () { playMorse(code, unit, el.querySelector('.blip')); });
      },
      answer: w,
      check: function (v) { return norm(v) === w; },
      explain: 'התשובה: <b>' + w.toUpperCase() + '</b> = <code>' + code + '</code>'
    };
  }

  /* ===== 2. צופן הזזה ===== */
  function shiftStr(s, k, rot) {
    return Array.from(s).map(function (c) {
      if (!rot) return String.fromCharCode(c.charCodeAt(0) + k);
      var x = c.charCodeAt(0);
      return x >= 97 && x <= 122 ? String.fromCharCode(97 + ((x - 97 + k) % 26 + 26) % 26) : c;
    }).join('');
  }
  function genShift(L) {
    var rot = L >= 31;
    var plain = rot ? pick(PHRASES) : word(ri(4, Math.min(10, 4 + Math.floor(L / 5))));
    /* ב-ASCII שומרים על תווים שאפשר להדפיס: עד ‎+4 או עד ‎−12 */
    var k = rot ? ri(1, 25) : L < 9 ? ri(1, 4) : L < 17 ? -ri(1, 8) : (R() < .4 ? ri(1, 4) : -ri(2, 12));
    var known = L < 17 || (rot && L < 36);
    var c = shiftStr(plain, k, rot);
    var label = rot ? 'צופן קיסר (רק אותיות זזות, מעגלית: אחרי z חוזרים ל-a)' : 'ASCII';
    return {
      kind: 'text', placeholder: 'plaintext',
      html: '<p>' + label + '. ' + (known ? 'ההודעה הוצפנה בהזזה של <b dir="ltr">' + (k > 0 ? '+' : '') + k + '</b>. פענחו.' : 'ההזזה <b>לא ידועה</b>. נסו את כל האפשרויות (Brute Force).') + '</p>' +
        '<div class="cipher">' + esc(c) + '</div>' +
        '<div class="row tool"><span class="small muted">מכונת הזזה:</span><input type="range" min="' + (rot ? -25 : -15) + '" max="' + (rot ? 25 : 15) + '" value="0" data-sh aria-label="הזזה"><b class="mono" data-shv>0</b></div><div class="cipher out" data-out>' + esc(c) + '</div>',
      setup: function (el) {
        var r = el.querySelector('[data-sh]'), o = el.querySelector('[data-out]'), v = el.querySelector('[data-shv]');
        r.addEventListener('input', function () { v.textContent = (r.value > 0 ? '+' : '') + r.value; o.textContent = shiftStr(c, +r.value, rot); });
      },
      answer: plain,
      check: function (x) { return norm(x) === plain; },
      explain: 'ההזזה הייתה <b dir="ltr">' + (k > 0 ? '+' : '') + k + '</b>, ולכן מפענחים ב-<b dir="ltr">' + (-k > 0 ? '+' : '') + (-k) + '</b>. ההודעה: <b>' + esc(plain) + '</b>'
    };
  }

  /* ===== 3. קידודים ===== */
  var ENC = {
    bin: function (s) { return Array.from(new TextEncoder().encode(s)).map(function (b) { return b.toString(2).padStart(8, '0'); }).join(' '); },
    hex: function (s) { return Array.from(new TextEncoder().encode(s)).map(function (b) { return b.toString(16).padStart(2, '0'); }).join(''); },
    b64: function (s) { return btoa(s); }
  };
  var ENC_NAME = { bin: 'Binary', hex: 'Hex', b64: 'Base64' };
  var DEC = {
    bin: function (s) { var b = s.replace(/[^01]/g, ''); if (!b || b.length % 8) throw 0; return b.match(/.{8}/g).map(function (x) { return String.fromCharCode(parseInt(x, 2)); }).join(''); },
    hex: function (s) { var h = s.replace(/[^0-9a-f]/gi, ''); if (!h || h.length % 2) throw 0; return h.match(/../g).map(function (x) { return String.fromCharCode(parseInt(x, 16)); }).join(''); },
    b64: function (s) { return atob(s.trim()); }
  };
  function genEncoding(L) {
    var plain = word(ri(3, Math.min(8, 3 + Math.floor(L / 8))));
    var layers = L < 11 ? ['bin'] : L < 21 ? ['hex'] : L < 31 ? ['b64'] : L < 41 ? [pick(['hex', 'bin']), 'b64'] : shuffle(['hex', 'b64']).concat([pick(['b64', 'hex'])]);
    if (L >= 41 && layers[1] === layers[2]) layers[2] = layers[1] === 'b64' ? 'hex' : 'b64';
    var data = plain; layers.forEach(function (l) { data = ENC[l](data); });
    var reveal = L < 31 || L % 2 === 0;
    return {
      kind: 'text', placeholder: 'word',
      html: '<p>פענחו את ההודעה' + (layers.length > 1 ? ' (<b>' + layers.length + ' שכבות</b> קידוד' + (reveal ? ': ' + layers.map(function (l) { return ENC_NAME[l]; }).join(' ← ') : ', זהו בעצמכם איזה') + ')' : ' (' + ENC_NAME[layers[0]] + ')') + '.</p>' +
        '<div class="cipher">' + esc(data) + '</div>' +
        '<div class="row tool"><button class="btn ghost" type="button" data-d="bin">From Binary</button><button class="btn ghost" type="button" data-d="hex">From Hex</button><button class="btn ghost" type="button" data-d="b64">From Base64</button><button class="btn ghost" type="button" data-reset>↺</button></div><div class="cipher out" data-out>' + esc(data) + '</div>',
      setup: function (el) {
        var o = el.querySelector('[data-out]');
        el.querySelectorAll('[data-d]').forEach(function (b) { b.addEventListener('click', function () { try { o.textContent = DEC[b.dataset.d](o.textContent); } catch (e) { CyberLab.toast('זה לא נראה כמו ' + ENC_NAME[b.dataset.d], true); } }); });
        el.querySelector('[data-reset]').addEventListener('click', function () { o.textContent = data; });
      },
      answer: plain,
      check: function (x) { return norm(x) === plain; },
      explain: 'הסדר: ' + layers.map(function (l) { return ENC_NAME[l]; }).join(' ← ') + '. פענוח בסדר הפוך נותן <b>' + plain + '</b>'
    };
  }

  /* ===== 4. בסיסי ספירה ===== */
  function genBases(L) {
    var n, q, ans, how;
    if (L < 11) { n = ri(1, Math.min(255, 15 + L * 24)); q = 'כתבו את <b>' + n + '</b> בבינארי'; ans = n.toString(2); how = 'bin'; }
    else if (L < 21) { n = ri(1, 255); q = 'כמה זה <b class="mono">' + n.toString(2).padStart(8, '0') + '</b> בעשרוני?'; ans = String(n); how = 'dec'; }
    else if (L < 31) { n = ri(16, L < 26 ? 255 : 4095); q = 'כמה זה <b class="mono">0x' + n.toString(16).toUpperCase() + '</b> בעשרוני?'; ans = String(n); how = 'dec'; }
    else if (L < 41) { n = ri(16, 4095); q = 'כתבו את <b>' + n + '</b> בהקסדצימלי'; ans = n.toString(16); how = 'hex'; }
    else { n = ri(256, 65535); q = 'כתבו את <b class="mono">' + n.toString(2).replace(/(.{4})(?=.)/g, '$1 ') + '</b> בהקסדצימלי'; ans = n.toString(16); how = 'hex'; }
    return {
      kind: 'text', placeholder: '?',
      html: '<p>' + q + '</p><p class="small muted">טיפ: בבינארי כל ספרה שווה פי 2 מזו שמימינה (…128, 64, 32, 16, 8, 4, 2, 1). בהקס כל ספרה שווה פי 16, ו-A=10 … F=15.</p>',
      answer: ans,
      check: function (x) {
        x = String(x).trim().toLowerCase().replace(/\s+/g, '').replace(/^0x/, '').replace(/^0b/, '');
        if (how === 'bin') return /^[01]+$/.test(x) && parseInt(x, 2) === n;
        if (how === 'hex') return /^[0-9a-f]+$/.test(x) && parseInt(x, 16) === n;
        return x === ans;
      },
      explain: 'עשרוני ' + n + ' = בינארי <code>' + n.toString(2) + '</code> = הקס <code>' + n.toString(16).toUpperCase() + '</code>'
    };
  }

  /* ===== 5. קישורים מזויפים ===== */
  var BRANDS = [['google', 'google.com', ['accounts', 'mail', 'drive', 'www']], ['microsoft', 'microsoft.com', ['login', 'account', 'www']], ['apple', 'apple.com', ['support', 'id', 'www']], ['amazon', 'amazon.com', ['www', 'smile', 'pay']], ['paypal', 'paypal.com', ['www', 'checkout']], ['github', 'github.com', ['gist', 'docs']], ['instagram', 'instagram.com', ['www', 'help']], ['netflix', 'netflix.com', ['www', 'help']], ['wikipedia', 'wikipedia.org', ['he', 'en']], ['mybank', 'mybank.co.il', ['www', 'online']]];
  var EVIL = ['secure-login.net', 'verify-now.info', 'account-help.xyz', 'support-center.co', 'login-update.ru', 'safe-check.top'];
  var PATHS = ['/login', '/account/verify', '/signin?next=home', '/reset', '/orders', '/security', ''];
  function regDomain(host) { var p = host.split('.'); return p.slice(-(/\.co\.il$|\.co\.uk$/.test(host) ? 3 : 2)).join('.'); }
  function typo(d) {
    var name = d.split('.')[0], rest = d.slice(name.length);
    var opts = [];
    if (name.indexOf('o') >= 0) opts.push(name.replace('o', '0'));
    if (name.indexOf('l') >= 0) opts.push(name.replace('l', '1'));
    if (name.indexOf('m') >= 0) opts.push(name.replace('m', 'rn'));
    if (name.indexOf('i') >= 0) opts.push(name.replace('i', 'l'));
    opts.push(name + name.slice(-1)); opts.push(name.slice(0, 2) + name[3] + name[2] + name.slice(4));
    return pick(opts) + rest;
  }
  function genUrl(L) {
    var b = pick(BRANDS), legit = R() < (L > 35 ? .5 : .4), host, why, trick = null;
    var path = pick(PATHS);
    if (legit) {
      host = (L > 15 ? pick(b[2]) + '.' : 'www.') + b[1];
      why = 'הדומיין האמיתי הוא <b>' + b[1] + '</b>. ' + (host.split('.')[0] !== 'www' ? 'התת-דומיין ' + host.split('.')[0] + ' שייך לבעלים של ' + b[1] + '.' : '');
    } else {
      var tricks = ['typo', 'hyphen'];
      if (L > 10) tricks.push('subdomain', 'subdomain');
      if (L > 20) tricks.push('at', 'homograph');
      trick = pick(tricks);
      if (trick === 'typo') { host = 'www.' + typo(b[1]); why = 'שגיאת כתיב מכוונת (Typosquatting): <b>' + regDomain(host) + '</b> במקום ' + b[1] + '.'; }
      else if (trick === 'hyphen') { host = b[0] + '-' + pick(['secure', 'login', 'support', 'verify']) + '.' + pick(['com', 'net', 'info']); why = 'השם ' + b[0] + ' מופיע, אבל הדומיין הוא <b>' + regDomain(host) + '</b>, שכל אחד יכול לקנות.'; }
      else if (trick === 'subdomain') { var ev = pick(EVIL); host = pick(b[2]) + '.' + b[1] + '.' + ev; why = 'הדומיין האמיתי הוא שני החלקים האחרונים: <b>' + ev + '</b>. כל מה שלפני הוא תת-דומיין שהתוקף המציא.'; }
      else if (trick === 'at') { host = 'www.' + b[1] + '@' + ri(11, 223) + '.' + ri(0, 255) + '.' + ri(0, 255) + '.' + ri(1, 254); why = 'כל מה שלפני <b>@</b> מתעלמים ממנו. האתר האמיתי הוא כתובת ה-IP שאחריו.'; }
      else { var map = { a: 'а', o: 'о', e: 'е', p: 'р', c: 'с' }, n = b[1].split('.')[0], i = -1; for (var k = 0; k < n.length; k++) if (map[n[k]]) { i = k; break; } if (i < 0) { host = 'www.' + typo(b[1]); why = 'Typosquatting.'; } else { host = 'www.' + n.slice(0, i) + map[n[i]] + n.slice(i + 1) + b[1].slice(n.length); why = 'Homograph: אחת האותיות היא אות <b>קירילית</b> שנראית זהה. בפועל זה דומיין אחר לגמרי (xn--…).'; } }
    }
    var url = (L > 5 && !legit && R() < .3 ? 'http://' : 'https://') + host + path;
    return {
      kind: 'choice', choices: ['✔ בטוח', '✘ מזויף'], correct: legit ? 0 : 1,
      html: '<p>האם הקישור הזה באמת שייך ל-<b>' + b[0] + '</b>?</p><div class="cipher" style="font-size:1.05rem">' + esc(url) + '</div>',
      explain: (legit ? '<b class="ok">בטוח.</b> ' : '<b class="no">מזויף.</b> ') + why
    };
  }

  /* ===== 6. לוגים ===== */
  var USERS = ['noa', 'omer', 'itay', 'shira', 'yael', 'daniel', 'lior', 'maya', 'ron', 'tamar', 'eden', 'amit'];
  function pad(n) { return String(n).padStart(2, '0'); }
  function genLogs(L) {
    var lines = [], n = 14 + L * 3, atk = '203.0.113.' + ri(2, 250), victim = pick(USERS), start = ri(0, 5) * 3600 + ri(0, 3500);
    var q = L < 16 ? 'ip' : L < 31 ? 'user' : 'time';
    for (var i = 0; i < n; i++) {
      var t = ri(0, 86000), ip = '10.0.' + ri(0, 3) + '.' + ri(2, 250), u = pick(USERS), ok = R() < .9;
      lines.push([t, ip, 'POST /login', u, ok ? 200 : 401]);
    }
    var fails = 6 + Math.floor(L / 2), t0 = start;
    for (i = 0; i < fails; i++) { lines.push([t0, atk, 'POST /login', R() < .6 ? victim : pick(USERS.concat(['admin', 'root'])), 401]); t0 += ri(1, 6); }
    var hit = t0 + ri(1, 5);
    lines.push([hit, atk, 'POST /login', victim, 200]);
    lines.push([hit + ri(3, 20), atk, 'GET /admin/export', victim, 403]);
    if (L > 20) { var dec = '10.0.9.' + ri(2, 250), du = pick(USERS); lines.push([ri(40000, 80000), dec, 'POST /login', du, 401]); lines.push([ri(40000, 80000), dec, 'POST /login', du, 401]); lines.push([ri(40000, 80000), dec, 'POST /login', du, 200]); }
    lines.sort(function (a, b) { return a[0] - b[0]; });
    function ts(s) { return pad(Math.floor(s / 3600)) + ':' + pad(Math.floor(s / 60) % 60) + ':' + pad(s % 60); }
    var text = lines.map(function (l) { return ts(l[0]) + ' ' + l[1].padEnd(13) + ' ' + l[2].padEnd(18) + ' user=' + l[3].padEnd(8) + ' ' + l[4]; });
    var answer = q === 'ip' ? atk : q === 'user' ? victim : ts(hit);
    var Q = { ip: 'מה כתובת ה-IP של התוקף שניחש סיסמאות?', user: 'לאיזה משתמש התוקף הצליח להיכנס?', time: 'באיזו שעה בדיוק התוקף הצליח להיכנס? (HH:MM:SS)' };
    return {
      kind: 'text', placeholder: q === 'time' ? '00:00:00' : q === 'ip' ? 'x.x.x.x' : 'username',
      html: '<p>' + Q[q] + '</p><div class="row tool"><input type="text" data-grep placeholder="grep: סינון שורות" dir="ltr" style="flex:1"><span class="small muted" data-cnt></span></div><pre class="logbox" data-log></pre>',
      setup: function (el) {
        var g = el.querySelector('[data-grep]'), box = el.querySelector('[data-log]'), cnt = el.querySelector('[data-cnt]');
        function r() { var f = g.value.trim(), sh = text.filter(function (l) { return !f || l.indexOf(f) >= 0; }); box.textContent = sh.join('\n'); cnt.textContent = sh.length + '/' + text.length; }
        g.addEventListener('input', r); r();
      },
      answer: answer,
      check: function (x) { return norm(x) === norm(answer); },
      explain: 'התוקף: <code>' + atk + '</code>, נכשל ' + fails + ' פעמים ונכנס כ-<b>' + victim + '</b> בשעה <code>' + ts(hit) + '</code>.'
    };
  }

  /* ===== 7. פורטים ===== */
  var PORTS = [[22, 'SSH'], [80, 'HTTP'], [443, 'HTTPS'], [21, 'FTP'], [23, 'Telnet'], [25, 'SMTP (שליחת מייל)'], [53, 'DNS'], [3389, 'RDP (שולחן עבודה מרוחק)'], [110, 'POP3 (קבלת מייל)'], [143, 'IMAP (קבלת מייל)'], [445, 'SMB (שיתוף קבצים בחלונות)'], [3306, 'MySQL'], [5432, 'PostgreSQL'], [8080, 'HTTP חלופי'], [6379, 'Redis'], [27017, 'MongoDB'], [161, 'SNMP'], [67, 'DHCP'], [123, 'NTP (שעון)'], [5900, 'VNC']];
  function genPorts(L) {
    var pool = PORTS.slice(0, Math.min(PORTS.length, 5 + Math.floor(L / 3)));
    var item = pick(pool), rev = L > 15 && R() < .5;
    var others = shuffle(pool.filter(function (p) { return p !== item; })).slice(0, 3);
    var opts = shuffle([item].concat(others));
    return {
      kind: 'choice', choices: opts.map(function (p) { return rev ? String(p[0]) : p[1]; }), correct: opts.indexOf(item),
      html: rev ? '<p>באיזה פורט מקשיב בדרך כלל השירות <b>' + item[1] + '</b>?</p>' : '<p>הסריקה מצאה את פורט <b class="mono">' + item[0] + '/tcp</b> פתוח. איזה שירות כנראה רץ שם?</p>',
      explain: 'פורט <b>' + item[0] + '</b> = ' + item[1] + '.'
    };
  }

  /* ===== 8. שולח מזויף ===== */
  var ORGS = [['בית הספר', 'school.org.il'], ['Google', 'google.com'], ['Microsoft', 'microsoft.com'], ['PayPal', 'paypal.com'], ['דואר ישראל', 'israelpost.co.il'], ['Netflix', 'netflix.com'], ['Amazon', 'amazon.com'], ['הבנק', 'mybank.co.il'], ['Discord', 'discord.com'], ['Roblox', 'roblox.com']];
  var SUBJ = ['החשבון שלך יינעל', 'אימות פרטים נדרש', 'קבלה על רכישה', 'עדכון מדיניות פרטיות', 'התחברות ממכשיר חדש', 'זכית בפרס!', 'החבילה שלך בדרך', 'איפוס סיסמה'];
  function genSender(L) {
    var o = pick(ORGS), legit = R() < .45, local = pick(['no-reply', 'support', 'security', 'info', 'account']), dom;
    var tricks = ['typo', 'extra', 'free'];
    if (L > 15) tricks.push('sub');
    var trick = pick(tricks);
    if (legit) dom = (L > 20 && R() < .5 ? pick(['mail', 'accounts', 'email']) + '.' : '') + o[1];
    else if (trick === 'typo') dom = typo(o[1]);
    else if (trick === 'extra') dom = o[1].split('.')[0] + '-' + pick(['support', 'security', 'alerts', 'team']) + '.' + pick(['com', 'net', 'info']);
    else if (trick === 'free') dom = pick(['gmail.com', 'outlook.com', 'mail.ru']);
    else dom = o[1] + '.' + pick(EVIL);
    var addr = local + '@' + dom;
    return {
      kind: 'choice', choices: ['✔ אמיתי', '🚩 מתחזה'], correct: legit ? 0 : 1,
      html: '<div class="mailcard"><div><b>' + esc(o[0]) + '</b> <span class="mono small">&lt;' + esc(addr) + '&gt;</span></div><div class="muted">' + pick(SUBJ) + '</div></div><p>לפי כתובת השולח בלבד: אמיתי או מתחזה?</p>',
      explain: legit ? '<b class="ok">אמיתי:</b> הדומיין ' + o[1] + ' הוא הדומיין הרשמי.' : '<b class="no">מתחזה:</b> הדומיין <b>' + esc(regDomain(dom)) + '</b> הוא לא ' + o[1] + (trick === 'free' ? '. ארגון רשמי לא שולח מתיבת דואר חינמית.' : '.')
    };
  }

  var TRACKS = [
    { id: 'morse', icon: '📡', title: 'מורס ואותות', desc: 'מילה אחת איטית ועד שתי מילים במהירות של מפעיל אלחוט.', gen: genMorse, rank: 0, from: 'morse' },
    { id: 'shift', icon: '🔢', title: 'צופני הזזה', desc: 'מהזזה ידועה של מילה ועד משפטים שלמים בהזזה לא ידועה.', gen: genShift, rank: 0, from: 'ascii' },
    { id: 'encoding', icon: '🧬', title: 'קידודים', desc: 'Binary, Hex ו-Base64, עד שרשראות של 3 שכבות שצריך לזהות לבד.', gen: genEncoding, rank: 200, from: 'encoding' },
    { id: 'bases', icon: '🧮', title: 'בסיסי ספירה', desc: 'בינארי, עשרוני והקסדצימלי: השפה שבה המחשב סופר.', gen: genBases, rank: 200, from: 'encoding' },
    { id: 'url', icon: '🔗', title: 'קישורים מזויפים', desc: 'עשרות סוגי טריקים: שגיאות כתיב, תתי-דומיינים, @, אותיות קיריליות.', gen: genUrl, rank: 500, from: 'url' },
    { id: 'sender', icon: '✉️', title: 'שולחים מתחזים', desc: 'זיהוי מיילים מזויפים לפי כתובת השולח בלבד.', gen: genSender, rank: 500, from: 'phishing' },
    { id: 'ports', icon: '🌐', title: 'פורטים ושירותים', desc: 'מ-5 הפורטים הבסיסיים ועד 20 שירותים שכל אנליסט מכיר בעל פה.', gen: genPorts, rank: 900, from: 'ports' },
    { id: 'logs', icon: '📜', title: 'חקירת לוגים', desc: 'לוגים שהולכים ומתארכים, עם מלכודות ומשתמשים תמימים.', gen: genLogs, rank: 1300, from: 'logs' }
  ];
  var LEVELS = 50;
  function needFor(L) { return 3 + Math.floor(L / 10); }
  function xpFor(L) { return 2 + Math.floor(L / 5); }

  window.CyberPractice = { TRACKS: TRACKS, LEVELS: LEVELS, needFor: needFor, xpFor: xpFor };
})();
