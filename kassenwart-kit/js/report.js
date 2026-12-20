/*
 * Kassenwart-Kit – Kassenbericht (Einnahmen-/Ausgabenrechnung) aus dem Kontoauszug.
 * Ordnet Buchungen per Stichwort Kategorien und den vier gemeinnützigkeitsrechtlichen Bereichen zu
 * (ideeller Bereich, Vermögensverwaltung, Zweckbetrieb, wirtschaftlicher Geschäftsbetrieb) und erzeugt ein PDF
 * für die Kassenprüfung / Mitgliederversammlung. Zuordnung ist ein Vorschlag und muss geprüft werden.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./core.js'), require('./pdf.js'));
  else root.KKReport = factory(root.KK, root.KKPdf);
})(typeof self !== 'undefined' ? self : this, function (KK, KKPdf) {
  'use strict';

  const IDEELL = 'Ideeller Bereich', VV = 'Vermögensverwaltung', ZB = 'Zweckbetrieb', WGB = 'Wirtschaftlicher Geschäftsbetrieb';
  // Reihenfolge = Priorität. dir: 'in' | 'out'
  const CATEGORIES = [
    { id: 'beitraege', name: 'Mitgliedsbeiträge', sphere: IDEELL, dir: 'in', kw: ['mitgliedsbeitrag', 'beitrag', 'mitglied'] },
    { id: 'spenden', name: 'Spenden', sphere: IDEELL, dir: 'in', kw: ['spende'] },
    { id: 'zuschuesse', name: 'Zuschüsse', sphere: IDEELL, dir: 'in', kw: ['zuschuss', 'förderung', 'foerderung', 'stadtkasse', 'kreiskasse'] },
    { id: 'zinsen', name: 'Zinsen / Kapitalerträge', sphere: VV, dir: 'in', kw: ['zins', 'dividende', 'ertrag'] },
    { id: 'kurse', name: 'Kurs- und Teilnehmergebühren', sphere: ZB, dir: 'in', kw: ['kurs', 'teilnahme', 'teilnehmer', 'startgeld', 'lehrgang'] },
    { id: 'veranstaltung', name: 'Feste, Verkauf, Bewirtung', sphere: WGB, dir: 'in', kw: ['fest', 'verkauf', 'getränk', 'getraenk', 'bewirtung', 'kuchen', 'eintritt', 'sponsor', 'werbung'] },
    { id: 'sonst_ein', name: 'Sonstige Einnahmen', sphere: IDEELL, dir: 'in', kw: [] },
    { id: 'uebungsleiter', name: 'Übungsleiter / Ehrenamtspauschale', sphere: IDEELL, dir: 'out', kw: ['übungsleiter', 'uebungsleiter', 'ehrenamt', 'aufwandsentsch', 'trainer'] },
    { id: 'verband', name: 'Verbandsbeiträge & Versicherungen', sphere: IDEELL, dir: 'out', kw: ['verband', 'versicherung', 'bund e.v', 'sportbund', 'beitrag'] },
    { id: 'material', name: 'Material & Ausrüstung', sphere: IDEELL, dir: 'out', kw: ['trikot', 'ball', 'material', 'ausrüstung', 'ausruestung', 'sportartikel', 'noten', 'instrument'] },
    { id: 'raum', name: 'Miete, Hallen & Nebenkosten', sphere: IDEELL, dir: 'out', kw: ['miete', 'halle', 'strom', 'wasser', 'nebenkosten', 'pacht'] },
    { id: 'bank', name: 'Kontoführung & Gebühren', sphere: VV, dir: 'out', kw: ['entgelt', 'gebühr', 'gebuehr', 'kontoführung', 'kontofuehrung', 'abschluss', 'porto'] },
    { id: 'veranst_aus', name: 'Ausgaben Feste/Verkauf', sphere: WGB, dir: 'out', kw: ['getränk', 'getraenk', 'catering', 'metro', 'grosshandel', 'brauerei'] },
    { id: 'sonst_aus', name: 'Sonstige Ausgaben', sphere: IDEELL, dir: 'out', kw: [] },
  ];
  const byId = Object.fromEntries(CATEGORIES.map((c) => [c.id, c]));

  function suggestCategory(t) {
    const dir = t.amount >= 0 ? 'in' : 'out';
    const hay = (t.name + ' ' + t.purpose).toLowerCase();
    const hit = CATEGORIES.find((c) => c.dir === dir && c.kw.some((k) => hay.includes(k)));
    return hit ? hit.id : (dir === 'in' ? 'sonst_ein' : 'sonst_aus');
  }

  /** txs: Buchungen; cats: {txId: catId} (optional, sonst Vorschlag). */
  function summarize(txs, cats, opening) {
    const lines = {};
    CATEGORIES.forEach((c) => { lines[c.id] = { cat: c, sum: 0, count: 0 }; });
    let inSum = 0, outSum = 0;
    const spheres = {};
    for (const t of txs) {
      let id = (cats && cats[t.id]) || suggestCategory(t);
      if (!byId[id] || byId[id].dir !== (t.amount >= 0 ? 'in' : 'out')) id = t.amount >= 0 ? 'sonst_ein' : 'sonst_aus';
      lines[id].sum = KK.round2(lines[id].sum + t.amount); lines[id].count++;
      if (t.amount >= 0) inSum += t.amount; else outSum += t.amount;
      const sp = byId[id].sphere;
      spheres[sp] = spheres[sp] || { in: 0, out: 0 };
      spheres[sp][t.amount >= 0 ? 'in' : 'out'] = KK.round2(spheres[sp][t.amount >= 0 ? 'in' : 'out'] + t.amount);
    }
    inSum = KK.round2(inSum); outSum = KK.round2(outSum);
    const open = Number(opening) || 0;
    return { lines: Object.values(lines).filter((l) => l.count), inSum, outSum, result: KK.round2(inSum + outSum),
      opening: open, closing: KK.round2(open + inSum + outSum), spheres };
  }

  async function buildPdf(PDFLib, o) {
    const { verein, period, summary: s, txs, cats } = o;
    const pdf = await PDFLib.PDFDocument.create();
    pdf.setTitle('Kassenbericht ' + (verein.name || ''));
    const reg = await pdf.embedFont(PDFLib.StandardFonts.Helvetica), bold = await pdf.embedFont(PDFLib.StandardFonts.HelveticaBold);
    const S = KKPdf.sanitize, L = 56, R = 539;
    let page = pdf.addPage([595.28, 841.89]), y = 790;
    const text = (t, x, size = 10, f = reg) => page.drawText(S(t), { x, y, size, font: f });
    const right = (t, xr, size = 10, f = reg) => page.drawText(S(t), { x: xr - f.widthOfTextAtSize(S(t), size), y, size, font: f });
    const line = () => page.drawLine({ start: { x: L, y: y + 12 }, end: { x: R, y: y + 12 }, thickness: 0.5, color: PDFLib.rgb(0.6, 0.6, 0.6) });
    const nl = (h = 15) => { y -= h; if (y < 60) { page = pdf.addPage([595.28, 841.89]); y = 790; } };

    text('Kassenbericht', L, 18, bold); nl(22);
    text(verein.name || '', L, 11, bold); nl();
    text(`Zeitraum: ${KK.formatDateDE(period.from)} bis ${KK.formatDateDE(period.to)}`, L); nl(24);

    text('Anfangsbestand Bankkonto', L, 10, bold); right(KK.formatEuro(s.opening), R, 10, bold); nl(22);
    const block = (title, dir) => {
      text(title, L, 11, bold); nl(); line();
      s.lines.filter((l) => l.cat.dir === dir).forEach((l) => {
        text(`${l.cat.name} (${l.count})`, L + 8); text(l.cat.sphere, L + 250, 8); right(KK.formatEuro(l.sum), R); nl();
      });
      line(); text('Summe ' + title, L, 10, bold); right(KK.formatEuro(dir === 'in' ? s.inSum : s.outSum), R, 10, bold); nl(24);
    };
    block('Einnahmen', 'in');
    block('Ausgaben', 'out');
    text('Überschuss / Fehlbetrag', L, 10, bold); right(KK.formatEuro(s.result), R, 10, bold); nl();
    text('Endbestand Bankkonto (rechnerisch)', L, 10, bold); right(KK.formatEuro(s.closing), R, 10, bold); nl(28);

    text('Aufteilung nach Tätigkeitsbereichen (Vorschlag – für Steuererklärung prüfen)', L, 10, bold); nl(); line();
    Object.entries(s.spheres).forEach(([sp, v]) => {
      text(sp, L + 8); right('Einn. ' + KK.formatEuro(v.in), R - 150); right('Ausg. ' + KK.formatEuro(v.out), R); nl();
    });
    const wgb = (s.spheres[WGB] || { in: 0 }).in;
    nl(6);
    text(wgb > 45000 ? 'Achtung: Einnahmen im wirtschaftlichen Geschäftsbetrieb über 45.000 € (Besteuerungsgrenze § 64 Abs. 3 AO).'
      : 'Einnahmen im wirtschaftlichen Geschäftsbetrieb unter der Besteuerungsgrenze von 45.000 € (§ 64 Abs. 3 AO).', L, 8); nl(30);

    text('Kassenprüfung: Belege und Kontoauszüge wurden geprüft. Es ergaben sich keine / folgende Beanstandungen:', L, 9); nl(40);
    page.drawLine({ start: { x: L, y: y + 8 }, end: { x: L + 200, y: y + 8 }, thickness: 0.6 });
    page.drawLine({ start: { x: L + 260, y: y + 8 }, end: { x: R, y: y + 8 }, thickness: 0.6 });
    text('Ort, Datum, Kassenwart/in', L, 7.5); text('Kassenprüfer/in', L + 260, 7.5); nl(30);

    // Anhang Buchungsliste
    page = pdf.addPage([595.28, 841.89]); y = 790;
    text('Anhang: Buchungsliste', L, 13, bold); nl(20);
    for (const t of txs) {
      const cat = byId[(cats && cats[t.id]) || suggestCategory(t)] || byId[t.amount >= 0 ? 'sonst_ein' : 'sonst_aus'];
      text(KK.formatDateDE(t.date), L, 8); text((t.name || '').slice(0, 30), L + 55, 8); text((t.purpose || '').slice(0, 38), L + 200, 8);
      text(cat.name.slice(0, 22), L + 375, 7); right(KK.formatEuro(t.amount), R, 8); nl(12);
    }
    return pdf.save();
  }

  return { CATEGORIES, suggestCategory, summarize, buildPdf, SPHERES: [IDEELL, VV, ZB, WGB] };
});
