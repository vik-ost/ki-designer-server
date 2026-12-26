/* Pro: erzeugt korrigierte Code-Bausteine aus dem eingefügten Quelltext. Läuft nur lokal. */
(function (root) {
  'use strict';
  var TRACK = /(googletagmanager\.com|google-analytics\.com|connect\.facebook\.net|hotjar\.com|clarity\.ms|analytics\.tiktok\.com|snap\.licdn\.com|s\.pinimg\.com\/ct)/i;
  var CMP = {
    cookiebot: { name: 'Cookiebot', attr: function (cat) { return 'data-cookieconsent="' + cat + '"'; } },
    usercentrics: { name: 'Usercentrics', attr: function (cat, svc) { return 'data-usercentrics="' + svc + '"'; } },
    klaro: { name: 'Klaro', attr: function (cat, svc) { return 'data-type="text/javascript" data-name="' + svc.replace(/\s+/g, '') + '"'; } }
  };
  function svcName(u) {
    if (/googletagmanager|google-analytics/i.test(u)) return ['statistics', 'Google Analytics'];
    if (/facebook/i.test(u)) return ['marketing', 'Facebook Pixel'];
    if (/hotjar/i.test(u)) return ['statistics', 'Hotjar'];
    if (/clarity/i.test(u)) return ['statistics', 'Microsoft Clarity'];
    if (/tiktok/i.test(u)) return ['marketing', 'TikTok Pixel'];
    if (/licdn/i.test(u)) return ['marketing', 'LinkedIn Insight Tag'];
    return ['marketing', 'Pinterest Tag'];
  }
  function parse(src) { return new DOMParser().parseFromString(src, 'text/html'); }
  function q(doc, s) { return Array.prototype.slice.call(doc.querySelectorAll(s)); }
  function slug(s) { return s.toLowerCase().replace(/[^a-z0-9]+/g, '-'); }

  function fonts(doc, src) {
    var urls = q(doc, 'link[href]').map(function (l) { return l.getAttribute('href'); }).filter(function (u) { return /fonts\.googleapis\.com/i.test(u); });
    var re = /@import\s+url\(\s*['"]?([^'")]+)/gi, m;
    while ((m = re.exec(src))) if (/fonts\.googleapis\.com/i.test(m[1])) urls.push(m[1]);
    var fams = {};
    urls.forEach(function (u) {
      var qs = u.split('?')[1] || '';
      qs.split('&').forEach(function (p) {
        var kv = p.split('='); if (kv[0] !== 'family') return;
        decodeURIComponent(kv[1] || '').replace(/\+/g, ' ').split('|').forEach(function (f) {
          var name = f.split(':')[0].trim(); if (!name) return;
          var w = [], spec = f.split(':')[1] || '';
          var mm = /wght@([\d;.,]+)/.exec(spec) || /^([\d,]+)/.exec(spec);
          if (mm) w = mm[1].split(/[;,]/).map(function (x) { return x.split('.')[0]; }).filter(function (x) { return /^\d{3}$/.test(x); });
          if (!w.length) w = ['400'];
          fams[name] = (fams[name] || []).concat(w);
        });
      });
    });
    var names = Object.keys(fams); if (!names.length) return null;
    var out = ['/* 1) Diese Dateien bei gwfh.mranftl.com (google-webfonts-helper) als woff2 herunterladen und nach /fonts/ legen: */'];
    names.forEach(function (n) { var ws = fams[n].filter(function (v, i, a) { return a.indexOf(v) === i; }).sort(); fams[n] = ws; out.push('/*    ' + n + ': Stile ' + ws.join(', ') + ' */'); });
    out.push('/* 2) Diesen Block in Ihre CSS-Datei einfügen: */');
    names.forEach(function (n) {
      fams[n].forEach(function (w) {
        out.push('@font-face {', '  font-family: "' + n + '";', '  font-style: normal;', '  font-weight: ' + w + ';', '  font-display: swap;',
          '  src: url("/fonts/' + slug(n) + '-v-latin-' + (w === '400' ? 'regular' : w) + '.woff2") format("woff2");', '}');
      });
    });
    out.push('/* 3) Diese Zeilen aus dem HTML/Theme entfernen: */');
    urls.forEach(function (u) { out.push('/*    ' + u + ' */'); });
    out.push('/* Hinweis: Den genauen Dateinamen zeigt google-webfonts-helper an. Bitte die Pfade dort übernehmen. */');
    return out.join('\n');
  }

  function trackers(doc, cmpKey) {
    var cmp = CMP[cmpKey] || CMP.cookiebot, out = [];
    q(doc, 'script').forEach(function (s) {
      var src = s.getAttribute('src') || '', inline = src ? '' : s.textContent;
      var type = (s.getAttribute('type') || '').toLowerCase();
      if (type === 'text/plain') return;
      if (!(TRACK.test(src) || (!src && (TRACK.test(inline) || /\bgtag\(|\bfbq\(/.test(inline))))) return;
      var sv = svcName(src || inline);
      var attrs = Array.prototype.map.call(s.attributes, function (a) { return a.name === 'type' ? '' : ' ' + a.name + (a.value ? '="' + a.value + '"' : ''); }).join('');
      out.push('<!-- ' + sv[1] + ' – vorher: ausführbar, nachher: gesperrt bis Einwilligung (' + cmp.name + ') -->');
      out.push('<script type="text/plain" ' + cmp.attr(sv[0], sv[1]) + attrs + '>' + (inline ? inline.trim() : '') + '</script>');
    });
    if (!out.length) return null;
    if (cmpKey === 'usercentrics') out.push('<!-- Usercentrics: Der Wert in data-usercentrics muss exakt dem Dienstnamen im Usercentrics-Admin entsprechen. -->');
    if (cmpKey === 'klaro') out.push('<!-- Klaro: data-name muss dem Namen des Dienstes in Ihrer klaro-config entsprechen. -->');
    out.push('<!-- Danach: Netzwerktest im privaten Fenster (siehe Anleitung). -->');
    return out.join('\n');
  }

  function embeds(doc) {
    var out = [], n = 0;
    q(doc, 'iframe[src]').forEach(function (f) {
      var u = f.getAttribute('src');
      var yt = /youtube\.com\/embed\/([^?"&]+)/i.exec(u);
      var label = yt ? 'Video laden (verbindet zu YouTube)' : /maps/i.test(u) ? 'Karte laden (verbindet zu Google Maps)' : /vimeo/i.test(u) ? 'Video laden (verbindet zu Vimeo)' : null;
      if (!label) return;
      n++;
      var target = yt ? 'https://www.youtube-nocookie.com/embed/' + yt[1] : u;
      out.push('<div class="wsc-embed" data-src="' + target.replace(/"/g, '&quot;') + '" data-title="' + (f.getAttribute('title') || (yt ? 'Video' : 'Karte')) + '" style="aspect-ratio:16/9;background:#eee;display:flex;align-items:center;justify-content:center">',
        '  <button type="button">' + label + '</button>', '</div>');
    });
    if (!n) return null;
    out.push('', '<!-- Einmal vor </body> einfügen: -->', '<script>',
      'document.querySelectorAll(".wsc-embed button").forEach(function (b) {',
      '  b.addEventListener("click", function () {',
      '    var box = b.parentNode, f = document.createElement("iframe");',
      '    f.src = box.dataset.src; f.title = box.dataset.title; f.allowFullscreen = true;',
      '    f.style.cssText = "width:100%;height:100%;border:0"; box.replaceChildren(f);',
      '  });', '});', '</script>');
    return out.join('\n');
  }

  function insecure(doc) {
    var out = [];
    [['script', 'src'], ['link', 'href'], ['img', 'src'], ['iframe', 'src'], ['form', 'action'], ['source', 'src']].forEach(function (p) {
      q(doc, p[0]).forEach(function (e) { var v = e.getAttribute(p[1]) || ''; if (/^http:\/\//i.test(v)) out.push('ersetzen:  ' + v + '\ndurch:     ' + v.replace(/^http:/i, 'https:')); });
    });
    return out.length ? out.join('\n\n') + '\n\n(Vorher prüfen, ob die Adresse per https erreichbar ist.)' : null;
  }

  function noopener(doc) {
    var out = q(doc, 'a[target="_blank"]').filter(function (a) { return /^https?:/i.test(a.getAttribute('href') || '') && !/noopener|noreferrer/i.test(a.getAttribute('rel') || ''); })
      .map(function (a) { var c = a.cloneNode(true); c.setAttribute('rel', ((a.getAttribute('rel') || '') + ' noopener').trim()); return c.outerHTML; });
    return out.length ? out.join('\n') : null;
  }

  root.WSC_FIX = function (src, id, opts) {
    opts = opts || {};
    var doc = parse(src);
    switch (id) {
      case 'FONTS_GOOGLE_EXTERNAL': return fonts(doc, src);
      case 'TRACKER_NO_GATE': return trackers(doc, opts.cmp);
      case 'EMBED_THIRD_PARTY': return embeds(doc);
      case 'TLS_INSECURE': return insecure(doc);
      case 'SEC_NOOPENER': return noopener(doc);
      case 'A11Y_ZOOM': return '<meta name="viewport" content="width=device-width, initial-scale=1">';
      case 'A11Y_LANG': return '<html lang="de">';
      case 'SEO_OG': return '<meta property="og:title" content="' + ((doc.title || 'Seitentitel').trim()) + '">\n<meta property="og:description" content="Kurzbeschreibung (ca. 120–155 Zeichen)">\n<meta property="og:image" content="https://IHRE-DOMAIN.de/vorschau.jpg">\n<meta property="og:type" content="website">';
      case 'SEO_META_DESC': return '<meta name="description" content="Was Sie anbieten, für wen und wo – plus Aufforderung, z. B. „Jetzt Termin anfragen“.">';
      default: return null;
    }
  };
})(typeof window !== 'undefined' ? window : globalThis);
