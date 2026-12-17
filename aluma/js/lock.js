// Fingerprint lock (the phone app only): Aluma opens only after the phone's own fingerprint / face – or the phone's
// screen-lock code, if the finger is not read. Nothing new is stored: Android checks the finger itself (BiometricPrompt)
// and only tells Aluma "yes" or "no". On when the user turns it on in the settings; logging out turns it off.
// Asked when the app starts and when it comes back after AWAY_MS in the background.
const KEY = 'aluma-bio-lock';
export const AWAY_MS = 2 * 60e3;
const plugin = () => { const C = globalThis.Capacitor; return C && C.isNativePlatform && C.isNativePlatform() && C.Plugins && C.Plugins.AlumaBio; };
export const supported = () => !!plugin();
export const on = () => { try { return !!plugin() && localStorage.getItem(KEY) === '1'; } catch { return false; } };
const set = v => { try { if (v) localStorage.setItem(KEY, '1'); else localStorage.removeItem(KEY); } catch { /* ignore */ } };
export const off = () => set(false);
// { available, biometric }: available = the phone has a fingerprint/face or at least a screen-lock code
export async function check() { const P = plugin(); if (!P) return { available: false, biometric: false }; try { return await P.available(); } catch { return { available: false, biometric: false }; } }
// → { ok } | { ok: false, noLock } (the phone has no screen lock at all) | { ok: false, message }
export async function ask(reason = 'פתיחת אלומה') {
  const P = plugin(); if (!P) return { ok: true };
  try { return await P.unlock({ title: 'אלומה', subtitle: reason }); } catch (e) { return { ok: false, message: e && e.message }; }
}
// turning it on: the finger is checked once first, so a phone where it does not work never locks the user out
export async function enable() {
  const c = await check();
  if (!c.available) throw new Error('בטלפון הזה אין טביעת אצבע או נעילת מסך. מגדירים אותן בהגדרות של הטלפון, ואז מפעילים כאן.');
  const r = await ask('הפעלת הנעילה');
  if (!r.ok) throw new Error(r.noLock ? 'בטלפון הזה אין נעילת מסך.' : 'הזיהוי לא הושלם – הנעילה לא הופעלה.');
  set(true);
}

// the lock screen over everything; resolves once unlocked
let showing = null;
export function gate(mark = '') {
  if (showing) return showing;
  const el = document.createElement('div');
  el.className = 'lockscreen'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-label', 'אלומה נעולה');
  el.innerHTML = `<div class="lock-in">${mark}<h2>אלומה נעולה</h2><p class="hint">פותחים בטביעת האצבע של הטלפון (או בקוד הנעילה שלו).</p>
    <button class="btn primary" type="button" id="unlockbtn">פתיחה</button><p class="err" id="lockmsg" aria-live="polite"></p></div>`;
  document.body.append(el); document.body.classList.add('locked');
  showing = new Promise(resolve => {
    const msg = el.querySelector('#lockmsg'), b = el.querySelector('#unlockbtn');
    const tryIt = async () => {
      b.disabled = true; msg.textContent = '';
      const r = await ask();
      b.disabled = false;
      if (r.ok || r.noLock) {                       // no screen lock on the phone any more: nothing to check with – the lock goes off
        if (r.noLock) set(false);
        el.remove(); document.body.classList.remove('locked'); showing = null; resolve(r);
        return;
      }
      msg.textContent = r.message ? `לא נפתח (${r.message}). לחצו "פתיחה" כדי לנסות שוב.` : 'לא נפתח. לחצו "פתיחה" כדי לנסות שוב.';
      b.focus();
    };
    b.onclick = tryIt; tryIt();
  });
  return showing;
}
// back from the background after AWAY_MS: locked again
let hiddenAt = 0;
export function watch(mark) {
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') { hiddenAt = Date.now(); return; }
    if (on() && hiddenAt && Date.now() - hiddenAt >= AWAY_MS) gate(mark);
    hiddenAt = 0;
  });
}
