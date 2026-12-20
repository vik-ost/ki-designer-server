/*
 * Kassenwart-Kit – SEPA-Lastschrift-Datei (pain.008.001.08, SEPA Core) für Mitgliedsbeiträge.
 * Format nach ISO 20022 / DK-Anlage 3; seit November 2025/2026 ist pain.008.001.08 das von deutschen Banken erwartete Format
 * (pain.008.001.02 wird abgeschaltet). Adressen: für Inlandslastschriften optional; falls angegeben, als Hybridadresse
 * (TwnNm + Ctry + optional AdrLine).
 * Läuft im Browser (window.KKSepa) und in Node.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./core.js'));
  else root.KKSepa = factory(root.KK);
})(typeof self !== 'undefined' ? self : this, function (KK) {
  'use strict';

  // ---------------------------------------------------------------- Prüfziffern
  function mod97(numStr) {
    let r = 0;
    for (let i = 0; i < numStr.length; i += 7) r = Number(String(r) + numStr.slice(i, i + 7)) % 97;
    return r;
  }
  const lettersToDigits = (s) => s.replace(/[A-Z]/g, (c) => String(c.charCodeAt(0) - 55));
  const IBAN_LEN = { DE: 22, AT: 20, CH: 21, LI: 21, LU: 20, NL: 18, BE: 16, FR: 27, IT: 27, ES: 24, PL: 28, DK: 18, CZ: 24 };

  function normIban(s) { return String(s || '').replace(/\s/g, '').toUpperCase(); }
  function ibanValid(s) {
    const iban = normIban(s);
    if (!/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(iban)) return false;
    const len = IBAN_LEN[iban.slice(0, 2)];
    if (len && iban.length !== len) return false;
    return mod97(lettersToDigits(iban.slice(4) + iban.slice(0, 4))) === 1;
  }
  /** Gläubiger-Identifikationsnummer, z. B. DE98ZZZ09999999999 (Geschäftsbereichskennung zählt nicht zur Prüfziffer). */
  function creditorIdValid(s) {
    const ci = normIban(s);
    if (!/^[A-Z]{2}\d{2}[A-Z0-9]{3}[A-Z0-9]{1,28}$/.test(ci)) return false;
    if (ci.startsWith('DE') && ci.length !== 18) return false;
    return mod97(lettersToDigits(ci.slice(7) + ci.slice(0, 4))) === 1;
  }
  function bicValid(s) { return /^[A-Z]{6}[A-Z2-9][A-NP-Z0-9]([A-Z0-9]{3})?$/.test(String(s || '').trim().toUpperCase()); }

  // ---------------------------------------------------------------- Zeichensatz (SEPA-Basiszeichensatz)
  function sepaText(s, max) {
    const t = String(s == null ? '' : s)
      .replace(/Ä/g, 'Ae').replace(/Ö/g, 'Oe').replace(/Ü/g, 'Ue').replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss')
      .replace(/&/g, '+').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .replace(/[^A-Za-z0-9/\-?:().,'+ ]/g, ' ').replace(/\s+/g, ' ').trim();
    return max ? t.slice(0, max).trim() : t;
  }
  const xmlEsc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/'/g, '&apos;').replace(/"/g, '&quot;');
  const idText = (s, max) => sepaText(s, max).replace(/ /g, '');   // Referenzen ohne Leerzeichen

  // ---------------------------------------------------------------- Mitgliederliste (CSV)
  const MEMBER_FIELDS = {
    name: ['name', 'kontoinhaber', 'mitglied', 'zahlungspflichtiger', 'nameMitglied'.toLowerCase()],
    iban: ['iban'],
    bic: ['bic'],
    mandateId: ['mandatsreferenz', 'mandatsref', 'mandat', 'mandatsnummer', 'mitgliedsnummer'],
    mandateDate: ['mandatsdatum', 'datummandat', 'unterschriftsdatum', 'mandatvom', 'datumdesmandats'],
    amount: ['betrag', 'beitrag', 'jahresbeitrag'],
    purpose: ['verwendungszweck', 'zweck'],
    town: ['ort', 'wohnort'],
    seqType: ['sequenz', 'sequenztyp', 'seqtp', 'lastschriftart'],
  };
  function parseMembers(text) {
    const rows = KK.parseCSV(text);
    if (!rows.length) return { members: [], errors: ['Datei ist leer.'] };
    const head = rows[0].map(KK.normalizeHeader);
    const idx = {};
    for (const f in MEMBER_FIELDS) idx[f] = head.findIndex((h) => MEMBER_FIELDS[f].includes(h));
    const missing = ['name', 'iban', 'mandateId', 'mandateDate', 'amount'].filter((f) => idx[f] < 0);
    if (missing.length) return { members: [], errors: ['Spalte(n) fehlen: ' + missing.join(', ') + ' (siehe Vorlage mitglieder-vorlage.csv)'] };
    const members = rows.slice(1).map((r, i) => {
      const g = (f) => (idx[f] >= 0 ? String(r[idx[f]] || '').trim() : '');
      return { id: 'm' + i, name: g('name'), iban: normIban(g('iban')), bic: g('bic').toUpperCase(), mandateId: g('mandateId'),
        mandateDate: KK.parseDate(g('mandateDate')), amount: KK.parseAmount(g('amount')), purpose: g('purpose'), town: g('town'),
        seqType: (g('seqType') || 'RCUR').toUpperCase() };
    }).filter((m) => m.name || m.iban);
    return { members, errors: [] };
  }

  /** Prüft eine Lastschrift-Position. Gibt Fehlertexte zurück (leer = ok). */
  function checkMember(m, todayIso) {
    const e = [];
    if (!sepaText(m.name)) e.push('Name fehlt');
    if (!ibanValid(m.iban)) e.push('IBAN ungültig');
    if (m.bic && !bicValid(m.bic)) e.push('BIC ungültig');
    if (!idText(m.mandateId)) e.push('Mandatsreferenz fehlt');
    else if (idText(m.mandateId).length > 35) e.push('Mandatsreferenz länger als 35 Zeichen');
    if (!m.mandateDate) e.push('Mandatsdatum fehlt/ungültig');
    else if (todayIso && m.mandateDate > todayIso) e.push('Mandatsdatum liegt in der Zukunft');
    if (!(m.amount > 0) || m.amount > 999999999.99) e.push('Betrag ungültig');
    if (!['FRST', 'RCUR', 'OOFF', 'FNAL'].includes(m.seqType)) e.push('Sequenztyp muss RCUR, FRST, OOFF oder FNAL sein');
    return e;
  }

  // ---------------------------------------------------------------- XML
  function amt(v) { return v.toFixed(2); }
  function agent(bic) {
    return bic && bicValid(bic) ? `<FinInstnId><BICFI>${xmlEsc(bic.toUpperCase())}</BICFI></FinInstnId>`
      : '<FinInstnId><Othr><Id>NOTPROVIDED</Id></Othr></FinInstnId>';
  }

  /**
   * opts: { creditor:{name, iban, bic, ci}, collectionDate:'YYYY-MM-DD', msgId?, now?:Date, members:[...] }
   * Rückgabe: { xml, count, sum, errors:[{name, errors}] } – bei Fehlern kein xml.
   */
  function buildPain008(opts) {
    const now = opts.now || new Date();
    const todayIso = now.toISOString().slice(0, 10);
    const c = opts.creditor || {};
    const globalErr = [];
    if (!sepaText(c.name)) globalErr.push('Name des Vereins fehlt');
    if (!ibanValid(c.iban)) globalErr.push('IBAN des Vereinskontos ungültig');
    if (c.bic && !bicValid(c.bic)) globalErr.push('BIC des Vereinskontos ungültig');
    if (!creditorIdValid(c.ci)) globalErr.push('Gläubiger-Identifikationsnummer ungültig');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(opts.collectionDate || '')) globalErr.push('Fälligkeitsdatum fehlt');
    else if (opts.collectionDate <= todayIso) globalErr.push('Fälligkeitsdatum muss in der Zukunft liegen (SEPA Core: mind. 1 Bankarbeitstag Vorlauf)');
    const errors = [];
    const members = (opts.members || []);
    for (const m of members) { const e = checkMember(m, todayIso); if (e.length) errors.push({ name: m.name || m.iban || '?', errors: e }); }
    if (!members.length) globalErr.push('Keine Lastschriften ausgewählt');
    if (globalErr.length || errors.length) return { xml: null, count: 0, sum: 0, errors: globalErr.map((x) => ({ name: 'Verein', errors: [x] })).concat(errors) };

    const stamp = now.toISOString().replace(/[-:TZ.]/g, '').slice(0, 14);
    const msgId = idText(opts.msgId || 'KWK-' + stamp, 35);
    const sum = KK.round2(members.reduce((s, m) => s + m.amount, 0));
    const groups = {};
    members.forEach((m) => { (groups[m.seqType] = groups[m.seqType] || []).push(m); });
    const ciNorm = normIban(c.ci), ibanC = normIban(c.iban);

    const pmtInfs = Object.keys(groups).sort().map((seq, gi) => {
      const list = groups[seq];
      const gsum = KK.round2(list.reduce((s, m) => s + m.amount, 0));
      const txs = list.map((m, i) => {
        const e2e = idText(`${msgId.slice(-20)}-${gi + 1}-${i + 1}`, 35);
        const adr = m.town ? `<PstlAdr><TwnNm>${xmlEsc(sepaText(m.town, 35))}</TwnNm><Ctry>${normIban(m.iban).slice(0, 2)}</Ctry></PstlAdr>` : '';
        return `
      <DrctDbtTxInf>
        <PmtId><EndToEndId>${xmlEsc(e2e)}</EndToEndId></PmtId>
        <InstdAmt Ccy="EUR">${amt(m.amount)}</InstdAmt>
        <DrctDbtTx><MndtRltdInf><MndtId>${xmlEsc(idText(m.mandateId, 35))}</MndtId><DtOfSgntr>${m.mandateDate}</DtOfSgntr></MndtRltdInf></DrctDbtTx>
        <DbtrAgt>${agent(m.bic)}</DbtrAgt>
        <Dbtr><Nm>${xmlEsc(sepaText(m.name, 70))}</Nm>${adr}</Dbtr>
        <DbtrAcct><Id><IBAN>${normIban(m.iban)}</IBAN></Id></DbtrAcct>
        <RmtInf><Ustrd>${xmlEsc(sepaText(m.purpose || opts.defaultPurpose || 'Mitgliedsbeitrag', 140))}</Ustrd></RmtInf>
      </DrctDbtTxInf>`;
      }).join('');
      return `
    <PmtInf>
      <PmtInfId>${xmlEsc(idText(msgId.slice(0, 30) + '-' + seq, 35))}</PmtInfId>
      <PmtMtd>DD</PmtMtd>
      <BtchBookg>true</BtchBookg>
      <NbOfTxs>${list.length}</NbOfTxs>
      <CtrlSum>${amt(gsum)}</CtrlSum>
      <PmtTpInf><SvcLvl><Cd>SEPA</Cd></SvcLvl><LclInstrm><Cd>CORE</Cd></LclInstrm><SeqTp>${seq}</SeqTp></PmtTpInf>
      <ReqdColltnDt>${opts.collectionDate}</ReqdColltnDt>
      <Cdtr><Nm>${xmlEsc(sepaText(c.name, 70))}</Nm></Cdtr>
      <CdtrAcct><Id><IBAN>${ibanC}</IBAN></Id></CdtrAcct>
      <CdtrAgt>${agent(c.bic)}</CdtrAgt>
      <ChrgBr>SLEV</ChrgBr>
      <CdtrSchmeId><Id><PrvtId><Othr><Id>${ciNorm}</Id><SchmeNm><Prtry>SEPA</Prtry></SchmeNm></Othr></PrvtId></Id></CdtrSchmeId>${txs}
    </PmtInf>`;
    }).join('');

    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<Document xmlns="urn:iso:std:iso:20022:tech:xsd:pain.008.001.08" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">
  <CstmrDrctDbtInitn>
    <GrpHdr>
      <MsgId>${xmlEsc(msgId)}</MsgId>
      <CreDtTm>${now.toISOString().slice(0, 19)}</CreDtTm>
      <NbOfTxs>${members.length}</NbOfTxs>
      <CtrlSum>${amt(sum)}</CtrlSum>
      <InitgPty><Nm>${xmlEsc(sepaText(c.name, 70))}</Nm></InitgPty>
    </GrpHdr>${pmtInfs}
  </CstmrDrctDbtInitn>
</Document>
`;
    return { xml, count: members.length, sum, errors: [] };
  }

  return { ibanValid, creditorIdValid, bicValid, sepaText, parseMembers, checkMember, buildPain008 };
});
