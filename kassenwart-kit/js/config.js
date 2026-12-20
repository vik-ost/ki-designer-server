/* Kassenwart-Kit – Live-Konfiguration (Beta). Nur öffentliche Werte. */
window.KK_CONFIG = {
  FREE_LIMIT: 5,          // kostenlose Bestätigungen pro Kalenderjahr (je Browser)
  FREE_SEPA_LIMIT: 5,     // kostenlose Lastschriften pro Datei
  PASS_DAYS: 365,         // Pass gilt 12 Monate ab Eingabe des Schlüssels
  BUY_LINKS: {
    saison:   'https://buy.stripe.com/dRm7sNcgC7yHans3rAg7e08',
    komplett: 'https://buy.stripe.com/cNi3cx6Wi1aj9jo3rAg7e09',
  },
  // SHA-256 der Lizenzschlüssel (Klartext steht nicht im Code)
  KEY_HASHES: {
    '85e23ea8203105e76003348bc54ffcf8dd903fe0826d4b0fd1acf7c1afbcc671': 'saison',
    '1bf4021f2f1273bba04bb57975fe5fbfa4eaf27a579b0719035431fa83252b44': 'komplett',
  },
};
