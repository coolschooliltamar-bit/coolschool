/* ==========================================================================
   Cyber_OS lesson player
   One exercise at a time with instant feedback, hearts, streak and an end
   screen (Duolingo style), plus hands-on simulators (Brilliant style).

   LessonPlayer.open({
     title, kicker, xp,            // xp = reward for finishing
     exercises: [ ...see types below ],
     onFinish: function (result) { result.passed, result.xp, result.accuracy }
   })

   Exercise types
     { type:'card', title, text, emoji?, code?, tip? }               – explanation
     { type:'mc', q, code?, options:[..], a:index, why }             – multiple choice
     { type:'tf', q, code?, a:true|false, why }                      – true / false
     { type:'order', q, items:[in correct order], why }              – tap in order
     { type:'tiles', q, code?, answer:[tokens], extra:[tokens], mono?, why } – build answer
     { type:'fill', q, code?, a:'x' | ['x','y'], why, ph? }          – type the answer
     { type:'sim', kind, q, ...options, why }                        – simulator (see SIMS)
   Text fields may contain <b>, <code> and <br> (content is written by us).
   ========================================================================== */
(function () {
  'use strict';

  function h(tag, cls, html) { var e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; }
  function icon(n) { return '<span class="material-symbols-outlined" aria-hidden="true">' + n + '</span>'; }
  function shuffle(a) { a = a.slice(); for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t; } return a; }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function norm(s) { return String(s).trim().toLowerCase().replace(/\s+/g, ' ').replace(/[״"׳']/g, ''); }
  function codeBlock(c) { return c ? '<pre>' + esc(c) + '</pre>' : ''; }
  var PRAISE = ['מצוין!', 'כל הכבוד!', 'בדיוק!', 'יפה מאוד!', 'נכון!', 'מושלם!'];

  /* ---------- Exercise renderers: each returns { ready(), check() } ---------- */
  var R = {};

  R.card = function (ex, root) {
    var c = h('div', 'lp-card', (ex.emoji ? '<span class="lp-emoji">' + ex.emoji + '</span>' : '') +
      '<h3>' + ex.title + '</h3><div class="lp-text">' + ex.text + '</div>' + codeBlock(ex.code) +
      (ex.tip ? '<div class="lp-tip">' + icon('lightbulb') + ' ' + ex.tip + '</div>' : ''));
    root.appendChild(c);
    return { info: true, ready: function () { return true; } };
  };

  function optionsList(root, labels, two, onPick) {
    var box = h('div', 'lp-opts' + (two ? ' two' : '')), sel = -1, btns = [];
    labels.forEach(function (lab, i) {
      var b = h('button', 'lp-opt', '<span class="lp-k">' + (i + 1) + '</span><span>' + lab + '</span>');
      b.type = 'button';
      b.onclick = function () { sel = i; btns.forEach(function (x, j) { x.classList.toggle('is-sel', j === i); }); onPick && onPick(); };
      btns.push(b); box.appendChild(b);
    });
    root.appendChild(box);
    return { get: function () { return sel; }, btns: btns, pick: function (i) { if (btns[i]) btns[i].click(); } };
  }

  R.mc = function (ex, root, api) {
    root.insertAdjacentHTML('beforeend', '<h2 class="lp-q">' + ex.q + '</h2>' + codeBlock(ex.code));
    var order = shuffle(ex.options.map(function (_, i) { return i; }));
    var list = optionsList(root, order.map(function (i) { return ex.options[i]; }), false, api.changed);
    return {
      keys: list.pick,
      ready: function () { return list.get() > -1; },
      check: function () {
        var ok = order[list.get()] === ex.a;
        list.btns[list.get()].classList.add(ok ? 'is-right' : 'is-wrong');
        if (!ok) list.btns[order.indexOf(ex.a)].classList.add('is-right');
        return { ok: ok, why: ex.why, answer: ex.options[ex.a] };
      }
    };
  };

  R.tf = function (ex, root, api) {
    root.insertAdjacentHTML('beforeend', '<div class="lp-kicker">' + icon('help') + 'נכון או לא נכון?</div><h2 class="lp-q">' + ex.q + '</h2>' + codeBlock(ex.code));
    var list = optionsList(root, ['✔ נכון', '✘ לא נכון'], true, api.changed);
    return {
      keys: list.pick,
      ready: function () { return list.get() > -1; },
      check: function () {
        var ok = (list.get() === 0) === !!ex.a;
        list.btns[list.get()].classList.add(ok ? 'is-right' : 'is-wrong');
        return { ok: ok, why: ex.why, answer: ex.a ? 'נכון' : 'לא נכון' };
      }
    };
  };

  function tileBuilder(root, tokens, mono, api) {
    var line = h('div', 'lp-line' + (mono ? ' ltr' : '')), bank = h('div', 'lp-bank' + (mono ? ' ltr' : '')), picked = [];
    var bankBtns = tokens.map(function (t, i) {
      var b = h('button', 'lp-tile' + (mono ? ' mono' : ''), esc(t)); b.type = 'button';
      b.onclick = function () {
        b.classList.add('is-used');
        var p = h('button', 'lp-tile' + (mono ? ' mono' : ''), esc(t)); p.type = 'button';
        var entry = { i: i, el: p }; picked.push(entry);
        p.onclick = function () { picked.splice(picked.indexOf(entry), 1); p.remove(); b.classList.remove('is-used'); api.changed(); };
        line.appendChild(p); api.changed();
      };
      bank.appendChild(b); return b;
    });
    root.appendChild(line); root.appendChild(bank);
    return { picked: function () { return picked.map(function (p) { return tokens[p.i]; }); }, line: line };
  }

  R.tiles = function (ex, root, api) {
    root.insertAdjacentHTML('beforeend', '<div class="lp-kicker">' + icon('extension') + 'בנה את התשובה</div><h2 class="lp-q">' + ex.q + '</h2>' + codeBlock(ex.code));
    var tb = tileBuilder(root, shuffle(ex.answer.concat(ex.extra || [])), ex.mono !== false, api);
    return {
      ready: function () { return tb.picked().length > 0; },
      check: function () {
        var ok = tb.picked().join(' ') === ex.answer.join(' ');
        return { ok: ok, why: ex.why, answer: esc(ex.answer.join(' ')) };
      }
    };
  };

  R.order = function (ex, root, api) {
    root.insertAdjacentHTML('beforeend', '<div class="lp-kicker">' + icon('format_list_numbered') + 'סדר לפי הסדר הנכון</div><h2 class="lp-q">' + ex.q + '</h2>');
    var tb = tileBuilder(root, shuffle(ex.items), !!ex.mono, api);
    tb.line.style.flexDirection = 'column'; tb.line.style.alignItems = 'stretch';
    return {
      ready: function () { return tb.picked().length === ex.items.length; },
      check: function () {
        var ok = tb.picked().join('|') === ex.items.join('|');
        return { ok: ok, why: ex.why, answer: esc(ex.items.join(' ← ')) };
      }
    };
  };

  R.fill = function (ex, root, api) {
    root.insertAdjacentHTML('beforeend', '<div class="lp-kicker">' + icon('keyboard') + 'הקלד את התשובה</div><h2 class="lp-q">' + ex.q + '</h2>' + codeBlock(ex.code));
    var inp = h('input', 'lp-input'); inp.type = 'text'; inp.autocomplete = 'off'; inp.spellcheck = false; inp.placeholder = ex.ph || 'התשובה שלך';
    inp.oninput = api.changed; root.appendChild(inp);
    setTimeout(function () { inp.focus(); }, 50);
    var answers = [].concat(ex.a).map(norm);
    return {
      ready: function () { return inp.value.trim() !== ''; },
      check: function () {
        var ok = answers.indexOf(norm(inp.value)) > -1;
        inp.style.borderColor = ok ? '#19e3b1' : '#ff4d6d';
        return { ok: ok, why: ex.why, answer: esc([].concat(ex.a)[0]) };
      }
    };
  };

  R.sim = function (ex, root, api) {
    root.insertAdjacentHTML('beforeend', '<div class="lp-kicker">' + icon('science') + 'סימולטור</div><h2 class="lp-q">' + ex.q + '</h2>');
    var box = h('div', 'sim'); root.appendChild(box);
    var s = SIMS[ex.kind](box, ex, api);
    return { ready: s.ready, check: function () { var r = s.check(); return { ok: r.ok, why: r.why || ex.why, answer: r.answer }; } };
  };

  /* ---------- Simulators ---------- */
  var SIMS = {};

  // Flip 8 bit switches until the byte equals the target number.
  SIMS.bits = function (box, ex, api) {
    var target = ex.target, on = [0, 0, 0, 0, 0, 0, 0, 0];
    box.innerHTML = '<div class="sim-goal"><span>יעד: <b>' + target + '</b></span><span>עכשיו: <span class="sim-now">0</span></span></div><div class="bits"></div>';
    var grid = box.querySelector('.bits'), now = box.querySelector('.sim-now');
    function val() { return on.reduce(function (a, b, i) { return a + b * Math.pow(2, 7 - i); }, 0); }
    on.forEach(function (_, i) {
      var b = h('button', 'bit', '<b>0</b><small>' + Math.pow(2, 7 - i) + '</small>'); b.type = 'button';
      b.onclick = function () { on[i] ^= 1; b.classList.toggle('on', !!on[i]); b.querySelector('b').textContent = on[i]; now.textContent = val(); now.classList.toggle('hit', val() === target); api.changed(); };
      grid.appendChild(b);
    });
    return { ready: function () { return true; }, check: function () { return { ok: val() === target, answer: target.toString(2).padStart(8, '0') }; } };
  };

  // Toggle r/w/x for user, group, others to match an octal like 754.
  SIMS.chmod = function (box, ex, api) {
    var t = String(ex.target), st = [[0, 0, 0], [0, 0, 0], [0, 0, 0]], who = ['user', 'group', 'other'], L = ['r', 'w', 'x'];
    box.innerHTML = '<div class="sim-goal"><span>יעד: <b>chmod ' + t + '</b></span><span>עכשיו: <span class="sim-now">000</span></span></div><div class="perm"><span></span><span>r=4</span><span>w=2</span><span>x=1</span></div>';
    var grid = box.querySelector('.perm'), now = box.querySelector('.sim-now');
    function oct() { return st.map(function (r) { return r[0] * 4 + r[1] * 2 + r[2]; }).join(''); }
    who.forEach(function (w, r) {
      grid.appendChild(h('span', null, w));
      L.forEach(function (l, c) {
        var b = h('button', null, l); b.type = 'button';
        b.onclick = function () { st[r][c] ^= 1; b.classList.toggle('on', !!st[r][c]); now.textContent = oct(); now.classList.toggle('hit', oct() === t); api.changed(); };
        grid.appendChild(b);
      });
    });
    return { ready: function () { return true; }, check: function () { return { ok: oct() === t, answer: t }; } };
  };

  // Sort the bars by swapping neighbours (bubble sort by hand).
  SIMS.sorter = function (box, ex, api) {
    var arr = ex.values.slice(), sel = -1, swaps = 0, max = Math.max.apply(null, arr);
    box.innerHTML = '<div class="sim-goal"><span>לחץ על עמודה ואז על השכנה שלה כדי להחליף ביניהן. מטרה: מהקטן לגדול (משמאל לימין).</span><span>החלפות: <span class="sim-now">0</span></span></div><div class="bars"></div>';
    var bars = box.querySelector('.bars'), now = box.querySelector('.sim-now');
    function sorted() { for (var i = 1; i < arr.length; i++) if (arr[i - 1] > arr[i]) return false; return true; }
    function draw() {
      bars.innerHTML = ''; bars.classList.toggle('done', sorted());
      arr.forEach(function (v, i) {
        var b = h('button', i === sel ? 'sel' : '', v); b.type = 'button'; b.style.height = (25 + 75 * v / max) + '%';
        b.onclick = function () {
          if (sel === -1) sel = i;
          else if (Math.abs(sel - i) === 1) { var t = arr[sel]; arr[sel] = arr[i]; arr[i] = t; sel = -1; swaps++; now.textContent = swaps; }
          else sel = i;
          draw(); api.changed();
        };
        bars.appendChild(b);
      });
    }
    draw();
    return { ready: function () { return true; }, check: function () { return { ok: sorted(), answer: ex.values.slice().sort(function (a, b) { return a - b; }).join(', ') }; } };
  };

  // Decide allow / block for each packet according to a policy.
  SIMS.firewall = function (box, ex, api) {
    var pick = {};
    box.innerHTML = '<p class="sim-rules">' + icon('policy') + ' ' + ex.policy + '</p><div class="pkts"></div>';
    var list = box.querySelector('.pkts');
    ex.packets.forEach(function (p, i) {
      var row = h('div', 'pkt', '<code>' + esc(p.text) + '</code><div class="seg"><button type="button" class="allow">אפשר</button><button type="button" class="block">חסום</button></div>');
      var a = row.querySelector('.allow'), b = row.querySelector('.block');
      a.onclick = function () { pick[i] = true; a.classList.add('on'); b.classList.remove('on'); api.changed(); };
      b.onclick = function () { pick[i] = false; b.classList.add('on'); a.classList.remove('on'); api.changed(); };
      list.appendChild(row);
    });
    return {
      ready: function () { return Object.keys(pick).length === ex.packets.length; },
      check: function () {
        var bad = ex.packets.filter(function (p, i) { return pick[i] !== p.allow; });
        return { ok: !bad.length, answer: bad.length ? 'בדוק שוב: ' + bad.map(function (p) { return p.text; }).join(' · ') : '' };
      }
    };
  };

  // Caesar wheel: slide the shift until the message reads correctly.
  SIMS.caesar = function (box, ex, api) {
    var A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ', shift = 0;
    function dec(s, k) { return s.replace(/[A-Z]/g, function (c) { return A[(A.indexOf(c) - k + 26) % 26]; }); }
    box.innerHTML = '<div class="sim-goal"><span>הודעה מוצפנת: <b>' + ex.cipher + '</b></span><span>הזזה: <span class="sim-now">0</span></span></div>' +
      '<input class="range" type="range" min="0" max="25" value="0" aria-label="הזזה"><div class="wheel"></div><div class="sim-out"></div>';
    var r = box.querySelector('.range'), wheel = box.querySelector('.wheel'), out = box.querySelector('.sim-out'), now = box.querySelector('.sim-now');
    function draw() {
      wheel.innerHTML = A.split('').map(function (c, i) { return '<span>' + c + '<b>' + A[(i - shift + 26) % 26] + '</b></span>'; }).join('');
      out.textContent = dec(ex.cipher, shift); now.textContent = shift;
    }
    r.oninput = function () { shift = +r.value; draw(); api.changed(); };
    draw();
    return { ready: function () { return true; }, check: function () { return { ok: dec(ex.cipher, shift) === ex.plain, answer: 'הזזה ' + ex.key + ' → ' + ex.plain }; } };
  };

  // Live SHA-256: find an input whose hash starts with the required prefix (proof of work).
  SIMS.hash = function (box, ex, api) {
    var prefix = ex.prefix || '0', last = '';
    box.innerHTML = '<div class="sim-goal"><span>מצא קלט שה-SHA-256 שלו מתחיל ב-<b>' + prefix + '</b></span><span>ניסיונות: <span class="sim-now">0</span></span></div>' +
      '<input class="lp-input" type="text" value="' + esc(ex.start || 'block-1') + '" aria-label="קלט"><div class="sim-row" style="margin-top:10px"><button type="button" class="sim-btn">nonce + 1</button></div><div class="hashbox">…</div>';
    var inp = box.querySelector('input'), out = box.querySelector('.hashbox'), now = box.querySelector('.sim-now'), tries = 0;
    function run() {
      tries++; now.textContent = tries;
      var data = new TextEncoder().encode(inp.value);
      if (!(window.crypto && crypto.subtle)) { out.textContent = '(הדפדפן לא תומך ב-crypto.subtle)'; last = prefix; return; }
      crypto.subtle.digest('SHA-256', data).then(function (buf) {
        last = Array.prototype.map.call(new Uint8Array(buf), function (b) { return b.toString(16).padStart(2, '0'); }).join('');
        var hit = last.indexOf(prefix) === 0;
        out.innerHTML = hit ? '<span class="z">' + last.slice(0, prefix.length) + '</span>' + last.slice(prefix.length) : last;
        now.classList.toggle('hit', hit); api.changed();
      });
    }
    inp.oninput = run;
    box.querySelector('.sim-btn').onclick = function () {
      var m = /(\d+)$/.exec(inp.value);
      inp.value = m ? inp.value.slice(0, m.index) + (+m[1] + 1) : inp.value + '-1'; run();
    };
    run();
    return { ready: function () { return true; }, check: function () { return { ok: last.indexOf(prefix) === 0, answer: 'המשך ללחוץ nonce + 1 עד שהגיבוב מתחיל ב-' + prefix }; } };
  };

  // Write a small JavaScript function; real tests run in the browser.
  SIMS.jsrun = function (box, ex, api) {
    box.innerHTML = '<textarea class="code-ed" spellcheck="false" aria-label="עורך קוד"></textarea><div class="sim-row" style="margin-top:10px"><button type="button" class="sim-btn">▶ הרץ בדיקות</button></div><div class="tests"></div>';
    var ed = box.querySelector('textarea'), tests = box.querySelector('.tests'), passed = false;
    ed.value = ex.starter;
    ed.addEventListener('keydown', function (e) { if (e.key === 'Tab') { e.preventDefault(); var s = ed.selectionStart; ed.value = ed.value.slice(0, s) + '  ' + ed.value.slice(ed.selectionEnd); ed.selectionStart = ed.selectionEnd = s + 2; } e.stopPropagation(); });
    function run() {
      var fn, out = [];
      try { fn = new Function(ed.value + '\n;return ' + ex.fn + ';')(); } catch (e) { tests.innerHTML = '<div class="fail">שגיאת תחביר: ' + esc(e.message) + '</div>'; passed = false; return; }
      passed = ex.tests.every(function (t) {
        var got, ok;
        try { got = fn.apply(null, t.args); ok = JSON.stringify(got) === JSON.stringify(t.expect); } catch (e) { got = 'Error: ' + e.message; ok = false; }
        out.push('<div class="' + (ok ? 'pass' : 'fail') + '">' + (ok ? '✔ ' : '✘ ') + ex.fn + '(' + t.args.map(function (a) { return JSON.stringify(a); }).join(', ') + ') → ' + esc(JSON.stringify(got)) + (ok ? '' : '   (expected ' + esc(JSON.stringify(t.expect)) + ')') + '</div>');
        return ok;
      });
      tests.innerHTML = out.join('');
      api.changed();
    }
    box.querySelector('.sim-btn').onclick = run;
    return { ready: function () { return true; }, check: function () { run(); return { ok: passed, answer: ex.solution ? 'פתרון אפשרי: ' + ex.solution : '' }; } };
  };

  // Trace a loop: fill in the value of a variable after each iteration.
  SIMS.trace = function (box, ex, api) {
    box.innerHTML = codeBlock(ex.code) + '<table class="trace"><tr><th>' + ex.iterLabel + '</th><th>' + ex.varName + '</th></tr></table>';
    var tbl = box.querySelector('table'), inputs = [];
    ex.rows.forEach(function (r) {
      var tr = h('tr', null, '<td>' + r.label + '</td><td></td>'), inp = h('input'); inp.type = 'text'; inp.inputMode = 'numeric'; inp.oninput = api.changed;
      tr.lastChild.appendChild(inp); inputs.push(inp); tbl.appendChild(tr);
    });
    return {
      ready: function () { return inputs.every(function (i) { return i.value.trim() !== ''; }); },
      check: function () {
        var ok = true;
        inputs.forEach(function (inp, i) { var good = norm(inp.value) === norm(ex.rows[i].value); inp.style.borderColor = good ? '#19e3b1' : '#ff4d6d'; ok = ok && good; });
        return { ok: ok, answer: ex.rows.map(function (r) { return r.value; }).join(', ') };
      }
    };
  };

  // Run a (simulated) port scan, then tick the ports that should be closed.
  SIMS.portscan = function (box, ex, api) {
    box.innerHTML = '<div class="sim-row"><button type="button" class="sim-btn">▶ nmap -sV ' + ex.host + '</button><span style="color:#8aa0ad;font-size:13px">סריקה מדומה, רק על השרת של הארגון שלך ובאישור</span></div><div class="sim-term">$ </div><div class="sim-list"></div>';
    var term = box.querySelector('.sim-term'), list = box.querySelector('.sim-list'), scanned = false, picks = {};
    box.querySelector('.sim-btn').onclick = function () {
      if (scanned) return; scanned = true;
      var lines = ['Starting Nmap scan on ' + ex.host + ' ...', 'PORT      STATE  SERVICE'].concat(ex.ports.map(function (p) { return (p.port + '/tcp').padEnd(10) + 'open   ' + p.service; })).concat(['Nmap done: 1 IP address scanned']);
      var i = 0;
      (function step() {
        term.textContent += (i ? '\n' : 'nmap -sV ' + ex.host + '\n') + lines[i]; i++;
        if (i < lines.length) setTimeout(step, 160);
        else {
          list.innerHTML = '<p class="sim-rules">' + ex.ask + '</p>';
          ex.ports.forEach(function (p, k) {
            var lab = h('label', 'sim-check', '<input type="checkbox"><code>' + p.port + '/' + esc(p.service) + '</code>');
            lab.querySelector('input').onchange = function (e) { picks[k] = e.target.checked; api.changed(); };
            list.appendChild(lab);
          });
          api.changed();
        }
      })();
    };
    return {
      ready: function () { return scanned; },
      check: function () {
        var ok = ex.ports.every(function (p, k) { return !!picks[k] === !!p.close; });
        return { ok: ok, answer: 'לסגור: ' + ex.ports.filter(function (p) { return p.close; }).map(function (p) { return p.port + ' (' + p.service + ')'; }).join(', ') };
      }
    };
  };

  // See how a login query is built, then switch to a parameterized query (defence).
  SIMS.sqlfix = function (box, ex, api) {
    box.innerHTML = '<div class="sim-row"><input class="lp-input" style="height:48px;font-size:15px" type="text" value="' + esc(ex.input) + '" aria-label="שם משתמש"></div>' +
      '<label class="sim-check"><input type="checkbox"> שאילתה עם פרמטרים (Prepared Statement)</label><pre class="q"></pre><div class="sim-rules r"></div>';
    var inp = box.querySelector('input[type=text]'), safe = box.querySelector('input[type=checkbox]'), q = box.querySelector('.q'), r = box.querySelector('.r');
    function draw() {
      var v = inp.value;
      if (safe.checked) { q.textContent = "SELECT * FROM users WHERE name = ?\n-- params: [" + JSON.stringify(v) + "]"; r.innerHTML = '🛡️ הקלט נשלח כ<b>נתון</b> בלבד. המסד לא מריץ אותו כקוד, כך שגרש או OR לא משנים את השאילתה.'; }
      else { q.textContent = "SELECT * FROM users WHERE name = '" + v + "'"; r.innerHTML = /'|--/.test(v) ? '⚠️ הקלט הפך ל<b>חלק מהקוד</b> של השאילתה. זו בדיוק הבעיה ש-SQL Injection מנצלת.' : 'הקלט מודבק לתוך מחרוזת השאילתה.'; }
      api.changed();
    }
    inp.oninput = draw; safe.onchange = draw; draw();
    return { ready: function () { return true; }, check: function () { return { ok: safe.checked, answer: 'סמן "שאילתה עם פרמטרים" כדי להגן על המערכת' }; } };
  };

  /* ---------- Player ---------- */
  function open(opts) {
    var queue = opts.exercises.slice(), total = queue.length, done = 0, hearts = opts.hearts || 3, streak = 0, best = 0, mistakes = 0, answered = 0, t0 = Date.now();
    var root = h('div', 'lp'); root.setAttribute('role', 'dialog'); root.setAttribute('aria-label', opts.title);
    root.innerHTML = '<div class="lp-top"><button class="lp-x" type="button" aria-label="יציאה">' + icon('close') + '</button><div class="lp-prog"><i></i></div>' +
      '<div class="lp-streak" title="רצף תשובות נכונות">' + icon('local_fire_department') + '<span>0</span></div><div class="lp-hearts" title="לבבות">' + icon('favorite') + '<span>' + hearts + '</span></div></div>' +
      '<div class="lp-body"><div class="lp-stage"></div></div><div class="lp-foot"><div class="lp-foot__in"><div class="lp-fb"></div><button class="lp-skip" type="button">דלג</button><button class="lp-btn" type="button" disabled>בדיקה</button></div></div>';
    document.body.appendChild(root); document.documentElement.style.overflow = 'hidden';
    var stage = root.querySelector('.lp-stage'), foot = root.querySelector('.lp-foot'), fb = root.querySelector('.lp-fb'), btn = root.querySelector('.lp-btn'), skip = root.querySelector('.lp-skip');
    var bar = root.querySelector('.lp-prog i'), heartEl = root.querySelector('.lp-hearts span'), streakEl = root.querySelector('.lp-streak span');
    var cur, ctl, mode = 'check';

    function close() { root.remove(); document.documentElement.style.overflow = ''; document.removeEventListener('keydown', onKey, true); }
    root.querySelector('.lp-x').onclick = function () { close(); opts.onClose && opts.onClose(); };

    function progress() { bar.style.width = Math.round(100 * done / total) + '%'; }
    function next() {
      foot.className = 'lp-foot'; fb.innerHTML = '';
      if (!queue.length) return finish(true);
      cur = queue.shift();
      stage.className = 'lp-stage'; void stage.offsetWidth; stage.innerHTML = '';
      ctl = null;
      ctl = R[cur.type](cur, stage, { changed: function () { if (mode === 'check' && ctl) btn.disabled = !ctl.ready(); } });
      mode = 'check';
      btn.textContent = ctl.info ? 'המשך' : 'בדיקה';
      btn.disabled = !ctl.ready();
      skip.style.visibility = ctl.info ? 'hidden' : 'visible';
      root.querySelector('.lp-body').scrollTop = 0;
    }
    function check() {
      if (ctl.info) { done++; progress(); return next(); }
      var r = ctl.check(); answered++;
      if (r.ok) {
        done++; streak++; best = Math.max(best, streak);
        foot.className = 'lp-foot ok';
        fb.innerHTML = '<div class="lp-fb__ic">' + icon('check') + '</div><div><b>' + PRAISE[Math.floor(Math.random() * PRAISE.length)] + (streak >= 3 ? ' 🔥 ' + streak + ' ברצף' : '') + '</b>' + (r.why ? '<p>' + r.why + '</p>' : '') + '</div>';
      } else {
        mistakes++; streak = 0; hearts--; heartEl.textContent = Math.max(0, hearts);
        root.querySelector('.lp-hearts').animate && root.querySelector('.lp-hearts').animate([{ transform: 'scale(1.4)' }, { transform: 'scale(1)' }], 300);
        queue.push(cur); // try it again at the end, like a review
        foot.className = 'lp-foot bad';
        fb.innerHTML = '<div class="lp-fb__ic">' + icon('close') + '</div><div><b>לא בדיוק</b><p>' + (r.answer ? 'התשובה הנכונה: <b>' + r.answer + '</b><br>' : '') + (r.why || '') + '</p></div>';
      }
      streakEl.textContent = streak; progress();
      mode = 'next'; btn.textContent = 'המשך'; btn.disabled = false; skip.style.visibility = 'hidden';
      if (hearts <= 0) { btn.textContent = 'סיום'; mode = 'fail'; }
    }
    btn.onclick = function () { if (mode === 'check') check(); else if (mode === 'fail') finish(false); else next(); };
    skip.onclick = function () { if (mode !== 'check') return; queue.push(cur); next(); };

    function onKey(e) {
      if (e.key === 'Escape') { close(); opts.onClose && opts.onClose(); return; }
      var typing = /^(INPUT|TEXTAREA)$/.test(e.target.tagName);
      if (e.key === 'Enter' && !btn.disabled && !(e.target.tagName === 'TEXTAREA')) { e.preventDefault(); btn.click(); }
      else if (!typing && mode === 'check' && ctl && ctl.keys && /^[1-9]$/.test(e.key)) ctl.keys(+e.key - 1);
      e.stopPropagation();
    }
    document.addEventListener('keydown', onKey, true);

    function finish(passed) {
      var acc = answered ? Math.round(100 * (answered - mistakes) / answered) : 100;
      var xp = passed ? (opts.xp || 0) + (passed && !mistakes && opts.xp ? 5 : 0) : 0;
      var secs = Math.round((Date.now() - t0) / 1000);
      foot.style.display = 'none'; root.querySelector('.lp-top').style.visibility = 'hidden';
      stage.className = 'lp-stage lp-end' + (passed ? '' : ' fail');
      stage.innerHTML = '<div class="lp-end__badge">' + icon(passed ? 'workspace_premium' : 'heart_broken') + '</div>' +
        '<h2>' + (passed ? (mistakes ? 'השיעור הושלם!' : 'שיעור מושלם! בלי טעויות') : 'נגמרו הלבבות') + '</h2>' +
        '<p>' + (passed ? opts.title : 'לא נורא. כל ניסיון מלמד משהו. נסה שוב, השאלות יגיעו בסדר אחר.') + '</p>' +
        '<div class="lp-stats">' + (passed ? '<div class="lp-stat xp"><small>XP</small><b>+' + xp + '</b></div>' : '') +
        '<div class="lp-stat acc"><small>דיוק</small><b>' + acc + '%</b></div><div class="lp-stat time"><small>זמן</small><b>' + Math.floor(secs / 60) + ':' + String(secs % 60).padStart(2, '0') + '</b></div></div>' +
        '<div class="sim-row" style="justify-content:center;margin-top:22px"><button class="lp-btn" type="button">' + (passed ? 'המשך' : 'נסה שוב') + '</button></div>';
      if (passed) confetti();
      stage.querySelector('.lp-btn').onclick = function () { close(); if (!passed && opts.retry) opts.retry(); };
      opts.onFinish && opts.onFinish({ passed: passed, xp: xp, accuracy: acc, bestStreak: best });
    }
    function confetti() {
      if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
      var c = h('div', 'lp-confetti'), colors = ['#25d1f4', '#a855f7', '#19e3b1', '#fbbf24', '#f472b6'];
      for (var i = 0; i < 70; i++) { var p = h('i'); p.style.left = Math.random() * 100 + '%'; p.style.background = colors[i % colors.length]; p.style.animationDuration = (1.6 + Math.random() * 1.6) + 's'; p.style.animationDelay = Math.random() * .5 + 's'; c.appendChild(p); }
      root.appendChild(c); setTimeout(function () { c.remove(); }, 4000);
    }

    progress(); next();
    return { close: close };
  }

  window.LessonPlayer = { open: open, shuffle: shuffle, SIMS: SIMS };
})();
