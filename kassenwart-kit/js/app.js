/* Kassenwart-Kit – Oberfläche. Alles läuft lokal im Browser. */
(function () {
  'use strict';
  const KK = window.KK, KKPdf = window.KKPdf, CFG = window.KK_CONFIG;
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => Array.from(el.querySelectorAll(s));
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const todayIso = () => new Date().toISOString().slice(0, 10);

  // ------------------------------------------------------------ Speicher (localStorage mit try/catch)
  const store = window.KKUI.store;
  const notify = window.KKUI.notify;

  // ------------------------------------------------------------ Zustand
  const S = {
    verein: store.get('kk.verein', {}),
    addresses: store.get('kk.addresses', {}),
    rows: null, det: null, txs: [], groups: [],
    sel: {},       // txId -> bool
    art: {},       // txId -> 'Geldzuwendung' | 'Mitgliedsbeitrag'
    verzicht: {},  // txId -> bool
    donor: {},     // donorKey -> {include, name, address, mode}
  };

  // ------------------------------------------------------------ Schritt 1: Vereinsdaten
  const form = $('#vereinForm');
  function fillForm() {
    const v = S.verein;
    for (const el of form.elements) {
      if (!el.name || !(el.name in v)) continue;
      if (el.type === 'checkbox') el.checked = !!v[el.name];
      else if (el.type === 'radio') el.checked = el.value === v[el.name];
      else el.value = v[el.name];
    }
    toggleVz();
  }
  function readForm() {
    const v = {};
    for (const el of form.elements) {
      if (!el.name) continue;
      if (el.type === 'checkbox') v[el.name] = el.checked;
      else if (el.type === 'radio') { if (el.checked) v[el.name] = el.value; }
      else v[el.name] = el.value.trim();
    }
    return v;
  }
  function toggleVz() { $('#vzLabel').hidden = (readForm().bescheidArt === 'feststellung60a'); }
  function showVereinWarnings() {
    const w = KK.vereinWarnings(S.verein, todayIso());
    $('#vereinWarn').innerHTML = w.length ? '<ul class="warnlist">' + w.map((x) => `<li>${esc(x)}</li>`).join('') + '</ul>' : '';
    return w;
  }
  form.addEventListener('change', toggleVz);
  $('#saveVerein').addEventListener('click', (e) => {
    e.preventDefault();
    S.verein = readForm();
    const ok = store.set('kk.verein', S.verein);
    $('#saveMsg').textContent = ok ? 'Gespeichert (nur in diesem Browser).' : 'Konnte nicht dauerhaft speichern (privater Modus?) – Daten gelten bis zum Schließen.';
    showVereinWarnings();
    renderDonors();
  });

  // ------------------------------------------------------------ Schritt 2: CSV
  async function loadBytes(bytes, label, demo) {
    S.demo = !!demo;
    // Neue Datei: Auswahl, Arten und Spenderangaben der vorherigen Datei verwerfen (IDs hängen an Zeilennummern)
    S.sel = {}; S.art = {}; S.verzicht = {}; S.donor = {}; S.txs = []; S.groups = [];
    if (window.KKReportUi && window.KKReportUi.reset) window.KKReportUi.reset();
    $('#demoBanner').hidden = !S.demo;
    let text, encoding;
    try { ({ text, encoding } = window.KKXlsx.readTable(bytes)); }
    catch (err) { notify('Die Datei konnte nicht gelesen werden. Bitte als CSV oder Excel (.xlsx) speichern.', 'warn'); return; }
    if (/^\s*\u00d0\u00cf|^\uFFFD\uFFFD/.test(text.slice(0, 4)) || (bytes[0] === 0xd0 && bytes[1] === 0xcf)) {
      notify('Alte Excel-Dateien (.xls) werden nicht unterstützt – bitte in Excel „Speichern unter“ → .xlsx oder CSV wählen.', 'warn'); return;
    }
    S.rows = KK.parseCSV(text);
    S.det = KK.detectBank(S.rows);
    const bank = S.det.bank ? S.det.bank.name : 'unbekannte Bank';
    $('#detectInfo').innerHTML = `<p class="ok">Datei <strong>${esc(label)}</strong> geladen (${encoding}, ${S.rows.length} Zeilen).
      Erkannt: <strong>${esc(bank)}</strong>.</p>`;
    renderMapping();
    if (S.det.bank && KK.mappingComplete(S.det.mapping) && !/prüfen/.test(S.det.bank.name)) applyMapping();
  }
  function renderMapping() {
    const headers = S.rows[S.det.headerIndex] || [];
    const opts = (sel) => '<option value="-1">– keine –</option>' + headers.map((h, i) => `<option value="${i}" ${i === sel ? 'selected' : ''}>${esc(h || 'Spalte ' + (i + 1))}</option>`).join('');
    $('#mapping').innerHTML = KK.FIELDS.map((f) => `<label>${esc(KK.FIELD_LABELS[f])}<select data-field="${f}">${opts(S.det.mapping[f])}</select></label>`).join('') +
      `<label>Kopfzeile ist Zeile<input type="number" id="headerRow" min="1" value="${S.det.headerIndex + 1}"></label>`;
    $('#mappingBox').hidden = false;
  }
  function applyMapping() {
    $$('#mapping select').forEach((s) => { S.det.mapping[s.dataset.field] = Number(s.value); });
    const hr = Number(($('#headerRow') || {}).value || 1) - 1;
    if (hr !== S.det.headerIndex) { S.det.headerIndex = hr; renderMapping(); }
    if (!KK.mappingComplete(S.det.mapping)) { notify('Bitte mindestens Datum, Betrag und Name oder IBAN zuordnen.', 'warn'); return; }
    S.txs = KK.extractTransactions(S.rows, S.det);
    if (!S.txs.length) { notify('Keine Buchungen gefunden. Bitte Spaltenabgleich prüfen.', 'warn'); return; }
    S.txs.forEach((t) => {
      if (!(t.id in S.art)) S.art[t.id] = KK.suggestArt(t.purpose);
      if (!(t.id in S.sel)) S.sel[t.id] = !(S.verein.beitraegeNichtAbziehbar && S.art[t.id] === 'Mitgliedsbeitrag');
    });
    initPeriod();
    $('#step3').hidden = false; $('#step4').hidden = false;
    refresh();
    if (window.KKReportUi) window.KKReportUi.onData();
    $('#step3').scrollIntoView({ behavior: 'smooth' });
  }
  $('#applyMapping').addEventListener('click', applyMapping);
  $('#file').addEventListener('change', async (e) => {
    const f = e.target.files[0]; if (!f) return;
    loadBytes(new Uint8Array(await f.arrayBuffer()), f.name);
  });
  const drop = $('#drop');
  ['dragover', 'dragenter'].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.add('over'); }));
  ['dragleave', 'drop'].forEach((ev) => drop.addEventListener(ev, () => drop.classList.remove('over')));
  drop.addEventListener('drop', async (e) => {
    e.preventDefault();
    const f = e.dataTransfer.files[0]; if (f) loadBytes(new Uint8Array(await f.arrayBuffer()), f.name);
  });
  $$('[data-sample]').forEach((a) => a.addEventListener('click', async (e) => {
    e.preventDefault();
    try {
      loadBytes(window.KK_sampleBytes(a.dataset.sample), a.dataset.sample + ' (Beispieldaten)', true);
    } catch (err) { notify('Beispieldatei konnte nicht geladen werden.', 'warn'); }
  }));

  // ------------------------------------------------------------ Schritt 3: Filter & Spender
  function initPeriod() {
    if ($('#from').value) return;
    const now = new Date();
    const y = now.getMonth() < 6 ? now.getFullYear() - 1 : now.getFullYear();
    $('#from').value = `${y}-01-01`; $('#to').value = `${y}-12-31`;
    $('#exclude').value = KK.DEFAULT_EXCLUDE.join(', ');
    $('#ausstellDatum').value = todayIso();
  }
  ['#from', '#to', '#exclude'].forEach((s) => $(s).addEventListener('change', () => { refresh(); if (window.KKReportUi) window.KKReportUi.onData(); }));

  function refresh() {
    const filtered = KK.filterTransactions(S.txs, { from: $('#from').value || null, to: $('#to').value || null,
      exclude: $('#exclude').value.split(',') });
    S.groups = KK.groupByDonor(filtered.map((t) => Object.assign({}, t)));
    S.groups.forEach((g) => {
      if (!S.donor[g.key]) {
        const saved = S.addresses[g.key] || {};
        S.donor[g.key] = { include: true, name: saved.name || g.name, address: saved.address || '', mode: 'auto' };
      }
    });
    renderDonors();
  }

  function selectedTxs(g) { return g.txs.filter((t) => S.sel[t.id]); }
  function docsFor(g) {
    const d = S.donor[g.key]; const txs = selectedTxs(g);
    if (!d || !d.include || !txs.length) return [];
    if (d.mode === 'einzeln' || (d.mode === 'auto' && txs.length === 1)) return txs.map((t) => ({ type: 'einzel', txs: [t] }));
    return [{ type: 'sammel', txs }];
  }

  function renderDonors() {
    if (!S.groups.length) { $('#donors').innerHTML = '<p class="muted">Keine passenden Zahlungseingänge im Zeitraum.</p>'; updateSummary(); return; }
    const noBeitrag = !!S.verein.beitraegeNichtAbziehbar;
    $('#donors').innerHTML = S.groups.map((g, gi) => {
      const d = S.donor[g.key];
      const rows = g.txs.map((t) => {
        const beitragWarn = noBeitrag && S.art[t.id] === 'Mitgliedsbeitrag';
        return `<tr class="${beitragWarn ? 'bad' : ''}">
          <td><input type="checkbox" data-tx="${t.id}" ${S.sel[t.id] ? 'checked' : ''} aria-label="Buchung vom ${KK.formatDateDE(t.date)} über ${KK.formatEuro(t.amount)} bescheinigen"></td>
          <td>${KK.formatDateDE(t.date)}</td><td class="purpose">${esc(t.purpose)}</td>
          <td class="num">${KK.formatEuro(t.amount)}</td>
          <td><select data-art="${t.id}" aria-label="Art der Zuwendung vom ${KK.formatDateDE(t.date)}"><option ${S.art[t.id] === 'Geldzuwendung' ? 'selected' : ''}>Geldzuwendung</option>
            <option ${S.art[t.id] === 'Mitgliedsbeitrag' ? 'selected' : ''}>Mitgliedsbeitrag</option></select></td>
          <td><label class="inline small"><input type="checkbox" data-verzicht="${t.id}" ${S.verzicht[t.id] ? 'checked' : ''}> Verzicht</label></td></tr>`;
      }).join('');
      const sum = KK.round2(selectedTxs(g).reduce((s, t) => s + t.amount, 0));
      return `<div class="donorwrap"><input type="checkbox" class="incl" data-include="${esc(g.key)}" ${d.include ? 'checked' : ''} aria-label="${esc(d.name)} in die Bestätigungen aufnehmen">
        <details class="donor" ${gi < 3 ? 'open' : ''} data-key="${esc(g.key)}">
        <summary>
          <strong>${esc(d.name)}</strong> <span class="muted">${g.iban ? esc(g.iban) : ''}</span>
          <span class="right">${selectedTxs(g).length} Buchung(en) · ${KK.formatEuro(sum)} ${d.address ? '' : '<span class="tag">Adresse fehlt</span>'}</span></summary>
        <div class="grid3">
          <label>Name des Zuwendenden<input data-name="${esc(g.key)}" value="${esc(d.name)}"></label>
          <label>Anschrift (Straße, PLZ Ort)<textarea rows="2" data-address="${esc(g.key)}">${esc(d.address)}</textarea></label>
          <label>Art der Bestätigung<select data-mode="${esc(g.key)}">
            <option value="auto" ${d.mode === 'auto' ? 'selected' : ''}>Automatisch (1 Buchung = Einzel, mehrere = Sammel)</option>
            <option value="sammel" ${d.mode === 'sammel' ? 'selected' : ''}>Sammelbestätigung</option>
            <option value="einzeln" ${d.mode === 'einzeln' ? 'selected' : ''}>Je Buchung eine Einzelbestätigung</option></select></label>
        </div>
        <table class="tx"><thead><tr><th></th><th>Datum</th><th>Verwendungszweck</th><th>Betrag</th><th>Art</th><th>Aufwandsverzicht</th></tr></thead><tbody>${rows}</tbody></table>
        <p><button class="btn small" data-single="${esc(g.key)}">Nur diese(n) Spender als PDF</button></p>
      </details></div>`;
    }).join('');
    updateSummary();
  }

  function updateSummary() {
    const docs = S.groups.reduce((n, g) => n + docsFor(g).length, 0);
    const donors = S.groups.filter((g) => docsFor(g).length).length;
    const sum = S.groups.reduce((s, g) => s + (S.donor[g.key] && S.donor[g.key].include ? selectedTxs(g).reduce((a, t) => a + t.amount, 0) : 0), 0);
    $('#summary').innerHTML = `<strong>${donors}</strong> Spender · <strong>${docs}</strong> Bestätigung(en) · Summe <strong>${KK.formatEuro(KK.round2(sum))}</strong>`;
    updateQuota();
  }

  const donorsEl = $('#donors');
  donorsEl.addEventListener('change', (e) => {
    const t = e.target, ds = t.dataset;
    if (ds.tx) S.sel[ds.tx] = t.checked;
    else if (ds.art) S.art[ds.art] = t.value;
    else if (ds.verzicht) S.verzicht[ds.verzicht] = t.checked;
    else if (ds.include) S.donor[ds.include].include = t.checked;
    else if (ds.mode) S.donor[ds.mode].mode = t.value;
    else if (ds.name || ds.address) {
      const key = ds.name || ds.address, d = S.donor[key];
      if (ds.name) d.name = t.value.trim(); else d.address = t.value.trim();
      S.addresses[key] = { name: d.name, address: d.address };
      store.set('kk.addresses', S.addresses);
      // Kein Neuaufbau der Liste (sonst springt der Cursor) – nur Kopfzeile aktualisieren
      const det = t.closest('details.donor');
      if (det) {
        det.querySelector('summary strong').textContent = d.name;
        const tag = det.querySelector('summary .tag');
        if (tag) tag.hidden = !!d.address;
      }
      return;
    } else return;
    const open = $$('details.donor[open]').map((x) => x.dataset.key);
    renderDonors();
    $$('details.donor').forEach((x) => { x.open = open.includes(x.dataset.key); });
  });
  donorsEl.addEventListener('click', (e) => {
    if (e.target.dataset.include) e.stopPropagation();
    if (e.target.dataset.single) { e.preventDefault(); generate([S.groups.find((g) => g.key === e.target.dataset.single)]); }
  });

  // ------------------------------------------------------------ Schritt 4: Erzeugen
  const hasLicense = () => window.KKLicense.has();
  function usage() { const u = store.get('kk.usage', {}); return u[new Date().getFullYear()] || 0; }
  function addUsage(n) { const u = store.get('kk.usage', {}); const y = new Date().getFullYear(); u[y] = (u[y] || 0) + n; store.set('kk.usage', u); }
  function updateQuota() {
    $('#quota').textContent = hasLicense() ? 'Pass aktiv – unbegrenzt.' : `Kostenlos genutzt: ${usage()} von ${CFG.FREE_LIMIT} in diesem Jahr.`;
    if (window.KKReportUi) window.KKReportUi.refreshGate();
  }

  function validate(groups) {
    const errs = [];
    S.verein = readForm();
    KK.vereinWarnings(S.verein, $('#ausstellDatum').value || todayIso()).forEach((w) => errs.push(w));
    if (!$('#confirmCheck').checked) errs.push('Bitte die Prüfbestätigung ankreuzen.');
    if (!S.demo && S.verein.name === DEMO_VEREIN.name) errs.push('Bitte die Beispiel-Vereinsdaten in Schritt 1 durch eure echten Vereinsdaten ersetzen.');
    const from = $('#from').value, to = $('#to').value;
    for (const g of groups) {
      const d = S.donor[g.key];
      if (!docsFor(g).length) continue;
      if (!d.address) errs.push(`Anschrift fehlt bei: ${d.name}`);
      if (S.verein.beitraegeNichtAbziehbar && selectedTxs(g).some((t) => S.art[t.id] === 'Mitgliedsbeitrag'))
        errs.push(`${d.name}: Mitgliedsbeiträge sind bei eurem Verein nicht abziehbar – bitte abwählen.`);
    }
    if (from && to && from.slice(0, 4) !== to.slice(0, 4)) errs.push('Hinweis: Sammelbestätigungen sollten nur ein Kalenderjahr umfassen.');
    return errs;
  }

  async function generate(groups) {
    const errs = validate(groups);
    $('#genWarn').innerHTML = errs.length ? '<ul class="warnlist">' + errs.map((x) => `<li>${esc(x)}</li>`).join('') + '</ul>' : '';
    if (errs.some((e) => !e.startsWith('Hinweis'))) { $('#step4').scrollIntoView({ behavior: 'smooth' }); return; }
    const jobs = [];
    groups.forEach((g) => docsFor(g).forEach((doc) => jobs.push({ g, doc })));
    if (!jobs.length) { notify('Nichts ausgewählt.', 'warn'); return; }
    if (!S.demo && !hasLicense() && usage() + jobs.length > CFG.FREE_LIMIT) {
      const m = `Die kostenlose Version erstellt ${CFG.FREE_LIMIT} Bestätigungen pro Jahr (bereits genutzt: ${usage()}). ` +
        `Für ${jobs.length} weitere Bestätigungen bitte einen Pass aktivieren.`;
      $('#genWarn').innerHTML = `<div class="upsell"><p><strong>${esc(m)}</strong></p>
        <p>Mit dem <strong>Saison-Pass (39 €, einmalig, 12 Monate)</strong> erstellst du alle ${jobs.length} Bestätigungen sofort –
        deine Auswahl und Adressen bleiben erhalten. <a class="btn primary small" href="#preise">Pass holen</a></p>
        <p class="small muted">Tipp: Spender mit nur einer kleinen Spende kannst du auch abwählen und ihnen den vereinfachten Nachweis (bis 300 €) empfehlen.</p></div>`;
      notify(m, 'warn');
      $('#license').scrollIntoView({ behavior: 'smooth' }); return;
    }
    const year = ($('#to').value || todayIso()).slice(0, 4);
    let nr = Math.max(1, Number($('#startNr').value) || 1);
    const ausstellDatum = $('#ausstellDatum').value || todayIso();
    const period = { from: $('#from').value, to: $('#to').value };
    const files = {}; const list = [['Nr', 'Art', 'Spender', 'Anschrift', 'Datum/Zeitraum', 'Betrag']];
    const btn = $('#genZip'); btn.disabled = true; btn.textContent = 'Erzeuge PDFs …';
    try {
      for (const { g, doc } of jobs) {
        const d = S.donor[g.key];
        const donor = { name: d.name, address: d.address };
        const txs = doc.txs.map((t) => ({ date: t.date, amount: t.amount, art: S.art[t.id], verzicht: !!S.verzicht[t.id] }));
        const nrStr = `${year}-${String(nr).padStart(3, '0')}`;
        let bytes;
        if (doc.type === 'einzel') bytes = await KKPdf.buildEinzel(window.PDFLib, { verein: S.verein, donor, tx: txs[0], nr: nrStr, ausstellDatum, watermark: S.demo ? WM : '', thanks: S.verein.dankText });
        else bytes = await KKPdf.buildSammel(window.PDFLib, { verein: S.verein, donor, txs, period, nr: nrStr, ausstellDatum, watermark: S.demo ? WM : '', thanks: S.verein.dankText });
        const fname = `${S.demo ? 'MUSTER_' : ''}${nrStr}_${doc.type === 'einzel' ? 'Zuwendungsbestaetigung' : 'Sammelbestaetigung'}_${KK.safeFileName(d.name)}.pdf`;
        files[fname] = bytes;
        const total = KK.round2(txs.reduce((s, t) => s + t.amount, 0));
        list.push([nrStr, doc.type === 'einzel' ? 'Einzel' : 'Sammel', d.name, d.address.replace(/\n/g, ', '),
          doc.type === 'einzel' ? KK.formatDateDE(txs[0].date) : `${KK.formatDateDE(period.from)}-${KK.formatDateDE(period.to)}`,
          total.toFixed(2).replace('.', ',')]);
        nr++;
      }
      const names = Object.keys(files);
      const out = names.map((n) => ({ name: n, blob: new Blob([files[n]], { type: 'application/pdf' }) }));
      if (names.length > 1) {
        const csv = list.map((r) => r.map((c) => '"' + String(c).replace(/"/g, '""') + '"').join(';')).join('\r\n');
        const listName = `Ausstellungsliste_${year}.csv`;
        files[listName] = new TextEncoder().encode('\ufeff' + csv);
        out.push({ name: listName, blob: new Blob([files[listName]], { type: 'text/csv' }), note: '(für eure Unterlagen)' });
        out.push({ name: `Zuwendungsbestaetigungen_${year}.zip`, blob: new Blob([window.fflate.zipSync(files, { level: 6 })], { type: 'application/zip' }),
          note: '(alle zusammen – funktioniert je nach Browser nur außerhalb der Vorschau)' });
      }
      if (names.length > 1) {
        // Alle Bestätigungen in einer Datei – praktisch zum Drucken in einem Rutsch
        const all = await window.PDFLib.PDFDocument.create();
        for (const n of names) {
          const src = await window.PDFLib.PDFDocument.load(files[n]);
          (await all.copyPages(src, src.getPageIndices())).forEach((pg) => all.addPage(pg));
        }
        out.unshift({ name: `${S.demo ? 'MUSTER_' : ''}Alle_Bestaetigungen_${year}_zum_Drucken.pdf`, blob: new Blob([await all.save()], { type: 'application/pdf' }),
          note: '(alle in einer Datei – einmal drucken, fertig)' });
      }
      window.KKUI.offerFiles('#genResult', out, S.demo
        ? `${names.length} Muster-Bestätigung(en) mit Beispieldaten erstellt (Wasserzeichen „MUSTER“, zählt nicht zum Gratis-Kontingent). Jetzt mit eurem eigenen Kontoauszug ausprobieren!`
        : `${names.length} Bestätigung(en) erstellt.`);
      if (!S.demo && !hasLicense()) addUsage(jobs.length);
      $('#startNr').value = nr;
      updateQuota();
    } catch (err) {
      console.error(err); notify('Fehler beim Erzeugen: ' + err.message, 'warn');
    } finally { btn.disabled = false; btn.textContent = 'Bestätigungen erzeugen'; }
  }
  $('#genZip').addEventListener('click', () => generate(S.groups));

  // ------------------------------------------------------------ Start
  // ------------------------------------------------------------ Sicherung / Übergabe
  const BACKUP_KEYS = ['kk.verein', 'kk.addresses', 'kk.sepa'];
  $('#backupBtn').addEventListener('click', () => {
    S.verein = readForm(); store.set('kk.verein', S.verein);
    const data = { app: 'Kassenwart-Kit', version: 1, created: new Date().toISOString() };
    BACKUP_KEYS.forEach((k) => { data[k] = store.get(k, null); });
    window.KKUI.offerFiles('#backupResult', [{ name: `Kassenwart-Kit_Sicherung_${todayIso()}.json`,
      blob: new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }) }], 'Sicherung erstellt.');
  });
  $('#restoreFile').addEventListener('change', async (e) => {
    const f = e.target.files[0]; if (!f) return;
    try {
      const data = JSON.parse(KK.decodeBytes(new Uint8Array(await f.arrayBuffer())).text);
      if (!data || data.app !== 'Kassenwart-Kit') throw new Error('keine Kassenwart-Kit-Sicherung');
      if (data['kk.verein']) { S.verein = data['kk.verein']; store.set('kk.verein', S.verein); fillForm(); showVereinWarnings(); }
      if (data['kk.addresses']) { S.addresses = Object.assign({}, S.addresses, data['kk.addresses']); store.set('kk.addresses', S.addresses); }
      if (data['kk.sepa']) store.set('kk.sepa', data['kk.sepa']);
      const n = Object.keys(data['kk.addresses'] || {}).length;
      $('#backupResult').innerHTML = `<p class="ok">Sicherung geladen: Vereinsdaten und ${n} Spenderadresse(n).</p>`;
      notify('Sicherung geladen.', 'ok');
    } catch (err) {
      $('#backupResult').innerHTML = `<p class="err">Datei konnte nicht gelesen werden (${esc(err.message)}).</p>`;
    }
    e.target.value = '';
  });

  // ------------------------------------------------------------ Adressliste importieren
  function importAddresses(text) {
    const rows = KK.parseCSV(text);
    if (rows.length < 2) return { error: 'Die Datei enthält keine Adressen.' };
    const head = rows[0].map(KK.normalizeHeader);
    const col = (names) => head.findIndex((h) => names.includes(h));
    const c = { name: col(['name', 'spender', 'mitglied', 'vollername', 'kontoinhaber']), vor: col(['vorname']), nach: col(['nachname', 'familienname']),
      str: col(['strasse', 'strassehausnummer', 'strasseundhausnummer', 'adresse', 'anschrift', 'str']), plz: col(['plz', 'postleitzahl']),
      ort: col(['ort', 'wohnort', 'stadt']), iban: col(['iban']) };
    if ((c.name < 0 && c.nach < 0) || c.str < 0) return { error: 'Spalten „Name“ (oder „Nachname“) und „Straße“ werden benötigt.' };
    const byIban = {}, byName = {};
    for (const r of rows.slice(1)) {
      const g = (i) => (i >= 0 ? String(r[i] || '').trim() : '');
      const name = c.name >= 0 ? g(c.name) : (g(c.vor) + ' ' + g(c.nach)).trim();
      const address = [g(c.str), (g(c.plz) + ' ' + g(c.ort)).trim()].filter(Boolean).join('\n');
      if (!name || !address) continue;
      const iban = g(c.iban).replace(/\s/g, '').toUpperCase();
      if (iban) byIban['i:' + iban] = address;
      const k = KK.nameKey(name); if (k) byName[k] = address;
    }
    let matched = 0; const missing = [];
    for (const gr of S.groups) {
      const d = S.donor[gr.key];
      const addr = byIban['i:' + gr.iban] || byName[KK.nameKey(d.name)] || byName[KK.nameKey(gr.name)] ||
        gr.txs.map((t) => byName[KK.nameKey(t.name)]).find(Boolean);
      if (addr) { d.address = addr; S.addresses[gr.key] = { name: d.name, address: addr }; matched++; }
      else if (!d.address) missing.push(d.name);
    }
    store.set('kk.addresses', S.addresses);
    return { matched, missing, total: S.groups.length };
  }
  function showImport(res) {
    if (res.error) { $('#addrInfo').innerHTML = `<p class="err">${esc(res.error)}</p>`; return; }
    notify(`${res.matched} von ${res.total} Spendern eine Adresse zugeordnet.`, 'ok');
    $('.addrimport').open = true;
    $('#addrInfo').innerHTML = `<p class="ok">${res.matched} von ${res.total} Spendern eine Adresse zugeordnet.</p>` +
      (res.missing.length ? `<p class="small">Noch ohne Adresse: ${res.missing.map(esc).join(', ')}</p>` : '');
    const open = $$('details.donor[open]').map((x) => x.dataset.key);
    renderDonors();
    $$('details.donor').forEach((x) => { x.open = open.includes(x.dataset.key); });
  }
  $('#addrFile').addEventListener('change', async (e) => {
    const f = e.target.files[0]; if (!f) return;
    let text;
    try { text = window.KKXlsx.readTable(new Uint8Array(await f.arrayBuffer())).text; }
    catch (err) { showImport({ error: 'Die Datei konnte nicht gelesen werden (CSV oder .xlsx verwenden).' }); e.target.value = ''; return; }
    showImport(importAddresses(text));
    e.target.value = '';
  });
  $('#addrSample').addEventListener('click', (e) => {
    e.preventDefault();
    window.KKUI.offerFiles('#addrInfo', [{ name: 'adressen-vorlage.csv', blob: new Blob([window.KK_sampleBytes('adressen-vorlage.csv')], { type: 'text/csv' }) }], 'Vorlage:');
  });

  // ------------------------------------------------------------ Demo (fiktive Daten, Wasserzeichen, zählt nicht)
  const WM = 'MUSTER - Beispieldaten';
  const DEMO_VEREIN = { name: 'TSV Musterstadt 1900 e.V. (Beispiel)', ort: 'Musterstadt', anschrift: 'Sportplatzweg 1\n12345 Musterstadt',
    zwecke: 'des Sports (§ 52 Abs. 2 Satz 1 Nr. 21 AO) und der Jugendhilfe (§ 52 Abs. 2 Satz 1 Nr. 4 AO)', finanzamt: 'Musterstadt',
    steuernummer: '12/345/67890', bescheidArt: 'freistellung', bescheidDatum: '2024-05-14', veranlagungszeitraum: '2021 bis 2023',
    unterzeichner: 'Petra Kasse, Kassenwartin', beitraegeNichtAbziehbar: true };
  async function runDemo() {
    const cur = readForm();
    if (!cur.name) { S.verein = Object.assign({}, DEMO_VEREIN); fillForm(); }
    await loadBytes(window.KK_sampleBytes('sparkasse-csv-camt.csv'), 'Sparkasse-Beispiel (fiktive Daten)', true);
    const y = '2026';
    $('#from').value = `${y}-01-01`; $('#to').value = `${y}-12-31`; refresh();
    S.groups.forEach((g, i) => { const d = S.donor[g.key]; if (!d.address) d.address = `Beispielweg ${i + 1}\n12345 Musterstadt`; });
    renderDonors();
    $('#confirmCheck').checked = true;
    if (window.KKReportUi) window.KKReportUi.onData();
    $('#step4').scrollIntoView({ behavior: 'smooth' });
    notify('Beispieldaten geladen – jetzt auf „Bestätigungen erzeugen“ klicken.', 'ok');
  }
  async function samplePdf() {
    const txs = [['2026-01-15', 50], ['2026-03-15', 50], ['2026-05-15', 50], ['2026-12-01', 50]].map(([date, amount]) => ({ date, amount, art: 'Geldzuwendung', verzicht: false }));
    const bytes = await KKPdf.buildSammel(window.PDFLib, { verein: DEMO_VEREIN, donor: { name: 'Erika Mustermann', address: 'Beispielweg 1\n12345 Musterstadt' },
      txs, period: { from: '2026-01-01', to: '2026-12-31' }, nr: '2026-001', ausstellDatum: todayIso(), watermark: WM });
    window.KKUI.offerFiles('#samplePdfResult', [{ name: 'MUSTER_Sammelbestaetigung.pdf', blob: new Blob([bytes], { type: 'application/pdf' }) }],
      'So sieht eine Sammelbestätigung aus (Beispieldaten).');
  }
  document.querySelectorAll('[data-demo]').forEach((b) => b.addEventListener('click', (e) => { e.preventDefault(); runDemo().catch((er) => notify('Demo-Fehler: ' + er.message, 'warn')); }));
  document.querySelectorAll('[data-sample-pdf]').forEach((b) => b.addEventListener('click', (e) => { e.preventDefault(); samplePdf().catch((er) => notify('Fehler: ' + er.message, 'warn')); }));

  window.KKApp = { getTxs: () => S.txs, getVerein: () => readForm(), getPeriod: () => ({ from: $('#from').value, to: $('#to').value }) };
  fillForm(); showVereinWarnings(); window.KKLicense.bindUi(updateQuota); updateQuota();
})();
