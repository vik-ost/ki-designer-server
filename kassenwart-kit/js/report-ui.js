/* Kassenwart-Kit – Oberfläche Kassenbericht (Teil von app.html). PDF-Export mit Komplett-Pass. */
(function () {
  'use strict';
  const KK = window.KK, R = window.KKReport, Lic = window.KKLicense;
  const $ = (s) => document.querySelector(s);
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const cats = {};   // txId -> catId (manuelle Änderungen)

  function txsInPeriod() {
    const p = window.KKApp.getPeriod();
    return KK.filterTransactions(window.KKApp.getTxs(), { from: p.from || null, to: p.to || null, onlyIncoming: false, exclude: [] });
  }

  function render() {
    const txs = txsInPeriod();
    if (!txs.length) { $('#reportBox').hidden = true; return; }
    $('#reportBox').hidden = false;
    const s = R.summarize(txs, cats, KK.parseAmount($('#opening').value) || 0);
    const row = (l) => `<tr><td>${esc(l.cat.name)} <span class="muted small">(${l.count})</span></td><td class="small muted">${esc(l.cat.sphere)}</td><td class="num">${KK.formatEuro(l.sum)}</td></tr>`;
    $('#reportSummary').innerHTML = `<table class="tx">
      <tr><th colspan="3">Einnahmen</th></tr>${s.lines.filter((l) => l.cat.dir === 'in').map(row).join('')}
      <tr><td><strong>Summe Einnahmen</strong></td><td></td><td class="num"><strong>${KK.formatEuro(s.inSum)}</strong></td></tr>
      <tr><th colspan="3">Ausgaben</th></tr>${s.lines.filter((l) => l.cat.dir === 'out').map(row).join('')}
      <tr><td><strong>Summe Ausgaben</strong></td><td></td><td class="num"><strong>${KK.formatEuro(s.outSum)}</strong></td></tr>
      <tr><td><strong>Überschuss / Fehlbetrag</strong></td><td></td><td class="num"><strong>${KK.formatEuro(s.result)}</strong></td></tr>
      <tr><td>Endbestand (rechnerisch, mit Anfangsbestand)</td><td></td><td class="num">${KK.formatEuro(s.closing)}</td></tr></table>`;
    const opts = (t) => R.CATEGORIES.filter((c) => c.dir === (t.amount >= 0 ? 'in' : 'out'))
      .map((c) => `<option value="${c.id}" ${(cats[t.id] || R.suggestCategory(t)) === c.id ? 'selected' : ''}>${esc(c.name)}</option>`).join('');
    $('#reportTx').innerHTML = `<table class="tx"><thead><tr><th>Datum</th><th>Name</th><th>Zweck</th><th>Betrag</th><th>Kategorie</th></tr></thead><tbody>` +
      txs.map((t) => `<tr><td>${KK.formatDateDE(t.date)}</td><td>${esc(t.name)}</td><td class="purpose">${esc(t.purpose)}</td>
        <td class="num">${KK.formatEuro(t.amount)}</td><td><select data-cat="${t.id}">${opts(t)}</select></td></tr>`).join('') + '</tbody></table>';
    refreshGate();
  }
  function refreshGate() {
    const ok = Lic.hasKomplett();
    $('#reportPdf').textContent = ok ? 'Kassenbericht als PDF herunterladen' : 'PDF-Export (Komplett-Pass)';
    $('#reportGate').hidden = ok;
  }

  document.addEventListener('change', (e) => {
    if (e.target.dataset && e.target.dataset.cat) { cats[e.target.dataset.cat] = e.target.value; render(); }
    if (e.target.id === 'opening') render();
  });
  document.addEventListener('DOMContentLoaded', () => {});
  $('#reportPdf').addEventListener('click', async () => {
    if (!Lic.hasKomplett()) { $('#license').scrollIntoView({ behavior: 'smooth' }); return; }
    const txs = txsInPeriod(), p = window.KKApp.getPeriod();
    const summary = R.summarize(txs, cats, KK.parseAmount($('#opening').value) || 0);
    const bytes = await R.buildPdf(window.PDFLib, { verein: window.KKApp.getVerein(), period: p, summary, txs, cats });
    window.KKUI.offerFiles('#reportResult', [{ name: `Kassenbericht_${(p.to || '').slice(0, 4)}.pdf`, blob: new Blob([bytes], { type: 'application/pdf' }) }], 'Kassenbericht erstellt.');
  });

  function reset() { Object.keys(cats).forEach((k) => delete cats[k]); }
  window.KKReportUi = { onData: render, refreshGate, reset };
})();
