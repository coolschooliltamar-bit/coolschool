// Runs inside Mashov's own login page (the apps' login window), before the page's scripts.
// It watches the page's own calls to Mashov: the student id (from the API addresses or the login answer) and the
// CSRF token (from the header the page sends or receives). When both are known, it tells the app – and the login
// window closes. It never reads what the user types and sends nothing anywhere else.
// 31.12: it also passes on who logged in – only the fields of KEEP (name, class, school code, kind of user) from Mashov's
// login answer; before, an SMS / Ministry login had no name ("תלמיד/ה במשוב"), no class and no teacher.
(function () {
  if (window.__alumaHook) return; window.__alumaHook = 1;
  var st = { id: null, csrf: null, tz: '', login: null }, sent = false, late = null;
  var KEEP = /^(userId|semel|userType|schoolUserType|userRole|role|isTeacher|displayName|privateName|familyName|childName|childGuid|studentGuid|classCode|classNum)$/;
  function trim(o, depth) {                        // nothing else of the answer leaves this page (no ID numbers, phones, tokens)
    if (!o || typeof o !== 'object' || depth > 4) return null;
    var out = o instanceof Array ? [] : {}, n = 0;
    for (var k in o) {
      if (!Object.prototype.hasOwnProperty.call(o, k)) continue; var v = o[k];
      if (v && typeof v === 'object') { if (out instanceof Array && n >= 10) break; v = trim(v, depth + 1); if (!v) continue; }
      else if (out instanceof Array || !KEEP.test(k) || v === null || v === undefined || String(v).length > 80) continue;
      if (out instanceof Array) out.push(v); else out[k] = v; n++;
    }
    return n ? out : null;
  }
  var GUID = /\/api\/students\/([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12})/;
  var STAFF = location.pathname.indexOf('/teachers') === 0;   // Mashov's staff page: the teacher's own id
  var OWN = /\/api\/teachers\/([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12})/;
  function tell() {
    if (sent || !st.id || !st.csrf) return;
    if (!st.login) stored();
    if (!st.login && !late) late = setTimeout(function () { late = 2; tell(); }, 2000);   // the login answer may still be on its way: 2 seconds, then without the name
    if (!st.login && late !== 2) return;
    sent = true;
    try { if (window.AlumaLogin && window.AlumaLogin.found) { if (st.login && window.AlumaLogin.login) window.AlumaLogin.login(JSON.stringify(st.login)); if (st.tz && window.AlumaLogin.idNumber) window.AlumaLogin.idNumber(st.tz); window.AlumaLogin.found(st.id, st.csrf); return; } } catch (e) { /* the phone app */ }
    try { window.postMessage({ __alumaLogin: 1, id: st.id, csrf: st.csrf, tz: st.tz, login: st.login }, location.origin); } catch (e) { /* the Windows app */ }
  }
  function url(u) { var m = (STAFF ? OWN : GUID).exec(String(u || '')); if (m) { st.id = m[1]; tell(); } }
  // Mashov's page keeps its login for a reload; when it was already logged in there is no login answer to see.
  // Only one that holds this student's id: on a shared phone the page may still keep another student's
  function stored() {
    try { [sessionStorage, localStorage].forEach(function (s) { for (var i = 0; i < s.length && !st.login; i++) { var v = s.getItem(s.key(i)); if (v && v.length < 200000 && v.indexOf(st.id) >= 0 && isLogin(v)) who(JSON.parse(v)); } }); } catch (e) { /* not readable */ }
  }
  function isLogin(t) { return typeof t === 'string' && /"(credential|accessToken)"\s*:\s*\{/.test(t); }
  function who(j) { st.login = trim({ credential: j.credential, accessToken: j.accessToken }, 0); }
  function body(u, text) {
    if (sent || !/\/api\//i.test(String(u || ''))) return;
    if (text && typeof text === 'object') text = JSON.stringify(text);
    if (!/\/api\/login/i.test(String(u)) && !isLogin(text)) return;   // the Ministry's login may come back through another address
    try {
      var j = JSON.parse(text), c = j.credential || {}, kids = (j.accessToken && j.accessToken.children) || [];
      var tz = String(c.idNumber || c.userIdNumber || j.idNumber || '').replace(/\D/g, ''); if (tz.length >= 5 && tz.length <= 9) st.tz = tz;   // only for Aluma's roles
      who(j);
      // the child first, as in a login with a password: a parent's own id has no grades
      var guid = kids.map(function (k) { return k.childGuid || k.studentGuid || k.userId; }), id = STAFF ? c.userId : guid.indexOf(st.id) >= 0 ? st.id : guid[0] || c.studentGuid || c.userId;
      if (id && /^[0-9a-fA-F-]{36}$/.test(id)) st.id = id;
      tell();
    } catch (e) { /* not JSON */ }
  }
  function csrf(v) { if (v) { st.csrf = String(v); tell(); } }
  var X = XMLHttpRequest.prototype, open = X.open, setH = X.setRequestHeader, send = X.send;
  X.open = function (m, u) { this.__alumaUrl = u; url(u); return open.apply(this, arguments); };
  X.setRequestHeader = function (k, v) { if (/^x-csrf-token$/i.test(k)) csrf(v); return setH.apply(this, arguments); };
  X.send = function () {
    var x = this;
    x.addEventListener('load', function () { try { body(x.__alumaUrl, x.responseType === 'json' ? x.response : x.responseText); csrf(x.getResponseHeader('x-csrf-token')); } catch (e) { /* ignore */ } });
    return send.apply(this, arguments);
  };
  var f = window.fetch;
  if (f) window.fetch = function (input, init) {
    var u = typeof input === 'string' ? input : (input && input.url);
    url(u);
    try { var h = (init && init.headers) || (input && input.headers); if (h) csrf(h.get ? h.get('x-csrf-token') : (h['X-Csrf-Token'] || h['x-csrf-token'])); } catch (e) { /* ignore */ }
    return f.apply(this, arguments).then(function (r) {
      try { csrf(r.headers.get('x-csrf-token')); if (!sent && /\/api\//i.test(String(u || ''))) r.clone().text().then(function (t) { body(u, t); }); } catch (e) { /* ignore */ }
      return r;
    });
  };
})();
