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
    $('#listBox').hidden = false; $('#preBox').hidden = false; render();
  }
  function readFile(u8, name) {
    try { load(window.KKXlsx.readTable(u8).text, name); }
    catch (err) { $('#loadMsg').innerHTML = '<ul class="warnlist"><li>Die Datei konnte nicht gelesen werden. Bitte als CSV oder Excel (.xlsx) speichern.</li></ul>'; }
  }
  $('#file').addEventListener('change', async (e) => { const f = e.target.files[0]; if (f) readFile(new Uint8Array(await f.arrayBuffer()), f.name); });
  const drop = $('#drop');
  ['dragover', 'dragenter'].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.add('over'); }));
  ['dragleave', 'drop'].forEach((ev) => drop.addEventListener(ev, () => drop.classList.remove('over')));
  drop.addEventListener('drop', async (e) => { e.preventDefault(); const f = e.dataTransfer.files[0]; if (f) readFile(new Uint8Array(await f.arrayBuffer()), f.name); });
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
        return `<tr class="${e.length ? 'bad' : ''}"><td><input type="checkbox" data-m="${m.id}" ${sel[m.id] ? 'checked' : ''} aria-label="${esc(m.name)} einziehen"></td>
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

  // ------------------------------------------------------------ Vorabankündigung (Pre-Notification)
  const PRE_DEFAULT = 'Liebe/r {name},\n\nwir ziehen am {datum} den Betrag von {betrag} für „{zweck}“ per SEPA-Lastschrift von deinem Konto {iban} ein.\n\n' +
    'Gläubiger-Identifikationsnummer: {glaeubigerid}\nMandatsreferenz: {mandat}\n\nBitte sorge zum Fälligkeitstag für ausreichende Deckung. ' +
    'Bei Fragen melde dich gern bei uns.\n\nViele Grüße\n{verein}';
  $('#preText').value = store.get('kk.preText', PRE_DEFAULT);
  const maskIban = (i) => { const s = String(i || '').replace(/\s/g, ''); return s.length > 8 ? s.slice(0, 4) + ' **** **** ' + s.slice(-4) : s; };
  function preFill(tpl, m, c) {
    const map = { name: m.name, betrag: KK.formatEuro(m.amount || 0), datum: KK.formatDateDE(c.date), zweck: m.purpose || c.purpose || 'Mitgliedsbeitrag',
      iban: maskIban(m.iban), mandat: m.mandateId, glaeubigerid: c.ci, verein: c.name };
    return tpl.replace(/\{(\w+)\}/g, (all, k) => (k in map ? String(map[k] == null ? '' : map[k]) : all));
  }
  $('#preBtn').addEventListener('click', async () => {
    const c = readCred(); const tpl = $('#preText').value; store.set('kk.preText', tpl); store.set('kk.sepa', c);
    const list = chosen().filter((m) => m.amount > 0);
    const warn = [];
    if (!Lic.hasKomplett() && list.length > FREE_SEPA) warn.push(`Kostenlos sind Vorabankündigungen für bis zu ${FREE_SEPA} Mitglieder; für ${list.length} bitte den Komplett-Pass aktivieren.`);
    if (!c.name || !c.ci || !c.date) warn.push('Bitte oben Vereinsname, Gläubiger-ID und Fälligkeitsdatum eintragen.');
    if (!list.length) warn.push('Keine Mitglieder ausgewählt.');
    $('#preWarn').textContent = warn.join(' '); $('#preWarn').className = warn.length ? 'small err' : 'small';
    if (warn.length) return;
    const days = Math.round((new Date(c.date) - new Date(new Date().toISOString().slice(0, 10))) / 864e5);
    const P = window.PDFLib, S = window.KKPdf.sanitize;
    const pdf = await P.PDFDocument.create(); pdf.setTitle('Vorabankündigung SEPA-Lastschrift');
    const reg = await pdf.embedFont(P.StandardFonts.Helvetica), bold = await pdf.embedFont(P.StandardFonts.HelveticaBold);
    const wrap = (text, size, maxW) => {
      const lines = [];
      for (const para of S(text).split('\n')) {
        let line = '';
        for (const w of para.split(/\s+/)) { const t = line ? line + ' ' + w : w; if (reg.widthOfTextAtSize(t, size) <= maxW || !line) line = t; else { lines.push(line); line = w; } }
        lines.push(line);
      }
      return lines;
    };
    const rows = [['Name', 'Betrag', 'Faelligkeit', 'Mandatsreferenz', 'Glaeubiger-ID', 'Text']];
    for (const m of list) {
      const pg = pdf.addPage([595.28, 841.89]); let y = 790;
      pg.drawText(S(c.name), { x: 56, y, size: 11, font: bold }); y -= 60;
      pg.drawText(S(m.name), { x: 56, y, size: 11, font: reg }); y -= 14;
      if (m.town) { pg.drawText(S(m.town), { x: 56, y, size: 11, font: reg }); }
      y = 640;
      pg.drawText(S(KK.formatDateDE(new Date().toISOString().slice(0, 10))), { x: 450, y: y + 30, size: 10, font: reg });
      pg.drawText('Vorabankündigung der SEPA-Lastschrift', { x: 56, y, size: 13, font: bold }); y -= 30;
      const body = preFill(tpl, m, c);
      for (const ln of wrap(body, 11, 483)) { pg.drawText(ln, { x: 56, y, size: 11, font: reg }); y -= 15.5; }
      rows.push([m.name, (m.amount || 0).toFixed(2).replace('.', ','), KK.formatDateDE(c.date), m.mandateId, c.ci, body.replace(/\n/g, ' ')]);
    }
    const csv = rows.map((r) => r.map((x) => '"' + String(x == null ? '' : x).replace(/"/g, '""') + '"').join(';')).join('\r\n');
    window.KKUI.offerFiles('#preResult', [
      { name: `Vorabankuendigung_${c.date}.pdf`, blob: new Blob([await pdf.save()], { type: 'application/pdf' }), note: `(${list.length} Seiten zum Drucken)` },
      { name: `Vorabankuendigung_${c.date}_Serienbrief.csv`, blob: new Blob(['\ufeff' + csv], { type: 'text/csv' }), note: '(für Serienbrief/Serien-E-Mail)' },
    ], `${list.length} Vorabankündigung(en) erstellt.`);
    if (days < 14) $('#preWarn').textContent = `Hinweis: Bis zum Einzug sind es nur ${days} Tag(e). Ohne abweichende Vereinbarung (z. B. in der Beitragsordnung) gelten 14 Tage.`;
  });

  fill();
  Lic.bindUi(render);
})();
