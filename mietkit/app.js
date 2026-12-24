/* MietKit – läuft komplett im Browser. Keine Netzwerkaufrufe, keine Cookies. */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var euro = function (n) { return (Math.round(n * 100) / 100).toFixed(2).replace('.', ','); };
  var store = {
    get: function (k) { try { return window.localStorage.getItem(k); } catch (e) { return null; } },
    set: function (k, v) { try { window.localStorage.setItem(k, v); } catch (e) { /* Sandbox ohne Speicher */ } }
  };

  // ---------- Kostenloser Preisrechner ----------
  function calc() {
    var kauf = +$('r_kauf').value || 0, jahre = Math.max(1, +$('r_jahre').value || 1), tage = Math.max(1, +$('r_tage').value || 1),
      lauf = +$('r_lauf').value || 0, auf = +$('r_auf').value || 0;
    var kostenTag = (kauf / jahre + lauf) / tage;
    var preis = kostenTag * (1 + auf / 100);
    var amort = preis > 0 ? kauf / Math.max(0.01, (preis * tage - lauf)) : Infinity;
    $('r_out').innerHTML = 'Kosten pro Miettag: <b>' + euro(kostenTag) + ' €</b> · empfohlener Mindestpreis pro Tag: <b>' + euro(preis) + ' €</b><br>' +
      '<span class="small">Bei ' + tage + ' Miettagen/Jahr hast du die Anschaffung nach ca. ' + (isFinite(amort) && amort > 0 ? amort.toFixed(1).replace('.', ',') + ' Jahren' : '– (laufende Kosten höher als Einnahmen)') +
      ' wieder drin. Orientierung für die Kaution: mindestens die Selbstbeteiligung, die du im Vertrag festlegst.</span>';
  }
  ['r_kauf', 'r_jahre', 'r_tage', 'r_lauf', 'r_auf'].forEach(function (id) { $(id).addEventListener('input', calc); });
  calc();


  // ---------- Kostenlose Übergabe-Checkliste ----------
  var FREE_CHECK = {"anhaenger": ["Kennzeichen und Fahrzeugschein (Zulassungsbescheinigung Teil I) vorhanden", "HU-Plakette gültig bis: ____", "Beleuchtung links/rechts, Blinker, Bremslicht, Rückstrahler", "Reifen: Profil und Luftdruck, keine Risse", "Kupplung und Abreißseil/Sicherungsseil", "Stützrad / Abstellstützen", "Plane und Spriegel ohne Risse", "Bordwände, Verschlüsse, Boden", "Zubehör: Spanngurte (Anzahl ___), Adapter 13/7-polig, Schloss"], "werkzeug": ["Gerät startet / funktioniert (Probelauf)", "Kabel und Stecker ohne Beschädigung (bzw. Akku geladen: ___ %)", "Gehäuse, Griffe, Schutzhauben", "Betriebsstunden-/Zählerstand: ____", "Zubehör vollständig: ____", "Bedienungsanleitung übergeben", "Sauberkeit"], "party": ["Hülle ohne Risse / Nähte intakt", "Gebläse läuft, Kabel und Stecker in Ordnung", "Erdnägel / Spanngurte (Anzahl ___)", "Bodenplane", "Sauberkeit innen/außen", "Zubehör: ____", "Aufbauanleitung übergeben"], "rad": ["Bremsen vorne/hinten", "Licht vorne/hinten", "Reifen und Luftdruck", "Kette/Schaltung", "Akku-Ladestand: ___ %, Ladegerät", "Schloss und Schlüssel (Anzahl ___)", "Kindersitz / Gurte / Regenverdeck", "Rahmen, Lack, Kratzer"], "allgemein": ["Funktion geprüft", "Äußerer Zustand / Kratzer / Dellen", "Zubehör vollständig: ____", "Sauberkeit", "Anleitung übergeben"]};
  function renderFree() {
    var list = FREE_CHECK[$('g_typ').value] || [];
    $('g_list').innerHTML = list.map(function (c, i) { return '<li><label><input type="checkbox" data-g="' + i + '"> ' + esc(c) + '</label></li>'; }).join('');
    countFree();
  }
  function countFree() {
    var boxes = $('g_list').querySelectorAll('input'), n = 0;
    Array.prototype.forEach.call(boxes, function (b) { if (b.checked) n++; b.closest('li').classList.toggle('done', b.checked); });
    $('g_count').textContent = n + ' von ' + boxes.length + ' Punkten geprüft' + (n === boxes.length && n ? ' – fertig! Im MietKit landet das mit Unterschriften im Protokoll.' : '');
  }
  $('g_typ').addEventListener('change', renderFree); $('g_list').addEventListener('change', countFree);
  document.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('a[data-typ]'); if (!a) return;
    $('g_typ').value = a.getAttribute('data-typ'); renderFree();
  });
  $('g_copy').addEventListener('click', function () {
    var sel = $('g_typ'), boxes = $('g_list').querySelectorAll('input');
    var text = 'Übergabe-Checkliste: ' + sel.options[sel.selectedIndex].text + '\n' + Array.prototype.map.call(boxes, function (b, i) {
      return (b.checked ? '[x] ' : '[ ] ') + FREE_CHECK[sel.value][i]; }).join('\n') + '\n\nDatum: ________  Fotos gemacht: [ ]';
    var box = $('g_box'); box.value = text; box.hidden = false; box.select();
    var ok = function () { $('g_msg').textContent = '✓ Kopiert – jetzt z. B. in WhatsApp einfügen.'; };
    var manual = function () { $('g_msg').textContent = 'Text ist markiert – über „Kopieren“ im Menü übernehmen.'; };
    try { if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(ok, manual); else manual(); } catch (x) { manual(); }
  });
  // Kauf-Leiste unten einblenden, sobald der Kopfbereich verlassen ist und der Kaufbereich nicht sichtbar ist
  (function () {
    var bar = $('stickybuy'), hero = document.querySelector('.hero'), buyBox = $('kaufen');
    function upd() {
      var r = buyBox.getBoundingClientRect(), h = hero.getBoundingClientRect();
      var unlocked = !$('app').hidden;
      bar.hidden = unlocked || h.bottom > 0 || (r.top < window.innerHeight && r.bottom > 0);
    }
    window.addEventListener('scroll', upd, { passive: true }); window.addEventListener('resize', upd); upd();
  })();
  renderFree();


  // ---------- Gratis-Kurzvertrag ----------
  function kDate(v) {
    if (!v) return '____________';
    var d = new Date(v); if (isNaN(d)) return v;
    var p = function (n) { return ('0' + n).slice(-2); };
    return p(d.getDate()) + '.' + p(d.getMonth() + 1) + '.' + d.getFullYear() + ', ' + p(d.getHours()) + ':' + p(d.getMinutes()) + ' Uhr';
  }
  var kUrl = null, kText = '';
  function renderKurz() {
    var g = function (id, def) { var v = $(id).value.trim(); return v || def; };
    var B = '____________';
    var paras = [
      ['1. Parteien', 'Vermieter: ' + g('k_v', B) + '\nMieter: ' + g('k_m', B)],
      ['2. Mietgegenstand', g('k_g', B) + '\nDer Gegenstand wird in ordnungsgemäßem Zustand übergeben, soweit nachfolgend nichts anderes vermerkt ist: ____________'],
      ['3. Mietzeit', 'Von ' + kDate($('k_b').value) + ' bis ' + kDate($('k_e').value) + '. Der Mieter gibt den Gegenstand pünktlich, vollständig und gereinigt zurück.'],
      ['4. Mietpreis und Kaution', 'Mietpreis: ' + euro(+$('k_p').value || 0) + ' €. Kaution: ' + euro(+$('k_k').value || 0) + ' €, zahlbar bei Übergabe. Die Kaution wird nach ordnungsgemäßer Rückgabe zurückgezahlt; der Vermieter darf sie mit Forderungen aus diesem Vertrag verrechnen.'],
      ['5. Sorgfalt und Haftung', 'Der Mieter behandelt den Gegenstand sorgfältig, überlässt ihn nicht Dritten und haftet für Schäden und Verlust während der Mietzeit, soweit er sie zu vertreten hat. Normale Abnutzung hat er nicht zu vertreten.']
    ];
    var h = '<h3>Kurz-Mietvertrag</h3>', t = 'KURZ-MIETVERTRAG\n';
    paras.forEach(function (x) { h += '<h4>' + esc(x[0]) + '</h4><p>' + esc(x[1]) + '</p>'; t += '\n' + x[0] + '\n' + x[1] + '\n'; });
    h += '<p>Ort, Datum: ____________</p><p>Unterschrift Vermieter: ____________ &nbsp; Unterschrift Mieter: ____________</p>';
    t += '\nOrt, Datum: ____________\n\nUnterschrift Vermieter: ____________   Unterschrift Mieter: ____________\n\nErstellt mit MietKit (Gratis-Kurzvertrag). Allgemeines Muster, keine Rechtsberatung.';
    $('k_doc').innerHTML = h; kText = t;
    try {
      if (kUrl) URL.revokeObjectURL(kUrl);
      kUrl = URL.createObjectURL(new Blob(['<!doctype html><html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Kurz-Mietvertrag</title><style>body{font-family:Georgia,serif;max-width:760px;margin:24px auto;padding:0 16px;line-height:1.45}h3{text-align:center;font-family:sans-serif}h4{font-family:sans-serif;margin:14px 0 4px}p{white-space:pre-wrap;margin:0 0 8px}</style></head><body>' + h + '<p style="font-size:11px;color:#666;margin-top:30px">Erstellt mit MietKit (Gratis-Kurzvertrag) – allgemeines Muster, keine Rechtsberatung im Einzelfall.</p></body></html>'], { type: 'text/html' }));
      $('k_tab').href = kUrl;
    } catch (e) { $('k_tab').hidden = true; }
  }
  ['k_v', 'k_m', 'k_g', 'k_b', 'k_e', 'k_p', 'k_k'].forEach(function (id) { $(id).addEventListener('input', renderKurz); $(id).addEventListener('change', renderKurz); });
  $('k_copy').addEventListener('click', function () {
    var box = $('k_box'); box.value = kText; box.hidden = false; box.select();
    var ok = function () { $('k_msg').textContent = '✓ Kopiert.'; };
    var manual = function () { $('k_msg').textContent = 'Text ist markiert – über „Kopieren“ im Menü übernehmen.'; };
    try { if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(kText).then(ok, manual); else manual(); } catch (x) { manual(); }
  });
  renderKurz();

  // ---------- Kauf-Button erst nach Widerrufs-Häkchen ----------
  var buy = $('buy'), consent = $('consent');
  function syncBuy() {
    buy.classList.toggle('disabled', !consent.checked);
    buy.setAttribute('aria-disabled', consent.checked ? 'false' : 'true');
    $('buyHint').textContent = consent.checked ? 'Du wirst zur sicheren Bezahlseite von Stripe weitergeleitet (neuer Tab).' : 'Bitte zuerst das Häkchen oben setzen.';
  }
  consent.addEventListener('change', syncBuy);
  buy.addEventListener('click', function (e) { if (!consent.checked) { e.preventDefault(); $('buyHint').className = 'err small'; consent.focus(); } });
  syncBuy();

  // ---------- Freischaltung ----------
  var norm = function (s) { return String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, ''); };
  var b64d = function (s) { var b = atob(s), u = new Uint8Array(b.length); for (var i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; };
  var hex = function (buf) { return Array.prototype.map.call(new Uint8Array(buf), function (x) { return ('0' + x.toString(16)).slice(-2); }).join(''); };

  async function unlock(raw, silent) {
    var L = window.MIETKIT_LOCK, msg = $('unlockMsg');
    if (!L) { msg.className = 'err small'; msg.textContent = 'Inhalt nicht geladen – bitte Seite neu laden.'; return false; }
    if (!window.crypto || !crypto.subtle) { msg.className = 'err small'; msg.textContent = 'Dein Browser unterstützt die Entschlüsselung nicht. Bitte einen aktuellen Browser verwenden.'; return false; }
    var code = norm(raw); var enc = new TextEncoder();
    var h = hex(await crypto.subtle.digest('SHA-256', enc.encode('mietkit|' + code)));
    if (h !== L.hash) { if (!silent) { msg.className = 'err small'; msg.textContent = 'Dieser Code ist nicht gültig. Bitte genau so eingeben, wie er nach der Zahlung angezeigt wurde.'; } return false; }
    msg.className = 'small'; msg.textContent = 'Code korrekt – wird entschlüsselt …';
    try {
      var base = await crypto.subtle.importKey('raw', enc.encode(code), 'PBKDF2', false, ['deriveKey']);
      var key = await crypto.subtle.deriveKey({ name: 'PBKDF2', salt: b64d(L.salt), iterations: L.iter, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
      var plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b64d(L.iv) }, key, b64d(L.ct));
      var data = JSON.parse(new TextDecoder().decode(plain));
      store.set('mietkit_code', code);
      msg.className = 'ok small'; msg.textContent = '✓ Freigeschaltet – viel Erfolg beim Vermieten!';
      startApp(data);
      return true;
    } catch (e) { msg.className = 'err small'; msg.textContent = 'Entschlüsselung fehlgeschlagen. Bitte Seite neu laden und erneut versuchen.'; return false; }
  }
  $('unlockForm').addEventListener('submit', function (e) { e.preventDefault(); unlock($('code').value, false); });
  var saved = store.get('mietkit_code'); if (saved) unlock(saved, true);

  // ---------- Premium-App ----------
  var DATA, state = { tab: 'vertrag' };
  var FIELDS = [
    ['typ', 'Was vermietest du?', 'select'],
    ['vName', 'Vermieter: Name'], ['vAdr', 'Vermieter: Anschrift'], ['vTel', 'Vermieter: Telefon'],
    ['mName', 'Mieter: Name'], ['mAdr', 'Mieter: Anschrift'], ['mTel', 'Mieter: Telefon'],
    ['ausweis', 'Ausweis vorgelegt?', 'select', ['ja', 'nein']],
    ['gegenstand', 'Mietgegenstand'], ['zubehoer', 'Zubehör', '', 'z. B. 4 Spanngurte, Schloss'], ['vorschaeden', 'Bekannte Vorschäden', '', 'keine'],
    ['beginn', 'Beginn (Datum, Uhrzeit)', 'datetime-local'], ['ende', 'Ende (Datum, Uhrzeit)', 'datetime-local'], ['ort', 'Übergabeort', '', 'z. B. Mainz-Kastel, Musterstr. 1'],
    ['preis', 'Mietpreis gesamt (€)', 'number'], ['preisArt', 'Preis bezieht sich auf', '', 'z. B. 1 Tag / Wochenende'],
    ['zahlung', 'Zahlung', 'select', ['bei Übergabe in bar fällig', 'bei Übergabe per Überweisung/PayPal fällig', 'bereits vorab bezahlt']],
    ['kaution', 'Kaution (€)', 'number'], ['kautionArt', 'Kaution gezahlt', 'select', ['in bar', 'per Überweisung', 'per PayPal']],
    ['sb', 'Haftungsgrenze bei leichter Fahrlässigkeit (€)', 'number'], ['verspaetung', 'Verspätung je Std. (€)', 'number'],
    ['reinigung', 'Reinigungspauschale (€, Party)', 'number'], ['zgg', 'Zul. Gesamtgewicht (Anhänger)', '', '750 kg'], ['zuladung', 'Max. Zuladung (Rad)', '', 'z. B. 100 kg'],
    ['storno', 'Stornoregel', 'select', ['Eine Stornierung ist bis 24 Stunden vor Mietbeginn kostenfrei möglich; danach werden 50 % des Mietpreises fällig.', 'Eine Stornierung ist bis 48 Stunden vor Mietbeginn kostenfrei möglich; danach wird der volle Mietpreis fällig.', 'Eine Stornierung ist jederzeit kostenfrei möglich.']],
    ['wetterRegel', 'Regen-Regel (Party)', 'select', ['Sagt der Mieter wegen Unwetterwarnung bis 8 Uhr am Miettag ab, entstehen keine Kosten.', 'Wetterbedingte Absagen sind bis 24 Stunden vor Mietbeginn kostenfrei.', '']],
    ['sonstiges', 'Sonstige Vereinbarungen', '', 'optional']
  ];
  var DEF = { typ: 'anhaenger', ausweis: 'ja', vorschaeden: 'keine', preis: 35, kaution: 100, sb: 300, verspaetung: 10, reinigung: 30, zgg: '750 kg', zuladung: '100 kg', preisArt: '1 Tag' };

  function startApp(data) {
    if (DATA) return; DATA = data;
    $('app').hidden = false; $('ver').textContent = 'Version ' + data.version;
    var html = '';
    FIELDS.forEach(function (f) {
      var id = 'f_' + f[0], v = DEF[f[0]] != null ? DEF[f[0]] : '';
      if (f[2] === 'select') {
        var opts = f[0] === 'typ' ? Object.keys(data.types).map(function (k) { return [k, data.types[k].label]; }) : f[3].map(function (o) { return [o, o || '(keine)']; });
        if (DEF[f[0]] == null) v = opts[0][0];
        html += '<label>' + esc(f[1]) + '<select id="' + id + '">' + opts.map(function (o) { return '<option value="' + esc(o[0]) + '"' + (o[0] === v ? ' selected' : '') + '>' + esc(o[1].length > 60 ? o[1].slice(0, 57) + '…' : o[1]) + '</option>'; }).join('') + '</select></label>';
      } else {
        html += '<label>' + esc(f[1]) + '<input id="' + id + '" type="' + (f[2] || 'text') + '" value="' + esc(v) + '" placeholder="' + esc(f[3] || '') + '"' + (f[2] === 'number' ? ' min="0" inputmode="decimal"' : '') + '></label>';
      }
    });
    $('fields').innerHTML = html;
    $('fields').addEventListener('input', render); $('fields').addEventListener('change', function (e) { if (e.target.id === 'f_typ') hint(); render(); });
    var tabs = [['vertrag', 'Mietvertrag'], ['protokoll', 'Übergabeprotokoll'], ['quittung', 'Kautionsquittung'], ['abrechnung', 'Kautionsabrechnung'], ['inserat', 'Inseratstext'], ['pflichten', 'Pflichten-Check']];
    $('tabs').innerHTML = tabs.map(function (t) { return '<button type="button" role="tab" data-tab="' + t[0] + '" aria-selected="' + (t[0] === state.tab) + '">' + t[1] + '</button>'; }).join('');
    $('tabs').addEventListener('click', function (e) { var b = e.target.closest('button[data-tab]'); if (!b) return; state.tab = b.dataset.tab; Array.prototype.forEach.call($('tabs').children, function (x) { x.setAttribute('aria-selected', String(x === b)); }); render(); });
    initSig('sigV'); initSig('sigM'); hint(); render();
    $('app').scrollIntoView({ behavior: 'smooth' });
  }
  function hint() { var t = DATA.types[val('typ')]; $('f_gegenstand').placeholder = t.gegenstandHint; }
  function val(k) { var el = $('f_' + k); return el ? el.value.trim() : ''; }
  function fmtDate(v) {
    if (!v) return '____________';
    var d = new Date(v); if (isNaN(d)) return v;
    var p = function (n) { return ('0' + n).slice(-2); };
    return ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'][d.getDay()] + ', ' + p(d.getDate()) + '.' + p(d.getMonth() + 1) + '.' + d.getFullYear() + ', ' + p(d.getHours()) + ':' + p(d.getMinutes()) + ' Uhr';
  }
  function vars() {
    var v = {}; FIELDS.forEach(function (f) { v[f[0]] = val(f[0]); });
    var blank = '____________';
    ['vName', 'vAdr', 'vTel', 'mName', 'mAdr', 'mTel', 'gegenstand', 'ort'].forEach(function (k) { if (!v[k]) v[k] = blank; });
    if (!v.zubehoer) v.zubehoer = 'keines'; if (!v.vorschaeden) v.vorschaeden = 'keine';
    ['preis', 'kaution', 'sb', 'verspaetung', 'reinigung'].forEach(function (k) { v[k] = v[k] === '' ? blank : euro(+v[k]); });
    v.beginn = fmtDate(v.beginn); v.ende = fmtDate(v.ende);
    v.ausweis = v.ausweis === 'ja' ? 'ja (Ausweis wurde nicht kopiert)' : 'nein';
    v.label = DATA.types[v.typ].label; v.ortKurz = v.ort === blank ? 'Raum ___' : v.ort.split(',')[0];
    v.fsHinweis = v.typ === 'anhaenger' ? ' und den Führerschein' : '';
    v.sonstiges = v.sonstiges ? 'Weitere Vereinbarungen: ' + v.sonstiges : '';
    return v;
  }
  function fill(t, v) { return String(t).replace(/\{\{(\w+)\}\}/g, function (_, k) { return k in v ? v[k] : '____'; }); }

  function render() {
    if (!DATA) return;
    var v = vars(), t = DATA.types[v.typ], h = '', txt = '';
    function para(title, body, n) { h += '<h4>' + (n ? '§ ' + n + ' ' : '') + esc(title) + '</h4><p>' + esc(body) + '</p>'; txt += '\n' + (n ? '§ ' + n + ' ' : '') + title + '\n' + body + '\n'; }
    var showSigs = true;
    if (state.tab === 'vertrag') {
      h += '<h3>Mietvertrag – ' + esc(t.label === 'Sonstiger Gegenstand' ? 'beweglicher Gegenstand' : t.label) + '</h3>'; txt += 'MIETVERTRAG – ' + t.label + '\n';
      var n = 0; DATA.base.forEach(function (c, i) { para(c.t, fill(c.x, v), ++n); if (i === 2) t.extra.forEach(function (x) { para(x.t, fill(x.x, v), ++n); }); });
      h += '<p class="small">Ort, Datum: ' + esc(v.ort) + ', ____________</p>'; txt += '\nOrt, Datum: ' + v.ort + ', ____________\n\nUnterschrift Vermieter: ____________   Unterschrift Mieter: ____________\n';
    } else if (state.tab === 'protokoll') {
      h += '<h3>Übergabe- und Rückgabeprotokoll</h3><p>' + esc(t.label + ': ' + v.gegenstand) + '\nMieter: ' + esc(v.mName) + ' · Mietzeit: ' + esc(v.beginn + ' bis ' + v.ende) + '</p>';
      txt += 'ÜBERGABE- UND RÜCKGABEPROTOKOLL\n' + t.label + ': ' + v.gegenstand + '\nMieter: ' + v.mName + '\nMietzeit: ' + v.beginn + ' bis ' + v.ende + '\n\n';
      h += '<p><b>Übergabe</b> (Datum/Uhrzeit: ____________) · <b>Rückgabe</b> (Datum/Uhrzeit: ____________)</p><ul>' + t.check.map(function (c) { return '<li><span class="cb"></span>Übergabe <span class="cb"></span>Rückgabe — ' + esc(c) + '</li>'; }).join('') + '</ul>';
      txt += t.check.map(function (c) { return '[ ] Übergabe [ ] Rückgabe — ' + c; }).join('\n');
      h += '<p>Festgestellte Schäden / Bemerkungen bei Übergabe: ' + esc(v.vorschaeden) + '\n\nBei Rückgabe: ______________________________________\n\nFotos angefertigt: [ ] ja, Anzahl ___</p>';
      txt += '\n\nSchäden bei Übergabe: ' + v.vorschaeden + '\nBei Rückgabe: ____________________\nFotos angefertigt: [ ] ja, Anzahl ___\n';
    } else if (state.tab === 'quittung') { h += '<p>' + esc(fill(DATA.quittung, v)) + '</p>'; txt = fill(DATA.quittung, v); showSigs = false; }
    else if (state.tab === 'abrechnung') { h += '<p>' + esc(fill(DATA.abrechnung, v)) + '</p>'; txt = fill(DATA.abrechnung, v); showSigs = false; }
    else if (state.tab === 'inserat') {
      var ti = fill(DATA.inserat.titel, v), tx = fill(DATA.inserat.text, v);
      h += '<h4>Titel</h4><p>' + esc(ti) + '</p><h4>Text</h4><p>' + esc(tx) + '</p><p class="small muted">Tipp: 4–6 helle Fotos, Maße/Gewicht nennen, Verfügbarkeit aktuell halten.</p>';
      txt = ti + '\n\n' + tx; showSigs = false;
    } else if (state.tab === 'pflichten') {
      DATA.pflichten.forEach(function (p) {
        h += '<h4>' + esc(p.t) + '</h4><p>' + esc(p.x) + (p.q ? ' <a href="' + esc(p.q) + '" target="_blank" rel="noopener">Quelle</a>' : '') + '</p>';
        txt += p.t + '\n' + p.x + (p.q ? ' (Quelle: ' + p.q + ')' : '') + '\n\n';
      }); showSigs = false;
    }
    $('doc').innerHTML = h; $('sigs').hidden = !showSigs; state.text = txt.trim(); state.html = h; state.showSigs = showSigs;
    $('copyBox').hidden = true; $('actMsg').textContent = '';
    updateTabLink();
  }

  // ---------- Unterschriften ----------
  var sigData = {};
  function initSig(id) {
    var c = $(id), ctx = c.getContext('2d'), drawing = false;
    ctx.lineWidth = 3; ctx.lineCap = 'round'; ctx.strokeStyle = '#111';
    function pos(e) { var r = c.getBoundingClientRect(); return [(e.clientX - r.left) * c.width / r.width, (e.clientY - r.top) * c.height / r.height]; }
    c.addEventListener('pointerdown', function (e) { drawing = true; try { c.setPointerCapture(e.pointerId); } catch (x) {} var p = pos(e); ctx.beginPath(); ctx.moveTo(p[0], p[1]); e.preventDefault(); });
    c.addEventListener('pointermove', function (e) { if (!drawing) return; var p = pos(e); ctx.lineTo(p[0], p[1]); ctx.stroke(); e.preventDefault(); });
    var end = function () { if (drawing) { drawing = false; sigData[id] = c.toDataURL('image/png'); updateTabLink(); } };
    c.addEventListener('pointerup', end); c.addEventListener('pointercancel', end); c.addEventListener('pointerleave', end);
  }
  document.addEventListener('click', function (e) {
    var id = e.target && e.target.dataset && e.target.dataset.clear; if (!id) return;
    var c = $(id); c.getContext('2d').clearRect(0, 0, c.width, c.height); delete sigData[id]; updateTabLink();
  });

  // ---------- Ausgabe: Drucken, neuer Tab, Kopieren ----------
  var tabUrl = null;
  function standaloneHtml() {
    var sig = state.showSigs ? '<table style="width:100%;margin-top:30px"><tr>' + ['sigV', 'sigM'].map(function (k, i) {
      return '<td style="width:50%;vertical-align:bottom">' + (sigData[k] ? '<img src="' + sigData[k] + '" style="max-width:90%;height:70px">' : '<div style="height:70px"></div>') + '<div style="border-top:1px solid #000">Unterschrift ' + (i ? 'Mieter' : 'Vermieter') + '</div></td>';
    }).join('') + '</tr></table>' : '';
    return '<!doctype html><html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>MietKit-Dokument</title><style>body{font-family:Georgia,serif;max-width:760px;margin:24px auto;padding:0 16px;line-height:1.45}h3{text-align:center;font-family:sans-serif}h4{font-family:sans-serif;margin:14px 0 4px}p{white-space:pre-wrap;margin:0 0 8px}ul{list-style:none;padding:0}.cb{display:inline-block;width:12px;height:12px;border:1px solid #333;margin-right:5px}a{color:#000}</style></head><body>' + state.html + sig + '<p style="font-size:11px;color:#666;margin-top:30px">Erstellt mit MietKit – allgemeines Vertragsmuster, keine Rechtsberatung im Einzelfall.</p></body></html>';
  }
  function updateTabLink() {
    var a = $('openTab'); if (!a || !DATA) return;
    try { if (tabUrl) URL.revokeObjectURL(tabUrl); tabUrl = URL.createObjectURL(new Blob([standaloneHtml()], { type: 'text/html' })); a.href = tabUrl; }
    catch (e) { a.hidden = true; }
  }
  $('print').addEventListener('click', function () {
    try { window.print(); $('actMsg').textContent = 'Falls kein Druckdialog erscheint: „In neuem Tab öffnen“ und dort über das Teilen-/Druckmenü als PDF speichern.'; }
    catch (e) { $('actMsg').textContent = 'Drucken ist hier nicht möglich – bitte „In neuem Tab öffnen“ nutzen.'; }
  });
  $('copy').addEventListener('click', function () {
    var box = $('copyBox'); box.value = state.text; box.hidden = false; box.focus(); box.select();
    var done = function () { $('actMsg').textContent = '✓ Text in die Zwischenablage kopiert.'; };
    var manual = function () { $('actMsg').textContent = 'Text ist markiert – jetzt über „Kopieren“ im Menü übernehmen.'; };
    try { if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(state.text).then(done, manual); else manual(); } catch (e) { manual(); }
  });
})();
