/*
 * Kassenwart-Kit – Kernlogik (ohne DOM, ohne Netzwerk)
 * Läuft im Browser (window.KK) und in Node (require('./core.js')) für Tests.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.KK = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // ---------------------------------------------------------------- Encoding
  /** Bytes -> Text. Erst UTF-8 (strikt), sonst Windows-1252 (Sparkasse/ING-Exporte). */
  function decodeBytes(bytes) {
    const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    try {
      let text = new TextDecoder('utf-8', { fatal: true }).decode(u8);
      if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
      return { text, encoding: 'UTF-8' };
    } catch (e) {
      return { text: new TextDecoder('windows-1252').decode(u8), encoding: 'Windows-1252' };
    }
  }

  // ---------------------------------------------------------------- CSV
  function detectDelimiter(text) {
    const lines = text.split(/\r?\n/).filter((l) => l.trim()).slice(0, 30);
    const cands = [';', ',', '\t'];
    let best = ';', bestScore = -1;
    for (const d of cands) {
      // Maximale Feldanzahl in den ersten Zeilen (Präambeln haben wenige Felder)
      const score = Math.max(0, ...lines.map((l) => splitLine(l, d).length));
      if (score > bestScore) { best = d; bestScore = score; }
    }
    return best;
  }
  function splitLine(line, d) { return parseCSV(line, d)[0] || []; }

  /** RFC-4180-artiger Parser mit Anführungszeichen und Zeilenumbrüchen in Feldern. */
  function parseCSV(text, delimiter) {
    const d = delimiter || detectDelimiter(text);
    const rows = [];
    let row = [], field = '', inQ = false, i = 0;
    while (i < text.length) {
      const c = text[i];
      if (inQ) {
        if (c === '"') {
          if (text[i + 1] === '"') { field += '"'; i += 2; continue; }
          inQ = false; i++; continue;
        }
        field += c; i++; continue;
      }
      if (c === '"') { inQ = true; i++; continue; }
      if (c === d) { row.push(field); field = ''; i++; continue; }
      if (c === '\r') { i++; continue; }
      if (c === '\n') { row.push(field); rows.push(row); row = []; field = ''; i++; continue; }
      field += c; i++;
    }
    if (field !== '' || row.length) { row.push(field); rows.push(row); }
    return rows.filter((r) => r.some((f) => f.trim() !== ''));
  }

  function normalizeHeader(s) {
    return String(s || '').toLowerCase()
      .replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss')
      .replace(/[^a-z0-9]/g, '');
  }

  // ---------------------------------------------------------------- Bankprofile
  // Spaltennamen normalisiert (siehe normalizeHeader). "sig" = Erkennungsmerkmale.
  const BANK_PROFILES = [
    {
      id: 'sparkasse', name: 'Sparkasse (CSV-CAMT)',
      sig: ['auftragskonto', 'buchungstag', 'beguenstigterzahlungspflichtiger', 'betrag'],
      map: { date: ['buchungstag'], name: ['beguenstigterzahlungspflichtiger'], iban: ['kontonummeriban', 'kontonummer'],
        purpose: ['verwendungszweck'], amount: ['betrag'], text: ['buchungstext'] },
    },
    {
      id: 'volksbank', name: 'Volksbank / Raiffeisenbank',
      sig: ['namezahlungsbeteiligter', 'buchungstag', 'betrag'],
      map: { date: ['buchungstag'], name: ['namezahlungsbeteiligter'], iban: ['ibanzahlungsbeteiligter'],
        purpose: ['verwendungszweck'], amount: ['betrag'], text: ['buchungstext'] },
    },
    {
      id: 'dkb', name: 'DKB (Web-Portal ab 2023)',
      sig: ['buchungsdatum', 'zahlungspflichtiger', 'zahlungsempfaengerin'],
      map: { date: ['buchungsdatum'], name: ['zahlungspflichtiger'], iban: ['iban'],
        purpose: ['verwendungszweck'], amount: ['betrag', 'betrageur'], status: ['status'], text: ['umsatztyp'] },
    },
    {
      id: 'ing', name: 'ING (Umsatzanzeige)',
      sig: ['buchung', 'auftraggeberempfaenger', 'betrag'],
      map: { date: ['buchung'], name: ['auftraggeberempfaenger'], iban: [],
        purpose: ['verwendungszweck'], amount: ['betrag'], text: ['buchungstext'] },
    },
    {
      id: 'deutschebank', name: 'Deutsche Bank / Postbank (Format bitte prüfen)',
      sig: ['buchungstag', 'beguenstigterauftraggeber'],
      map: { date: ['buchungstag'], name: ['beguenstigterauftraggeber'], iban: ['iban', 'ibankontonummer'],
        purpose: ['verwendungszweck'], amount: ['betrag', 'betrageur'], credit: ['haben', 'habeneur'], debit: ['soll', 'solleur'] },
    },
    {
      id: 'comdirect', name: 'comdirect (Format bitte prüfen)',
      sig: ['buchungstag', 'vorgang', 'buchungstext', 'umsatzineur'],
      map: { date: ['buchungstag'], name: [], iban: [], purpose: ['buchungstext'], amount: ['umsatzineur'] },
      nameFromPurpose: true,
    },
    {
      id: 'commerzbank', name: 'Commerzbank (bitte Spaltenabgleich prüfen)',
      sig: ['buchungstag', 'umsatzart', 'buchungstext', 'betrag'],
      // Commerzbank liefert keinen separaten Namen – Name steckt im Buchungstext.
      map: { date: ['buchungstag'], name: [], iban: ['ibanauftraggeberkonto', 'auftraggeberkonto'],
        purpose: ['buchungstext'], amount: ['betrag'], text: ['umsatzart'] },
      nameFromPurpose: true,
    },
  ];

  // Synonyme für die generische Erkennung / den manuellen Abgleich
  const GENERIC = {
    date: ['buchungstag', 'buchungsdatum', 'buchung', 'datum', 'valutadatum', 'wertstellung'],
    name: ['beguenstigterzahlungspflichtiger', 'namezahlungsbeteiligter', 'zahlungspflichtiger', 'auftraggeberempfaenger',
      'auftraggeber', 'name', 'empfaenger', 'gegenkonto'],
    iban: ['kontonummeriban', 'ibanzahlungsbeteiligter', 'iban', 'ibanauftraggeberkonto', 'kontonummer'],
    purpose: ['verwendungszweck', 'buchungstext', 'zweck', 'beschreibung'],
    amount: ['betrag', 'betrageur', 'umsatz', 'umsatzineur', 'amount'],
    credit: ['haben', 'habeneur', 'eingang', 'gutschrift'],
    debit: ['soll', 'solleur', 'ausgang', 'belastung'],
  };
  const FIELDS = ['date', 'name', 'iban', 'purpose', 'amount', 'credit', 'debit'];
  const FIELD_LABELS = { date: 'Buchungsdatum', name: 'Name Spender/Auftraggeber', iban: 'IBAN Spender',
    purpose: 'Verwendungszweck', amount: 'Betrag (+/-)', credit: 'oder: Haben/Eingang', debit: 'und: Soll/Ausgang' };

  function findHeaderRow(rows) {
    const known = new Set([].concat(...Object.values(GENERIC), ...BANK_PROFILES.map((p) => p.sig)));
    for (let i = 0; i < Math.min(rows.length, 40); i++) {
      const hits = rows[i].map(normalizeHeader).filter((h) => known.has(h)).length;
      if (hits >= 3) return i;
    }
    return 0;
  }

  function idxOf(normHeaders, names) {
    for (const n of names || []) {
      const i = normHeaders.indexOf(n);
      if (i >= 0) return i;
    }
    return -1;
  }

  /** Liefert {bank, mapping:{date:i,...}, headerIndex}. bank=null => generisch geraten. */
  function detectBank(rows) {
    const headerIndex = findHeaderRow(rows);
    const headers = (rows[headerIndex] || []).map(normalizeHeader);
    for (const p of BANK_PROFILES) {
      if (p.sig.every((s) => headers.includes(s))) {
        const mapping = {};
        for (const f of FIELDS) mapping[f] = idxOf(headers, p.map[f]);
        mapping.status = idxOf(headers, p.map.status);
        return { bank: p, mapping, headerIndex, nameFromPurpose: !!p.nameFromPurpose };
      }
    }
    const mapping = {};
    for (const f of FIELDS) mapping[f] = idxOf(headers, GENERIC[f]);
    mapping.status = -1;
    return { bank: null, mapping, headerIndex, nameFromPurpose: false };
  }

  function mappingComplete(m) { return m.date >= 0 && (m.amount >= 0 || m.credit >= 0) && (m.name >= 0 || m.iban >= 0 || m.purpose >= 0); }

  // ---------------------------------------------------------------- Werte
  function parseAmount(s) {
    if (typeof s === 'number') return s;
    let t = String(s || '').replace(/\s|\u00a0|€|EUR|"/gi, '').trim();
    if (!t) return NaN;
    let neg = false;
    if (t.endsWith('-')) { neg = true; t = t.slice(0, -1); }
    if (t.startsWith('+')) t = t.slice(1);
    if (t.startsWith('-')) { neg = !neg; t = t.slice(1); }
    if (t.includes(',')) t = t.replace(/\./g, '').replace(',', '.');
    else if (/^\d{1,3}(\.\d{3})+$/.test(t)) t = t.replace(/\./g, '');
    const v = Number(t);
    if (!isFinite(v)) return NaN;
    return Math.round((neg ? -v : v) * 100) / 100;
  }

  function parseDate(s) {
    const t = String(s || '').trim();
    let m = t.match(/^(\d{1,2})\.(\d{1,2})\.(\d{2,4})$/);
    if (m) {
      let y = Number(m[3]);
      if (y < 100) y += 2000;
      return iso(y, Number(m[2]), Number(m[1]));
    }
    m = t.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (m) return iso(Number(m[1]), Number(m[2]), Number(m[3]));
    return null;
  }
  function iso(y, mo, d) {
    if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
    return `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  }
  function formatDateDE(isoDate) {
    if (!isoDate) return '';
    const [y, m, d] = isoDate.split('-');
    return `${d}.${m}.${y}`;
  }
  function formatEuro(v) {
    const neg = v < 0; v = Math.abs(v);
    const [int, dec] = v.toFixed(2).split('.');
    return (neg ? '-' : '') + int.replace(/\B(?=(\d{3})+(?!\d))/g, '.') + ',' + dec + ' €';
  }
  function normIban(s) { return String(s || '').replace(/\s/g, '').toUpperCase(); }
  function cleanName(s) { return String(s || '').replace(/\s+/g, ' ').trim(); }

  /** Commerzbank: Name grob aus dem Buchungstext raten (erste Wörter vor typischen Schlüsselwörtern). */
  function guessNameFromText(t) {
    const s = cleanName(t);
    const ag = s.match(/Auftraggeber:\s*(.+?)\s+(?:Buchungstext|Empf[aä]nger|Ref\.|$)/i);   // comdirect
    if (ag) return ag[1].trim();
    const cut = s.split(/\s(?:Spende|Mitgliedsbeitrag|Beitrag|End-to-End|SVWZ|Verwendungszweck|IBAN|BIC|Ref\.?|Kd\.?)/i)[0];
    return cut.split(' ').slice(0, 4).join(' ');
  }

  // ---------------------------------------------------------------- Transaktionen
  function extractTransactions(rows, det) {
    const m = det.mapping;
    const out = [];
    for (let i = det.headerIndex + 1; i < rows.length; i++) {
      const r = rows[i];
      const get = (k) => (m[k] >= 0 ? (r[m[k]] || '').trim() : '');
      const date = parseDate(get('date'));
      let amount = parseAmount(get('amount'));
      if ((m.amount < 0 || isNaN(amount)) && m.credit >= 0) {
        // Getrennte Soll-/Haben-Spalten (z. B. Deutsche Bank): Eingang positiv, Ausgang negativ
        const cr = parseAmount(get('credit')), db = m.debit >= 0 ? parseAmount(get('debit')) : NaN;
        amount = !isNaN(cr) && cr !== 0 ? Math.abs(cr) : (!isNaN(db) ? -Math.abs(db) : NaN);
      }
      if (!date || isNaN(amount)) continue;
      if (m.status >= 0 && /vorgemerkt/i.test(get('status'))) continue;
      const purpose = cleanName(get('purpose'));
      let name = cleanName(get('name'));
      if (!name && det.nameFromPurpose) name = guessNameFromText(purpose);
      out.push({ id: 't' + i, row: i, date, amount, name, iban: normIban(get('iban')), purpose });
    }
    return out;
  }

  const DEFAULT_EXCLUDE = ['Zinsen', 'Erstattung', 'Rückerstattung', 'Zuschuss', 'Storno', 'Rücklastschrift', 'Umbuchung'];

  function filterTransactions(txs, opts) {
    const o = Object.assign({ from: null, to: null, onlyIncoming: true, exclude: DEFAULT_EXCLUDE }, opts || {});
    const ex = (o.exclude || []).map((w) => w.trim().toLowerCase()).filter(Boolean);
    return txs.filter((t) => {
      if (o.onlyIncoming && !(t.amount > 0)) return false;
      if (o.from && t.date < o.from) return false;
      if (o.to && t.date > o.to) return false;
      const hay = (t.name + ' ' + t.purpose).toLowerCase();
      if (ex.some((w) => hay.includes(w))) return false;
      return true;
    });
  }

  function suggestArt(purpose) {
    return /mitglied|beitrag/i.test(purpose || '') ? 'Mitgliedsbeitrag' : 'Geldzuwendung';
  }

  function nameKey(n) {
    // "MUSTERMANN, MAX" und "Max Mustermann" -> gleicher Schlüssel
    return normalizeHeader(n).length < 3 ? '' :
      'n:' + String(n).toLowerCase().replace(/[^a-z0-9äöüß ]/g, ' ').split(/\s+/).filter(Boolean)
        .map(normalizeHeader).sort().join('_');
  }

  /** Gruppiert nach Spender: Union über IBAN und Namen. */
  function groupByDonor(txs) {
    const parent = {};
    const find = (x) => { while (parent[x] !== x) { parent[x] = parent[parent[x]]; x = parent[x]; } return x; };
    const union = (a, b) => { parent[find(a)] = find(b); };
    const keysOf = (t) => [t.iban.length >= 15 ? 'i:' + t.iban : '', nameKey(t.name)].filter(Boolean);
    for (const t of txs) {
      const ks = keysOf(t);
      if (!ks.length) ks.push('x:' + t.id);
      t._keys = ks;
      ks.forEach((k) => { if (!(k in parent)) parent[k] = k; });
      for (let j = 1; j < ks.length; j++) union(ks[0], ks[j]);
    }
    const groups = new Map();
    for (const t of txs) {
      const root = find(t._keys[0]);
      if (!groups.has(root)) groups.set(root, []);
      groups.get(root).push(t);
      delete t._keys;
    }
    const result = [];
    for (const [, list] of groups) {
      list.sort((a, b) => a.date.localeCompare(b.date));
      const counts = {};
      list.forEach((t) => { if (t.name) counts[t.name] = (counts[t.name] || 0) + 1; });
      const name = Object.keys(counts).sort((a, b) => counts[b] - counts[a])[0] || '(unbekannt)';
      const iban = (list.find((t) => t.iban) || {}).iban || '';
      // stabiler Schlüssel für gespeicherte Adressen
      const key = iban ? 'i:' + iban : nameKey(name) || 'x:' + list[0].id;
      result.push({ key, name, iban, txs: list, total: round2(list.reduce((s, t) => s + t.amount, 0)) });
    }
    return result.sort((a, b) => a.name.localeCompare(b.name, 'de'));
  }
  function round2(v) { return Math.round(v * 100) / 100; }

  // ---------------------------------------------------------------- Betrag in Worten
  const ONES = ['null', 'eins', 'zwei', 'drei', 'vier', 'fünf', 'sechs', 'sieben', 'acht', 'neun', 'zehn',
    'elf', 'zwölf', 'dreizehn', 'vierzehn', 'fünfzehn', 'sechzehn', 'siebzehn', 'achtzehn', 'neunzehn'];
  const TENS = ['', '', 'zwanzig', 'dreißig', 'vierzig', 'fünfzig', 'sechzig', 'siebzig', 'achtzig', 'neunzig'];

  function under100(n) {
    if (n < 20) return ONES[n];
    const t = Math.floor(n / 10), o = n % 10;
    return o ? (o === 1 ? 'ein' : ONES[o]) + 'und' + TENS[t] : TENS[t];
  }
  function under1000(n) {
    const h = Math.floor(n / 100), r = n % 100;
    let s = '';
    if (h) s += (h === 1 ? 'ein' : ONES[h]) + 'hundert';
    if (r) s += under100(r);
    return s;
  }
  function intToWords(n) {
    if (n === 0) return 'null';
    let s = '';
    const mio = Math.floor(n / 1e6), tsd = Math.floor((n % 1e6) / 1000), rest = n % 1000;
    if (mio) s += (mio === 1 ? 'eine Million ' : under1000(mio) + ' Millionen ');
    if (tsd) s += (tsd === 1 ? 'ein' : under1000(tsd)) + 'tausend';
    if (rest) s += under1000(rest);
    return s.trim();
  }
  /** 1234.56 -> "eintausendzweihundertvierunddreißig Euro und sechsundfünfzig Cent" */
  function betragInWorten(v) {
    const cents = Math.round(Math.abs(v) * 100);
    const euro = Math.floor(cents / 100), ct = cents % 100;
    let e = intToWords(euro);
    if (euro === 1) e = 'ein';
    let s = e + ' Euro';
    if (ct) s += ' und ' + (ct === 1 ? 'ein' : intToWords(ct)) + ' Cent';
    return s;
  }

  // ---------------------------------------------------------------- Prüfungen
  function addYears(isoDate, n) { const [y, m, d] = isoDate.split('-'); return `${Number(y) + n}-${m}-${d}`; }

  /** Warnungen zu Vereinsdaten (5-/3-Jahres-Frist nach § 63 Abs. 5 AO, Pflichtfelder). */
  function vereinWarnings(v, todayIso) {
    const w = [];
    const req = { name: 'Name des Vereins', anschrift: 'Anschrift', zwecke: 'Begünstigte Zwecke',
      finanzamt: 'Finanzamt', steuernummer: 'Steuernummer', bescheidDatum: 'Datum des Bescheids', ort: 'Ort der Ausstellung' };
    for (const k in req) if (!String(v[k] || '').trim()) w.push(`Pflichtfeld fehlt: ${req[k]}`);
    if (v.bescheidArt === 'freistellung' && !String(v.veranlagungszeitraum || '').trim())
      w.push('Pflichtfeld fehlt: letzter Veranlagungszeitraum laut Freistellungsbescheid');
    if (v.bescheidDatum && todayIso) {
      const years = v.bescheidArt === 'feststellung60a' ? 3 : 5;
      if (addYears(v.bescheidDatum, years) < todayIso)
        w.push(`Der Bescheid ist älter als ${years} Jahre – Bestätigungen werden vom Finanzamt nicht anerkannt (§ 63 Abs. 5 AO). Bitte aktuellen Bescheid eintragen.`);
    }
    return w;
  }

  /** Lizenzschlüssel-Format: KWK-XXXX-XXXX-XXXX-XXXX (Crockford-Base32 ohne I,L,O,U) */
  function licenseFormatValid(k) { return /^KWK-[0-9A-HJKMNP-TV-Z]{4}(-[0-9A-HJKMNP-TV-Z]{4}){3}$/.test(String(k || '').trim().toUpperCase()); }

  function safeFileName(s) {
    return String(s || 'Spender').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ß/g, 'ss')
      .replace(/[^A-Za-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 60) || 'Spender';
  }

  return {
    decodeBytes, parseCSV, detectDelimiter, normalizeHeader, BANK_PROFILES, FIELDS, FIELD_LABELS, GENERIC,
    findHeaderRow, detectBank, mappingComplete, parseAmount, parseDate, formatDateDE, formatEuro,
    extractTransactions, filterTransactions, DEFAULT_EXCLUDE, suggestArt, groupByDonor, betragInWorten,
    intToWords, vereinWarnings, nameKey, licenseFormatValid, safeFileName, round2,
  };
});
