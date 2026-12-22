/* Kassenwart-Kit – Zeitersparnis-Rechner (Schätzung). */
(function () {
  'use strict';
  const d = document.getElementById('calcDonors'), m = document.getElementById('calcMin'), out = document.getElementById('calcOut');
  if (!d || !m || !out) return;
  function calc() {
    const n = Math.max(0, Number(d.value) || 0), min = Math.max(0, Number(m.value) || 0);
    const saved = Math.max(0, n * min - n * 1);
    const h = Math.floor(saved / 60), r = Math.round(saved % 60);
    out.innerHTML = `<span class="muted small">Geschätzte Ersparnis</span><br><strong class="big">${h} h ${r} min</strong>` +
      `<br><span class="small muted">${n <= 5 ? 'Passt in die kostenlose Version.' : 'Mit dem Saison-Pass (39 €) unbegrenzt.'}</span>`;
  }
  d.addEventListener('input', calc); m.addEventListener('input', calc); calc();
})();
