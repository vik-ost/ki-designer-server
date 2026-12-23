(function () {
  "use strict";
  var $ = function (id) { return document.getElementById(id); };
  var store = {
    get: function (k) { try { return window.localStorage.getItem(k); } catch (e) { return null; } },
    set: function (k, v) { try { window.localStorage.setItem(k, v); } catch (e) { /* Speicher gesperrt – egal */ } }
  };

  // ---------- Rechtstexte per Anker öffnen ----------
  function openHash() {
    var el = location.hash && document.getElementById(location.hash.slice(1));
    if (el && el.tagName === "DETAILS") el.open = true;
  }
  window.addEventListener("hashchange", openHash);
  openHash();


  // ---------- Gratis-Werkzeuge (ohne Freischaltung) ----------
  function freeTools() {
    function v(id) { var el = document.getElementById(id); return el ? el.value.trim() : ""; }
    function n(id) { var x = parseFloat(v(id).replace(",", ".")); return isNaN(x) ? null : x; }
    function add(box, txt, cls) { var p = document.createElement("div"); p.textContent = txt; if (cls) p.className = cls; box.appendChild(p); }
    function check() {
      var out = $("c-out"), w = v("c-wohn"), wp = n("c-wp"), wr = n("c-wr");
      out.innerHTML = "";
      if (!w) { out.textContent = "Wohnsituation wählen …"; return; }
      var head = document.createElement("b");
      head.textContent = w === "miete" ? "Ja – Erlaubnis beim Vermieter beantragen."
        : w === "weg" ? "Ja – Gestattung bei der WEG-Verwaltung beantragen."
        : "Keine Erlaubnis von Vermieter oder WEG nötig.";
      out.appendChild(head);
      if (w === "miete") add(out, "Du hast einen Anspruch nach § 554 Abs. 1 Nr. 4 BGB; ablehnen darf der Vermieter nur, wenn es ihm unzumutbar ist. Schriftlich beantragen und Antwort abwarten.");
      if (w === "weg") add(out, "Anspruch nach § 20 Abs. 2 Nr. 5 WEG; laut Verbraucherzentrale reicht ein Mehrheitsbeschluss. Antrag an die Verwaltung für die Tagesordnung.");
      if (v("c-denk") === "ja") add(out, "Denkmalschutz kann laut Verbraucherzentrale ein Hinderungsgrund sein – vorab bei der Denkmalschutzbehörde nachfragen.", "warn");
      if (wr !== null && wr > 800) add(out, "Achtung: " + wr + " W Wechselrichter liegt über der Grenze von 800 W.", "warn");
      if (wp !== null && wp > 2000) add(out, "Achtung: " + wp + " Wp liegt über der Grenze von 2.000 Wp.", "warn");
      else if (wp !== null && wp > 960) add(out, "Über 960 Wp reicht laut Verbraucherzentrale kein Schukostecker – Einspeisesteckdose durch Elektrofachkraft einplanen.", "warn");
      else if (wp !== null && wp > 0) add(out, wp + " Wp: Schukostecker laut Verbraucherzentrale zulässig (Norm DIN VDE V 0126-95).");
      add(out, "In jedem Fall: innerhalb eines Monats nach Inbetriebnahme im Marktstammdatenregister registrieren.");
      if (w !== "haus") add(out, "Den fertigen Antrag zum Ausfüllen gibt es im Startpaket (unten).");
    }
    function frist() {
      var out = $("f-out"), d = v("f-datum");
      if (!d) { out.textContent = "Datum wählen – du siehst sofort deine Frist im Marktstammdatenregister."; return; }
      var s = new Date(d + "T12:00:00"), f = new Date(s); f.setMonth(f.getMonth() + 1);
      var rest = Math.ceil((f - new Date()) / 864e5);
      out.innerHTML = "";
      var b = document.createElement("b");
      b.textContent = "Spätestens bis " + f.toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit", year: "numeric" }) + " registrieren" + (rest >= 0 ? " (noch " + rest + " Tage)." : " – Frist vorbei, bitte sofort nachholen.");
      out.appendChild(b);
      add(out, "Du brauchst: Inbetriebnahmedatum, Modulleistung, Wechselrichterleistung, Zählernummer (laut ADAC). Die Ausfüllhilfe mit Datenzettel steckt im Startpaket.");
    }
    ["c-wohn", "c-denk", "c-wp", "c-wr"].forEach(function (id) { var el = $(id); if (el) { el.addEventListener("input", check); el.addEventListener("change", check); } });
    var fd = $("f-datum"); if (fd) { fd.addEventListener("input", frist); fd.addEventListener("change", frist); }
    if ($("c-out")) check();
    if ($("f-out")) frist();
  }
  freeTools();

  // Mobile Kaufleiste ausblenden, solange der Kaufbereich sichtbar ist oder freigeschaltet wurde
  (function () {
    var bar = $("stickybar"), kauf = $("kaufen");
    if (!bar || !kauf || !("IntersectionObserver" in window)) return;
    new IntersectionObserver(function (es) {
      es.forEach(function (e) { bar.classList.toggle("hide", e.isIntersecting || !$("premium").hidden); });
    }).observe(kauf);
  })();

  // ---------- Kauf-Link erst nach Pflicht-Häkchen ----------
  var buy = $("buy"), consent = $("consent");
  function gate() {
    if (consent.checked) {
      buy.href = buy.getAttribute("data-href");
      buy.classList.remove("disabled"); buy.removeAttribute("aria-disabled");
      $("buy-hint").textContent = "Die Bezahlseite öffnet sich in einem neuen Tab.";
    } else {
      buy.removeAttribute("href");
      buy.classList.add("disabled"); buy.setAttribute("aria-disabled", "true");
      $("buy-hint").textContent = "Bitte zuerst das Häkchen setzen.";
    }
  }
  consent.addEventListener("change", gate);
  buy.addEventListener("click", function (e) { if (!consent.checked) { e.preventDefault(); $("buy-hint").textContent = "Bitte zuerst das Häkchen setzen."; } });
  gate();

  // ---------- Entschlüsseln ----------
  function b64(s) { var bin = atob(s), u = new Uint8Array(bin.length); for (var i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return u; }
  function norm(c) { return (c || "").toUpperCase().replace(/[^A-Z0-9]/g, ""); }

  function decrypt(code) {
    var E = window.BKW_ENC;
    if (!E || !window.crypto || !crypto.subtle) return Promise.reject(new Error("nocrypto"));
    return crypto.subtle.importKey("raw", new TextEncoder().encode(norm(code)), "PBKDF2", false, ["deriveKey"])
      .then(function (base) {
        return crypto.subtle.deriveKey({ name: "PBKDF2", salt: b64(E.salt), iterations: E.iter, hash: "SHA-256" },
          base, { name: "AES-GCM", length: 256 }, false, ["decrypt"]);
      })
      .then(function (key) { return crypto.subtle.decrypt({ name: "AES-GCM", iv: b64(E.iv) }, key, b64(E.ct)); })
      .then(function (buf) { return new TextDecoder().decode(buf); });
  }

  function showPremium(html, code, silent) {
    var p = $("premium");
    p.innerHTML = html; p.hidden = false;
    store.set("bkw_code", code);
    var m = $("unlock-msg");
    m.className = "msg ok"; m.textContent = "Freigeschaltet – viel Erfolg mit deinem Balkonkraftwerk! Inhalte unten.";
    initTools();
    if (!silent) p.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  $("unlock").addEventListener("submit", function (e) {
    e.preventDefault();
    var code = $("code").value, m = $("unlock-msg");
    m.className = "msg"; m.textContent = "Prüfe Code …";
    decrypt(code).then(function (html) { showPremium(html, code); })
      .catch(function (err) {
        m.className = "msg err";
        m.textContent = err && err.message === "nocrypto"
          ? "Dein Browser unterstützt die Freischaltung nicht. Bitte einen aktuellen Browser nutzen."
          : "Code nicht erkannt. Bitte genau so eingeben, wie Stripe ihn angezeigt hat (Bindestriche egal).";
      });
  });

  var saved = store.get("bkw_code");
  if (saved) decrypt(saved).then(function (h) { $("code").value = saved; showPremium(h, saved, true); }).catch(function () {});

  // ---------- Werkzeuge im Premium-Bereich ----------
  function val(id) { var el = $(id); return el ? el.value.trim() : ""; }
  function num(id) { var v = parseFloat(val(id).replace(",", ".")); return isNaN(v) ? null : v; }
  function de(d) { return d.toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit", year: "numeric" }); }
  function fmt(v, n) { return v.toLocaleString("de-DE", { minimumFractionDigits: n || 0, maximumFractionDigits: n || 0 }); }
  function bind(ids, fn) { ids.forEach(function (id) { var el = $(id); if (el) { el.addEventListener("input", fn); el.addEventListener("change", fn); } }); fn(); }

  function initTools() {
    // Checkliste
    var boxes = document.querySelectorAll("[data-todo]");
    var done = {}; try { done = JSON.parse(store.get("bkw_todo") || "{}"); } catch (e) { done = {}; }
    function stand() {
      var n = 0; boxes.forEach(function (b) { if (b.checked) n++; });
      $("todo-stand").textContent = n + " von " + boxes.length + " Schritten erledigt.";
    }
    boxes.forEach(function (b) {
      b.checked = !!done[b.dataset.todo];
      b.addEventListener("change", function () { done[b.dataset.todo] = b.checked; store.set("bkw_todo", JSON.stringify(done)); stand(); });
    });
    stand();

    // Musterschreiben
    bind(["b-art", "b-name", "b-adr", "b-empf", "b-empfadr", "b-lage", "b-ort", "b-wp", "b-wr", "b-bef", "b-frist"], brief);
    $("b-copy").addEventListener("click", function () {
      var t = $("b-out"), msg = $("b-msg");
      function fallback() { t.focus(); t.select(); try { document.execCommand("copy"); msg.textContent = "Kopiert."; } catch (e) { msg.textContent = "Text ist markiert – jetzt kopieren (Strg+C bzw. lange tippen)."; } }
      try {
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(t.value).then(function () { msg.textContent = "Kopiert."; }, fallback);
        } else fallback();
      } catch (e) { fallback(); }
    });

    // MaStR
    bind(["m-datum", "m-wp", "m-wr", "m-zaehler", "m-sp"], mastr);
    // Rechner
    bind(["r-kwh", "r-ev", "r-ct", "r-preis"], rechner);
  }

  function brief() {
    var weg = val("b-art") === "weg";
    var heute = new Date(), frist = new Date(heute.getTime() + (num("b-frist") || 14) * 864e5);
    var x = function (id, ph) { return val(id) || ph; };
    var t = [];
    t.push(x("b-name", "[Dein Name]"), x("b-adr", "[Deine Anschrift]"), "");
    t.push(x("b-empf", weg ? "[Name der Hausverwaltung]" : "[Name Vermieter/in]"), x("b-empfadr", "[Anschrift]"), "");
    t.push(de(heute), "");
    if (weg) {
      t.push("Betreff: Antrag auf Gestattung eines Steckersolargeräts (Balkonkraftwerk) nach § 20 Abs. 2 Nr. 5 WEG – Wohnung " + x("b-lage", "[Lage der Wohnung]"), "");
      t.push("Sehr geehrte Damen und Herren,", "");
      t.push("als Eigentümer/in der Wohnung " + x("b-lage", "[Lage]") + " möchte ich ein steckerfertiges Solargerät (Balkonkraftwerk) betreiben. Nach § 20 Abs. 2 Nr. 5 WEG kann jede/r Wohnungseigentümer/in angemessene bauliche Veränderungen verlangen, die der Stromerzeugung durch Steckersolargeräte dienen.", "");
      t.push("Ich beantrage daher, mir die Anbringung und den Betrieb zu gestatten, und bitte Sie, den Antrag auf die Tagesordnung der nächsten Eigentümerversammlung zu setzen.", "");
    } else {
      t.push("Betreff: Antrag auf Erlaubnis für ein Steckersolargerät (Balkonkraftwerk) nach § 554 Abs. 1 Nr. 4 BGB – Wohnung " + x("b-lage", "[Lage der Wohnung]"), "");
      t.push("Sehr geehrte Damen und Herren,", "");
      t.push("ich möchte in meiner Mietwohnung " + x("b-lage", "[Lage]") + " ein steckerfertiges Solargerät (Balkonkraftwerk) betreiben und bitte Sie um Ihre Erlaubnis. Nach § 554 Abs. 1 Nr. 4 BGB können Mieter verlangen, dass der Vermieter bauliche Veränderungen erlaubt, die der Stromerzeugung durch Steckersolargeräte dienen.", "");
    }
    t.push("Angaben zum Gerät:");
    t.push("- Modulleistung gesamt: " + (val("b-wp") ? val("b-wp") + " Wp" : "[Wp]"));
    t.push("- Wechselrichter: höchstens " + x("b-wr", "800") + " W");
    t.push("- Montageort: " + x("b-ort", "[z. B. Innenseite Balkongeländer]"));
    t.push("- Befestigung: " + x("b-bef", "[Art der Befestigung]"));
    t.push("- Anschluss über eine vorhandene Steckdose der Wohnung; die Registrierung im Marktstammdatenregister übernehme ich.", "");
    t.push("Die Montage erfolgt nach Herstellerangaben und sturmsicher. " + (weg
      ? "Die Kosten der Anbringung, des Betriebs und eines späteren Rückbaus trage ich."
      : "Bei Auszug baue ich das Gerät auf meine Kosten zurück und stelle den ursprünglichen Zustand wieder her.") +
      " Auf Wunsch weise ich eine Haftpflichtversicherung nach, die den Betrieb abdeckt. Vorgaben zur Ausführung (z. B. Befestigung oder Farbe der Halterung) berücksichtige ich gern.", "");
    t.push("Ich bitte um Ihre schriftliche " + (weg ? "Rückmeldung" : "Erlaubnis") + " bis zum " + de(frist) + ".", "");
    t.push("Mit freundlichen Grüßen", "", x("b-name", "[Dein Name]"));
    $("b-out").value = t.join("\n");
  }

  function mastr() {
    var out = $("m-out"), d = val("m-datum");
    if (!d) { out.textContent = "Datum eintragen, dann erscheint hier deine Frist."; return; }
    var start = new Date(d + "T12:00:00"), frist = new Date(start);
    frist.setMonth(frist.getMonth() + 1);
    var rest = Math.ceil((frist - new Date()) / 864e5);
    out.innerHTML = "";
    var lines = [
      "Registrieren spätestens bis: " + de(frist) + (rest >= 0 ? " (noch " + rest + " Tage)" : " – Frist vorbei, bitte sofort nachholen!"),
      "Inbetriebnahme: " + de(start),
      "Modulleistung: " + (val("m-wp") ? val("m-wp") + " Wp" : "– bitte eintragen"),
      "Wechselrichterleistung: " + (val("m-wr") ? val("m-wr") + " W" : "– bitte eintragen"),
      "Zählernummer: " + (val("m-zaehler") || "– bitte eintragen"),
      val("m-sp") === "ja" ? "Speicher: im Register zusätzlich angeben (eigene Abfragen)." : "Speicher: keiner."
    ];
    lines.forEach(function (l, i) { var p = document.createElement(i === 0 ? "b" : "div"); p.textContent = l; out.appendChild(p); });
  }

  function rechner() {
    var kwh = num("r-kwh"), ev = num("r-ev"), ct = num("r-ct"), preis = num("r-preis"), out = $("r-out");
    if (kwh === null || ev === null || ct === null) { out.textContent = "Jahresertrag (aus PVGIS), Eigenverbrauch und Strompreis eintragen …"; return; }
    var eigen = kwh * ev / 100, eur = eigen * ct / 100;
    var s = "Selbst genutzt: " + fmt(eigen) + " kWh/Jahr → Ersparnis ca. " + fmt(eur, 2) + " € pro Jahr.";
    if (preis !== null && eur > 0) s += " Amortisation nach ca. " + fmt(preis / eur, 1) + " Jahren; nach 20 Jahren ca. " + fmt(eur * 20 - preis) + " € Überschuss (bei gleichbleibendem Strompreis).";
    out.textContent = s;
  }
})();
