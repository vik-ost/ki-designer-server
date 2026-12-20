/* Kassenwart-Kit – Oberfläche SEPA-Lastschrift. Alles lokal im Browser. */
(function () {
  'use strict';
  const KK = window.KK, SEPA = window.KKSepa, Lic = window.KKLicense, CFG = window.KK_CONFIG;
  const FREE_SEPA = CFG.FREE_SEPA_LIMIT || 5;
  const $ = (s) => document.querySelector(s);
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const store = window.KKUI.store;
  const form = $('#credForm');
  let members = [], sel = {};

  function nextCollectionDate() {
    const d = new Date(); d.setDate(d.getDate() + 7);
    while (d.getDay() === 0 || d.getDay() === 6) d.setDate(d.getDate() + 1);
    return d.toISOString().slice(0, 10);
  }
  function readCred() { const o = {}; for (const el of form.elements) if (el.name) o[el.name] = el.value.trim(); return o; }
  function fill() {
    const c = store.get('kk.sepa', {}), v = store.get('kk.verein', {});
    if (!c.name && v.name) c.name = v.name;
    if (!c.date || c.date <= new Date().toISOString().slice(0, 10)) c.date = nextCollectionDate();
    for (const el of form.elements) if (el.name && c[el.name] != null) el.value = c[el.name];
  }
  $('#saveCred').addEventListener('click', () => {
    const c = readCred();
    const msgs = [];
    if (c.iban && !SEPA.ibanValid(c.iban)) msgs.push('IBAN ungültig');
    if (c.ci && !SEPA.creditorIdValid(c.ci)) msgs.push('Gläubiger-ID ungültig');
    store.set('kk.sepa', c);
    $('#credMsg').textContent = msgs.length ? 'Gespeichert, aber: ' + msgs.join(', ') : 'Gespeichert (nur in diesem Browser).';
    render();
  });

  function load(text, label) {
    const r = SEPA.parseMembers(text);
    if (r.errors.length) { $('#loadMsg').innerHTML = `<ul class="warnlist"><li>${esc(r.errors[0])}</li></ul>`; return; }
    members = r.members; sel = {}; members.forEach((m) => { sel[m.id] = true; });
    $('#loadMsg').innerHTML = `<p class="ok">${esc(label)}: ${members.length} Mitglieder geladen.</p>`;
    $('#listBox').hidden = false; render();
  }
  $('#file').addEventListener('change', async (e) => { const f = e.target.files[0]; if (f) load(KK.decodeBytes(new Uint8Array(await f.arrayBuffer())).text, f.name); });
  const drop = $('#drop');
  ['dragover', 'dragenter'].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.add('over'); }));
  ['dragleave', 'drop'].forEach((ev) => drop.addEventListener(ev, () => drop.classList.remove('over')));
  drop.addEventListener('drop', async (e) => { e.preventDefault(); const f = e.dataTransfer.files[0]; if (f) load(KK.decodeBytes(new Uint8Array(await f.arrayBuffer())).text, f.name); });
  $('#sample').addEventListener('click', async (e) => {
    e.preventDefault();
    try { load(KK.decodeBytes(window.KK_sampleBytes('mitglieder-vorlage.csv')).text, 'Beispiel'); }
    catch (err) { window.KKUI.notify('Beispiel konnte nicht geladen werden.', 'warn'); }
  });

  function chosen() { return members.filter((m) => sel[m.id]); }
  function render() {
    if (!members.length) return;
    const today = new Date().toISOString().slice(0, 10);
    $('#list').innerHTML = `<table class="tx"><thead><tr><th></th><th>Name</th><th>IBAN</th><th>Mandat</th><th>Seq.</th><th>Betrag</th><th>Prüfung</th></tr></thead><tbody>` +
      members.map((m) => {
        const e = SEPA.checkMember(m, today);
        return `<tr class="${e.length ? 'bad' : ''}"><td><input type="checkbox" data-m="${m.id}" ${sel[m.id] ? 'checked' : ''}></td>
          <td>${esc(m.name)}</td><td class="small">${esc(m.iban)}</td><td class="small">${esc(m.mandateId)}<br>${KK.formatDateDE(m.mandateDate)}</td>
          <td>${esc(m.seqType)}</td><td class="num">${isNaN(m.amount) ? '–' : KK.formatEuro(m.amount)}</td>
          <td class="small">${e.length ? esc(e.join(', ')) : '✓'}</td></tr>`;
      }).join('') + '</tbody></table>';
    const c = chosen();
    $('#sumBox').innerHTML = `<strong>${c.length}</strong> Lastschriften · Summe <strong>${KK.formatEuro(KK.round2(c.reduce((s, m) => s + (m.amount || 0), 0)))}</strong>`;
    $('#gate').textContent = Lic.hasKomplett() ? 'Komplett-Pass aktiv – unbegrenzt.' : `Kostenlos bis ${FREE_SEPA} Lastschriften pro Datei.`;
  }
  $('#list').addEventListener('change', (e) => { if (e.target.dataset.m) { sel[e.target.dataset.m] = e.target.checked; render(); } });

  $('#gen').addEventListener('click', () => {
    const c = readCred(); store.set('kk.sepa', c);
    const list = chosen();
    if (!Lic.hasKomplett() && list.length > FREE_SEPA) {
      $('#genErr').innerHTML = `<ul class="warnlist"><li>Die kostenlose Version erzeugt Dateien mit bis zu ${FREE_SEPA} Lastschriften. Für ${list.length} bitte den Komplett-Pass aktivieren.</li></ul>`;
      return;
    }
    const r = SEPA.buildPain008({ creditor: { name: c.name, iban: c.iban, bic: c.bic, ci: c.ci }, collectionDate: c.date, defaultPurpose: c.purpose, members: list });
    if (r.errors.length) {
      $('#genErr').innerHTML = '<ul class="warnlist">' + r.errors.map((x) => `<li><strong>${esc(x.name)}:</strong> ${esc(x.errors.join(', '))}</li>`).join('') + '</ul>';
      return;
    }
    $('#genErr').innerHTML = `<p class="ok">Datei erstellt: ${r.count} Lastschriften, ${KK.formatEuro(r.sum)}, fällig am ${KK.formatDateDE(c.date)}.</p>`;
    window.KKUI.offerFiles('#genResult', [{ name: `SEPA-Lastschrift_${c.date}.xml`, blob: new Blob([r.xml], { type: 'application/xml' }) }], 'SEPA-Datei erstellt.');
    $('#xmlOut').value = r.xml; $('#xmlBox').hidden = false;
  });

  fill();
  Lic.bindUi(render);
})();
