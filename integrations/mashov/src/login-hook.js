// Runs inside Mashov's own login page (the apps' login window), before the page's scripts.
// It watches the page's own calls to Mashov: the student id (from the API addresses or the login answer) and the
// CSRF token (from the header the page sends or receives). When both are known, it tells the app – and the login
// window closes. It never reads what the user types and sends nothing anywhere else.
(function () {
  if (window.__alumaHook) return; window.__alumaHook = 1;
  var st = { id: null, csrf: null, tz: '', more: null }, sent = false;
  var STAFF = location.pathname.indexOf('/teachers') === 0;   // Mashov's staff page (31.12)
  var OWN = /\/api\/teachers\/([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12})/;
  var GUID = /\/api\/students\/([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12})/;
  function tell() {
    if (sent || !st.id || !st.csrf) return; sent = true;
    try { if (window.AlumaLogin && window.AlumaLogin.found) { if (st.tz && window.AlumaLogin.idNumber) window.AlumaLogin.idNumber(st.tz); if (window.AlumaLogin.more) window.AlumaLogin.more(JSON.stringify(more())); window.AlumaLogin.found(st.id, st.csrf); return; } } catch (e) { /* the phone app */ }
    try { window.postMessage({ __alumaLogin: 1, id: st.id, csrf: st.csrf, tz: st.tz, more: more() }, location.origin); } catch (e) { /* the Windows app */ }
  }
  // who logged in: a parent with the children's names and classes, or staff – kept on this device like the session itself
  function more() { var m = st.more || {}; m.role = STAFF ? 'teacher' : 'student'; return m; }
  function url(u) { var m = (STAFF ? OWN : GUID).exec(String(u || '')); if (m) { st.id = m[1]; tell(); } }
  function body(u, text) {
    if (!/\/api\/login/i.test(String(u || ''))) return;
    try {
      var j = JSON.parse(text), c = j.credential || {}, kids = (j.accessToken && j.accessToken.children) || [];
      var tz = String(c.idNumber || c.userIdNumber || j.idNumber || '').replace(/\D/g, ''); if (tz.length >= 5 && tz.length <= 9) st.tz = tz;   // only for Aluma's roles
      var list = []; for (var i = 0; i < kids.length && i < 12; i++) { var k = kids[i]; if (k && k.childGuid) list.push({ childGuid: k.childGuid, privateName: k.privateName, familyName: k.familyName, childName: k.childName, classCode: k.classCode, classNum: k.classNum }); }
      var parent = !STAFF && c.userId && list.length && !list.some(function (x) { return x.childGuid === c.userId; });
      if (c.userId) st.more = { ownId: c.userId, ownName: String((j.accessToken && j.accessToken.displayName) || ''), kids: parent ? list : [] };
      var id = parent ? list[0].childGuid : c.userId || c.studentGuid || (kids[0] && (kids[0].childGuid || kids[0].userId));
      if (id && /^[0-9a-fA-F-]{36}$/.test(id)) { st.id = id; tell(); }
    } catch (e) { /* not JSON */ }
  }
  function csrf(v) { if (v) { st.csrf = String(v); tell(); } }
  var X = XMLHttpRequest.prototype, open = X.open, setH = X.setRequestHeader, send = X.send;
  X.open = function (m, u) { this.__alumaUrl = u; url(u); return open.apply(this, arguments); };
  X.setRequestHeader = function (k, v) { if (/^x-csrf-token$/i.test(k)) csrf(v); return setH.apply(this, arguments); };
  X.send = function () {
    var x = this;
    x.addEventListener('load', function () { try { csrf(x.getResponseHeader('x-csrf-token')); body(x.__alumaUrl, x.responseText); } catch (e) { /* ignore */ } });
    return send.apply(this, arguments);
  };
  var f = window.fetch;
  if (f) window.fetch = function (input, init) {
    var u = typeof input === 'string' ? input : (input && input.url);
    url(u);
    try { var h = (init && init.headers) || (input && input.headers); if (h) csrf(h.get ? h.get('x-csrf-token') : (h['X-Csrf-Token'] || h['x-csrf-token'])); } catch (e) { /* ignore */ }
    return f.apply(this, arguments).then(function (r) {
      try { csrf(r.headers.get('x-csrf-token')); if (/\/api\/login/i.test(String(u || ''))) r.clone().text().then(function (t) { body(u, t); }); } catch (e) { /* ignore */ }
      return r;
    });
  };
})();
