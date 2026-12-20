// Kernlogik von "Bewerbungslog" – reine Funktionen ohne Browser-APIs,
// damit sie mit Node (node --test) geprüft werden können.

export const CHANNELS = ['Online-Portal', 'E-Mail', 'Post', 'Persönlich', 'Telefonisch', 'Initiativ'];
export const WORKLOADS = ['', 'Vollzeit', 'Teilzeit'];
export const COUNTRIES = ['DE', 'CH'];
export const STATUSES = ['Gespeichert', 'Beworben', 'Eingangsbestätigung', 'Vorstellungsgespräch', 'Absage', 'Zusage', 'Zurückgezogen'];

// Freemium-Grenze: so viele Bewerbungen pro Kalendermonat gratis.
export const FREE_MONTHLY_LIMIT = 10;

const MAX_LEN = { company: 200, position: 200, location: 120, url: 2000, contact: 200, notes: 2000 };

function clean(value, max) {
  if (value === undefined || value === null) return '';
  return String(value).replace(/\s+/g, ' ').trim().slice(0, max);
}

export function isIsoDate(s) {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(s + 'T00:00:00Z');
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

export function todayIso(now = new Date()) {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function monthKey(isoDate) {
  return isoDate.slice(0, 7); // "YYYY-MM"
}

/** Normalisiert und prüft einen Eintrag. Gibt {ok, entry, errors} zurück. */
export function validateEntry(input, { now = new Date(), idGen } = {}) {
  const errors = [];
  const entry = {
    id: input.id || (idGen ? idGen() : `b_${now.getTime()}_${Math.random().toString(36).slice(2, 8)}`),
    appliedOn: clean(input.appliedOn, 10) || todayIso(now),
    company: clean(input.company, MAX_LEN.company),
    position: clean(input.position, MAX_LEN.position),
    location: clean(input.location, MAX_LEN.location),
    channel: CHANNELS.includes(input.channel) ? input.channel : 'Online-Portal',
    status: STATUSES.includes(input.status) ? input.status : 'Beworben',
    url: clean(input.url, MAX_LEN.url),
    contact: clean(input.contact, MAX_LEN.contact),
    notes: input.notes ? String(input.notes).trim().slice(0, MAX_LEN.notes) : '',
    workload: WORKLOADS.includes(input.workload) ? input.workload : '',
    followUpOn: clean(input.followUpOn, 10),
    createdAt: input.createdAt || now.toISOString(),
    updatedAt: now.toISOString(),
  };
  if (!entry.company) errors.push('Firma fehlt');
  if (!entry.position) errors.push('Stelle fehlt');
  if (!isIsoDate(entry.appliedOn)) errors.push('Bewerbungsdatum ungültig');
  if (entry.followUpOn && !isIsoDate(entry.followUpOn)) errors.push('Wiedervorlage-Datum ungültig');
  if (entry.url && !/^https?:\/\//i.test(entry.url)) entry.url = '';
  return { ok: errors.length === 0, entry, errors };
}

/** Anzahl Bewerbungen (Status != "Gespeichert") je Monat. */
export function countForMonth(entries, ym) {
  return entries.filter((e) => e.status !== 'Gespeichert' && monthKey(e.appliedOn) === ym).length;
}

/**
 * Darf ein neuer/geänderter Eintrag gespeichert werden?
 * "Gespeichert" (Merkliste) zählt nicht gegen das Limit.
 */
export function canAddEntry(entries, newEntry, isPro) {
  if (isPro) return { allowed: true };
  if (newEntry.status === 'Gespeichert') return { allowed: true };
  const ym = monthKey(newEntry.appliedOn);
  const others = entries.filter((e) => e.id !== newEntry.id);
  const used = countForMonth(others, ym);
  if (used >= FREE_MONTHLY_LIMIT) {
    return { allowed: false, used, limit: FREE_MONTHLY_LIMIT, reason: 'limit' };
  }
  return { allowed: true, used, limit: FREE_MONTHLY_LIMIT };
}

export function upsertEntry(entries, entry) {
  const idx = entries.findIndex((e) => e.id === entry.id);
  const copy = entries.slice();
  if (idx >= 0) copy[idx] = { ...copy[idx], ...entry, createdAt: copy[idx].createdAt };
  else copy.push(entry);
  return sortEntries(copy);
}

export function sortEntries(entries) {
  return entries.slice().sort((a, b) => (a.appliedOn < b.appliedOn ? 1 : a.appliedOn > b.appliedOn ? -1 : (b.createdAt || '').localeCompare(a.createdAt || '')));
}

export function filterByRange(entries, from, to) {
  return entries.filter((e) => e.status !== 'Gespeichert' && (!from || e.appliedOn >= from) && (!to || e.appliedOn <= to));
}

/** Fällige Wiedervorlagen (heute oder früher), nur offene Bewerbungen. */
export function dueFollowUps(entries, today) {
  const closed = new Set(['Absage', 'Zusage', 'Zurückgezogen']);
  return entries.filter((e) => e.followUpOn && e.followUpOn <= today && !closed.has(e.status));
}

export function formatDateDe(iso) {
  if (!isIsoDate(iso)) return '';
  const [y, m, d] = iso.split('-');
  return `${d}.${m}.${y}`;
}

// ---------- CSV-Export (immer frei: Nutzerdaten werden nie "als Geisel" gehalten) ----------

function csvCell(v) {
  let s = v === undefined || v === null ? '' : String(v);
  // Schutz gegen CSV-/Formel-Injection in Excel
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
  if (/[";\n\r]/.test(s)) s = '"' + s.replace(/"/g, '""') + '"';
  return s;
}

export function toCsv(entries) {
  const header = ['Datum', 'Firma', 'Stelle', 'Ort', 'Pensum', 'Bewerbungsweg', 'Status', 'Ansprechpartner', 'Link', 'Notizen'];
  const rows = entries.map((e) => [formatDateDe(e.appliedOn), e.company, e.position, e.location, e.workload, e.channel, e.status, e.contact, e.url, e.notes]);
  // Semikolon + BOM: öffnet sich in deutschem Excel korrekt
  return '\uFEFF' + [header, ...rows].map((r) => r.map(csvCell).join(';')).join('\r\n') + '\r\n';
}

// ---------- Backup ----------

export function toBackupJson(entries, settings) {
  return JSON.stringify({ app: 'bewerbungslog', version: 1, exportedAt: new Date().toISOString(), entries, settings }, null, 2);
}

export function parseBackupJson(text) {
  let data;
  try { data = JSON.parse(text); } catch { return { ok: false, error: 'Datei ist kein gültiges JSON' }; }
  if (!data || data.app !== 'bewerbungslog' || !Array.isArray(data.entries)) return { ok: false, error: 'Keine Bewerbungslog-Sicherung' };
  const entries = [];
  for (const raw of data.entries) {
    const r = validateEntry(raw, { now: new Date(raw.updatedAt || Date.now()) });
    if (r.ok) entries.push(r.entry);
  }
  return { ok: true, entries: sortEntries(entries), skipped: data.entries.length - entries.length };
}

// ---------- Nachweis-Bericht (Pro) ----------

export function escapeHtml(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

/** Erzeugt das HTML-Fragment (Tabelle) für den druckbaren Nachweis. */
export function buildReportHtml(entries, opts = {}) {
  return opts.country === 'CH' ? buildReportHtmlCH(entries, opts) : buildReportHtmlDE(entries, opts);
}

// Bewerbungsweg -> Kategorien des Schweizer RAV-Formulars (schriftlich / persönlich / telefonisch)
export function channelToCH(channel) {
  if (channel === 'Persönlich') return 'persönlich';
  if (channel === 'Telefonisch') return 'telefonisch';
  return 'schriftlich';
}

/** Schweiz: "Nachweis der persönlichen Arbeitsbemühungen" (RAV), Einreichung bis zum 5. des Folgemonats. */
function buildReportHtmlCH(entries, { name = '', customerNo = '', from = '', to = '' } = {}) {
  const list = filterByRange(entries, from, to).slice().sort((a, b) => a.appliedOn.localeCompare(b.appliedOn));
  const rows = list.map((e, i) => `<tr><td>${i + 1}</td><td>${formatDateDe(e.appliedOn)}</td><td>${escapeHtml(e.company)}${e.location ? '<br><small>' + escapeHtml(e.location) + '</small>' : ''}</td><td>${escapeHtml(e.contact)}</td><td>${escapeHtml(e.position)}</td><td>${channelToCH(e.channel)}</td><td>${escapeHtml(e.workload)}</td><td>${escapeHtml(e.status)}</td></tr>`).join('');
  return `<h1>Nachweis der persönlichen Arbeitsbemühungen</h1>
<p>Name: ${escapeHtml(name) || '______________________'} &nbsp; Personennummer: ${escapeHtml(customerNo) || '______________'}</p>
<p>Zeitraum: ${formatDateDe(from) || 'Anfang'} – ${formatDateDe(to) || 'heute'} &nbsp; Anzahl Arbeitsbemühungen: ${list.length}</p>
<table><thead><tr><th>Nr.</th><th>Datum</th><th>Arbeitgeber / Ort</th><th>Kontaktperson</th><th>Stelle</th><th>Art</th><th>Pensum</th><th>Ergebnis</th></tr></thead><tbody>${rows || '<tr><td colspan="8">Keine Arbeitsbemühungen im Zeitraum</td></tr>'}</tbody></table>
<p class="sig">__________________________ &nbsp;&nbsp; __________________________<br>Ort, Datum &nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp; Unterschrift</p>
<p class="hint">Selbst erstellte Übersicht als Beilage/Vorlage. Kein amtliches Formular; massgeblich sind das offizielle Formular bzw. die eServices von arbeit.swiss und die Vorgaben Ihres RAV. Einreichung bis spätestens am 5. des Folgemonats.</p>`;
}

function buildReportHtmlDE(entries, { name = '', customerNo = '', from = '', to = '', monthlyGoal = 0 } = {}) {
  const list = filterByRange(entries, from, to).slice().sort((a, b) => a.appliedOn.localeCompare(b.appliedOn));
  const rows = list.map((e, i) => `<tr><td>${i + 1}</td><td>${formatDateDe(e.appliedOn)}</td><td>${escapeHtml(e.company)}</td><td>${escapeHtml(e.position)}${e.location ? '<br><small>' + escapeHtml(e.location) + '</small>' : ''}</td><td>${escapeHtml(e.channel)}</td><td>${escapeHtml(e.status)}</td></tr>`).join('');
  const goalLine = monthlyGoal > 0 ? `<p>Vereinbartes Ziel: ${Number(monthlyGoal)} Bewerbungen pro Monat</p>` : '';
  return `<h1>Nachweis der Eigenbemühungen</h1>
<p>Name: ${escapeHtml(name) || '______________________'} &nbsp; Kundennummer / BG-Nummer: ${escapeHtml(customerNo) || '______________'}</p>
<p>Zeitraum: ${formatDateDe(from) || 'Anfang'} – ${formatDateDe(to) || 'heute'} &nbsp; Anzahl Bewerbungen: ${list.length}</p>
${goalLine}
<table><thead><tr><th>Nr.</th><th>Datum</th><th>Arbeitgeber</th><th>Stelle / Ort</th><th>Bewerbungsweg</th><th>Ergebnis</th></tr></thead><tbody>${rows || '<tr><td colspan="6">Keine Bewerbungen im Zeitraum</td></tr>'}</tbody></table>
<p class="sig">Ich versichere die Richtigkeit der Angaben.<br><br>__________________________ &nbsp;&nbsp; __________________________<br>Ort, Datum &nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp; Unterschrift</p>
<p class="hint">Selbst erstellte Übersicht. Kein amtliches Formular; maßgeblich sind die Vorgaben in Ihrem Kooperationsplan bzw. Ihrer Eingliederungsvereinbarung. Belege (z. B. Bestätigungs-Mails) bitte gesondert aufbewahren.</p>`;
}

// ---------- Stellenanzeige erkennen ----------

/**
 * Wertet die rohen Seitendaten aus (JSON-LD-Strings, Meta-Tags, Titel),
 * die das Injektionsskript liefert. Nutzt das schema.org-Format "JobPosting",
 * das Jobbörsen für Google Jobs ausliefern – daher kaum seitenspezifische Wartung.
 */
export function parseJobPage(raw) {
  const result = { company: '', position: '', location: '', url: raw?.url || '', source: 'none' };
  const blocks = Array.isArray(raw?.jsonLd) ? raw.jsonLd : [];
  for (const text of blocks) {
    let data;
    try { data = JSON.parse(text); } catch { continue; }
    const job = findJobPosting(data);
    if (job) {
      result.position = clean(stripTags(job.title), MAX_LEN.position);
      const org = Array.isArray(job.hiringOrganization) ? job.hiringOrganization[0] : job.hiringOrganization;
      result.company = clean(typeof org === 'string' ? org : org?.name, MAX_LEN.company);
      result.location = clean(extractLocation(job.jobLocation), MAX_LEN.location);
      result.source = 'jsonld';
      return result;
    }
  }
  // Fallback: og:title / Seitentitel ("Stelle - Firma | Portal")
  const title = clean(raw?.ogTitle || raw?.title, 400);
  if (title) {
    const parts = title.split(/\s+[|–—-]\s+/).map((p) => p.trim()).filter(Boolean);
    result.position = clean(parts[0], MAX_LEN.position);
    if (parts.length >= 3) result.company = clean(parts[1], MAX_LEN.company);
    result.source = 'title';
  }
  return result;
}

function stripTags(s) {
  return s ? String(s).replace(/<[^>]*>/g, ' ') : '';
}

function findJobPosting(node, depth = 0) {
  if (!node || depth > 6) return null;
  if (Array.isArray(node)) {
    for (const n of node) { const f = findJobPosting(n, depth + 1); if (f) return f; }
    return null;
  }
  if (typeof node !== 'object') return null;
  const type = node['@type'];
  if (type === 'JobPosting' || (Array.isArray(type) && type.includes('JobPosting'))) return node;
  if (node['@graph']) return findJobPosting(node['@graph'], depth + 1);
  return null;
}

function extractLocation(loc) {
  const first = Array.isArray(loc) ? loc[0] : loc;
  const addr = first?.address;
  if (!addr) return '';
  if (typeof addr === 'string') return addr;
  return [addr.addressLocality, addr.addressRegion].filter(Boolean).join(', ');
}

// ---------- Monats-Fristerinnerung (Pro) ----------

/**
 * Liefert einen Erinnerungstext, wenn der Nachweis des Vormonats fällig ist, sonst null.
 * CH: Einreichung bis zum 5. des Folgemonats (RAV) -> Erinnerung am 1.–4.
 * DE: keine feste Frist; Erinnerung am 1.–3., die Monatsübersicht zu erstellen.
 * Nicht erneut, wenn der Nachweis für den Vormonat schon erzeugt wurde (lastReportMonth).
 */
export function monthlyReminder(todayIsoStr, country, lastReportMonth = '') {
  const [y, m, d] = todayIsoStr.split('-').map(Number);
  const prev = m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`;
  if (lastReportMonth === prev) return null;
  if (country === 'CH' && d >= 1 && d <= 4) return { month: prev, text: `Nachweis der Arbeitsbemühungen für ${prev} bis zum 5. beim RAV einreichen.` };
  if (country !== 'CH' && d >= 1 && d <= 3) return { month: prev, text: `Monatsübersicht ${prev} für Jobcenter/Agentur erstellen.` };
  return null;
}
