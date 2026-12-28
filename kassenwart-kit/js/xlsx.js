/*
 * Kassenwart-Kit – Excel-Dateien (.xlsx) direkt einlesen, ohne Zusatzbibliothek.
 * Liest das erste Tabellenblatt und wandelt es in CSV-Text (Semikolon) um, den die übrigen Funktionen verstehen.
 * Benötigt fflate (unzip) und DOMParser (Browser). Datumszellen werden als TT.MM.JJJJ, Zahlen mit Dezimalkomma ausgegeben.
 */
(function () {
  'use strict';
  const td = new TextDecoder('utf-8');
  const isZip = (u8) => u8 && u8.length > 4 && u8[0] === 0x50 && u8[1] === 0x4b && u8[2] === 0x03 && u8[3] === 0x04;
  const DATE_IDS = new Set([14, 15, 16, 17, 22, 27, 30, 36, 50, 57]);

  function xml(files, path) {
    const f = files[path];
    return f ? new DOMParser().parseFromString(td.decode(f), 'application/xml') : null;
  }
  const byTag = (doc, tag) => (doc ? Array.from(doc.getElementsByTagNameNS('*', tag)) : []);
  function colIndex(ref) {
    const letters = (ref.match(/^[A-Z]+/) || ['A'])[0];
    let n = 0; for (const ch of letters) n = n * 26 + (ch.charCodeAt(0) - 64);
    return n - 1;
  }
  function serialToDate(v) {
    const ms = Math.round((v - 25569) * 864e5);       // Excel-Serienzahl (1900-System) -> UTC
    const d = new Date(ms);
    return `${String(d.getUTCDate()).padStart(2, '0')}.${String(d.getUTCMonth() + 1).padStart(2, '0')}.${d.getUTCFullYear()}`;
  }

  /** Erstes Tabellenblatt -> Array von Zeilen (Strings). */
  function readRows(bytes) {
    const files = window.fflate.unzipSync(bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes));
    // Pfad des ersten Blatts über workbook.xml + Beziehungen ermitteln
    let sheetPath = 'xl/worksheets/sheet1.xml';
    const wb = xml(files, 'xl/workbook.xml'), rels = xml(files, 'xl/_rels/workbook.xml.rels');
    const first = byTag(wb, 'sheet')[0];
    if (first && rels) {
      const rid = first.getAttribute('r:id') || first.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id');
      const rel = byTag(rels, 'Relationship').find((r) => r.getAttribute('Id') === rid);
      if (rel) { const t = rel.getAttribute('Target').replace(/^\//, ''); sheetPath = t.startsWith('xl/') ? t : 'xl/' + t; }
    }
    if (!files[sheetPath]) throw new Error('Kein Tabellenblatt gefunden');
    const shared = byTag(xml(files, 'xl/sharedStrings.xml'), 'si').map((si) => byTag(si, 't').map((t) => t.textContent).join(''));
    // Datumsformate aus styles.xml
    const styles = xml(files, 'xl/styles.xml');
    const customDate = new Set(byTag(styles, 'numFmt').filter((n) => /[dy]/i.test((n.getAttribute('formatCode') || '').replace(/"[^"]*"|\[[^\]]*\]/g, '')))
      .map((n) => Number(n.getAttribute('numFmtId'))));
    const cellXfs = byTag(styles, 'cellXfs')[0];
    const xfDate = cellXfs ? Array.from(cellXfs.children).map((xf) => { const id = Number(xf.getAttribute('numFmtId')); return DATE_IDS.has(id) || customDate.has(id); }) : [];

    const rows = [];
    for (const row of byTag(xml(files, sheetPath), 'row')) {
      const out = [];
      for (const c of byTag(row, 'c')) {
        const idx = colIndex(c.getAttribute('r') || ''), t = c.getAttribute('t'), s = Number(c.getAttribute('s') || 0);
        const vEl = byTag(c, 'v')[0];
        let val = '';
        if (t === 's') val = shared[Number(vEl ? vEl.textContent : -1)] || '';
        else if (t === 'inlineStr') val = byTag(c, 't').map((x) => x.textContent).join('');
        else if (t === 'b') val = vEl && vEl.textContent === '1' ? 'WAHR' : 'FALSCH';
        else if (vEl) {
          const raw = vEl.textContent;
          if (t === 'str' || t === 'e') val = raw;
          else {
            const num = Number(raw);
            if (xfDate[s] && isFinite(num)) val = serialToDate(num);
            else val = isFinite(num) ? String(Math.round(num * 1e6) / 1e6).replace('.', ',') : raw;
          }
        }
        while (out.length < idx) out.push('');
        out[idx] = val;
      }
      rows.push(out);
    }
    return rows;
  }

  function rowsToCsv(rows) {
    return rows.map((r) => r.map((v) => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"').join(';')).join('\n');
  }

  /** Bytes einer CSV- oder XLSX-Datei -> {text, kind} */
  function readTable(bytes) {
    const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    if (isZip(u8)) return { text: rowsToCsv(readRows(u8)), encoding: 'Excel (.xlsx)', kind: 'xlsx' };
    const d = window.KK.decodeBytes(u8);
    return { text: d.text, encoding: d.encoding, kind: 'csv' };
  }

  window.KKXlsx = { readRows, readTable, isZip };
})();
