/* Website-Selbstcheck – Prüfregeln. Läuft komplett im Browser des Nutzers.
   Es wird nichts hochgeladen oder versendet. Nur technische Befunde, keine Rechtsberatung. */
(function (root) {
  'use strict';
  var WEIGHT = { hoch: 15, mittel: 7, niedrig: 3, info: 0 };
  var TRACKERS = [
    ['Google Analytics / Tag Manager', /(googletagmanager\.com|google-analytics\.com)/i],
    ['Meta (Facebook) Pixel', /connect\.facebook\.net/i],
    ['Hotjar', /hotjar\.com/i],
    ['Microsoft Clarity', /clarity\.ms/i],
    ['TikTok Pixel', /analytics\.tiktok\.com/i],
    ['LinkedIn Insight', /snap\.licdn\.com/i],
    ['Pinterest Tag', /s\.pinimg\.com\/ct/i]
  ];
  var CMPS = [['Cookiebot', /cookiebot\.com/i], ['Usercentrics', /usercentrics\.(eu|com)/i],
    ['Borlabs Cookie', /borlabs/i], ['Klaro', /klaro/i], ['CCM19', /ccm19/i],
    ['Complianz', /complianz/i], ['consentmanager', /consentmanager\.net/i], ['Real Cookie Banner', /real-cookie-banner/i]];
  var GATE_ATTRS = ['data-cookieconsent', 'data-usercentrics', 'data-category', 'data-borlabs-cookie',
    'data-type', 'data-name', 'data-cookiecategory', 'data-service'];

  function short(el, n) {
    var s = el.outerHTML || String(el); n = n || 140;
    return s.length > n ? s.slice(0, n) + '…' : s;
  }
  function attr(el, a) { return (el.getAttribute(a) || ''); }
  function txt(el) { return (el.textContent || '').replace(/\s+/g, ' ').trim(); }

  function check(html) {
    var doc = new DOMParser().parseFromString(html, 'text/html');
    var F = [];
    function add(id, cat, sev, title, detail, ev) { F.push({ id: id, cat: cat, sev: sev, title: title, detail: detail, ev: ev || [] }); }
    var $ = function (s) { return Array.prototype.slice.call(doc.querySelectorAll(s)); };

    // Pflichtlinks (nur Vorhandensein)
    var links = $('a').map(function (a) { return [txt(a).toLowerCase(), attr(a, 'href').toLowerCase()]; });
    var hasImp = links.some(function (l) { return /impressum|imprint/.test(l[0] + ' ' + l[1]); });
    var hasDs = links.some(function (l) { return /datenschutz|privacy/.test(l[0] + ' ' + l[1]); });
    if (!hasImp) add('LEGAL_IMPRINT_LINK', 'Pflichtlinks', 'hoch', 'Kein Link „Impressum“ gefunden',
      'Auf dieser Seite gibt es keinen Link, dessen Text oder Ziel „Impressum“ enthält. Der Inhalt eines Impressums wird nicht geprüft.');
    if (!hasDs) add('LEGAL_PRIVACY_LINK', 'Pflichtlinks', 'hoch', 'Kein Link „Datenschutz“ gefunden',
      'Kein Link mit „Datenschutz“/„Privacy“ in Text oder Ziel gefunden. Der Inhalt wird nicht geprüft.');

    // Google Fonts extern
    var gf = [];
    $('link[href]').forEach(function (l) { if (/fonts\.(googleapis|gstatic)\.com/i.test(attr(l, 'href'))) gf.push(short(l)); });
    $('style').forEach(function (s) {
      var re = /@import\s+url\(\s*['"]?([^'")]+)/gi, m;
      while ((m = re.exec(s.textContent))) if (/fonts\.(googleapis|gstatic)\.com/i.test(m[1])) gf.push('@import ' + m[1]);
    });
    if (gf.length) add('FONTS_GOOGLE_EXTERNAL', 'Externe Ressourcen', 'hoch', 'Google Fonts werden von Google-Servern geladen',
      'Beim Seitenaufruf wird eine Verbindung zu Google aufgebaut, dabei wird die IP-Adresse der Besucher übertragen.', gf);

    // Tracker / Consent
    var cmp = CMPS.filter(function (c) { return c[1].test(html); }).map(function (c) { return c[0]; });
    var ungated = [], gated = [];
    $('script').forEach(function (s) {
      var src = attr(s, 'src'), hay = src || s.textContent || '';
      for (var i = 0; i < TRACKERS.length; i++) {
        var name = TRACKERS[i][0];
        if (TRACKERS[i][1].test(hay) || (!src && i === 0 && /\bgtag\(|\bga\(/.test(hay))) {
          var t = attr(s, 'type').toLowerCase();
          var blocked = t === 'text/plain' || t === 'text/x-template' || GATE_ATTRS.some(function (a) { return s.hasAttribute(a); });
          (blocked ? gated : ungated).push(name + ': ' + short(s));
          break;
        }
      }
    });
    if (cmp.length) add('CONSENT_CMP', 'Cookies & Tracking', 'info', 'Consent-Tool erkannt: ' + cmp.join(', '),
      'Ob es korrekt eingestellt ist, lässt sich nur im Browser-Test feststellen (siehe Anleitung).');
    if (ungated.length) add('TRACKER_NO_GATE', 'Cookies & Tracking', 'hoch',
      ungated.length + ' Tracking-Skript(e) ohne erkennbare Einwilligungs-Sperre',
      'Diese Skripte sind als normal ausführbar eingebunden und laden vermutlich schon beim Seitenaufruf, also bevor jemand eingewilligt hat.' +
      (cmp.length ? '' : ' Ein Consent-Tool wurde nicht erkannt.'), ungated);
    if (gated.length) add('TRACKER_GATED', 'Cookies & Tracking', 'info', gated.length + ' Tracking-Skript(e) mit Einwilligungs-Sperre',
      'Diese Skripte sind so markiert, dass sie erst nach Einwilligung laufen.', gated);
    var emb = [];
    $('iframe[src]').forEach(function (f) {
      var s = attr(f, 'src');
      if (/youtube\.com\/embed/i.test(s)) emb.push('YouTube (nicht youtube-nocookie): ' + s);
      else if (/google\.[a-z.]+\/maps/i.test(s)) emb.push('Google Maps: ' + s);
      else if (/player\.vimeo\.com/i.test(s)) emb.push('Vimeo: ' + s);
      else if (/instagram\.com|facebook\.com\/plugins|twitter\.com|x\.com\/embed/i.test(s)) emb.push('Social-Media-Einbettung: ' + s);
    });
    if (emb.length) add('EMBED_THIRD_PARTY', 'Externe Ressourcen', 'mittel', emb.length + ' Drittanbieter-Einbettung(en) laden direkt',
      'Eingebettete Videos, Karten oder Posts verbinden sich beim Seitenaufruf mit dem Anbieter.', emb);

    // Weitere externe Dienste (IP-Übertragung an Dritte beim Seitenaufruf)
    var CDN = [['Adobe Fonts (Typekit)', /use\.typekit\.net|p\.typekit\.net/i], ['Font Awesome Kit/CDN', /(kit|use)\.fontawesome\.com/i],
      ['cdnjs (Cloudflare)', /cdnjs\.cloudflare\.com/i], ['jsDelivr', /cdn\.jsdelivr\.net/i], ['unpkg', /unpkg\.com/i],
      ['jQuery CDN', /code\.jquery\.com/i], ['Google Hosted Libraries', /ajax\.googleapis\.com/i], ['Bootstrap CDN', /(stackpath|maxcdn)\.bootstrapcdn\.com/i]];
    var cdnHits = [], svc = [];
    $('script[src],link[href]').forEach(function (e) {
      var u = attr(e, 'src') || attr(e, 'href');
      for (var i = 0; i < CDN.length; i++) if (CDN[i][1].test(u)) { cdnHits.push(CDN[i][0] + ': ' + u); break; }
      if (/google\.com\/recaptcha|gstatic\.com\/recaptcha|recaptcha\.net/i.test(u)) svc.push('Google reCAPTCHA: ' + u);
      else if (/maps\.googleapis\.com/i.test(u)) svc.push('Google Maps JavaScript API: ' + u);
      else if (/assets\.calendly\.com/i.test(u)) svc.push('Calendly: ' + u);
      else if (/embed\.typeform\.com/i.test(u)) svc.push('Typeform: ' + u);
      else if (/connect\.facebook\.net\/[^/]+\/sdk\.js/i.test(u)) svc.push('Facebook SDK: ' + u);
    });
    $('iframe[src]').forEach(function (f) { var u = attr(f, 'src'); if (/calendly\.com|typeform\.com|google\.com\/recaptcha/i.test(u)) svc.push('Einbettung: ' + u); });
    if (cdnHits.length) add('EXT_CDN', 'Externe Ressourcen', 'mittel', cdnHits.length + ' Datei(en) von fremden CDNs/Schriftdiensten',
      'Skripte, Styles oder Schriften werden von Servern Dritter geladen. Dabei wird die IP-Adresse der Besucher an diese übertragen.', cdnHits);
    if (svc.length) add('EXT_SERVICES', 'Externe Ressourcen', 'mittel', svc.length + ' externe(r) Dienst(e) beim Seitenaufruf',
      'Diese Dienste (z. B. reCAPTCHA, Maps-API, Terminbuchung) laden beim Aufruf von Servern der Anbieter.', svc);

    // Barrierefreiheit (automatisch prüfbare Teilmenge, WCAG 2.1)
    var htmlEl = doc.documentElement;
    if (!/<html[^>]*\slang\s*=/i.test(html) && !attr(htmlEl, 'lang')) add('A11Y_LANG', 'Barrierefreiheit', 'mittel',
      'Sprache der Seite nicht angegeben (lang fehlt)', 'Screenreader können die Aussprache nicht richtig wählen (WCAG 3.1.1).');
    if (!doc.title || !doc.title.trim()) add('A11Y_TITLE', 'Barrierefreiheit', 'mittel', 'Seitentitel (<title>) fehlt',
      'Die Seite ist in Tabs und für Screenreader schwer zu erkennen (WCAG 2.4.2).');
    var noalt = $('img').filter(function (i) { return !i.hasAttribute('alt'); });
    if (noalt.length) add('A11Y_IMG_ALT', 'Barrierefreiheit', 'mittel', noalt.length + ' Bild(er) ohne Alternativtext',
      'Blinde Nutzer bekommen keine Information über diese Bilder (WCAG 1.1.1).', noalt.map(function (e) { return short(e); }));
    var emptyA = $('a').filter(function (a) {
      return !txt(a) && !attr(a, 'aria-label') && !attr(a, 'title') && !Array.prototype.some.call(a.querySelectorAll('img'), function (i) { return attr(i, 'alt'); });
    });
    if (emptyA.length) add('A11Y_EMPTY_LINK', 'Barrierefreiheit', 'mittel', emptyA.length + ' Link(s) ohne erkennbaren Text',
      'Screenreader lesen nur die Adresse oder gar nichts vor (WCAG 2.4.4).', emptyA.map(function (e) { return short(e); }));
    var emptyB = $('button').filter(function (b) { return !txt(b) && !attr(b, 'aria-label') && !attr(b, 'title'); });
    if (emptyB.length) add('A11Y_EMPTY_BUTTON', 'Barrierefreiheit', 'mittel', emptyB.length + ' Button(s) ohne Namen',
      'Buttons ohne Text oder aria-label haben für Screenreader keinen Namen (WCAG 4.1.2).', emptyB.map(function (e) { return short(e); }));
    var forIds = {}; $('label[for]').forEach(function (l) { forIds[attr(l, 'for')] = 1; });
    var unl = $('input,select,textarea').filter(function (i) {
      var t = attr(i, 'type').toLowerCase();
      if (['hidden', 'submit', 'button', 'image', 'reset'].indexOf(t) >= 0) return false;
      return !(forIds[i.id] || attr(i, 'aria-label') || attr(i, 'aria-labelledby') || i.closest('label'));
    });
    if (unl.length) add('A11Y_FORM_LABEL', 'Barrierefreiheit', 'mittel', unl.length + ' Formularfeld(er) ohne Beschriftung',
      'Ein Platzhaltertext ersetzt kein Label (WCAG 1.3.1 / 3.3.2).', unl.map(function (e) { return short(e); }));
    var hs = $('h1,h2,h3,h4,h5,h6').map(function (h) { return +h.tagName[1]; });
    if (hs.indexOf(1) < 0) add('A11Y_NO_H1', 'Barrierefreiheit', 'niedrig', 'Keine Hauptüberschrift (h1)', 'Eine h1 pro Seite erleichtert die Orientierung.');
    var jumps = []; for (var k = 1; k < hs.length; k++) if (hs[k] > hs[k - 1] + 1) jumps.push('h' + hs[k - 1] + ' → h' + hs[k]);
    if (jumps.length) add('A11Y_HEADINGS', 'Barrierefreiheit', 'niedrig', 'Überschriften überspringen Ebenen', 'Lücken in der Gliederung erschweren die Navigation (WCAG 1.3.1).', jumps);
    var vp = doc.querySelector('meta[name="viewport"]');
    if (vp && /user-scalable\s*=\s*(no|0)|maximum-scale\s*=\s*1(\.0)?\b/i.test(attr(vp, 'content')))
      add('A11Y_ZOOM', 'Barrierefreiheit', 'mittel', 'Zoomen auf dem Handy blockiert', 'Der Viewport verhindert das Vergrößern (WCAG 1.4.4).', [short(vp)]);
    var ift = $('iframe').filter(function (f) { return !attr(f, 'title'); });
    if (ift.length) add('A11Y_IFRAME_TITLE', 'Barrierefreiheit', 'niedrig', ift.length + ' iframe(s) ohne title', 'Eingebettete Bereiche brauchen einen Namen (WCAG 4.1.2).', ift.map(function (e) { return short(e); }));
    if (!doc.querySelector('main,[role="main"]')) add('A11Y_NO_MAIN', 'Barrierefreiheit', 'niedrig', 'Kein <main>-Bereich', 'Mit Seitenbereichen (Landmarks) springen Screenreader direkt zum Inhalt.');

    // Verschlüsselung
    var ins = [];
    [['script', 'src'], ['link', 'href'], ['img', 'src'], ['iframe', 'src'], ['form', 'action'], ['source', 'src']].forEach(function (p) {
      $(p[0]).forEach(function (e) { var v = attr(e, p[1]); if (/^http:\/\//i.test(v)) ins.push('<' + p[0] + '> ' + v); });
    });
    if (ins.length) add('TLS_INSECURE', 'Sicherheit / SSL', 'hoch', ins.length + ' Einbindung(en) oder Formular(e) über unverschlüsseltes http://',
      'Browser blockieren solche Inhalte oder zeigen Warnungen. Formulardaten würden unverschlüsselt übertragen.', ins);
    var blank = $('a[target="_blank"]').filter(function (a) { return /^https?:/i.test(attr(a, 'href')) && !/noopener|noreferrer/i.test(attr(a, 'rel')); });
    if (blank.length) add('SEC_NOOPENER', 'Sicherheit / SSL', 'niedrig', blank.length + ' externe(r) Link(s) mit target="_blank" ohne rel="noopener"',
      'Ältere Browser erlauben der geöffneten Seite den Zugriff auf Ihr Fenster.', blank.map(function (e) { return short(e); }));

    // Auffindbarkeit (SEO-Grundlagen)
    var tl = (doc.title || '').trim().length;
    if (tl && (tl > 70 || tl < 15)) add('SEO_TITLE_LEN', 'Auffindbarkeit (SEO)', 'niedrig', 'Seitentitel ist ' + (tl > 70 ? 'zu lang' : 'sehr kurz') + ' (' + tl + ' Zeichen)',
      'Google zeigt meist nur die ersten ca. 60 Zeichen. Empfohlen sind etwa 30–65 Zeichen.', [doc.title.trim()]);
    var md = doc.querySelector('meta[name="description" i]');
    if (!md || !attr(md, 'content').trim()) add('SEO_META_DESC', 'Auffindbarkeit (SEO)', 'niedrig', 'Keine Meta-Beschreibung',
      'Ohne Beschreibung wählt Google selbst einen Textausschnitt für das Suchergebnis.');
    var rb = doc.querySelector('meta[name="robots" i]');
    if (rb && /noindex/i.test(attr(rb, 'content'))) add('SEO_NOINDEX', 'Auffindbarkeit (SEO)', 'hoch', 'Seite ist für Suchmaschinen gesperrt (noindex)',
      'Diese Seite wird von Google nicht in die Suchergebnisse aufgenommen. Oft ein vergessener Rest aus der Entwicklungsphase.', [short(rb)]);
    var h1n = hs.filter(function (x) { return x === 1; }).length;
    if (h1n > 1) add('SEO_MULTI_H1', 'Auffindbarkeit (SEO)', 'niedrig', h1n + ' Hauptüberschriften (h1)', 'Eine eindeutige h1 pro Seite macht das Thema klarer.');
    if (!doc.querySelector('meta[property="og:title"]')) add('SEO_OG', 'Auffindbarkeit (SEO)', 'info', 'Keine Vorschau-Angaben für geteilte Links (Open Graph)',
      'Beim Teilen in WhatsApp, Facebook oder LinkedIn werden Titel und Bild dann zufällig gewählt.');

    // Lesezeichen-Messung: tatsächlich geladene Dateien (vom Lesezeichen-Werkzeug mitkopiert)
    var rm = /<!--WSC-RESOURCES\s*([\s\S]*?)WSC-END-->/.exec(html);
    if (rm) {
      var lines = rm[1].split('\n').map(function (x) { return x.trim(); }).filter(Boolean);
      var pageUrl = ((lines[0] || '').indexOf('URL: ') === 0) ? lines.shift().slice(5) : '';
      var host = function (u) { try { return new URL(u).hostname.replace(/^www\./, ''); } catch (e) { return ''; } };
      var own = host(pageUrl);
      var base = function (h) { return h.split('.').slice(-2).join('.'); };
      var third = lines.filter(function (u) { var h = host(u); return h && own && base(h) !== base(own); });
      var label = function (u) {
        for (var i = 0; i < TRACKERS.length; i++) if (TRACKERS[i][1].test(u)) return TRACKERS[i][0];
        if (/fonts\.(googleapis|gstatic)\.com/i.test(u)) return 'Google Fonts';
        if (/youtube|ytimg/i.test(u)) return 'YouTube';
        if (/maps\.(googleapis|gstatic)|google\.[a-z.]+\/maps/i.test(u)) return 'Google Maps';
        if (/recaptcha/i.test(u)) return 'Google reCAPTCHA';
        for (var j = 0; j < CMPS.length; j++) if (CMPS[j][1].test(u)) return 'Consent-Tool (' + CMPS[j][0] + ')';
        return host(u);
      };
      var staticEv = F.map(function (f) { return f.ev.join(' '); }).join(' ');
      var grouped = {}, newCritical = false;
      third.forEach(function (u) {
        var l = label(u); (grouped[l] = grouped[l] || []).push(u);
        var critical = /Google|Meta|Hotjar|Clarity|TikTok|LinkedIn|Pinterest|YouTube/.test(l) && !/^Consent/.test(l);
        if (critical && staticEv.indexOf(host(u)) < 0) newCritical = true;
      });
      var keys = Object.keys(grouped).filter(function (k) { return !/^Consent-Tool/.test(k); });
      add('RES_MEASURED', 'Gemessen (Lesezeichen)', 'info', 'Messung: ' + lines.length + ' geladene Dateien, davon ' + third.length + ' von fremden Servern',
        'Gemessen auf ' + (own || 'unbekannter Seite') + '. Wenn Sie den Cookie-Banner vor der Messung noch nicht bedient hatten, zeigt das, was VOR einer Einwilligung lädt.',
        Object.keys(grouped).map(function (k) { return k + ' (' + grouped[k].length + ')'; }));
      if (keys.length) add('RES_THIRDPARTY', 'Gemessen (Lesezeichen)', newCritical ? 'hoch' : 'mittel',
        keys.length + ' fremde(r) Dienst(e) tatsächlich geladen' + (newCritical ? ' – davon welche, die im Quelltext nicht sichtbar waren' : ''),
        'Diese Dienste hat der Browser beim Messen wirklich geladen. Dabei wird die IP-Adresse der Besucher an die Anbieter übertragen. ' +
        'Dienste, die per JavaScript nachgeladen werden (z. B. über den Google Tag Manager), findet nur diese Messung.',
        keys.map(function (k) { return k + ': ' + grouped[k][0] + (grouped[k].length > 1 ? ' (+' + (grouped[k].length - 1) + ')' : ''); }));
    }

    var order = { hoch: 0, mittel: 1, niedrig: 2, info: 3 };
    F.sort(function (a, b) { return order[a.sev] - order[b.sev]; });
    var score = Math.max(0, 100 - F.reduce(function (s, f) { return s + WEIGHT[f.sev]; }, 0));
    var stats = { hoch: 0, mittel: 0, niedrig: 0, info: 0 }; F.forEach(function (f) { stats[f.sev]++; });
    return { score: score, findings: F, stats: stats };
  }
  root.WebsiteCheck = { check: check };
})(typeof window !== 'undefined' ? window : globalThis);
