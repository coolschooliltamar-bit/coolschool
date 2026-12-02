/* ==========================================================================
   Cyber_OS shared UI layer (navigation, XP bar, command palette, toasts)
   --------------------------------------------------------------------------
   Include in <head> after Tailwind:  <script src="assets/cyber-ui.js"></script>
   Then put <div id="cx-nav"></div> where the top bar should go (first thing
   in <body>). Full-screen "app" pages use <body data-cx-mode="dock"> instead
   and get a small floating dock.

   This file only READS the game data in localStorage (name, class, XP).
   It never changes XP or progress. The only key it writes is cyber_ui_fx
   (the "reduce effects" switch). Logout clears the same keys index.html does.

   To add a page to the menus, add one line to NAV below.
   ========================================================================== */
(function () {
  'use strict';

  /* ---------- Site map (one place for every page) ---------- */
  // group: where it sits in the drawer. tab: shown in the phone tab bar.
  var NAV = [
    { href: 'index.html',           label: 'לוח בקרה',       icon: 'space_dashboard', group: 'main',     tab: true, hint: 'הבית שלך' },
    { href: 'missions.html',        label: 'משימות',         icon: 'assignment',      group: 'main',     tab: true, hint: 'משימות יומיות ושבועיות' },
    { href: 'learning_modula.html', label: 'מרכז למידה',     icon: 'menu_book',       group: 'main', hint: 'שיעורים והסברים' },
    { href: 'Skill_tree.html',      label: 'עץ מיומנויות',   icon: 'account_tree',    group: 'main',     tab: true, hint: '130 שיעורים בחמישה מסלולים' },
    { href: 'challenges/index.html',    label: 'אקדמיית סייבר',  icon: 'school',          group: 'academy',  tab: true, hint: 'אתגרים: Inspect, מורס, ASCII, פישינג ועוד' },
    { href: 'challenges/practice.html', label: 'זירת אימונים',   icon: 'fitness_center',  group: 'academy',  hint: 'תרגול בלי סוף' },
    { href: 'challenges/roadmap.html',  label: 'תוכנית לימודים', icon: 'map',             group: 'academy',  hint: 'מסלול לימודים לשלוש שנים' },
    { href: 'map.html',             label: 'ארכיון וירוסים', icon: 'coronavirus',     group: 'train',    hint: 'היסטוריה של נוזקות מפורסמות' },
    { href: 'prctice_virus.html',   label: 'מפת וירוסים',    icon: 'bug_report',      group: 'train',    hint: 'מסלול תרגול' },
    { href: 'PvP_arena.html',       label: 'זירת קרב',       icon: 'swords',          group: 'train',    hint: 'סימולטור שולחן עבודה' },
    { href: 'sentinel.html',        label: 'Sentinel',       icon: 'shield_person',   group: 'train',    hint: 'מרכז פיקוד' },
    { href: 'leadbored.html',       label: 'דירוגים',        icon: 'leaderboard',     group: 'social',   hint: 'טבלת המובילים' },
    { href: 'community.html',       label: 'קהילה',          icon: 'groups',          group: 'social',   hint: 'צוותים ופורומים' },
    { href: 'armory.html',          label: 'נשקייה',         icon: 'storefront',      group: 'social',   hint: 'ערכות נושא ופריטים' },
    { href: 'settings.html',        label: 'הגדרות',         icon: 'settings',        group: 'account',  hint: 'פרופיל ומערכת' }
  ];
  var GROUPS = { main: 'ראשי', academy: 'אקדמיה', train: 'אימון וזירות', social: 'קהילה ודירוג', account: 'חשבון' };
  // Pages shown in the wide top bar (the rest are in the drawer / palette).
  var TOP = ['index.html', 'challenges/index.html', 'missions.html', 'learning_modula.html', 'Skill_tree.html', 'map.html', 'PvP_arena.html', 'leadbored.html', 'community.html'];

  /* ---------- Paths ---------- */
  var me = document.currentScript;
  var BASE = me ? me.src.replace(/assets\/cyber-ui\.js(\?.*)?$/, '') : '';
  function url(href) { return BASE + href; }
  function here() {
    var p = decodeURIComponent(location.pathname);
    var b = decodeURIComponent(BASE.replace(/^[a-z]+:\/\/[^/]*/i, ''));
    var rel = p.indexOf(b) === 0 ? p.slice(b.length) : p.split('/').pop();
    return (rel || 'index.html').toLowerCase();
  }
  var CURRENT = here();
  function isCurrent(item) { return item.href.toLowerCase() === CURRENT; }

  /* ---------- Storage helpers (read-only for game data) ---------- */
  function get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function set(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
  function del(k) { try { localStorage.removeItem(k); } catch (e) {} }

  // Same formula the pages use: level = floor(sqrt(xp / 100)), at least 1.
  function levelOf(xp) { return Math.floor(Math.sqrt(xp / 100)) || 1; }
  function stats() {
    var xp = parseInt(get('cyber_agent_xp'), 10) || 0;
    var lvl = levelOf(xp);
    var from = lvl === 1 ? 0 : lvl * lvl * 100;
    var to = (lvl + 1) * (lvl + 1) * 100;
    return {
      name: get('cyber_agent_name'),
      cls: get('cyber_agent_class') || 'Agent',
      xp: xp, lvl: lvl, to: to,
      pct: Math.max(0, Math.min(100, ((xp - from) / (to - from)) * 100)),
      title: lvl >= 12 ? 'אליטה' : lvl >= 8 ? 'מומחה' : lvl >= 5 ? 'מגן' : lvl >= 3 ? 'חוקר' : 'טירון'
    };
  }
  var CLASS_HE = { Hacker: 'האקר', Defender: 'מגן', Architect: 'ארכיטקט', Agent: 'סוכן' };

  // Pages that call checkSession() without defining it get the same rule
  // index.html uses (15 minutes of inactivity ends the session).
  if (typeof window.checkSession !== 'function') {
    window.checkSession = function () {
      var last = get('cyber_auth_time');
      if (last && Date.now() - last > 15 * 60 * 1000) {
        del('cyber_agent_name'); del('cyber_auth_time'); del('cyber_access_granted');
        return false;
      }
      return true;
    };
  }

  function logout() {
    del('cyber_agent_name'); del('cyber_auth_time'); del('cyber_access_granted');
    location.href = url('index.html');
  }

  /* ---------- Avatar: local SVG, so it works offline too ---------- */
  function hash(s) { var h = 2166136261; for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
  function avatar(seed) {
    seed = String(seed || 'agent');
    var h = hash(seed), hue = h % 360, hue2 = (hue + 70) % 360;
    var init = seed.replace(/[^A-Za-z0-9֐-׿]/g, '').slice(0, 2).toUpperCase() || '#';
    var cells = '';
    for (var i = 0; i < 15; i++) if ((h >> i) & 1) {
      var x = i % 3, y = Math.floor(i / 3);
      cells += '<rect x="' + (14 + x * 12) + '" y="' + (10 + y * 9) + '" width="10" height="7" rx="2"/>';
      if (x < 2) cells += '<rect x="' + (14 + (4 - x) * 12) + '" y="' + (10 + y * 9) + '" width="10" height="7" rx="2"/>';
    }
    var svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 88 88">' +
      '<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="hsl(' + hue + ',85%,55%)"/><stop offset="1" stop-color="hsl(' + hue2 + ',80%,45%)"/></linearGradient></defs>' +
      '<rect width="88" height="88" fill="#0b1216"/><g fill="url(#g)" opacity=".28">' + cells + '</g>' +
      '<text x="44" y="57" text-anchor="middle" font-family="Space Grotesk,Arial,sans-serif" font-size="30" font-weight="800" fill="url(#g)">' +
      init.replace(/[<&]/g, '') + '</text></svg>';
    return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  }
  // A neutral circuit-board picture for broken large images (banners, covers).
  function banner() {
    var svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 480 270" preserveAspectRatio="xMidYMid slice">' +
      '<defs><linearGradient id="b" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#0b1a22"/><stop offset="1" stop-color="#160f2a"/></linearGradient>' +
      '<radialGradient id="r" cx=".75" cy=".3" r=".6"><stop offset="0" stop-color="#25d1f4" stop-opacity=".35"/><stop offset="1" stop-color="#25d1f4" stop-opacity="0"/></radialGradient></defs>' +
      '<rect width="480" height="270" fill="url(#b)"/><rect width="480" height="270" fill="url(#r)"/>' +
      '<g fill="none" stroke="#25d1f4" stroke-opacity=".35" stroke-width="1.5"><path d="M0 200h120l30-30h90l20 20h220"/><path d="M0 90h70l40 40h110l30-30h230"/><path d="M300 0v60l30 30v180"/><path d="M180 270v-50l-20-20V120"/></g>' +
      '<g fill="#25d1f4"><circle cx="150" cy="170" r="4"/><circle cx="240" cy="170" r="4"/><circle cx="330" cy="90" r="4"/><circle cx="160" cy="120" r="4"/></g>' +
      '<path d="M360 70l50 20v40c0 35-22 58-50 70-28-12-50-35-50-70V90z" fill="#25d1f4" fill-opacity=".12" stroke="#25d1f4" stroke-opacity=".7" stroke-width="2"/></svg>';
    return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  }
  // Any broken image (offline, blocked avatar service) gets a generated avatar.
  document.addEventListener('error', function (e) {
    var t = e.target;
    if (!t || t.tagName !== 'IMG' || t.dataset.cxFb) return;
    t.dataset.cxFb = '1';
    var src = t.getAttribute('src') || '';
    var m = /seed=([^&]+)/.exec(src);
    var big = (t.clientWidth || t.width || 0) > 140 && !m;
    t.src = big ? banner() : avatar(m ? decodeURIComponent(m[1]) : (t.alt || 'x'));
  }, true);

  /* ---------- Small DOM helpers ---------- */
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function icon(n) { return '<span class="material-symbols-outlined" aria-hidden="true">' + n + '</span>'; }
  function link(item, cls) {
    return '<a class="' + (cls || 'cx-link') + '" href="' + url(item.href) + '"' + (isCurrent(item) ? ' aria-current="page"' : '') + '>' +
      icon(item.icon) + '<span>' + esc(item.label) + '</span>' + (cls === 'cx-link cx-dl' && item.hint ? '<small>' + esc(item.hint) + '</small>' : '') + '</a>';
  }
  var isMac = /Mac|iPhone|iPad/.test(navigator.platform || '');

  /* ---------- Top bar ---------- */
  function navHTML() {
    var top = NAV.filter(function (n) { return TOP.indexOf(n.href) > -1; });
    var cur = NAV.filter(isCurrent)[0];
    if (cur && TOP.indexOf(cur.href) < 0) top.push(cur); // always show where you are
    return '' +
      '<div class="cx-nav__in">' +
        '<button class="cx-btn cx-burger" type="button" data-cx="drawer" aria-label="תפריט">' + icon('menu') + '</button>' +
        '<a class="cx-brand" href="' + url('index.html') + '" aria-label="Cyber_OS – לוח בקרה">' +
          '<img src="' + url('assets/img/logo-128.webp') + '" alt="" width="38" height="38">' +
          '<span><b>Cyber_OS</b><small>AGENT_ACADEMY</small></span></a>' +
        '<nav class="cx-links" aria-label="ניווט ראשי">' + top.map(function (n) { return link(n); }).join('') + '</nav>' +
        '<span class="cx-spacer"></span>' +
        '<button class="cx-btn cx-search-btn" type="button" data-cx="palette" aria-label="חיפוש וניווט מהיר">' +
          '<span style="display:flex;align-items:center;gap:6px">' + icon('search') + '<span class="cx-search-lbl">חיפוש מהיר</span></span>' +
          '<span class="cx-kbd">' + (isMac ? '⌘K' : 'Ctrl K') + '</span></button>' +
        '<div id="cx-user"></div>' +
      '</div>';
  }

  function userHTML() {
    var s = stats();
    if (!s.name) {
      return '<a class="cx-btn cx-btn--primary" href="' + url('index.html') + '">' + icon('fingerprint') + '<span>כניסת סוכן</span></a>';
    }
    return '' +
      '<div style="display:flex;align-items:center;gap:8px">' +
      '<a class="cx-xp" id="cx-xp" href="' + url('Skill_tree.html') + '" title="' + s.xp.toLocaleString() + ' XP · עוד ' + (s.to - s.xp).toLocaleString() + ' לרמה הבאה">' +
        '<span class="cx-lvl" id="cx-lvl">' + s.lvl + '</span>' +
        '<span class="cx-xp__meta"><span class="cx-xp__row"><span>' + s.title + '</span><b><span id="nav-global-xp">' + s.xp.toLocaleString() + '</span> XP</b></span>' +
        '<span class="cx-bar"><i id="cx-bar" style="width:' + s.pct + '%"></i></span></span></a>' +
      '<div class="cx-me" id="cx-me">' +
        '<button class="cx-me__btn" type="button" data-cx="menu" aria-haspopup="true" aria-expanded="false">' +
          '<span class="cx-me__txt"><b id="nav-user-name">' + esc(s.name) + '</b><small id="nav-user-level">LVL ' + s.lvl + ' · ' + esc(CLASS_HE[s.cls] || s.cls) + '</small></span>' +
          '<span class="cx-avatar"><img id="nav-user-avatar" alt="" src="' + avatar(s.name) + '"></span>' +
        '</button>' +
        '<div class="cx-menu" role="menu">' +
          '<a role="menuitem" href="' + url('settings.html') + '">' + icon('person') + 'פרופיל והגדרות</a>' +
          '<a role="menuitem" href="' + url('Skill_tree.html') + '">' + icon('account_tree') + 'ההתקדמות שלי</a>' +
          '<button role="menuitem" type="button" data-cx="fx">' + icon('auto_awesome') + '<span id="cx-fx-lbl"></span></button>' +
          '<hr><button role="menuitem" type="button" class="cx-danger" data-cx="logout">' + icon('power_settings_new') + 'התנתקות</button>' +
        '</div></div></div>';
  }

  function drawerHTML() {
    var out = '<div class="cx-drawer__head"><a class="cx-brand" href="' + url('index.html') + '"><img src="' + url('assets/img/logo-128.webp') + '" alt="" width="38" height="38"><span><b>Cyber_OS</b><small>AGENT_ACADEMY</small></span></a>' +
      '<button class="cx-btn" type="button" data-cx="close" aria-label="סגירה">' + icon('close') + '</button></div><nav class="cx-drawer__body" aria-label="כל הדפים">';
    Object.keys(GROUPS).forEach(function (g) {
      var items = NAV.filter(function (n) { return n.group === g; });
      if (!items.length) return;
      out += '<h6>' + GROUPS[g] + '</h6>' + items.map(function (n) { return link(n, 'cx-link cx-dl'); }).join('');
    });
    out += '</nav><div class="cx-drawer__me">' +
      '<button class="cx-btn" type="button" data-cx="palette" style="justify-content:space-between">' +
      '<span style="display:flex;gap:6px;align-items:center">' + icon('search') + 'חיפוש מהיר</span><span class="cx-kbd">' + (isMac ? '⌘K' : 'Ctrl K') + '</span></button>' +
      (stats().name ? '<button class="cx-btn" type="button" data-cx="logout" style="color:var(--cx-red)">' + icon('power_settings_new') + 'התנתקות</button>' : '') +
      '</div>';
    return out;
  }

  function tabsHTML() {
    return NAV.filter(function (n) { return n.tab; }).slice(0, 4).map(function (n) {
      return '<a href="' + url(n.href) + '"' + (isCurrent(n) ? ' aria-current="page"' : '') + '>' + icon(n.icon) + '<span>' + esc(n.label) + '</span></a>';
    }).join('') + '<button type="button" data-cx="drawer">' + icon('apps') + '<span>עוד</span></button>';
  }

  /* ---------- Command palette ---------- */
  var pal, palList, palInput, palItems = [], palIdx = 0;
  function actions() {
    var a = NAV.map(function (n) { return { label: n.label, hint: n.hint || '', icon: n.icon, href: url(n.href), group: GROUPS[n.group] }; });
    a.push({ label: lowFx() ? 'הפעלת אפקטים' : 'הפחתת אפקטים ותנועה', hint: 'נוחות', icon: 'auto_awesome', run: toggleFx });
    if (stats().name) a.push({ label: 'התנתקות', hint: 'יציאה מהחשבון', icon: 'power_settings_new', run: logout });
    else a.push({ label: 'כניסת סוכן', hint: 'התחברות', icon: 'fingerprint', href: url('index.html') });
    return a;
  }
  function renderPal() {
    var q = palInput.value.trim().toLowerCase();
    palItems = actions().filter(function (a) { return !q || (a.label + ' ' + a.hint + ' ' + (a.href || '')).toLowerCase().indexOf(q) > -1; });
    palIdx = Math.min(palIdx, Math.max(0, palItems.length - 1));
    palList.innerHTML = palItems.length ? palItems.map(function (a, i) {
      var inner = icon(a.icon) + '<span>' + esc(a.label) + '</span><small>' + esc(a.hint) + '</small>';
      return '<li class="' + (i === palIdx ? 'is-active' : '') + '" data-i="' + i + '">' +
        (a.href ? '<a href="' + a.href + '">' + inner + '</a>' : '<button type="button">' + inner + '</button>') + '</li>';
    }).join('') : '<li class="cx-pal__empty">לא נמצאו תוצאות</li>';
  }
  function openPal() {
    closeDrawer();
    pal.classList.add('is-open'); palInput.value = ''; palIdx = 0; renderPal();
    setTimeout(function () { palInput.focus(); }, 10);
  }
  function closePal() { pal.classList.remove('is-open'); }
  function runPal(i) {
    var a = palItems[i]; if (!a) return;
    closePal();
    if (a.run) a.run(); else location.href = a.href;
  }

  /* ---------- Drawer / menu ---------- */
  var drawer, scrim;
  function openDrawer() { drawer.classList.add('is-open'); scrim.classList.add('is-open'); drawer.querySelector('[data-cx="close"]').focus(); }
  function closeDrawer() { if (drawer) { drawer.classList.remove('is-open'); scrim.classList.remove('is-open'); } }
  function toggleMenu(force) {
    var m = document.getElementById('cx-me'); if (!m) return;
    var open = force == null ? !m.classList.contains('is-open') : force;
    m.classList.toggle('is-open', open);
    m.querySelector('[data-cx="menu"]').setAttribute('aria-expanded', open);
  }

  /* ---------- Effects switch ---------- */
  function lowFx() { return get('cyber_ui_fx') === 'low'; }
  function applyFx() {
    document.documentElement.classList.toggle('cx-lowfx', lowFx());
    var l = document.getElementById('cx-fx-lbl'); if (l) l.textContent = lowFx() ? 'הפעלת אפקטים' : 'הפחתת אפקטים';
  }
  function toggleFx() { set('cyber_ui_fx', lowFx() ? 'full' : 'low'); applyFx(); toast(icon('auto_awesome') + (lowFx() ? 'אפקטים מופחתים' : 'אפקטים מלאים')); }

  /* ---------- Toasts & XP watcher ---------- */
  var toasts;
  function toast(html, cls) {
    if (!toasts) return;
    var t = document.createElement('div');
    t.className = 'cx-toast ' + (cls || ''); t.innerHTML = html; t.setAttribute('role', 'status');
    toasts.appendChild(t);
    setTimeout(function () { t.classList.add('is-out'); setTimeout(function () { t.remove(); }, 320); }, 2600);
  }
  window.CyberUI = { toast: function (msg) { toast(icon('info') + '<span>' + esc(msg) + '</span>'); }, avatar: avatar, nav: NAV, stats: stats, levelOf: levelOf };

  var last = stats();
  function refresh() {
    var s = stats();
    var holder = document.getElementById('cx-user');
    if (holder && (!!s.name !== !!last.name || s.name !== last.name)) { holder.innerHTML = userHTML(); applyFx(); }
    bind(s);
    var xpEl = document.getElementById('nav-global-xp');
    if (xpEl) xpEl.textContent = s.xp.toLocaleString();
    var bar = document.getElementById('cx-bar'); if (bar) bar.style.width = s.pct + '%';
    var lv = document.getElementById('cx-lvl'); if (lv) lv.textContent = s.lvl;
    var nl = document.getElementById('nav-user-level'); if (nl) nl.textContent = 'LVL ' + s.lvl + ' · ' + (CLASS_HE[s.cls] || s.cls);
    var nn = document.getElementById('nav-user-name'); if (nn && s.name && nn.textContent !== s.name) nn.textContent = s.name;
    var av = document.getElementById('nav-user-avatar'); if (av && s.name && av.dataset.seed !== s.name) { av.dataset.seed = s.name; av.src = avatar(s.name); }
    if (s.name && last.name && s.xp > last.xp) {
      toast(icon('bolt') + '<span>קיבלת <b>+' + (s.xp - last.xp).toLocaleString() + ' XP</b></span>', 'cx-toast--xp');
      var chip = document.getElementById('cx-xp');
      if (chip) { chip.classList.remove('cx-bump'); void chip.offsetWidth; chip.classList.add('cx-bump'); }
      if (s.lvl > last.lvl) levelUp(s);
    }
    last = s;
  }
  // Any element with data-cx-bind="xp|lvl|title|name|class|next|pct|avatar" shows the real agent data.
  function bind(s) {
    var v = { xp: s.xp.toLocaleString(), lvl: String(s.lvl), title: s.title, name: s.name || 'אורח',
      'class': CLASS_HE[s.cls] || s.cls, next: (s.to - s.xp).toLocaleString(), pct: Math.round(s.pct) + '%' };
    var els = document.querySelectorAll('[data-cx-bind]');
    for (var i = 0; i < els.length; i++) {
      var el = els[i], k = el.getAttribute('data-cx-bind');
      if (k === 'avatar') { var seed = s.name || 'agent'; if (el.dataset.seed !== seed) { el.dataset.seed = seed; el.src = avatar(seed); } }
      else if (k === 'pct') el.style.width = v.pct;
      else if (v[k] != null && el.textContent !== v[k]) el.textContent = v[k];
    }
  }

  function levelUp(s) {
    var d = document.createElement('div');
    d.className = 'cx-lvlup'; d.setAttribute('role', 'status');
    d.innerHTML = '<div class="cx-lvlup__card"><div class="cx-lvl">' + s.lvl + '</div><b>עלית רמה!</b><span>דרגה: ' + s.title + '</span></div>';
    document.body.appendChild(d);
    setTimeout(function () { d.remove(); }, 2700);
  }

  /* ---------- Launchpad (only where the page has #cx-launchpad) ---------- */
  function launchpad() {
    var el = document.getElementById('cx-launchpad'); if (!el) return;
    var s = stats();
    var items = NAV.filter(function (n) { return n.href !== 'index.html'; });
    el.innerHTML = '<div class="cx-launch__head"><div><h2>כל המודולים</h2>' +
      '<p>אקדמיה, משימות, אימונים וקהילה. בחר לאן ממשיכים.</p></div>' +
      '<button class="cx-btn" type="button" data-cx="palette">' + icon('search') + '<span>חיפוש</span><span class="cx-kbd">' + (isMac ? '⌘K' : 'Ctrl K') + '</span></button></div>' +
      '<div class="cx-launch__grid">' + items.map(function (n) {
        return '<a class="cx-tile" href="' + url(n.href) + '"><span class="cx-tile__ic">' + icon(n.icon) + '</span>' +
          '<span class="material-symbols-outlined cx-tile__go" aria-hidden="true">arrow_back</span>' +
          '<b>' + esc(n.label) + '</b><small>' + esc(n.hint || '') + '</small></a>';
      }).join('') + '</div>';
    el.addEventListener('pointermove', function (e) {
      var t = e.target.closest('.cx-tile'); if (!t) return;
      var r = t.getBoundingClientRect();
      t.style.setProperty('--mx', (e.clientX - r.left) + 'px'); t.style.setProperty('--my', (e.clientY - r.top) + 'px');
    });
  }

  /* ---------- Mount ---------- */
  function mount() {
    var body = document.body;
    var dock = body.getAttribute('data-cx-mode') === 'dock';
    body.classList.add('cx-ready');
    if (dock) body.classList.add('cx-dock-mode');

    var bar = document.createElement('div'); bar.className = 'cx-progress'; body.appendChild(bar);
    setTimeout(function () { bar.remove(); }, 1200);

    if (dock) {
      var d = document.createElement('div');
      d.className = 'cx-dock';
      d.innerHTML = '<a class="cx-btn" href="' + url('index.html') + '" title="לוח בקרה" aria-label="חזרה ללוח הבקרה"><img src="' + url('assets/img/logo-128.webp') + '" alt=""></a>' +
        '<button class="cx-btn" type="button" data-cx="drawer" title="כל הדפים" aria-label="כל הדפים">' + icon('apps') + '</button>' +
        '<button class="cx-btn" type="button" data-cx="palette" title="חיפוש (Ctrl K)" aria-label="חיפוש מהיר">' + icon('search') + '</button>';
      body.appendChild(d);
    } else {
      var host = document.getElementById('cx-nav');
      var header = document.createElement('header');
      header.className = 'cx-nav'; header.id = 'cx-nav'; header.innerHTML = navHTML();
      if (host) host.replaceWith(header); else body.insertBefore(header, body.firstChild);
      // Keep the shared bar first even if a page script later prepends its own bar.
      window.addEventListener('load', function () { if (body.firstElementChild !== header) body.insertBefore(header, body.firstChild); });
      document.getElementById('cx-user').innerHTML = userHTML();

      var tabs = document.createElement('nav');
      tabs.className = 'cx-tabs'; tabs.setAttribute('aria-label', 'ניווט מהיר'); tabs.innerHTML = tabsHTML();
      body.appendChild(tabs); body.classList.add('cx-has-tabs');

      var topBtn = document.createElement('button');
      topBtn.className = 'cx-top'; topBtn.type = 'button'; topBtn.setAttribute('aria-label', 'חזרה למעלה'); topBtn.innerHTML = icon('arrow_upward');
      topBtn.onclick = function () { window.scrollTo({ top: 0, behavior: 'smooth' }); };
      body.appendChild(topBtn);
      window.addEventListener('scroll', function () { topBtn.classList.toggle('is-on', window.scrollY > 600); }, { passive: true });
    }

    scrim = document.createElement('div'); scrim.className = 'cx-scrim';
    drawer = document.createElement('aside'); drawer.className = 'cx-drawer'; drawer.setAttribute('aria-label', 'תפריט'); drawer.innerHTML = drawerHTML();
    pal = document.createElement('div'); pal.className = 'cx-pal'; pal.setAttribute('role', 'dialog'); pal.setAttribute('aria-label', 'חיפוש מהיר');
    pal.innerHTML = '<div class="cx-pal__box"><div class="cx-pal__in">' + icon('search') +
      '<input type="text" autocomplete="off" spellcheck="false" placeholder="לאן הולכים? הקלד שם של דף או פעולה…" aria-label="חיפוש"></div><ul role="listbox"></ul>' +
      '<div class="cx-pal__foot"><span><span class="cx-kbd">↑↓</span> בחירה</span><span><span class="cx-kbd">Enter</span> מעבר</span><span><span class="cx-kbd">Esc</span> סגירה</span></div></div>';
    toasts = document.createElement('div'); toasts.className = 'cx-toasts'; toasts.setAttribute('aria-live', 'polite');
    body.appendChild(scrim); body.appendChild(drawer); body.appendChild(pal); body.appendChild(toasts);
    palInput = pal.querySelector('input'); palList = pal.querySelector('ul');

    palInput.addEventListener('input', function () { palIdx = 0; renderPal(); });
    palInput.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowDown') { e.preventDefault(); palIdx = Math.min(palIdx + 1, palItems.length - 1); renderPal(); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); palIdx = Math.max(palIdx - 1, 0); renderPal(); }
      else if (e.key === 'Enter') { e.preventDefault(); runPal(palIdx); }
      e.stopPropagation();
    });
    palList.addEventListener('click', function (e) {
      var li = e.target.closest('li[data-i]'); if (!li) return;
      e.preventDefault(); runPal(+li.dataset.i);
    });
    pal.addEventListener('mousedown', function (e) { if (e.target === pal) closePal(); });
    scrim.addEventListener('click', closeDrawer);

    document.addEventListener('click', function (e) {
      var b = e.target.closest('[data-cx]');
      if (!b) { if (!e.target.closest('#cx-me')) toggleMenu(false); return; }
      var what = b.getAttribute('data-cx');
      if (what === 'drawer') openDrawer();
      else if (what === 'close') closeDrawer();
      else if (what === 'palette') openPal();
      else if (what === 'menu') toggleMenu();
      else if (what === 'fx') { toggleFx(); toggleMenu(false); }
      else if (what === 'logout') logout();
    });

    document.addEventListener('keydown', function (e) {
      if ((e.ctrlKey || e.metaKey) && (e.key === 'k' || e.key === 'K')) { e.preventDefault(); e.stopImmediatePropagation(); pal.classList.contains('is-open') ? closePal() : openPal(); }
      else if (e.key === 'Escape') { closePal(); closeDrawer(); toggleMenu(false); }
    }, true);

    launchpad();
    bind(stats());
    applyFx();
    window.addEventListener('storage', refresh);
    setInterval(refresh, 1200);
  }

  // Apply the effects choice as early as possible to avoid a flash.
  if (get('cyber_ui_fx') === 'low') document.documentElement.classList.add('cx-lowfx');
  // One complete icon font for every page (some pages load a subset without the FILL axis)
  var ico = document.createElement('link'); ico.rel = 'stylesheet';
  ico.href = 'https://fonts.googleapis.com/css2?family=Material+Symbols+Outlined:opsz,wght,FILL,GRAD@20..48,100..700,0..1,-50..200&display=block';
  document.head.appendChild(ico);
  // Favicon for every page
  if (!document.querySelector('link[rel~="icon"]')) {
    var fav = document.createElement('link'); fav.rel = 'icon'; fav.href = url('assets/img/favicon.png'); document.head.appendChild(fav);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount); else mount();
})();
