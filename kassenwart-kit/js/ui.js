/* Kassenwart-Kit – Hilfen für die Sandbox: kein alert/confirm, keine programmatischen Downloads. */
(function () {
  'use strict';
  const mem = {};
  /** localStorage mit Fallback im Speicher (z. B. wenn die Sandbox Speicher verbietet) */
  const store = {
    get(k, d) {
      try { const v = localStorage.getItem(k); if (v != null) return JSON.parse(v); } catch (e) { /* Fallback */ }
      return k in mem ? JSON.parse(mem[k]) : d;
    },
    set(k, v) {
      const s = JSON.stringify(v); mem[k] = s;
      try { localStorage.setItem(k, s); return true; } catch (e) { return false; }
    },
    remove(k) { delete mem[k]; try { localStorage.removeItem(k); } catch (e) { /* egal */ } },
  };
  let toastTimer;
  function notify(msg, kind) {
    let el = document.getElementById('kkToast');
    if (!el) { el = document.createElement('div'); el.id = 'kkToast'; el.setAttribute('role', 'status'); el.setAttribute('aria-live', 'polite'); document.body.appendChild(el); }
    el.className = 'toast ' + (kind || 'info'); el.textContent = msg; el.hidden = false;
    clearTimeout(toastTimer); toastTimer = setTimeout(() => { el.hidden = true; }, 9000);
  }
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  /** Zeigt Ergebnis-Dateien als Links (öffnen im neuen Tab; außerhalb der Sandbox auch Download). */
  function offerFiles(container, files, intro) {
    const el = typeof container === 'string' ? document.querySelector(container) : container;
    if (el._urls) el._urls.forEach((u) => URL.revokeObjectURL(u));
    el._urls = files.map((f) => URL.createObjectURL(f.blob));
    el.innerHTML = `<div class="results"><p><strong>${esc(intro || 'Fertig!')}</strong> Zum Öffnen/Speichern anklicken
      (öffnet in neuem Tab – dort über „Herunterladen“ bzw. Strg+S / Teilen speichern):</p><ul>` +
      files.map((f, i) => `<li><a href="${el._urls[i]}" target="_blank" rel="noopener" download="${esc(f.name)}">${esc(f.name)}</a>${f.note ? ' <span class="muted small">' + esc(f.note) + '</span>' : ''}</li>`).join('') +
      '</ul></div>';
    el.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }
  let storageOk = false;
  try { const k = '__kk_test'; localStorage.setItem(k, '1'); storageOk = localStorage.getItem(k) === '1'; localStorage.removeItem(k); } catch (e) { storageOk = false; }
  /** Hinweis, wenn der Browser hier nichts dauerhaft speichern darf (z. B. eingebettete Vorschau, privater Modus). */
  function storageNotice() {
    if (storageOk) return;
    const main = document.querySelector('main'); if (!main || document.getElementById('storageNotice')) return;
    const d = document.createElement('div');
    d.id = 'storageNotice'; d.className = 'notice warn'; d.setAttribute('role', 'note');
    d.innerHTML = '<strong>Hinweis:</strong> In dieser Ansicht darf dein Browser nichts dauerhaft speichern. Eingaben und ein aktivierter Pass gelten nur, ' +
      'bis du die Seite schließt oder neu lädst. Tipp: Seite direkt im Browser öffnen oder über „Daten sichern“ eine Sicherungsdatei erstellen.';
    main.insertBefore(d, main.firstChild);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', storageNotice); else storageNotice();
  window.KKUI = { store, notify, offerFiles, esc, storageOk };
})();
