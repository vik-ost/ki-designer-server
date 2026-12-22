// Bewerbungslog – Web-App. Daten nur lokal (localStorage, mit Fallback im Speicher).
import { CHANNELS, STATUSES, FREE_MONTHLY_LIMIT, validateEntry, canAddEntry, upsertEntry, countForMonth, monthKey,
  todayIso, toCsv, toBackupJson, parseBackupJson, buildReportHtml, dueFollowUps, formatDateDe, escapeHtml, sortEntries, filterByRange } from './core.js';
import { sha256Hex, normalizeCode } from './unlock.js';

// SHA-256-Hashes gültiger Freischaltcodes (Klartext steht NICHT hier; siehe README_LIVE.md / set-code.mjs)
const CODE_HASHES = ['e1167276074508f6d4ef9246e2b9b02873925cb94eac32cec9f6106a5d43690f'];

// ---------- Speicher ----------
const mem = {};
let persistent = true;
const store = {
  get(key, fallback) {
    try { const v = window.localStorage.getItem('bwlog:' + key); return v === null ? fallback : JSON.parse(v); }
    catch { persistent = false; return key in mem ? mem[key] : fallback; }
  },
  set(key, value) {
    mem[key] = value;
    try { window.localStorage.setItem('bwlog:' + key, JSON.stringify(value)); } catch { persistent = false; }
  },
};

const $ = (id) => document.getElementById(id);
let entries = store.get('entries', []);
if (!Array.isArray(entries)) entries = [];
let pro = store.get('pro', false) === true;
const settings = Object.assign({ country: 'DE', name: '', customerNo: '', goal: 0 }, store.get('settings', {}));

function saveAll() { store.set('entries', entries); }

// ---------- UI-Grundlagen ----------
const fill = (sel, opts, def) => { sel.innerHTML = opts.map((o) => `<option${o === def ? ' selected' : ''}>${escapeHtml(o)}</option>`).join(''); };
const form = $('form');
fill(form.channel, CHANNELS, 'Online-Portal');
fill(form.status, STATUSES, 'Beworben');
form.appliedOn.value = todayIso();
$('month').value = monthKey(todayIso());
$('country').value = settings.country; $('pname').value = settings.name; $('pno').value = settings.customerNo; $('goal').value = settings.goal;

function setMsg(el, text, cls = '') { el.className = cls; el.textContent = text; }

function renderBadge() {
  $('badge').textContent = pro ? 'Pro' : 'Gratis';
  $('backupBox').hidden = !pro;
  $('buyBox').hidden = pro;
  const used = countForMonth(entries, monthKey(todayIso()));
  $('counter').textContent = pro ? `Diesen Monat: ${used} Bewerbungen` : `Diesen Monat: ${used} von ${FREE_MONTHLY_LIMIT} gratis`;
}

function render() {
  renderBadge();
  const ym = $('month').value || monthKey(todayIso());
  const q = $('q').value.trim().toLowerCase();
  const list = entries.filter((e) => monthKey(e.appliedOn) === ym && (!q || (e.company + ' ' + e.position).toLowerCase().includes(q)));
  const used = countForMonth(entries, ym);
  const goal = Number(settings.goal) || 0;
  $('stats').textContent = `${used} Bewerbungen im ${ym.slice(5)}/${ym.slice(0, 4)}` + (pro && goal ? ` · Ziel ${goal}: ${used >= goal ? 'erreicht ✓' : 'noch ' + (goal - used)}` : '');
  $('list').innerHTML = list.map((e) => `<div class="entry" data-id="${escapeHtml(e.id)}">
    <div class="head"><strong>${escapeHtml(e.company)}</strong><span class="small muted">${formatDateDe(e.appliedOn)}</span></div>
    <div>${escapeHtml(e.position)}${e.location ? ' · ' + escapeHtml(e.location) : ''}</div>
    <div class="small muted">${escapeHtml(e.channel)} · ${escapeHtml(e.status)}${e.followUpOn ? ' · nachfassen ' + formatDateDe(e.followUpOn) : ''}${e.url ? ` · <a href="${escapeHtml(e.url)}" target="_blank" rel="noopener">Anzeige</a>` : ''}</div>
    <div class="actions"><button type="button" data-act="edit">Bearbeiten</button><button type="button" data-act="del">Löschen</button></div>
  </div>`).join('') || '<p class="muted">Noch keine Einträge in diesem Monat.</p>';
  const due = dueFollowUps(entries, todayIso());
  $('due').hidden = due.length === 0;
  $('due').textContent = due.length ? `Nachfassen fällig: ${due.map((e) => e.company).slice(0, 5).join(', ')}${due.length > 5 ? ' …' : ''}` : '';
}

// ---------- Erfassen / Bearbeiten ----------
form.addEventListener('submit', (ev) => {
  ev.preventDefault();
  const data = Object.fromEntries(new FormData(form).entries());
  if (data.eid) data.id = data.eid;
  delete data.eid;
  const existing = entries.find((e) => e.id === data.id);
  const v = validateEntry({ ...data, createdAt: existing?.createdAt });
  if (!v.ok) return setMsg($('msg'), v.errors.join(', '), 'warn');
  const gate = canAddEntry(entries, v.entry, pro);
  if (!gate.allowed) {
    setMsg($('msg'), `Gratis-Limit erreicht (${gate.used}/${gate.limit} in diesem Monat). Mit Pro (9,99 € einmalig) unbegrenzt – siehe unten. Als Status „Gespeichert“ (Merkliste) kannst du weiter Stellen sichern.`, 'warn');
    return;
  }
  entries = upsertEntry(entries, v.entry); saveAll();
  setMsg($('msg'), 'Gespeichert ✓', 'ok');
  resetForm(); render();
});

function resetForm() {
  form.reset(); form.eid.value = ''; form.appliedOn.value = todayIso();
  $('save').textContent = 'Speichern'; $('cancel').hidden = true;
}
$('cancel').onclick = resetForm;

$('list').addEventListener('click', (ev) => {
  const btn = ev.target.closest('button'); if (!btn) return;
  const id = btn.closest('.entry').dataset.id;
  const e = entries.find((x) => x.id === id); if (!e) return;
  if (btn.dataset.act === 'edit') {
    form.eid.value = e.id;
    for (const k of ['company', 'position', 'location', 'appliedOn', 'channel', 'status', 'workload', 'contact', 'followUpOn', 'url', 'notes']) form[k].value = e[k] || '';
    $('save').textContent = 'Änderung speichern'; $('cancel').hidden = false;
    form.scrollIntoView({ behavior: 'smooth' });
  } else if (btn.dataset.act === 'del') {
    if (btn.dataset.confirm !== '1') { btn.dataset.confirm = '1'; btn.textContent = 'Wirklich löschen?'; return; }
    entries = entries.filter((x) => x.id !== id); saveAll(); render();
  }
});
$('month').addEventListener('change', render);
$('q').addEventListener('input', render);

// ---------- Export ----------
$('csv').onclick = () => { const t = $('csvOut'); t.hidden = false; t.value = toCsv(entries).replace(/^\uFEFF/, ''); t.focus(); t.select(); };

// ---------- Nachweis (Pro) ----------
function saveSettings() {
  Object.assign(settings, { country: $('country').value, name: $('pname').value.trim(), customerNo: $('pno').value.trim(), goal: Number($('goal').value) || 0 });
  store.set('settings', settings);
}
['country', 'pname', 'pno', 'goal'].forEach((id) => $(id).addEventListener('change', () => { saveSettings(); render(); }));

function showReport(html, { printable, note = '' }) {
  $('reportOut').innerHTML = html + note; // HTML stammt aus buildReportHtml/blankTemplate (Nutzerdaten escaped)
  $('print').hidden = !printable;
  $('reportText').hidden = !printable;
  $('reportText').value = printable ? $('reportOut').innerText : '';
  $('report').hidden = false;
  $('report').scrollIntoView({ behavior: 'smooth' });
}

$('makeReport').onclick = () => {
  saveSettings();
  const opts = { country: settings.country, name: settings.name, customerNo: settings.customerNo, monthlyGoal: settings.goal, from: $('from').value, to: $('to').value };
  if (pro) return showReport(buildReportHtml(entries, opts), { printable: true });
  // Gratis-Vorschau: nur die ersten 3 Einträge des Zeitraums, nicht druckbar
  const all = filterByRange(entries, opts.from, opts.to).slice().sort((a, b) => a.appliedOn.localeCompare(b.appliedOn));
  const shown = all.slice(0, 3);
  const rest = all.length - shown.length;
  const html = buildReportHtml(shown, opts).replace(/Anzahl (Bewerbungen|Arbeitsbemühungen): \d+/, `Anzahl $1: ${all.length}`);
  const note = `<div class="preview-note"><strong>Vorschau (Gratis)</strong> – ${rest > 0 ? `${rest} weitere Einträge sind ausgeblendet. ` : ''}Den vollständigen, druckfertigen Nachweis bekommst du mit <a href="#pro">Pro für 9,99 € einmalig</a>.</div>`;
  showReport(html, { printable: false, note });
};

// ---------- Leere Vorlage (gratis) ----------
export function blankTemplate(country, rows) {
  const ch = country === 'CH';
  const head = ch ? ['Nr.', 'Datum', 'Arbeitgeber / Ort', 'Kontaktperson', 'Stelle', 'Art (schriftl./pers./tel.)', 'Pensum', 'Ergebnis']
    : ['Nr.', 'Datum', 'Arbeitgeber', 'Stelle / Ort', 'Bewerbungsweg', 'Ergebnis'];
  const body = Array.from({ length: rows }, (_, i) => `<tr><td>${i + 1}</td>${'<td></td>'.repeat(head.length - 1)}</tr>`).join('');
  return `<h1>${ch ? 'Nachweis der persönlichen Arbeitsbemühungen' : 'Nachweis der Eigenbemühungen'}</h1>
<p>Name: ______________________ &nbsp; ${ch ? 'Personennummer' : 'Kundennummer / BG-Nummer'}: ______________ &nbsp; Monat: __________</p>
<table class="blank"><thead><tr>${head.map((h) => `<th>${h}</th>`).join('')}</tr></thead><tbody>${body}</tbody></table>
<p class="sig">${ch ? '' : 'Ich versichere die Richtigkeit der Angaben.<br><br>'}__________________________ &nbsp;&nbsp; __________________________<br>Ort, Datum &nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp; Unterschrift</p>
<p class="hint">Kostenlose Vorlage von Bewerbungslog. Kein amtliches Formular – maßgeblich sind die Vorgaben deiner Behörde.</p>`;
}
$('makeTemplate').onclick = () => {
  const rows = Math.min(30, Math.max(5, Number($('tplRows').value) || 12));
  showReport(blankTemplate($('tplCountry').value, rows), { printable: true });
};
$('print').onclick = () => {
  document.body.classList.add('printing');
  try { window.print(); } catch { /* in eingebetteter Ansicht evtl. gesperrt – Hinweis steht auf der Seite */ }
  setTimeout(() => document.body.classList.remove('printing'), 500);
};
$('closeReport').onclick = () => { $('report').hidden = true; };

// ---------- Kauf & Freischaltung ----------
$('consent').addEventListener('change', (ev) => {
  const ok = ev.target.checked;
  $('buy').classList.toggle('disabled', !ok);
  $('buy').setAttribute('aria-disabled', String(!ok));
  $('buyHint').textContent = ok ? 'Du wirst zu Stripe weitergeleitet. Der Freischaltcode erscheint direkt nach der Zahlung.' : 'Bitte zuerst das Häkchen setzen.';
});
$('buy').addEventListener('click', (ev) => { if (!$('consent').checked) ev.preventDefault(); });

$('unlock').addEventListener('submit', async (ev) => {
  ev.preventDefault();
  const code = normalizeCode($('code').value);
  if (!code) return setMsg($('unlockMsg'), 'Bitte Code eingeben.', 'warn');
  const h = sha256Hex(code);
  if (CODE_HASHES.includes(h)) {
    pro = true; store.set('pro', true);
    setMsg($('unlockMsg'), 'Pro ist freigeschaltet – danke! ✓', 'ok');
    render();
  } else {
    setMsg($('unlockMsg'), 'Code nicht gültig. Bitte genau so eingeben, wie er nach der Zahlung angezeigt wurde.', 'warn');
  }
});

$('backup').onclick = () => { const t = $('backupOut'); t.hidden = false; t.value = toBackupJson(entries, settings); t.focus(); t.select(); };
$('restore').onclick = () => {
  const r = parseBackupJson($('restoreIn').value);
  if (!r.ok) return setMsg($('restoreMsg'), r.error, 'warn');
  const byId = new Map(entries.map((e) => [e.id, e]));
  r.entries.forEach((e) => byId.set(e.id, e));
  entries = sortEntries([...byId.values()]); saveAll(); render();
  setMsg($('restoreMsg'), `${r.entries.length} Einträge eingespielt${r.skipped ? `, ${r.skipped} übersprungen` : ''}.`, 'ok');
};

if (pro) setMsg($('unlockMsg'), 'Pro ist in diesem Browser aktiv ✓', 'ok');
store.get('probe', null); store.set('probe', 1);
$('storage-warn').hidden = persistent;
render();
