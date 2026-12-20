/* Kassenwart-Kit – Lizenz ohne Server: Schlüssel wird lokal per SHA-256 geprüft; gilt 12 Monate ab Eingabe. */
(function () {
  'use strict';
  const CFG = window.KK_CONFIG, KK = window.KK, UI = window.KKUI, store = UI.store;
  const today = () => new Date().toISOString().slice(0, 10);

  function current() {
    const l = store.get('kk.license', null);
    if (!l || !l.valid || (l.expires && l.expires < today())) return null;
    return l;
  }
  const has = () => !!current();
  const hasKomplett = () => { const l = current(); return !!(l && l.plan === 'komplett'); };
  const planName = (p) => (p === 'komplett' ? 'Komplett-Pass' : 'Saison-Pass');
  const normalize = (k) => String(k || '').toUpperCase().replace(/\s+/g, '');

  async function sha256(text) {
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
    return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('');
  }
  async function verify(key) {
    const k = normalize(key);
    if (!k) return { valid: false, error: 'Bitte den Lizenzschlüssel eingeben.' };
    let h;
    try { h = await sha256(k); } catch (e) { return { valid: false, error: 'Dein Browser unterstützt die Schlüsselprüfung nicht (bitte aktuellen Browser nutzen).' }; }
    const plan = CFG.KEY_HASHES[h];
    return plan ? { valid: true, plan } : { valid: false, error: 'Dieser Schlüssel ist ungültig. Bitte genau wie auf der Stripe-Bestätigungsseite eingeben.' };
  }
  async function activate(key) {
    const res = await verify(key);
    if (res.valid) {
      const prev = current();
      // Upgrade Saison -> Komplett möglich; kein Herabstufen eines aktiven Komplett-Passes
      if (prev && prev.plan === 'komplett' && res.plan === 'saison') return { valid: true, plan: 'komplett', kept: true };
      const exp = new Date(Date.now() + (CFG.PASS_DAYS || 365) * 864e5).toISOString().slice(0, 10);
      store.set('kk.license', { valid: true, plan: res.plan, expires: exp, activated: today() });
    }
    return res;
  }

  /** Kauf-Bereich: Pflicht-Häkchen schaltet die Stripe-Links frei. */
  function bindBuy() {
    document.querySelectorAll('[data-buy]').forEach((a) => {
      a.href = CFG.BUY_LINKS[a.dataset.buy];
      a.target = '_blank'; a.rel = 'noopener';
    });
    const box = document.getElementById('withdrawConsent');
    const sync = () => document.querySelectorAll('[data-buy]').forEach((a) => {
      const ok = box && box.checked;
      a.classList.toggle('disabled', !ok); a.setAttribute('aria-disabled', ok ? 'false' : 'true');
    });
    document.addEventListener('click', (e) => {
      const a = e.target.closest && e.target.closest('[data-buy]');
      if (a && !(box && box.checked)) {
        e.preventDefault();
        UI.notify('Bitte zuerst das Häkchen zum sofortigen Zugang/Widerrufsrecht setzen.', 'warn');
        if (box) box.focus();
      }
    });
    if (box) box.addEventListener('change', sync);
    sync();
  }

  function bindUi(onChange) {
    const st = document.getElementById('licStatus');
    const render = () => {
      const l = current();
      if (st) st.textContent = l ? `Aktiv: ${planName(l.plan)} – gültig bis ${KK.formatDateDE(l.expires)}.` : 'Kein Pass aktiviert.';
      const badge = document.getElementById('planBadge');
      if (badge) badge.textContent = l ? planName(l.plan) : 'Kostenlos';
    };
    const btn = document.getElementById('licBtn');
    if (btn) btn.addEventListener('click', async () => {
      const res = await activate(document.getElementById('licKey').value);
      const msg = document.getElementById('licMsg');
      if (res.valid) {
        render(); if (onChange) onChange();
        const t = res.kept ? 'Dein Komplett-Pass bleibt aktiv.' : `${planName(res.plan)} aktiviert – danke für deine Unterstützung!`;
        if (msg) { msg.className = 'ok'; msg.textContent = t; }
        UI.notify(t, 'ok');
      } else {
        if (msg) { msg.className = 'err'; msg.textContent = res.error; }
        UI.notify(res.error, 'warn');
      }
    });
    bindBuy();
    render();
  }

  window.KKLicense = { current, has, hasKomplett, verify, activate, bindUi, planName, store };
})();
