/*
 * Kassenwart-Kit – PDF-Erzeugung nach den amtlichen Mustern
 * (BMF-Schreiben vom 07.11.2013, IV C 4 - S 2223/07/0018:005, Anlage 3 und Anlage 14:
 *  Geldzuwendungen/Mitgliedsbeitrag an Körperschaften i. S. d. § 5 Abs. 1 Nr. 9 KStG).
 * Wortlaut und Reihenfolge der Textbausteine dürfen laut BMF nicht verändert werden.
 * Auf der Vorderseite KEINE Werbung/Danksagung (Tz. 2) – deshalb kein "Erstellt mit ..."-Vermerk.
 *
 * Abhängigkeit: pdf-lib (global PDFLib im Browser bzw. require('pdf-lib') in Node) wird als Parameter übergeben.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./core.js'));
  else root.KKPdf = factory(root.KK);
})(typeof self !== 'undefined' ? self : this, function (KK) {
  'use strict';

  const A4 = [595.28, 841.89];
  const L = 56, R = 539, W = R - L;

  // Zeichen, die die Standardschrift (WinAnsi) darstellen kann
  const WINANSI_EXTRA = '€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ';
  const TRANSLIT = { 'Ł': 'L', 'ł': 'l', 'Đ': 'D', 'đ': 'd', 'ı': 'i', 'Ħ': 'H', 'ħ': 'h', 'ẞ': 'SS', '\u2212': '-', '\u00ad': '' };
  function sanitize(s) {
    return String(s == null ? '' : s).normalize('NFC').split('').map((ch) => {
      const c = ch.charCodeAt(0);
      if ((c >= 0x20 && c <= 0x7e) || (c >= 0xa0 && c <= 0xff) || WINANSI_EXTRA.includes(ch)) return ch;
      if (ch === '\n') return ch;
      if (TRANSLIT[ch]) return TRANSLIT[ch];
      const base = ch.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
      const bc = base.charCodeAt(0);
      return base.length === 1 && bc >= 0x20 && bc <= 0x7e ? base : '?';
    }).join('');
  }

  class Doc {
    constructor(PDFLib, pdf, fonts) { this.P = PDFLib; this.pdf = pdf; this.f = fonts; this.newPage(); }
    newPage() { this.page = this.pdf.addPage(A4); this.y = A4[1] - 50; return this.page; }
    font(bold) { return bold ? this.f.bold : this.f.reg; }
    wrap(text, size, maxW, bold) {
      const font = this.font(bold), lines = [];
      for (const para of sanitize(text).split('\n')) {
        let line = '';
        for (const word of para.split(/\s+/)) {
          const test = line ? line + ' ' + word : word;
          if (font.widthOfTextAtSize(test, size) <= maxW || !line) line = test;
          else { lines.push(line); line = word; }
        }
        lines.push(line);
      }
      return lines;
    }
    /** Absatz ab aktueller y-Position; gibt verbrauchte Höhe zurück */
    para(text, o = {}) {
      const size = o.size || 9.5, lh = size * 1.3, x = o.x || L, maxW = o.w || (R - x), bold = !!o.bold;
      const lines = this.wrap(text, size, maxW, bold);
      lines.forEach((ln) => { this.page.drawText(ln, { x, y: this.y - size, size, font: this.font(bold) }); this.y -= lh; });
      return lines.length * lh;
    }
    textAt(text, x, y, size = 9.5, bold = false) {
      this.page.drawText(sanitize(text), { x, y, size, font: this.font(bold) });
    }
    box(x, yTop, w, h) {
      this.page.drawRectangle({ x, y: yTop - h, width: w, height: h, borderWidth: 0.6, borderColor: this.P.rgb(0, 0, 0) });
    }
    check(x, yTop, checked) {
      this.box(x, yTop, 9, 9);
      if (checked) {
        const c = this.P.rgb(0, 0, 0);
        this.page.drawLine({ start: { x: x + 1.5, y: yTop - 1.5 }, end: { x: x + 7.5, y: yTop - 7.5 }, thickness: 1, color: c });
        this.page.drawLine({ start: { x: x + 1.5, y: yTop - 7.5 }, end: { x: x + 7.5, y: yTop - 1.5 }, thickness: 1, color: c });
      }
    }
    /** Beschriftetes Feld mit Rahmen und Inhalt (mehrzeilig) */
    field(label, content, x, yTop, w, h, o = {}) {
      this.box(x, yTop, w, h);
      const lab = this.wrap(label, 7, w - 8);
      lab.forEach((ln, i) => this.textAt(ln, x + 4, yTop - 9 - i * 8, 7));
      const size = o.size || 10;
      const lines = this.wrap(content, size, w - 8, o.bold);
      const top = yTop - 22 - (lab.length - 1) * 8;
      lines.forEach((ln, i) => this.textAt(ln, x + 4, top - i * size * 1.25, size, o.bold));
    }
  }

  /** Diagonales Wasserzeichen für Beispiel-/Demo-Dokumente (nicht für echte Bestätigungen). */
  function watermark(d, text) {
    if (!text) return;
    for (const pg of d.pdf.getPages()) {
      pg.drawText(sanitize(text), { x: 110, y: 230, size: 44, font: d.f.bold, color: d.P.rgb(0.85, 0.2, 0.2),
        opacity: 0.22, rotate: d.P.degrees(40) });
    }
  }

  /** Dankesseite als Rückseite von Seite 1 (Dank ist laut BMF nur auf der Rückseite erlaubt). */
  function thanksPage(d, o) {
    const text = String(o.thanks || '').trim();
    if (!text) return;
    const pg = d.pdf.insertPage(1, A4);
    const keep = d.page, keepY = d.y;
    d.page = pg; d.y = A4[1] - 110;
    d.para('Liebe/r ' + o.donor.name + ',', { size: 12 });
    d.y -= 10;
    d.para(text.replace(/\{name\}/g, o.donor.name), { size: 11 });
    d.y -= 24;
    d.para(o.verein.unterzeichner || o.verein.name, { size: 11 });
    d.para(o.verein.name, { size: 9 });
    d.textAt('Rückseite der Zuwendungsbestätigung – bitte beidseitig drucken', L, 40, 7);
    d.page = keep; d.y = keepY;
  }

  async function newDoc(PDFLib, title) {
    const pdf = await PDFLib.PDFDocument.create();
    pdf.setTitle(sanitize(title)); pdf.setCreator('Kassenwart-Kit'); pdf.setProducer('Kassenwart-Kit (pdf-lib)');
    const fonts = { reg: await pdf.embedFont(PDFLib.StandardFonts.Helvetica), bold: await pdf.embedFont(PDFLib.StandardFonts.HelveticaBold) };
    return new Doc(PDFLib, pdf, fonts);
  }

  function header(d, v, nr) {
    if (nr) d.textAt('Nr. ' + nr, R - 90, A4[1] - 36, 8);
    const addr = [v.name, v.anschrift].filter(Boolean).join('\n');
    const lines = d.wrap(addr, 10, W - 8);
    const h = Math.max(48, 22 + lines.length * 12.5);
    d.field('Aussteller (Bezeichnung und Anschrift der steuerbegünstigten Einrichtung)', addr, L, d.y, W, h);
    d.y -= h + 16;
  }

  function title(d, t) {
    d.para(t, { size: 13, bold: true });
    d.y -= 2;
    d.para('im Sinne des § 10b des Einkommensteuergesetzes an eine der in § 5 Abs. 1 Nr. 9 des Körperschaftsteuergesetzes ' +
      'bezeichneten Körperschaften, Personenvereinigungen oder Vermögensmassen', { size: 9.5 });
    d.y -= 10;
  }

  function donorBox(d, donor) {
    const txt = [donor.name, donor.address].filter(Boolean).join('\n');
    const lines = d.wrap(txt, 10, W - 8);
    const h = Math.max(58, 22 + lines.length * 12.5);
    d.field('Name und Anschrift des Zuwendenden:', txt, L, d.y, W, h);
    d.y -= h + 8;
  }

  function amountRow(d, labelZiff, amount, third, thirdValue) {
    const w1 = 118, w3 = 120, w2 = W - w1 - w3, h = 54;
    const worte = KK.betragInWorten(amount);
    const wCap = worte.charAt(0).toUpperCase() + worte.slice(1);
    // Leerräume entwerten (Tz. 5 BMF-Schreiben)
    d.field(labelZiff, '**' + KK.formatEuro(amount) + '**', L, d.y, w1, h, { bold: true });
    d.field('- in Buchstaben -', '*** ' + wCap + ' ***', L + w1, d.y, w2, h, { size: 9.5 });
    d.field(third, thirdValue, L + w1 + w2, d.y, w3, h);
    d.y -= h + 12;
  }

  function verzichtLine(d, verzicht) {
    const y = d.y;
    d.textAt('Es handelt sich um den Verzicht auf Erstattung von Aufwendungen', L, y - 9, 9.5);
    d.textAt('Ja', R - 92, y - 9, 9.5); d.check(R - 76, y, !!verzicht);
    d.textAt('Nein', R - 52, y - 9, 9.5); d.check(R - 28, y, !verzicht);
    d.y -= 22;
  }

  function befreiungBlock(d, v) {
    const y0 = d.y;
    d.check(L, y0 - 1, true);
    let txt;
    if (v.bescheidArt === 'feststellung60a') {
      txt = `Die Einhaltung der satzungsmäßigen Voraussetzungen nach den §§ 51, 59, 60 und 61 AO wurde vom Finanzamt ${v.finanzamt}, ` +
        `StNr. ${v.steuernummer}, mit Bescheid vom ${KK.formatDateDE(v.bescheidDatum)} nach § 60a AO gesondert festgestellt. ` +
        `Wir fördern nach unserer Satzung ${v.zwecke}.`;
    } else {
      txt = `Wir sind wegen Förderung ${v.zwecke} nach dem Freistellungsbescheid bzw. nach der Anlage zum Körperschaftsteuerbescheid ` +
        `des Finanzamtes ${v.finanzamt}, StNr. ${v.steuernummer}, vom ${KK.formatDateDE(v.bescheidDatum)} für den letzten ` +
        `Veranlagungszeitraum ${v.veranlagungszeitraum} nach § 5 Abs. 1 Nr. 9 des Körperschaftsteuergesetzes von der ` +
        `Körperschaftsteuer und nach § 3 Nr. 6 des Gewerbesteuergesetzes von der Gewerbesteuer befreit.`;
    }
    d.para(txt, { x: L + 16 });
    d.y -= 8;
    d.para(`Es wird bestätigt, dass die Zuwendung nur zur Förderung ${v.verwendung || v.zwecke} verwendet wird.`);
    d.y -= 8;
    if (v.beitraegeNichtAbziehbar) {
      d.para('Nur für steuerbegünstigte Einrichtungen, bei denen die Mitgliedsbeiträge steuerlich nicht abziehbar sind:', { size: 8.5 });
      d.y -= 2;
      d.check(L, d.y - 1, true);
      d.para('Es wird bestätigt, dass es sich nicht um einen Mitgliedsbeitrag handelt, dessen Abzug nach § 10b Abs. 1 des ' +
        'Einkommensteuergesetzes ausgeschlossen ist.', { x: L + 16 });
      d.y -= 8;
    }
  }

  function signature(d, v, ausstellDatum) {
    d.y -= 30;
    d.textAt(`${v.ort}, ${KK.formatDateDE(ausstellDatum)}`, L, d.y + 4, 10);
    d.page.drawLine({ start: { x: L, y: d.y }, end: { x: L + 320, y: d.y }, thickness: 0.6, color: d.P.rgb(0, 0, 0) });
    d.textAt('(Ort, Datum und Unterschrift des Zuwendungsempfängers)', L, d.y - 10, 7.5);
    if (v.unterzeichner) d.textAt(v.unterzeichner, L, d.y - 20, 8.5);
    d.y -= 34;
  }

  function hinweis(d) {
    const t1 = 'Wer vorsätzlich oder grob fahrlässig eine unrichtige Zuwendungsbestätigung erstellt oder veranlasst, dass ' +
      'Zuwendungen nicht zu den in der Zuwendungsbestätigung angegebenen steuerbegünstigten Zwecken verwendet werden, ' +
      'haftet für die entgangene Steuer (§ 10b Abs. 4 EStG, § 9 Abs. 3 KStG, § 9 Nr. 5 GewStG).';
    const t2 = 'Diese Bestätigung wird nicht als Nachweis für die steuerliche Berücksichtigung der Zuwendung anerkannt, wenn das ' +
      'Datum des Freistellungsbescheides länger als 5 Jahre bzw. das Datum der Feststellung der Einhaltung der satzungsmäßigen ' +
      'Voraussetzungen nach § 60a Abs. 1 AO länger als 3 Jahre seit Ausstellung des Bescheides zurückliegt (§ 63 Abs. 5 AO).';
    const size = 7.5;
    const n = d.wrap(t1, size, W).length + d.wrap(t2, size, W).length;
    const need = (n + 2) * size * 1.3 + 10;
    if (d.y - need < 40) d.newPage();
    d.y = Math.min(d.y, 40 + need);
    d.para('Hinweis:', { size: 8, bold: true });
    d.para(t1, { size });
    d.y -= 3;
    d.para(t2, { size });
  }

  /** Einzelbestätigung (Anlage 3) */
  async function buildEinzel(PDFLib, o) {
    const { verein: v, donor, tx } = o;
    const d = await newDoc(PDFLib, 'Zuwendungsbestätigung ' + donor.name);
    header(d, v, o.nr);
    title(d, 'Bestätigung über Geldzuwendungen/Mitgliedsbeitrag');
    donorBox(d, donor);
    amountRow(d, 'Betrag der Zuwendung - in Ziffern -', tx.amount, 'Tag der Zuwendung:', KK.formatDateDE(tx.date));
    verzichtLine(d, tx.verzicht);
    befreiungBlock(d, v);
    signature(d, v, o.ausstellDatum);
    hinweis(d);
    thanksPage(d, o);
    watermark(d, o.watermark);
    return d.pdf.save();
  }

  /** Sammelbestätigung (Anlage 14) inkl. Anlage mit Einzelaufstellung */
  async function buildSammel(PDFLib, o) {
    const { verein: v, donor, txs, period } = o;
    const total = KK.round2(txs.reduce((s, t) => s + t.amount, 0));
    const d = await newDoc(PDFLib, 'Sammelbestätigung ' + donor.name);
    header(d, v, o.nr);
    title(d, 'Sammelbestätigung über Geldzuwendungen/Mitgliedsbeiträge');
    donorBox(d, donor);
    amountRow(d, 'Gesamtbetrag der Zuwendung - in Ziffern -', total, 'Zeitraum der Sammelbestätigung:',
      KK.formatDateDE(period.from) + ' bis ' + KK.formatDateDE(period.to));
    befreiungBlock(d, v);
    d.para('Es wird bestätigt, dass über die in der Gesamtsumme enthaltenen Zuwendungen keine weiteren Bestätigungen, weder ' +
      'formelle Zuwendungsbestätigungen noch Beitragsquittungen oder ähnliches ausgestellt wurden und werden.');
    d.y -= 6;
    d.para('Ob es sich um den Verzicht auf Erstattung von Aufwendungen handelt, ist der Anlage zur Sammelbestätigung zu entnehmen.');
    signature(d, v, o.ausstellDatum);
    hinweis(d);

    // ---- Anlage
    const cols = [
      { t: 'Datum der Zuwendung', w: 95 },
      { t: 'Art der Zuwendung (Geldzuwendung/Mitgliedsbeitrag)', w: 160 },
      { t: 'Verzicht auf die Erstattung von Aufwendungen (ja/nein)', w: 140 },
      { t: 'Betrag', w: W - 395 },
    ];
    const startAnlage = (cont) => {
      d.newPage();
      if (o.nr) d.textAt('Nr. ' + o.nr, R - 90, A4[1] - 36, 8);
      d.para('Anlage zur Sammelbestätigung' + (cont ? ' (Fortsetzung)' : ''), { size: 12, bold: true });
      d.para('Zuwendender: ' + donor.name + '   –   Zeitraum: ' + KK.formatDateDE(period.from) + ' bis ' + KK.formatDateDE(period.to), { size: 9 });
      d.y -= 8;
      let x = L; const hh = 34;
      cols.forEach((c) => {
        d.box(x, d.y, c.w, hh);
        d.wrap(c.t, 8, c.w - 6, true).forEach((ln, i) => d.textAt(ln, x + 3, d.y - 10 - i * 9.5, 8, true));
        x += c.w;
      });
      d.y -= hh;
    };
    startAnlage(false);
    const rh = 16;
    for (const t of txs) {
      if (d.y - rh < 70) startAnlage(true);
      let x = L;
      const vals = [KK.formatDateDE(t.date), t.art || 'Geldzuwendung', t.verzicht ? 'ja' : 'nein', KK.formatEuro(t.amount)];
      cols.forEach((c, i) => {
        d.box(x, d.y, c.w, rh);
        const txt = sanitize(vals[i]);
        const tx = i === 3 ? x + c.w - 4 - d.f.reg.widthOfTextAtSize(txt, 9) : x + 4;
        d.textAt(txt, tx, d.y - 11.5, 9);
        x += c.w;
      });
      d.y -= rh;
    }
    const sumW = cols.slice(0, 3).reduce((s, c) => s + c.w, 0);
    d.box(L, d.y, sumW, rh + 2); d.box(L + sumW, d.y, cols[3].w, rh + 2);
    d.textAt('Gesamtsumme', L + 4, d.y - 12.5, 9.5, true);
    const st = KK.formatEuro(total);
    d.textAt(st, R - 4 - d.f.bold.widthOfTextAtSize(st, 9.5), d.y - 12.5, 9.5, true);
    thanksPage(d, o);
    watermark(d, o.watermark);
    return d.pdf.save();
  }

  return { buildEinzel, buildSammel, sanitize };
});
