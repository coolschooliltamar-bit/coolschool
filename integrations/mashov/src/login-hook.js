// Runs inside Mashov's own login page (the apps' login window), before the page's scripts.
// It watches the page's own calls to Mashov: the student id (from the API addresses or the login answer) and the
// CSRF token (from the header the page sends or receives). When both are known, it tells the app – and the login
// window closes. It never reads what the user types and sends nothing anywhere else.
(function () {
  if (window.__alumaHook) return; window.__alumaHook = 1;
  var st = { id: null, csrf: null, tz: '' }, sent = false;
  var GUID = /\/api\/students\/([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12})/;
  function tell() {
    if (sent || !st.id || !st.csrf) return; sent = true;
    try { if (window.AlumaLogin && window.AlumaLogin.found) { if (st.tz && window.AlumaLogin.idNumber) window.AlumaLogin.idNumber(st.tz); window.AlumaLogin.found(st.id, st.csrf); return; } } catch (e) { /* the phone app */ }
    try { window.postMessage({ __alumaLogin: 1, id: st.id, csrf: st.csrf, tz: st.tz }, location.origin); } catch (e) { /* the Windows app */ }
  }
  function url(u) { var m = GUID.exec(String(u || '')); if (m) { st.id = m[1]; tell(); } }
  function body(u, text) {
    if (!/\/api\/login/i.test(String(u || ''))) return;
    try {
      var j = JSON.parse(text), c = j.credential || {}, kids = (j.accessToken && j.accessToken.children) || [];
      var tz = String(c.idNumber || c.userIdNumber || j.idNumber || '').replace(/\D/g, ''); if (tz.length >= 5 && tz.length <= 9) st.tz = tz;   // only for Aluma's roles
      var id = c.userId || c.studentGuid || (kids[0] && (kids[0].childGuid || kids[0].userId));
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
