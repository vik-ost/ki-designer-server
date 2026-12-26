(function () {
  'use strict';
  var STORE_KEY = 'wsc_unlock_v1';
  var guides = null;      // entschlüsselte Pro-Anleitungen
  var lastResult = null;
  var lastSrc = '';
  var cmpChoice = 'cookiebot';
  var FIXABLE = { FONTS_GOOGLE_EXTERNAL: 1, TRACKER_NO_GATE: 1, EMBED_THIRD_PARTY: 1, TLS_INSECURE: 1, SEC_NOOPENER: 1, A11Y_ZOOM: 1, A11Y_LANG: 1, SEO_OG: 1, SEO_META_DESC: 1 };
  var pages = []; // Übersicht aller in dieser Sitzung geprüften Seiten
  var SEV_LABEL = { hoch: 'hoch', mittel: 'mittel', niedrig: 'niedrig', info: 'Info' };

  function $(id) { return document.getElementById(id); }
  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function norm(c) { return String(c || '').trim().toUpperCase().replace(/\s+/g, ''); }
  function b64(s) { var b = atob(s), u = new Uint8Array(b.length); for (var i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; }
  function hex(buf) { return Array.prototype.map.call(new Uint8Array(buf), function (x) { return ('0' + x.toString(16)).slice(-2); }).join(''); }
  function store(k, v) { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) { /* Sandbox */ } }
  function load(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }

  async function unlock(code, silent) {
    var msg = $('unlockMsg');
    code = norm(code);
    if (!code) { if (!silent) msg.textContent = 'Bitte Code eingeben.'; return false; }
    var P = window.WSC_PRO;
    try {
      if (!window.crypto || !crypto.subtle) throw new Error('nocrypto');
      var enc = new TextEncoder();
      var h = hex(await crypto.subtle.digest('SHA-256', enc.encode('wsc-v1:' + code)));
      if (h !== P.hash) { if (!silent) { msg.textContent = 'Der Code ist nicht gültig. Bitte genau so eingeben, wie er nach der Zahlung angezeigt wurde.'; msg.className = 'msg err'; } return false; }
      if (!silent) { msg.textContent = 'Code korrekt, Inhalte werden entschlüsselt…'; msg.className = 'msg'; }
      var base = await crypto.subtle.importKey('raw', enc.encode(code), 'PBKDF2', false, ['deriveKey']);
      var key = await crypto.subtle.deriveKey({ name: 'PBKDF2', salt: b64(P.salt), iterations: P.iter, hash: 'SHA-256' },
        base, { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
      var plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b64(P.iv) }, key, b64(P.ct));
      guides = JSON.parse(new TextDecoder().decode(plain));
    } catch (e) {
      if (!silent) { msg.textContent = 'Freischaltung fehlgeschlagen. Bitte aktuellen Browser verwenden (Chrome, Firefox, Safari, Edge).'; msg.className = 'msg err'; }
      return false;
    }
    store(STORE_KEY, code);
    document.body.classList.add('pro');
    msg.textContent = 'Pro ist freigeschaltet. Fundstellen, Schritt-für-Schritt-Anleitungen und der Bericht sind jetzt sichtbar.';
    msg.className = 'msg ok';
    $('proBadge').hidden = false;
    renderGeneral();
    if (lastResult) render(lastResult);
    return true;
  }

  function renderGeneral() {
    var g = guides && guides._allgemein;
    $('general').innerHTML = g ? '<h3>' + esc(g.t) + '</h3><ul>' + g.s.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul>' : '';
  }

  function render(r) {
    lastResult = r;
    var out = $('result');
    var pro = !!guides;
    var html = '<div class="scorebox"><div class="score">' + r.score + '<small>/100</small></div><div>' +
      '<b>' + r.findings.filter(function (f) { return f.sev !== 'info'; }).length + ' Auffälligkeit(en)</b><br>' +
      r.stats.hoch + ' hoch · ' + r.stats.mittel + ' mittel · ' + r.stats.niedrig + ' niedrig · ' + r.stats.info + ' Info</div></div>';
    if (!r.findings.length) html += '<p class="okline">Im Quelltext wurden keine der geprüften Auffälligkeiten gefunden. Prüfen Sie trotzdem die Punkte unter „Was ein Check nicht findet“.</p>';
    r.findings.forEach(function (f) {
      html += '<article class="f sev-' + f.sev + '"><header><span class="sev">' + SEV_LABEL[f.sev] + '</span> <b>' + esc(f.title) + '</b>' +
        '<small>' + esc(f.cat) + '</small></header><p>' + esc(f.detail) + '</p>';
      if (f.ev.length) html += '<details' + (pro ? '' : ' open') + '><summary>Fundstellen (' + f.ev.length + ')</summary><ul class="ev">' +
        f.ev.slice(0, 12).map(function (e) { return '<li><code>' + esc(e) + '</code></li>'; }).join('') + '</ul></details>';
      if (pro) {
        var g = guides[f.id];
        if (g) html += '<div class="guide"><b>So beheben Sie das: ' + esc(g.t) + '</b><ol>' +
          g.s.map(function (s) { return '<li>' + esc(s) + '</li>'; }).join('') + '</ol></div>';
        var fx = window.WSC_FIX && lastSrc ? window.WSC_FIX(lastSrc, f.id, { cmp: cmpChoice }) : null;
        if (fx) {
          html += '<div class="fix"><b>Korrigierter Code für Ihre Seite</b>' +
            (f.id === 'TRACKER_NO_GATE' ? ' <label class="inl">Consent-Tool: <select class="cmpSel"><option value="cookiebot"' + (cmpChoice === 'cookiebot' ? ' selected' : '') + '>Cookiebot</option><option value="usercentrics"' + (cmpChoice === 'usercentrics' ? ' selected' : '') + '>Usercentrics</option><option value="klaro"' + (cmpChoice === 'klaro' ? ' selected' : '') + '>Klaro</option></select></label>' : '') +
            '<textarea class="fixcode" readonly rows="' + Math.min(14, fx.split('\n').length + 1) + '" spellcheck="false" aria-label="Korrigierter Code">' + esc(fx) + '</textarea>' +
            '<button type="button" class="copyFix ghost">Code markieren</button></div>';
        }
      } else if (f.sev !== 'info' || FIXABLE[f.id]) {
        var tz = window.WSC_TEASER && window.WSC_TEASER[f.id];
        html += '<p class="locked">🔒 ' + (tz ? 'Anleitung in Pro: <b>' + esc(tz.t) + '</b> (' + tz.n + ' Schritte)' + (FIXABLE[f.id] ? ' + <b>fertig korrigierter Code</b> für Ihre Seite' : '') + '. ' : 'Schritt-für-Schritt-Anleitung zur Behebung in Pro. ') + '<a href="#kaufen">Freischalten</a></p>';
      }
      html += '</article>';
    });
    if (pro) html += '<div class="actions"><button type="button" id="btnReport">Bericht als Text erzeugen</button> <button type="button" id="btnPrint">Drucken / als PDF speichern</button></div><textarea id="reportText" hidden readonly rows="10" aria-label="Bericht als Text"></textarea>';
    else html += '<p class="cta">Mit <b>Pro</b> (12 € einmalig) bekommen Sie zu jedem Befund eine <b>Schritt-für-Schritt-Anleitung zur Behebung</b> (auch für WordPress und gängige Consent-Tools), Code-Muster und einen Bericht für Ihre Webagentur. <a href="#kaufen">Pro freischalten</a></p>';
    out.innerHTML = html;
    out.hidden = false;
    if (pro) {
      Array.prototype.forEach.call(out.querySelectorAll('.copyFix'), function (b) {
        b.addEventListener('click', function () { var ta = b.parentNode.querySelector('textarea'); ta.focus(); ta.select();
          try { if (navigator.clipboard) navigator.clipboard.writeText(ta.value).catch(function () {}); } catch (e) { /* ignorieren */ } });
      });
      Array.prototype.forEach.call(out.querySelectorAll('.cmpSel'), function (sel) {
        sel.addEventListener('change', function () { cmpChoice = sel.value; render(lastResult); });
      });
      $('btnReport').addEventListener('click', makeReport);
      $('btnPrint').addEventListener('click', function () { try { window.print(); } catch (e) { makeReport(); } });
    }
  }

  function renderPages() {
    var el = $('pages');
    if (pages.length < 2) { el.hidden = true; return; }
    el.hidden = false;
    el.innerHTML = '<h3>Geprüfte Seiten (' + pages.length + ')</h3><table><thead><tr><th>Seite</th><th>Score</th><th>hoch</th><th>mittel</th></tr></thead><tbody>' +
      pages.map(function (p) { return '<tr><td>' + esc(p.name) + '</td><td><b>' + p.score + '</b></td><td>' + p.stats.hoch + '</td><td>' + p.stats.mittel + '</td></tr>'; }).join('') +
      '</tbody></table><p class="small">Tipp: Startseite, Kontakt und Shop/Checkout einzeln prüfen. Die Liste gilt nur für diese Sitzung.</p>';
  }

  function makeReport() {
    var r = lastResult; if (!r) return;
    var lines = ['WEBSITE-SELBSTCHECK – technischer Bericht', 'Seite: ' + (r.name || '-'), 'Datum: ' + new Date().toLocaleString('de-DE'),
      'Score: ' + r.score + '/100 (' + r.stats.hoch + ' hoch, ' + r.stats.mittel + ' mittel, ' + r.stats.niedrig + ' niedrig)', ''];
    r.findings.forEach(function (f, i) {
      lines.push((i + 1) + '. [' + f.sev.toUpperCase() + '] ' + f.title, '   ' + f.detail);
      f.ev.slice(0, 5).forEach(function (e) { lines.push('   - ' + e); });
      var g = guides && guides[f.id]; if (g) { lines.push('   Lösung: ' + g.t); g.s.forEach(function (s) { lines.push('   • ' + s); }); }
      var fx = guides && window.WSC_FIX && lastSrc ? window.WSC_FIX(lastSrc, f.id, { cmp: cmpChoice }) : null;
      if (fx) { lines.push('   Korrigierter Code:'); fx.split('\n').forEach(function (l) { lines.push('     ' + l); }); }
      lines.push('');
    });
    if (pages.length > 1) { lines.push('Übersicht aller geprüften Seiten:'); pages.forEach(function (p) { lines.push('  ' + p.score + '/100  ' + p.name); }); lines.push(''); }
    lines.push('Hinweis: Nur technische Befunde aus dem Quelltext, keine Rechtsberatung.');
    var ta = $('reportText'); ta.value = lines.join('\n'); ta.hidden = false; ta.focus(); ta.select();
    try { if (navigator.clipboard) navigator.clipboard.writeText(ta.value).catch(function () {}); } catch (e) { /* ignorieren */ }
  }

  function run() {
    var src = $('src').value;
    var m = $('checkMsg');
    if (!src.trim()) { m.textContent = 'Bitte zuerst den Quelltext einfügen oder eine HTML-Datei wählen.'; m.className = 'msg err'; return; }
    if (!/<(html|head|body|div|a|script|link|img)\b/i.test(src)) { m.textContent = 'Das sieht nicht nach HTML-Quelltext aus. Anleitung siehe oben.'; m.className = 'msg err'; return; }
    m.textContent = ''; m.className = 'msg';
    lastSrc = src;
    var r = window.WebsiteCheck.check(src);
    var t = (/<title[^>]*>([^<]*)<\/title>/i.exec(src) || [])[1];
    r.name = (t && t.trim()) || ('Seite ' + (pages.length + 1));
    pages = pages.filter(function (p) { return p.name !== r.name; }).concat([{ name: r.name, score: r.score, stats: r.stats }]);
    renderPages();
    render(r);
    $('result').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  document.addEventListener('DOMContentLoaded', function () {
    $('btnCheck').addEventListener('click', run);
    $('btnBm').addEventListener('click', function () { var b = $('bm'); b.focus(); b.select(); try { if (navigator.clipboard) navigator.clipboard.writeText(b.value).catch(function () {}); } catch (e) { /* ignorieren */ } });
    $('btnDemo').addEventListener('click', function () { $('src').value = document.getElementById('demoSrc').value.trim(); run(); });
    $('file').addEventListener('change', function (e) {
      var f = e.target.files && e.target.files[0]; if (!f) return;
      if (f.size > 3 * 1024 * 1024) { $('checkMsg').textContent = 'Datei zu groß (max. 3 MB).'; return; }
      var rd = new FileReader(); rd.onload = function () { $('src').value = rd.result; run(); }; rd.readAsText(f);
    });
    $('btnUnlock').addEventListener('click', function () { unlock($('code').value); });
    $('code').addEventListener('keydown', function (e) { if (e.key === 'Enter') unlock($('code').value); });
    var agree = $('agree'), buy = $('buyLink');
    function syncBuy() {
      if (agree.checked) { buy.setAttribute('href', buy.getAttribute('data-href')); buy.removeAttribute('aria-disabled'); buy.classList.remove('disabled'); }
      else { buy.removeAttribute('href'); buy.setAttribute('aria-disabled', 'true'); buy.classList.add('disabled'); }
    }
    agree.addEventListener('change', syncBuy); syncBuy();
    // Code aus URL-Fragment (#code=…) – optional, falls Stripe auf diese Seite weiterleitet
    var m = /[#&]code=([A-Za-z0-9-]+)/.exec(location.hash || '');
    var saved = (m && m[1]) || load(STORE_KEY);
    if (saved) unlock(saved, true);
  });
})();
