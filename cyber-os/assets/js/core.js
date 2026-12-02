/* =========================================================
   Cyber_OS core: storage, XP & ranks, header, toasts, helpers.
   Everything is saved in this browser only (localStorage).
   ========================================================= */
(function () {
  'use strict';
  const KEY = 'cyberos.v2';

  const RANKS = [
    { min: 0, name: 'טירון', en: 'RECRUIT' },
    { min: 250, name: 'סייר רשת', en: 'SCOUT' },
    { min: 700, name: 'אנליסט', en: 'ANALYST' },
    { min: 1400, name: 'חוקר אבטחה', en: 'RESEARCHER' },
    { min: 2400, name: 'האקר כובע לבן', en: 'WHITE HAT' },
    { min: 3600, name: 'מומחה סייבר', en: 'EXPERT' },
    { min: 5000, name: 'אליטה', en: 'ELITE' },
  ];

  const CATS = {
    web:       { name: 'אינטרנט ו-Inspect', short: 'Web', icon: 'travel_explore', color: '#22d3ee', desc: 'כלי המפתח של הדפדפן, קוד מקור, אחסון, SQL Injection ו-XSS' },
    crypto:    { name: 'הצפנות וקידודים', short: 'Crypto', icon: 'key', color: '#a78bfa', desc: 'ASCII, Base64, Hex, צופן קיסר, XOR, גיבובים ו-JWT' },
    signals:   { name: 'אותות ומורס', short: 'SIGINT', icon: 'sensors', color: '#34d399', desc: 'סונאר, מורס בשמע ובאור, קודים של מקשי טלפון' },
    social:    { name: 'הנדסה חברתית', short: 'Social', icon: 'phishing', color: '#fbbf24', desc: 'זיהוי פישינג, דומיינים מתחזים ו-OSINT' },
    forensics: { name: 'פורנזיקה', short: 'Forensics', icon: 'biotech', color: '#f472b6', desc: 'לוגים, הסנפת תעבורה, חתימות קבצים וסטגנוגרפיה' },
    linux:     { name: 'לינוקס וטרמינל', short: 'Linux', icon: 'terminal', color: '#60a5fa', desc: 'פקודות shell, קבצים נסתרים, grep והרשאות' },
    network:   { name: 'רשתות', short: 'Network', icon: 'lan', color: '#2dd4bf', desc: 'סריקת פורטים, שירותים פגיעים ותת-רשתות' },
  };

  const DIFF = {
    easy: { name: 'קל', cls: 'easy' },
    medium: { name: 'בינוני', cls: 'medium' },
    hard: { name: 'קשה', cls: 'hard' },
    insane: { name: 'מומחה', cls: 'insane' },
  };

  /* ---------- storage ---------- */
  function blank() { return { user: null, solved: {}, hints: {}, attempts: {}, log: [] }; }
  let state = blank();
  try { const raw = localStorage.getItem(KEY); if (raw) state = Object.assign(blank(), JSON.parse(raw)); } catch (e) { /* storage blocked */ }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { /* ignore */ } }

  /* ---------- hashing (answers are stored as hashes, not plain text) ---------- */
  function cyrb53(str, seed = 0x5EED) {
    let h1 = 0xdeadbeef ^ seed, h2 = 0x41c6ce57 ^ seed;
    for (let i = 0; i < str.length; i++) { const ch = str.charCodeAt(i); h1 = Math.imul(h1 ^ ch, 2654435761); h2 = Math.imul(h2 ^ ch, 1597334677); }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507); h1 ^= Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507); h2 ^= Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(16);
  }
  function normFlag(a) {
    let s = String(a || '').trim().toUpperCase().replace(/\s+/g, '_');
    if (!s) return '';
    if (!s.startsWith('FLAG{')) s = 'FLAG{' + s.replace(/^\{|\}$/g, '') + '}';
    return s;
  }
  /* decode the light obfuscation used to keep flags out of a plain "search the source" */
  function d(arr) { return arr.map(n => String.fromCharCode(n ^ 0x5A)).join(''); }

  /* ---------- user / XP ---------- */
  function user() { return state.user; }
  function login(name, track) {
    state.user = { name: String(name).slice(0, 24), track: track || 'defender', since: Date.now() };
    addLog('login', 'התחברות למערכת');
    save();
  }
  function logout() { state.user = null; save(); }
  function resetProgress() { const u = state.user; state = blank(); state.user = u; save(); }
  function xp() { return Object.values(state.solved).reduce((s, v) => s + (v.points || 0), 0); }
  function rankFor(x) { let r = RANKS[0], next = null; for (let i = 0; i < RANKS.length; i++) { if (x >= RANKS[i].min) { r = RANKS[i]; next = RANKS[i + 1] || null; } } return { rank: r, next, index: RANKS.indexOf(r) }; }
  function isSolved(id) { return !!state.solved[id]; }
  function hintsUsed(id) { return state.hints[id] || []; }
  function useHint(id, i) { const h = state.hints[id] || []; if (!h.includes(i)) h.push(i); state.hints[id] = h; save(); }
  function markSolved(ch) {
    if (state.solved[ch.id]) return false;
    const penalty = (state.hints[ch.id] || []).reduce((s, i) => s + ((ch.hints[i] && ch.hints[i].cost) || 0), 0);
    const pts = Math.max(Math.round(ch.points * 0.3), ch.points - penalty);
    state.solved[ch.id] = { at: Date.now(), points: pts };
    addLog('solve', 'פתרת את "' + ch.title + '"', pts);
    save();
    return pts;
  }
  function attempt(id) { state.attempts[id] = (state.attempts[id] || 0) + 1; save(); }
  function addLog(type, text, pts) { state.log.unshift({ type, text, pts: pts || 0, at: Date.now() }); state.log = state.log.slice(0, 40); }

  /* ---------- tiny DOM helpers ---------- */
  function esc(s) { return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
  function $(sel, root) { return (root || document).querySelector(sel); }
  function $$(sel, root) { return Array.from((root || document).querySelectorAll(sel)); }
  function timeAgo(t) {
    const s = Math.round((Date.now() - t) / 1000);
    if (s < 60) return 'הרגע';
    const m = Math.round(s / 60); if (m < 60) return 'לפני ' + m + ' דק׳';
    const h = Math.round(m / 60); if (h < 24) return 'לפני ' + h + ' שע׳';
    return 'לפני ' + Math.round(h / 24) + ' ימים';
  }

  /* ---------- toast & modal ---------- */
  function toast(msg, type = 'info') {
    let box = $('.toasts');
    if (!box) { box = document.createElement('div'); box.className = 'toasts'; box.setAttribute('role', 'status'); document.body.appendChild(box); }
    const icon = type === 'ok' ? 'check_circle' : type === 'bad' ? 'error' : 'info';
    const t = document.createElement('div');
    t.className = 'toast ' + type;
    t.innerHTML = '<span class="ms fill">' + icon + '</span><span>' + esc(msg) + '</span>';
    box.appendChild(t);
    setTimeout(() => { t.style.opacity = '0'; t.style.transition = 'opacity .3s'; setTimeout(() => t.remove(), 300); }, 3200);
  }
  function modal(html, onMount) {
    const back = document.createElement('div');
    back.className = 'modal-back';
    back.innerHTML = '<div class="modal" role="dialog" aria-modal="true">' + html + '</div>';
    const close = () => back.remove();
    back.addEventListener('click', e => { if (e.target === back || e.target.closest('[data-close]')) close(); });
    document.addEventListener('keydown', function k(e) { if (e.key === 'Escape') { close(); document.removeEventListener('keydown', k); } });
    document.body.appendChild(back);
    if (onMount) onMount(back.querySelector('.modal'), close);
    return close;
  }
  function copy(text) {
    (navigator.clipboard ? navigator.clipboard.writeText(text) : Promise.reject()).then(
      () => toast('הועתק ללוח', 'ok'),
      () => { const ta = document.createElement('textarea'); ta.value = text; document.body.appendChild(ta); ta.select(); try { document.execCommand('copy'); toast('הועתק ללוח', 'ok'); } catch (e) { /* no-op */ } ta.remove(); }
    );
  }

  /* ---------- header ---------- */
  const NAV = [
    { href: 'dashboard.html', key: 'dashboard', icon: 'space_dashboard', label: 'לוח בקרה' },
    { href: 'academy.html', key: 'academy', icon: 'flag', label: 'אקדמיית CTF' },
    { href: 'tools.html', key: 'tools', icon: 'construction', label: 'ארגז כלים' },
    { href: 'archive.html', key: 'archive', icon: 'coronavirus', label: 'ארכיון נוזקות' },
    { href: 'leaderboard.html', key: 'leaderboard', icon: 'leaderboard', label: 'דירוג' },
    { href: 'career.html', key: 'career', icon: 'military_tech', label: 'הדרך ל-8200' },
  ];
  function header(active) {
    const u = state.user;
    const x = xp(); const r = rankFor(x);
    const el = document.createElement('header');
    el.className = 'app-header';
    el.innerHTML =
      '<div class="container">' +
        '<button class="btn btn-ghost btn-icon menu-toggle" aria-label="תפריט" data-menu><span class="ms">menu</span></button>' +
        '<a class="brand" href="' + (u ? 'dashboard.html' : 'index.html') + '"><img src="assets/img/logo-mark.webp" alt=""><b>Cyber<span>_</span>OS</b></a>' +
        '<nav class="nav" aria-label="ניווט ראשי">' + NAV.map(n => '<a href="' + n.href + '" class="' + (n.key === active ? 'active' : '') + '"><span class="ms">' + n.icon + '</span>' + n.label + '</a>').join('') + '</nav>' +
        '<div class="header-end">' + (u ?
          '<div class="xp-pill" title="נקודות ניסיון ודרגה"><span class="lvl">' + esc(r.rank.name) + '</span><span class="xp">' + x.toLocaleString() + ' XP</span></div>' +
          '<div class="user-menu"><button class="user-btn" data-user aria-haspopup="true"><span class="avatar">' + esc(u.name.slice(0, 2).toUpperCase()) + '</span><span class="name">' + esc(u.name) + '</span><span class="ms muted">expand_more</span></button>' +
            '<div class="dropdown" data-dd>' +
              '<a href="dashboard.html"><span class="ms">person</span>הפרופיל שלי</a>' +
              '<button data-rename><span class="ms">edit</span>שינוי כינוי</button>' +
              '<button data-reset><span class="ms">restart_alt</span>איפוס התקדמות</button>' +
              '<button class="danger" data-logout><span class="ms">logout</span>התנתקות</button>' +
            '</div></div>'
          : '<a class="btn btn-primary btn-sm" href="index.html">כניסה</a>') +
        '</div>' +
      '</div>';
    document.body.prepend(el);
    const nav = $('.nav', el);
    $('[data-menu]', el).addEventListener('click', () => nav.classList.toggle('open'));
    const ub = $('[data-user]', el);
    if (ub) {
      const dd = $('[data-dd]', el);
      ub.addEventListener('click', e => { e.stopPropagation(); dd.classList.toggle('open'); });
      document.addEventListener('click', () => dd.classList.remove('open'));
      $('[data-logout]', el).addEventListener('click', () => { logout(); location.href = 'index.html'; });
      $('[data-reset]', el).addEventListener('click', () => {
        modal('<h3>איפוס התקדמות?</h3><p class="muted mt-1">כל האתגרים שפתרת וכל ה-XP יימחקו. אי אפשר לבטל.</p><div class="row mt-3"><button class="btn btn-danger" data-yes>כן, לאפס</button><button class="btn" data-close>ביטול</button></div>',
          (m, close) => $('[data-yes]', m).addEventListener('click', () => { resetProgress(); close(); location.reload(); }));
      });
      $('[data-rename]', el).addEventListener('click', () => {
        modal('<h3>שינוי כינוי</h3><div class="field mt-2"><input class="input" maxlength="24" value="' + esc(u.name) + '" data-n></div><div class="row"><button class="btn btn-primary" data-yes>שמירה</button><button class="btn" data-close>ביטול</button></div>',
          (m, close) => $('[data-yes]', m).addEventListener('click', () => { const v = $('[data-n]', m).value.trim(); if (v) { state.user.name = v.slice(0, 24); save(); close(); location.reload(); } }));
      });
    }
  }
  function footer() {
    const f = document.createElement('footer');
    f.className = 'footer';
    f.innerHTML = '<div class="container"><span>Cyber_OS · אקדמיית סייבר לבני נוער · כל האתגרים מתרחשים בסביבה מדומה ובטוחה</span><span class="mono">פריצה רק למערכות שקיבלתם אישור לבדוק.</span></div>';
    document.body.appendChild(f);
  }
  function requireAuth() {
    if (!state.user) { location.replace('index.html'); return false; }
    return true;
  }

  window.CY = {
    KEY, RANKS, CATS, DIFF, state: () => state, save, user, login, logout, resetProgress, xp, rankFor,
    isSolved, hintsUsed, useHint, markSolved, attempt, addLog,
    hash: cyrb53, normFlag, d, esc, $, $$, timeAgo, toast, modal, copy, header, footer, requireAuth,
  };
})();
