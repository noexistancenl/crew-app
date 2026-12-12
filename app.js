/* No Existance Crew: de band-app.
   Leest de bestanden uit het privé-project op GitHub (marketing/) met een eigen sleutel per telefoon.
   De app zelf bevat geen gegevens. */
'use strict';

const CFG = { owner: 'noexistancenl', repo: 'no-existance', branch: 'main' };
const M = 'marketing/';
const NAMEN = ['Jarno', 'Joey', 'Sam', 'Martin', 'Noah'];
const LS = { token: 'ne_token', naam: 'ne_naam', cache: 'ne_cache:' };
const DOCS = [
  { path: M + 'CONTENTPLAN.md', titel: 'Posten deze week', sub: 'Contentplan, captions en het draaiboek voor woensdag' },
  { path: M + 'PLAN 90 DAGEN.md', titel: 'Plan tot Booy Pop', sub: 'Boeken, content, release en Booy Pop' },
  { path: M + 'BOEKINGEN.md', titel: 'Boekingen', sub: 'Wie is benaderd, en wat is de status' },
  { path: M + 'NODIG VAN DE BAND.md', titel: 'Nodig van de band', sub: 'Open vragen en wat Claude nog nodig heeft' },
  { path: M + 'IDEEENBANK.md', titel: 'Ideeënbank', sub: 'Ideeën voor posts' },
  { path: M + 'CIJFERS.md', titel: 'Cijfers', sub: 'Volgers, bereik en advies' },
  { path: M + 'INGESTUURD.md', titel: 'Ingestuurd', sub: 'Wat de band via de app heeft ingestuurd' },
  { path: M + 'PERS.md', titel: 'Pers', sub: 'Lokale media en persberichten' },
];

const $ = (s) => document.querySelector(s);
const view = $('#view');
const mem = new Map();
let offline = false;
let laatsteLaad = 0;

const isLocal = () => /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
const token = () => localStorage.getItem(LS.token) || '';
const naam = () => localStorage.getItem(LS.naam) || '';
const lokaal = () => isLocal() && token() === 'lokaal';

/* ---------- Hulpjes ---------- */
function esc(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
/** Korte melding onderin. Met `actie` ({label, doe}) komt er een knop bij, bijvoorbeeld "Ongedaan maken". */
function toast(msg, actie) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.toggle('has-action', !!actie);
  if (actie) {
    const b = document.createElement('button');
    b.className = 'toast__btn';
    b.textContent = actie.label;
    b.addEventListener('click', () => { t.classList.remove('show'); actie.doe(); });
    t.appendChild(b);
  }
  t.classList.add('show');
  clearTimeout(toast._t);
  toast._t = setTimeout(() => t.classList.remove('show'), actie ? 5000 : 2600);
}
const isStandalone = () => window.navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
const isIOS = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
function hash(s) { let h = 0; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return String(h); }
function setStatus(txt) { $('#status').textContent = txt; }
function b64encode(str) {
  const bytes = new TextEncoder().encode(str);
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin);
}
function b64decode(b64) {
  const bin = atob(b64.replace(/\s/g, ''));
  return new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
}
const encPath = (p) => p.split('/').map(encodeURIComponent).join('/');
const basename = (p) => p.split('/').pop();
async function kopieer(tekst, melding = 'Gekopieerd') {
  try {
    await navigator.clipboard.writeText(tekst);
  } catch {
    const ta = document.createElement('textarea');
    ta.value = tekst;
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    ta.remove();
  }
  toast(melding + ' ✓');
}
/** Markdown naar platte tekst, voor mails en formulieren. */
function plain(s) {
  return s
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, (m, t, u) => (t === u ? u : `${t} (${u})`))
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/(^|[^*\w])\*([^*\n]+)\*(?!\w)/g, '$1$2')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/^>\s?/gm, '')
    .trim();
}

/* ---------- GitHub ---------- */
async function gh(path, { raw = false, method = 'GET', body } = {}) {
  const url = `https://api.github.com/repos/${CFG.owner}/${CFG.repo}/contents/${encPath(path)}` +
    (method === 'GET' ? `?ref=${CFG.branch}` : '');
  const res = await fetch(url, {
    method,
    cache: 'no-store',
    headers: {
      Authorization: 'Bearer ' + token(),
      Accept: raw ? 'application/vnd.github.raw+json' : 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) {
    const e = new Error('GitHub ' + res.status);
    e.status = res.status;
    throw e;
  }
  return raw ? res.text() : res.json();
}

async function lokaalFetch(path) {
  const res = await fetch('/' + encPath(path), { cache: 'no-store' });
  if (!res.ok) { const e = new Error('lokaal ' + res.status); e.status = res.status; throw e; }
  return res;
}

async function readFile(path) {
  if (mem.has(path)) return mem.get(path);
  try {
    const txt = lokaal() ? await (await lokaalFetch(path)).text() : await gh(path, { raw: true });
    mem.set(path, txt);
    try { localStorage.setItem(LS.cache + path, JSON.stringify({ t: Date.now(), txt })); } catch { /* vol */ }
    return txt;
  } catch (e) {
    if (e.status === 404) return null;
    if (e.status === 401 || e.status === 403) throw e;
    const c = localStorage.getItem(LS.cache + path);
    if (c) { offline = true; const txt = JSON.parse(c).txt; mem.set(path, txt); return txt; }
    throw e;
  }
}

async function listDir(dir) {
  const key = 'dir:' + dir;
  if (mem.has(key)) return mem.get(key);
  let files;
  try {
    if (lokaal()) {
      const html = await (await lokaalFetch(dir + '/')).text();
      files = [...html.matchAll(/href="([^"]+\.md)"/g)].map((m) => dir + '/' + decodeURIComponent(m[1]));
    } else {
      const arr = await gh(dir);
      files = arr.filter((f) => f.type === 'file' && f.name.endsWith('.md')).map((f) => f.path);
    }
    try { localStorage.setItem(LS.cache + key, JSON.stringify({ t: Date.now(), txt: JSON.stringify(files) })); } catch { /* vol */ }
  } catch (e) {
    if (e.status === 404) files = [];
    else if (e.status === 401 || e.status === 403) throw e;
    else {
      const c = localStorage.getItem(LS.cache + key);
      if (!c) throw e;
      offline = true;
      files = JSON.parse(JSON.parse(c).txt);
    }
  }
  mem.set(key, files);
  return files;
}

/** Past een bestand aan en zet het als nieuwe versie op GitHub. */
async function updateFile(path, wijzig, bericht) {
  if (lokaal()) {
    const oud = mem.get(path) ?? (await readFile(path));
    mem.set(path, wijzig(oud));
    toast('Testmodus: niet echt opgeslagen');
    return;
  }
  for (let poging = 0; poging < 2; poging++) {
    let info = null;
    try { info = await gh(path); } catch (e) { if (e.status !== 404) throw e; }
    const oud = info ? b64decode(info.content) : '';
    const nieuw = wijzig(oud);
    if (nieuw === oud) { mem.set(path, oud); return; }
    try {
      await gh(path, { method: 'PUT', body: { message: bericht, content: b64encode(nieuw), ...(info ? { sha: info.sha } : {}), branch: CFG.branch } });
      mem.set(path, nieuw);
      return;
    } catch (e) {
      if (e.status !== 409 || poging === 1) throw e;
    }
  }
}

/* ---------- Markdown (veilig: alles wordt eerst ge-escaped) ---------- */
const safeUrl = (u) => /^(https?:|mailto:)/i.test(u.replace(/&amp;/g, '&'));

function codeSpan(c) {
  if (/concepten\/.+\.md$/.test(c)) {
    return `<a href="#versturen:${esc(encodeURIComponent(M + c.replace(/^marketing\//, '').replace(/&amp;/g, '&')))}" class="conceptlink">📄 tekst openen</a>`;
  }
  return `<code>${c}</code>`;
}

function inline(s) {
  let h = esc(s);
  const codes = [];
  h = h.replace(/`([^`]+)`/g, (m, c) => { codes.push(c); return `\u0000${codes.length - 1}\u0000`; });
  h = h.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (m, t, u) => (safeUrl(u) ? `<a href="${u}" target="_blank" rel="noopener">${t}</a>` : t));
  h = h.replace(/(^|[\s(])(https?:\/\/[^\s<)]+[^\s<).,;:!?])/g, (m, p, u) => `${p}<a href="${u}" target="_blank" rel="noopener">${u.replace(/^https?:\/\/(www\.)?/, '')}</a>`);
  h = h.replace(/(^|[\s(])([\w.+-]+@[\w-]+(?:\.[\w-]+)+)/g, (m, p, e) => `${p}<a href="mailto:${e}">${e}</a>`);
  h = h.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  h = h.replace(/(^|[^*\w])\*([^*\s][^*]*?)\*(?!\w)/g, '$1<em>$2</em>');
  h = h.replace(/\u0000(\d+)\u0000/g, (m, i) => codeSpan(codes[+i]));
  return h;
}

function cells(row) {
  let r = row.trim();
  if (r.startsWith('|')) r = r.slice(1);
  if (r.endsWith('|')) r = r.slice(0, -1);
  return r.split('|').map((c) => c.trim());
}

/** Tabellen worden kaarten: dat leest beter op een telefoon. */
function table(rows) {
  const head = cells(rows[0]);
  const data = rows.slice(1).filter((r) => !/^\s*\|?\s*:?-{2,}/.test(r)).map(cells);
  return data.map((c) => {
    const velden = c.slice(1).map((v, j) => {
      if (!v || v === '–' || v === '-') return '';
      const label = head[j + 1] || '';
      const kopieer = /caption|tekst in beeld|hook/i.test(label)
        ? `<button class="card__copy" data-copy="${esc(plain(v))}">kopieer</button>` : '';
      return `<div class="card__field"><span class="card__label">${inline(label)}${kopieer}</span>${inline(v)}</div>`;
    }).join('');
    return `<div class="card"><div class="card__title">${inline(c[0] || '')}</div>${velden}</div>`;
  }).join('');
}

function md(src) {
  const lines = src.replace(/\r/g, '').split('\n');
  const out = [];
  let para = [];
  let list = null;
  const flushP = () => { if (para.length) { out.push('<p>' + para.map(inline).join('<br>') + '</p>'); para = []; } };
  const closeList = () => { if (list) { out.push(`</${list}>`); list = null; } };
  let i = 0;
  while (i < lines.length) {
    const l = lines[i];
    let m;
    if (/^\s*$/.test(l)) { flushP(); closeList(); i++; continue; }
    if ((m = l.match(/^(#{1,4})\s+(.*)/))) { flushP(); closeList(); const n = m[1].length; out.push(`<h${n}>${inline(m[2])}</h${n}>`); i++; continue; }
    if (/^\s*(-{3,}|\*{3,})\s*$/.test(l)) { flushP(); closeList(); out.push('<hr>'); i++; continue; }
    if (/^\s*\|/.test(l)) {
      flushP(); closeList();
      const rows = [];
      while (i < lines.length && /^\s*\|/.test(lines[i])) rows.push(lines[i++]);
      out.push(table(rows));
      continue;
    }
    if ((m = l.match(/^>\s?(.*)/))) { flushP(); closeList(); out.push(`<blockquote>${inline(m[1])}</blockquote>`); i++; continue; }
    if ((m = l.match(/^(\s*)([-*]|\d+\.)\s+(.*)/))) {
      flushP();
      const t = /\d/.test(m[2]) ? 'ol' : 'ul';
      if (list !== t) { closeList(); out.push(`<${t}>`); list = t; }
      const txt = m[3].replace(/^\[( |x|X)\]\s*/, (mm, c) => (c === ' ' ? '☐ ' : '☑ '));
      out.push(`<li>${inline(txt)}</li>`);
      i++;
      continue;
    }
    closeList();
    para.push(l.trim());
    i++;
  }
  flushP(); closeList();
  return out.join('\n');
}

/* ---------- Takenlijst ---------- */
function parseTaken(txt) {
  const intro = [];
  const secties = [];
  let cur = null;
  let groep = '';
  for (const line of txt.replace(/\r/g, '').split('\n')) {
    let m;
    if ((m = line.match(/^##\s+(.*)/))) {
      cur = { titel: m[1].trim(), persoon: m[1].trim().split(/[\s(]/)[0], items: [] };
      secties.push(cur);
      groep = '';
      continue;
    }
    if (line.match(/^#\s/)) continue;
    if (!cur) { if (line.trim()) intro.push(line); continue; }
    if ((m = line.match(/^\s*\*\*(.+?)\*\*\s*$/))) { groep = m[1]; cur.items.push({ type: 'groep', text: groep }); continue; }
    if ((m = line.match(/^\s*[-*]\s+\[( |x|X)\]\s+(.*)/))) { cur.items.push({ type: 'taak', done: m[1] !== ' ', text: m[2], raw: line }); continue; }
    if (line.trim()) cur.items.push({ type: 'tekst', text: line });
  }
  return { intro, secties };
}

const taakHtml = (it) => `<label class="task${it.done ? ' done' : ''}"><input type="checkbox" ${it.done ? 'checked' : ''} data-raw="${esc(it.raw)}"><span class="task__text">${inline(it.text)}</span></label>`;

/** Open taken staan bovenaan; wat al af is, zit ingeklapt onder "Afgerond". */
function renderSectie(s) {
  let html = '';
  let tekstBuf = [];
  const klaar = [];
  const flush = () => { if (tekstBuf.length) { html += md(tekstBuf.join('\n')); tekstBuf = []; } };
  s.items.forEach((it, i) => {
    if (it.type === 'tekst') { tekstBuf.push(it.text); return; }
    flush();
    if (it.type === 'groep') {
      // Kopje alleen tonen als er daaronder nog iets open staat.
      const volgende = s.items.slice(i + 1);
      const eind = volgende.findIndex((x) => x.type === 'groep');
      const heeftOpen = (eind < 0 ? volgende : volgende.slice(0, eind)).some((x) => x.type === 'taak' && !x.done);
      if (heeftOpen) html += `<div class="task__group">${inline(it.text)}</div>`;
    } else if (it.done) klaar.push(it);
    else html += taakHtml(it);
  });
  flush();
  if (klaar.length) html += `<details class="afgerond"><summary>✓ Afgerond (${klaar.length})</summary>${klaar.map(taakHtml).join('')}</details>`;
  return html;
}

async function toggleTaak(raw, aan, el) {
  const pad = M + 'TAKEN.md';
  const nieuweRegel = raw.replace(/\[( |x|X)\]/, aan ? '[x]' : '[ ]');
  const kort = plain(raw.replace(/^\s*[-*]\s+\[.\]\s+/, '')).slice(0, 60);
  el.disabled = true;
  try {
    let gevonden = false;
    await updateFile(pad, (oud) => {
      const regels = oud.split(/(\r?\n)/);
      const idx = regels.findIndex((r) => r.trim() === raw.trim());
      if (idx < 0) return oud;
      gevonden = true;
      regels[idx] = nieuweRegel;
      return regels.join('');
    }, `${aan ? 'Afgevinkt' : 'Weer open'} door ${naam() || 'de app'}: ${kort}`);
    if (!gevonden && !lokaal()) { toast('De lijst is net veranderd. Vernieuw even.'); el.checked = !aan; return; }
    el.dataset.raw = nieuweRegel;
    el.checked = aan;
    el.closest('.task')?.classList.toggle('done', aan);
    updateBadges();
    toast(aan ? 'Afgevinkt' : 'Weer open gezet', { label: 'Ongedaan maken', doe: () => toggleTaak(nieuweRegel, !aan, el) });
  } catch (e) {
    el.checked = !aan;
    toast(e.status === 403 ? 'De sleutel mag niet schrijven. Zie Meer → Instellingen.' : 'Opslaan lukte niet. Heb je internet?');
  } finally {
    el.disabled = false;
  }
}

/* ---------- Bolletjes op de tabs ---------- */
const GEZIEN = 'ne_gezien:';
const NIEUW_TABS = { bericht: M + 'WEEKBERICHT.md', kansen: M + 'KANSEN.md' };
function markeerGezien(pad) {
  const txt = mem.get(pad);
  if (txt) localStorage.setItem(GEZIEN + pad, hash(txt));
}
function mijnOpenTaken() {
  const txt = mem.get(M + 'TAKEN.md');
  if (!txt || !naam()) return null;
  const { secties } = parseTaken(txt);
  const ik = naam().toLowerCase();
  return secties
    .filter((s) => s.persoon.toLowerCase() === ik || /^de hele band/i.test(s.titel))
    .flatMap((s) => s.items.filter((i) => i.type === 'taak' && !i.done));
}
function zetBadge(tab, waarde) {
  const b = document.getElementById('badge-' + tab);
  if (!b) return;
  b.hidden = !waarde;
  b.classList.toggle('badge--dot', waarde === true);
  b.textContent = waarde === true ? '' : waarde > 99 ? '99+' : String(waarde || '');
}
function updateBadges() {
  const open = mijnOpenTaken();
  if (open) {
    zetBadge('taken', open.length);
    zetBadge('versturen', open.filter((t) => /concepten\/.+\.md/.test(t.text)).length);
  }
  for (const [tab, pad] of Object.entries(NIEUW_TABS)) {
    const txt = mem.get(pad);
    const gezien = localStorage.getItem(GEZIEN + pad);
    // De eerste keer telt alles als gezien: anders staat er meteen overal een bolletje.
    if (txt && !gezien) localStorage.setItem(GEZIEN + pad, hash(txt));
    zetBadge(tab, !!(txt && gezien && gezien !== hash(txt)));
  }
}
/** Haalt op de achtergrond de andere lijsten op, zodat de bolletjes kloppen. */
async function laadVoorBadges() {
  try { await Promise.all([M + 'TAKEN.md', ...Object.values(NIEUW_TABS)].map((p) => readFile(p))); } catch { /* geen ramp */ }
  updateBadges();
}

/* ---------- Schermen ---------- */
function installeerBanner() {
  if (isStandalone() || localStorage.getItem('ne_banner_weg')) return '';
  return `<div class="note banner"><span>📲 <a href="#installeren">Zet de app op je beginscherm</a>, dan open je hem met één tik.</span><button class="banner__x" id="bannerWeg" aria-label="Verbergen">×</button></div>`;
}
function bannerKnop() {
  $('#bannerWeg')?.addEventListener('click', () => { localStorage.setItem('ne_banner_weg', '1'); $('#bannerWeg').closest('.banner').remove(); });
}

function kiesNaam(terug = '#taken') {
  view.innerHTML = `
    <h1>Wie ben jij?</h1>
    <p class="muted">Dan zie je je eigen taken bovenaan. Je kunt dit later veranderen onder Meer.</p>
    <div class="person-pick">${NAMEN.map((n) => `<button class="btn btn--ghost" data-naam="${n}">${n}</button>`).join('')}</div>`;
  view.querySelectorAll('[data-naam]').forEach((b) => b.addEventListener('click', () => {
    localStorage.setItem(LS.naam, b.dataset.naam);
    location.hash = terug;
    render();
  }));
}

async function schermTaken() {
  if (!naam()) return kiesNaam();
  const txt = await readFile(M + 'TAKEN.md');
  if (!txt) { view.innerHTML = `<h1>Taken</h1><p class="empty">Er is nog geen takenlijst.</p>`; return; }
  const { intro, secties } = parseTaken(txt);
  const ik = naam().toLowerCase();
  const mijn = secties.find((s) => s.persoon.toLowerCase() === ik);
  const band = secties.find((s) => /^de hele band/i.test(s.titel));
  const rest = secties.filter((s) => s !== mijn && s !== band);
  const open = (s) => (s ? s.items.filter((i) => i.type === 'taak' && !i.done).length : 0);
  const n = open(mijn) + open(band);

  view.innerHTML = `
    ${installeerBanner()}
    <h1>Hoi ${esc(naam())}</h1>
    <p class="muted">${n ? `Je hebt <strong>${n}</strong> open ${n === 1 ? 'taak' : 'taken'}.` : 'Je hebt geen open taken. Lekker.'} Tik op het vakje als iets af is: dat gaat meteen naar de lijst van de band.</p>
    ${intro.length ? `<div class="muted">${md(intro.join('\n'))}</div>` : ''}
    ${mijn ? `<h2>${inline(mijn.titel)}</h2>${renderSectie(mijn)}` : ''}
    ${band ? `<h2>${inline(band.titel)}</h2>${renderSectie(band)}` : ''}
    ${rest.map((s) => `<details><summary>${inline(s.titel)} <span class="muted">(${open(s)} open)</span></summary>${renderSectie(s)}</details>`).join('')}
    <a class="fab" href="#insturen" aria-label="Insturen: taak, idee, cijfers of verslag van een optreden">＋ Insturen</a>`;
  view.querySelectorAll('.task input').forEach((cb) => cb.addEventListener('change', () => toggleTaak(cb.dataset.raw, cb.checked, cb)));
  bannerKnop();
}

/* ---------- Taak klaarzetten voor een bandlid ---------- */
const VAN_DE_BAND = '**Van de band**';

/** Zet een nieuwe taak onder de juiste persoon in TAKEN.md, onder het kopje "Van de band". */
function voegTaakToe(oud, voor, regel) {
  const nl = oud.includes('\r\n') ? '\r\n' : '\n';
  const lines = oud.split(/\r?\n/);
  const isBand = voor === 'band';
  const kopIdx = lines.findIndex((l) => {
    const m = l.match(/^##\s+(.*)/);
    if (!m) return false;
    return isBand ? /^de hele band/i.test(m[1]) : m[1].trim().split(/[\s(]/)[0].toLowerCase() === voor.toLowerCase();
  });
  if (kopIdx < 0) {
    // Nog geen kopje voor deze persoon: maak het, vóór het kopje van Claude.
    const claude = lines.findIndex((l) => /^##\s+Claude/i.test(l));
    const blok = ['## ' + (isBand ? 'De hele band' : voor), VAN_DE_BAND, regel, ''];
    if (claude < 0) { while (lines.length && !lines[lines.length - 1].trim()) lines.pop(); lines.push('', ...blok); }
    else lines.splice(claude, 0, ...blok);
    return lines.join(nl);
  }
  let eind = lines.findIndex((l, i) => i > kopIdx && /^##\s/.test(l));
  if (eind < 0) eind = lines.length;
  const groep = lines.findIndex((l, i) => i > kopIdx && i < eind && l.trim() === VAN_DE_BAND);
  if (groep >= 0) {
    let na = groep + 1;
    while (na < eind && /^\s*[-*]\s+\[/.test(lines[na])) na++;
    lines.splice(na, 0, regel);
  } else {
    lines.splice(kopIdx + 1, 0, VAN_DE_BAND, regel);
  }
  return lines.join(nl);
}

function schermNieuweTaak() {
  const keuzes = [...NAMEN.map((n) => [n, n]), ['band', 'De hele band']];
  view.innerHTML = `
    <button class="back" onclick="history.back()">‹ terug</button>
    <h1>Taak klaarzetten</h1>
    <p class="muted">De taak komt meteen in de lijst van de band. Claude laat hem staan tot hij is afgevinkt.</p>
    <div class="label">Voor wie</div>
    <div class="person-pick" id="voor">${keuzes.map(([k, t]) => `<button class="btn btn--ghost btn--small" data-voor="${esc(k)}" aria-pressed="false">${esc(t)}</button>`).join('')}</div>
    <label class="label" for="wat">Wat moet er gebeuren</label>
    <textarea id="wat" class="field" rows="3" maxlength="300" placeholder="Bijvoorbeeld: de setlist voor Atlantic Jam in de groep zetten"></textarea>
    <label class="label" for="wanneer">Uiterlijk (mag leeg)</label>
    <input id="wanneer" class="field" type="date">
    <button class="btn" id="zetKlaar">Klaarzetten</button>`;
  let voor = '';
  view.querySelectorAll('[data-voor]').forEach((b) => b.addEventListener('click', () => {
    voor = b.dataset.voor;
    view.querySelectorAll('[data-voor]').forEach((x) => {
      const aan = x === b;
      x.setAttribute('aria-pressed', String(aan));
      x.classList.toggle('btn--ghost', !aan);
    });
  }));
  $('#zetKlaar').addEventListener('click', async () => {
    const wat = $('#wat').value.replace(/\s+/g, ' ').replace(/^[-*]\s*(\[.?\]\s*)?/, '').trim();
    if (!voor) return toast('Kies eerst voor wie');
    if (!wat) return toast('Schrijf eerst wat er moet gebeuren');
    const d = $('#wanneer').value;
    const datum = d ? new Date(d + 'T12:00').toLocaleDateString('nl-NL', { day: 'numeric', month: 'short' }) : '';
    const regel = `- [ ] ${datum ? `**Uiterlijk ${datum}:** ` : ''}${wat} *(van ${naam() || 'de app'})*`;
    const knop = $('#zetKlaar');
    knop.disabled = true;
    try {
      await updateFile(M + 'TAKEN.md', (oud) => voegTaakToe(oud || '# Takenlijst No Existance\n', voor, regel),
        `Taak voor ${voor === 'band' ? 'de hele band' : voor}, klaargezet door ${naam() || 'de app'}: ${wat.slice(0, 50)}`);
      toast('Klaargezet ✓');
      location.hash = 'taken';
    } catch (e) {
      knop.disabled = false;
      toast(e.status === 403 ? 'De sleutel mag niet schrijven.' : 'Opslaan lukte niet. Heb je internet?');
    }
  });
}

/* ---------- Insturen: idee, cijfers, verslag na een optreden ---------- */
const INBOX = M + 'INGESTUURD.md';
const INBOX_START = '# Ingestuurd via de app\n\nWat de band via de app instuurt. Claude verwerkt het bij de volgende ronde (maandag of donderdag) en zet het daarna onder "Verwerkt".\n\n## Nieuw\n\n## Verwerkt\n';

const eenRegel = (s) => String(s || '').replace(/\s+/g, ' ').trim();
/** Meerdere regels mag, maar zonder koppen of scheidingslijnen die het bestand kapot maken. */
const blokTekst = (s) => String(s || '').replace(/\r/g, '').split('\n').map((l) => l.trim()).filter(Boolean)
  .map((l) => l.replace(/^(#+|-{3,}|[-*]\s*\[.?\])\s*/, '')).join('\n');
const pad2 = (n) => String(n).padStart(2, '0');
const isoDag = (d) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
const nlDatum = (iso) => new Date(iso + 'T12:00').toLocaleDateString('nl-NL', { day: 'numeric', month: 'short', year: 'numeric' });
function dezeMaandag() { const d = new Date(); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return isoDag(d); }

/** Zet een nieuwe inzending bovenaan onder "## Nieuw". */
function voegInzendingToe(oud, blok) {
  const nl = oud.includes('\r\n') ? '\r\n' : '\n';
  let txt = oud.replace(/\r\n/g, '\n');
  if (!/^## Nieuw[ \t]*$/m.test(txt)) txt = txt.trimEnd() + '\n\n## Nieuw\n';
  txt = txt.replace(/^## Nieuw[ \t]*\n/m, (kop) => kop + '\n' + blok.trim() + '\n');
  return txt.split('\n').join(nl);
}

/** De inzendingen die Claude nog niet heeft verwerkt. */
function openInzendingen(txt) {
  const m = (txt || '').replace(/\r/g, '').match(/^## Nieuw[ \t]*\n([\s\S]*?)(?=^## |$(?![\s\S]))/m);
  if (!m) return [];
  return m[1].split(/^(?=### )/m).map((b) => b.trim()).filter((b) => b.startsWith('### '));
}

/** Knoppen waarvan je er één (of meer) kiest. Geeft een functie terug die de keuze leest. */
function keuzeKnoppen(el, opties, meer = false) {
  el.innerHTML = opties.map((o) => `<button type="button" class="btn btn--ghost btn--small" data-k="${esc(o)}" aria-pressed="false">${esc(o)}</button>`).join('');
  const knoppen = [...el.querySelectorAll('[data-k]')];
  knoppen.forEach((b) => b.addEventListener('click', () => {
    const aan = b.getAttribute('aria-pressed') !== 'true';
    if (!meer) knoppen.forEach((x) => { x.setAttribute('aria-pressed', 'false'); x.classList.add('btn--ghost'); });
    b.setAttribute('aria-pressed', String(aan));
    b.classList.toggle('btn--ghost', !aan);
  }));
  return () => knoppen.filter((b) => b.getAttribute('aria-pressed') === 'true').map((b) => b.dataset.k);
}

async function stuurIn(blok, bericht) {
  const knop = $('#stuurIn');
  knop.disabled = true;
  try {
    await updateFile(INBOX, (oud) => voegInzendingToe(oud || INBOX_START, blok), bericht);
    toast('Ingestuurd ✓ Claude pakt het op bij de volgende ronde');
    location.hash = 'insturen';
  } catch (e) {
    knop.disabled = false;
    toast(e.status === 403 ? 'De sleutel mag niet schrijven.' : 'Opslaan lukte niet. Heb je internet?');
  }
}

const terugKnop = '<a class="back" href="#insturen">‹ terug</a>';
const wie = () => naam() || 'de app';

async function schermInsturen() {
  const open = openInzendingen(await readFile(INBOX));
  view.innerHTML = `
    <h1>Insturen</h1>
    <p class="muted">Geef iets door aan de marketingmachine. Het komt meteen bij de band, en Claude verwerkt het bij de volgende ronde (maandag of donderdag).</p>
    <a class="list-item" href="#nieuw">✓ Taak klaarzetten<span class="list-item__sub">Iets wat een bandlid moet doen</span></a>
    <a class="list-item" href="#insturen:idee">💡 Idee<span class="list-item__sub">Voor een post, Reel of actie. Claude maakt er een post van.</span></a>
    <a class="list-item" href="#insturen:cijfers">📊 Cijfers van de week<span class="list-item__sub">5 getallen uit Instagram, liefst op maandag</span></a>
    <a class="list-item" href="#insturen:optreden">🎸 Na een optreden<span class="list-item__sub">Claude schrijft de bedankmail aan het podium en de posts</span></a>
    <h2>Nog niet verwerkt ${open.length ? `<span class="muted">(${open.length})</span>` : ''}</h2>
    ${open.length ? open.map((b) => {
      const [kop, ...rest] = b.split('\n');
      return `<details><summary>${inline(kop.replace(/^###\s*/, ''))}</summary>${md(rest.join('\n'))}</details>`;
    }).join('') : '<p class="empty">Alles is verwerkt.</p>'}`;
}

function schermIdee() {
  view.innerHTML = `${terugKnop}
    <h1>💡 Idee</h1>
    <p class="muted">Kort is goed. Wat zie je voor je, en wat moet er gefilmd worden?</p>
    <label class="label" for="idee">Je idee</label>
    <textarea id="idee" class="field" rows="4" maxlength="600" placeholder="Bijvoorbeeld: slowmotion van Sam die een drumstok breekt bij de repetitie"></textarea>
    <div class="label">Soort (mag leeg)</div>
    <div class="person-pick" id="soort"></div>
    <button class="btn" id="stuurIn">Insturen</button>`;
  const soort = keuzeKnoppen($('#soort'), ['Reel / video', 'Foto', 'Story', 'Actie of plan']);
  $('#stuurIn').addEventListener('click', () => {
    const tekst = blokTekst($('#idee').value);
    if (!tekst) return toast('Schrijf eerst je idee op');
    const s = soort()[0];
    stuurIn(`### 💡 Idee · ${nlDatum(isoDag(new Date()))} · ${wie()}\n${s ? `*Soort: ${s}*\n` : ''}${tekst}`,
      `Idee via de app van ${wie()}: ${eenRegel(tekst).slice(0, 50)}`);
  });
}

const CIJFER_VELDEN = [
  ['volgers', 'Volgers', 'Instagram-profiel'],
  ['bereik', 'Bereik beste Reel', 'Insights → de Reel met het grootste bereik'],
  ['gedeeld', 'Keer gedeeld (beste Reel)', 'het pijltje bij die Reel'],
  ['site', 'Websitebezoek', 'laat leeg als je het niet weet'],
  ['boek', 'Boekingen / reacties', 'antwoorden van podia deze week'],
];

function schermCijfers() {
  view.innerHTML = `${terugKnop}
    <h1>📊 Cijfers van de week</h1>
    <p class="muted">Kijk in Instagram bij <strong>Professioneel dashboard → Insights</strong> (de laatste 7 dagen). Weet je iets niet? Laat het leeg.</p>
    <label class="label" for="week">Week van maandag</label>
    <input id="week" class="field" type="date" value="${dezeMaandag()}">
    ${CIJFER_VELDEN.map(([id, titel, hulp]) => `
      <label class="label" for="c-${id}">${esc(titel)} <span class="hulp">· ${esc(hulp)}</span></label>
      <input id="c-${id}" class="field" type="number" inputmode="numeric" min="0" step="1">`).join('')}
    <label class="label" for="c-opm">Opmerking (mag leeg)</label>
    <input id="c-opm" class="field" type="text" maxlength="200" placeholder="Bijvoorbeeld: Reel van woensdag deed het goed">
    <button class="btn" id="stuurIn">Insturen</button>`;
  $('#stuurIn').addEventListener('click', () => {
    const waarden = CIJFER_VELDEN.map(([id, titel]) => [titel, $('#c-' + id).value.trim()]);
    if (!waarden.some(([, v]) => v)) return toast('Vul minstens één getal in');
    const week = $('#week').value || dezeMaandag();
    const opm = eenRegel($('#c-opm').value);
    stuurIn(`### 📊 Cijfers · week van ${nlDatum(week)} · ${wie()}\n` +
      waarden.map(([t, v]) => `- ${t}: ${v || '?'}`).join('\n') + (opm ? `\n- Opmerking: ${opm}` : ''),
      `Cijfers week van ${nlDatum(week)} via de app van ${wie()}`);
  });
}

function schermOptreden() {
  view.innerHTML = `${terugKnop}
    <h1>🎸 Na een optreden</h1>
    <p class="muted">Vul dit liefst dezelfde avond of de dag erna in. Hoe sneller de bedankmail, hoe groter de kans op een nieuwe boeking.</p>
    <label class="label" for="waar">Waar speelden jullie</label>
    <input id="waar" class="field" type="text" maxlength="100" placeholder="Bijvoorbeeld: Atlantic Jam, Zaandam">
    <label class="label" for="wanneer">Wanneer</label>
    <input id="wanneer" class="field" type="date" value="${isoDag(new Date())}">
    <div class="label">Hoe ging het</div>
    <div class="person-pick" id="hoe"></div>
    <label class="label" for="publiek">Publiek, ongeveer (mag leeg)</label>
    <input id="publiek" class="field" type="number" inputmode="numeric" min="0" step="5">
    <label class="label" for="contact">Contactpersoon van het podium <span class="hulp">· alleen de naam</span></label>
    <input id="contact" class="field" type="text" maxlength="60" placeholder="Bijvoorbeeld: Kees van de programmering">
    <div class="label">Wil het podium jullie nog eens</div>
    <div class="person-pick" id="terug"></div>
    <div class="label">Wie heeft video's of foto's</div>
    <div class="person-pick" id="beeld"></div>
    <label class="label" for="verhaal">Wat moet Claude nog weten (mag leeg)</label>
    <textarea id="verhaal" class="field" rows="3" maxlength="600" placeholder="Hoogtepunt, wat ging mis, leuke reacties, wie er was…"></textarea>
    <button class="btn" id="stuurIn">Insturen</button>`;
  const hoe = keuzeKnoppen($('#hoe'), ['🔥 Top', '👍 Goed', '😐 Matig', '👎 Slecht']);
  const terug = keuzeKnoppen($('#terug'), ['Ja', 'Misschien', 'Nee', 'Niet gevraagd']);
  const beeld = keuzeKnoppen($('#beeld'), [...NAMEN, 'Iemand uit het publiek', 'Niemand'], true);
  $('#stuurIn').addEventListener('click', () => {
    const waar = eenRegel($('#waar').value);
    if (!waar) return toast('Vul eerst in waar jullie speelden');
    const datum = nlDatum($('#wanneer').value || isoDag(new Date()));
    const regels = [
      ['Hoe ging het', hoe()[0]],
      ['Publiek', $('#publiek').value ? `ongeveer ${$('#publiek').value}` : ''],
      ['Contactpersoon podium', eenRegel($('#contact').value)],
      ["Wil het podium ons nog eens", terug()[0]],
      ["Video's/foto's bij", beeld().join(', ')],
    ].filter(([, v]) => v);
    const verhaal = blokTekst($('#verhaal').value);
    stuurIn(`### 🎸 Na een optreden · ${waar}, ${datum} · ${wie()}\n` +
      regels.map(([t, v]) => `- ${t}: ${v}`).join('\n') + (verhaal ? `\n\n${verhaal}` : ''),
      `Verslag optreden ${waar} (${datum}) via de app van ${wie()}`);
  });
}

function parseConcept(txt) {
  const lines = txt.replace(/\r/g, '').split('\n');
  const hrs = lines.map((l, i) => (/^\s*-{3,}\s*$/.test(l) ? i : -1)).filter((i) => i >= 0);
  const titel = (lines.find((l) => /^#\s/.test(l)) || '').replace(/^#\s+/, '');
  const kopEind = hrs[0] ?? lines.length;
  const kop = lines.slice(0, kopEind).filter((l) => !/^#\s/.test(l)).join('\n');
  let blok = hrs.length ? lines.slice(hrs[0] + 1, hrs[1] ?? lines.length) : lines;
  const na = hrs.length > 1 ? lines.slice(hrs[1] + 1).join('\n') : '';
  let onderwerp = '';
  let blokLabel = '';
  blok = blok.filter((l) => {
    let m;
    if (!onderwerp && (m = l.match(/^\s*\*\*Onderwerp:\*\*\s*(.+)/i))) { onderwerp = plain(m[1]); return false; }
    if (!blokLabel && (m = l.match(/^\s*\*\*(.+?:)\*\*\s*$/))) { blokLabel = m[1]; return false; }
    return true;
  });
  const tekst = plain(blok.join('\n'));
  const aanRegel = kop.split('\n').find((l) => /\*\*(Aan|Hoe):\*\*/i.test(l)) || kop;
  const mail = (aanRegel.match(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/) || [])[0] || '';
  const url = (aanRegel.match(/https?:\/\/[^\s)]+[^\s).,;]/) || [])[0] || '';
  return { titel, kop, onderwerp, blokLabel, tekst, na, mail: mail === 'booking@noexistance.nl' ? '' : mail, url };
}

function conceptNaam(pad) {
  const b = basename(pad).replace(/\.md$/, '');
  const m = b.match(/^(\d{4}-\d{2}-\d{2})\s+(.*)/);
  return m ? { titel: m[2], datum: m[1] } : { titel: b, datum: '' };
}

async function schermVersturen(pad) {
  if (pad) return schermConcept(pad);
  const [files, taken] = await Promise.all([listDir(M + 'concepten'), readFile(M + 'TAKEN.md')]);
  const openTaak = (f) => (taken || '').split('\n').some((l) => /\[ \]/.test(l) && l.includes(basename(f)));
  const klaar = (f) => (taken || '').split('\n').some((l) => /\[x\]/i.test(l) && l.includes(basename(f)));
  const sorted = [...files].sort((a, b) => (openTaak(b) - openTaak(a)) || basename(b).localeCompare(basename(a)));
  view.innerHTML = `
    <h1>Klaar om te versturen</h1>
    <p class="muted">Mails en aanmeldingen die Claude heeft geschreven. Tik erop voor de tekst en de knoppen.</p>
    ${sorted.length ? sorted.map((f) => {
      const c = conceptNaam(f);
      const chip = openTaak(f) ? '<span class="chip chip--rood">te doen</span>' : klaar(f) ? '<span class="chip">✓ verstuurd</span>' : '';
      return `<a class="list-item" href="#versturen:${encodeURIComponent(f)}">${chip}${esc(c.titel)}<span class="list-item__sub">${esc(c.datum)}</span></a>`;
    }).join('') : '<p class="empty">Er staat nu niets klaar.</p>'}`;
}

async function schermConcept(pad) {
  const txt = await readFile(pad);
  if (!txt) { view.innerHTML = `<button class="back" onclick="history.back()">‹ terug</button><p class="empty">Deze tekst bestaat niet meer.</p>`; return; }
  const c = parseConcept(txt);
  const taken = (await readFile(M + 'TAKEN.md')) || '';
  const taakRegel = taken.split(/\r?\n/).find((l) => /^\s*[-*]\s+\[ \]/.test(l) && l.includes(basename(pad)));
  const invullen = [...c.tekst.matchAll(/\[INVULLEN:?([^\]]*)\]/gi)].map((m) => m[1].trim());
  const mailto = c.mail
    ? `mailto:${c.mail}?subject=${encodeURIComponent(c.onderwerp)}&body=${encodeURIComponent(c.tekst)}` : '';

  view.innerHTML = `
    <button class="back" onclick="history.back()">‹ terug</button>
    <h1>${inline(c.titel || conceptNaam(pad).titel)}</h1>
    ${c.kop.trim() ? `<div class="card">${md(c.kop)}</div>` : ''}
    ${invullen.length ? `<div class="note"><strong>Eerst invullen:</strong> ${invullen.map((x) => esc(x || 'zie tekst')).join('; ')}</div>` : ''}
    ${c.onderwerp ? `<div class="label">Onderwerp</div><div class="copybox">${esc(c.onderwerp)}</div>` : ''}
    <div class="label">${esc(c.blokLabel || 'Tekst')}</div>
    <div class="copybox">${esc(c.tekst)}</div>
    <div class="btnrow">
      <button class="btn" id="kopTekst">Kopieer tekst</button>
      ${c.onderwerp ? '<button class="btn btn--ghost" id="kopOnd">Kopieer onderwerp</button>' : ''}
      ${mailto ? `<a class="btn btn--ghost" href="${esc(mailto)}">✉ Open in mail</a>` : ''}
      ${c.url ? `<a class="btn btn--ghost" href="${esc(c.url)}" target="_blank" rel="noopener">↗ Open formulier</a>` : ''}
    </div>
    ${mailto ? '<p class="muted">Let op: kies in je mail-app booking@noexistance.nl als afzender.</p>' : ''}
    ${taakRegel ? '<div class="btnrow"><button class="btn btn--ghost" id="verstuurd">✓ Verstuurd, vink de taak af</button></div>' : ''}
    ${c.na.trim() ? `<hr>${md(c.na)}` : ''}`;

  $('#kopTekst').addEventListener('click', () => kopieer(c.tekst, 'Tekst gekopieerd'));
  if (c.onderwerp) $('#kopOnd').addEventListener('click', () => kopieer(c.onderwerp, 'Onderwerp gekopieerd'));
  if (taakRegel) {
    $('#verstuurd').addEventListener('click', async (ev) => {
      await toggleTaak(taakRegel, true, ev.target);
      ev.target.textContent = '✓ Afgevinkt';
    });
  }
}

function weekSecties(txt) {
  const delen = txt.replace(/\r/g, '').split(/^##\s+/m).slice(1);
  return delen.map((d) => {
    const lines = d.split('\n');
    const titel = lines.shift().trim();
    const hrs = lines.map((l, i) => (/^\s*-{3,}\s*$/.test(l) ? i : -1)).filter((i) => i >= 0);
    let bericht;
    if (hrs.length >= 2) bericht = lines.slice(hrs[0] + 1, hrs[1]).join('\n');
    else bericht = lines.filter((l) => !/^\s*\*\(.*\)\*\s*$/.test(l)).join('\n');
    const notities = lines.filter((l) => /^\s*\*\(.*\)\*\s*$/.test(l)).map((l) => l.replace(/^\s*\*\(|\)\*\s*$/g, ''));
    return { titel, bericht: bericht.trim(), notities };
  }).filter((s) => s.bericht);
}

async function schermBericht() {
  const txt = await readFile(M + 'WEEKBERICHT.md');
  const secties = txt ? weekSecties(txt) : [];
  if (!secties.length) { view.innerHTML = `<h1>Weekbericht</h1><p class="empty">Er is nog geen weekbericht.</p>`; return; }
  const blok = (s, i) => `
    ${s.notities.map((n) => `<p class="muted">${inline(n)}</p>`).join('')}
    <div class="copybox">${esc(s.bericht)}</div>
    <div class="btnrow">
      <button class="btn" data-bericht="${i}">Kopieer</button>
      <a class="btn btn--ghost" href="https://wa.me/?text=${encodeURIComponent(s.bericht)}" target="_blank" rel="noopener">Deel in WhatsApp</a>
    </div>`;
  view.innerHTML = `
    <h1>Weekbericht</h1>
    <p class="muted">Klaar om in de bandgroep te plakken. WhatsApp maakt de *sterretjes* vanzelf vet.</p>
    <h2>${inline(secties[0].titel)}</h2>
    ${blok(secties[0], 0)}
    ${secties.slice(1).map((s, j) => `<details><summary>${inline(s.titel)}</summary>${blok(s, j + 1)}</details>`).join('')}`;
  view.querySelectorAll('[data-bericht]').forEach((b) => b.addEventListener('click', () => kopieer(secties[+b.dataset.bericht].bericht, 'Bericht gekopieerd')));
}

async function schermDoc(pad, terugNaar) {
  const txt = await readFile(pad);
  view.innerHTML = `
    ${terugNaar ? '<button class="back" onclick="history.back()">‹ terug</button>' : ''}
    <div class="doc">${txt ? md(txt) : '<p class="empty">Dit bestand bestaat (nog) niet.</p>'}</div>`;
}

function schermMeer() {
  view.innerHTML = `
    <h1>Meer</h1>
    <a class="list-item" href="#insturen">＋ Insturen<span class="list-item__sub">Taak, idee, cijfers of verslag van een optreden</span></a>
    ${DOCS.map((d) => `<a class="list-item" href="#doc:${encodeURIComponent(d.path)}">${esc(d.titel)}<span class="list-item__sub">${esc(d.sub)}</span></a>`).join('')}
    <h2>Instellingen</h2>
    <p>Je bent: <strong>${esc(naam() || 'nog niet gekozen')}</strong></p>
    <div class="btnrow">
      <button class="btn btn--ghost" id="wisselNaam">Andere naam kiezen</button>
      <a class="btn btn--ghost" href="#installeren">Op je beginscherm zetten</a>
      <button class="btn btn--ghost" id="uitloggen">Sleutel wissen</button>
    </div>
    <p class="muted">Gegevens komen uit het privé-project op GitHub (noexistancenl/no-existance). Claude werkt ze elke maandag en donderdag bij.${lokaal() ? ' <strong>Testmodus.</strong>' : ''}</p>`;
  $('#wisselNaam').addEventListener('click', () => kiesNaam('#meer'));
  $('#uitloggen').addEventListener('click', () => {
    if (!confirm('Sleutel van deze telefoon wissen? Je moet hem daarna opnieuw invullen.')) return;
    localStorage.removeItem(LS.token);
    Object.keys(localStorage).filter((k) => k.startsWith(LS.cache)).forEach((k) => localStorage.removeItem(k));
    mem.clear();
    render();
  });
}

function schermInstalleren() {
  view.innerHTML = `
    <button class="back" onclick="history.back()">‹ terug</button>
    <h1>Op je beginscherm</h1>
    <h3>iPhone (Safari)</h3>
    <ol><li>Open deze pagina in <strong>Safari</strong>.</li><li>Tik onderaan op <strong>Deel</strong> (het vierkantje met de pijl omhoog).</li><li>Kies <strong>Zet op beginscherm</strong> en tik op <strong>Voeg toe</strong>.</li></ol>
    <h3>Android (Chrome)</h3>
    <ol><li>Open deze pagina in <strong>Chrome</strong>.</li><li>Tik rechtsboven op de <strong>drie puntjes</strong>.</li><li>Kies <strong>App installeren</strong> of <strong>Toevoegen aan startscherm</strong>.</li></ol>
    <p class="muted">Daarna staat "NE Crew" tussen je apps. De sleutel blijft bewaard op deze telefoon.</p>`;
}

function schermSetup(fout) {
  view.innerHTML = `
    <div class="setup">
      <h1>Welkom bij de crew-app</h1>
      <p>Hier zie je je taken, de mails die klaarstaan en het weekbericht. De gegevens staan in het privé-project van de band. Daarom vul je één keer een <strong>sleutel</strong> in.</p>
      ${isIOS() && !isStandalone() ? `<div class="note"><strong>iPhone? Eerst op je beginscherm zetten.</strong> Tik onderaan op <strong>Deel</strong> → <strong>Zet op beginscherm</strong>, en open de app daarna via het nieuwe icoon. Vul de sleutel pas daar in: hier in Safari onthoudt de app hem niet.</div>` : ''}
      ${fout ? `<div class="note">${esc(fout)}</div>` : ''}
      <label for="sleutel" class="label">Sleutel (begint met github_pat_)</label>
      <input id="sleutel" class="field" type="password" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="github_pat_...">
      ${navigator.clipboard?.readText ? '<button class="btn btn--ghost btn--small pastebtn" id="plak">📋 Plak uit klembord</button>' : ''}
      <button class="btn" id="opslaan">Opslaan</button>
      <details class="note">
        <summary>Nog geen sleutel?</summary>
        Vraag Jarno om er een voor je te maken, of maak hem zelf:
        <ol>
          <li>Log in op GitHub als <strong>noexistancenl</strong> en open <a href="https://github.com/settings/personal-access-tokens/new" target="_blank" rel="noopener">deze pagina</a>.</li>
          <li>Naam: bijvoorbeeld <em>app Joey</em>. Vervaldatum: 1 jaar.</li>
          <li>Bij <strong>Repository access</strong>: kies <em>Only select repositories</em> en dan <em>no-existance</em>.</li>
          <li>Bij <strong>Permissions</strong>, <em>Repository permissions</em>: zet <em>Contents</em> op <strong>Read and write</strong>.</li>
          <li>Tik op <strong>Generate token</strong>, kopieer de sleutel en plak hem hierboven.</li>
        </ol>
        Telefoon kwijt? Verwijder de sleutel op GitHub (Settings → Developer settings → Fine-grained tokens). Dan werkt hij nergens meer.
      </details>
    </div>`;
  $('#plak')?.addEventListener('click', async () => {
    try { $('#sleutel').value = (await navigator.clipboard.readText()).trim(); toast('Geplakt'); } catch { toast('Plakken lukte niet. Houd het vak ingedrukt en kies Plak.'); }
  });
  $('#opslaan').addEventListener('click', async () => {
    const t = $('#sleutel').value.trim();
    if (!t) return;
    if (t === 'lokaal' && isLocal()) { localStorage.setItem(LS.token, t); return render(); }
    $('#opslaan').disabled = true;
    try {
      const res = await fetch(`https://api.github.com/repos/${CFG.owner}/${CFG.repo}`, { headers: { Authorization: 'Bearer ' + t } });
      if (!res.ok) throw new Error(res.status);
      localStorage.setItem(LS.token, t);
      toast('Sleutel werkt');
      render();
    } catch {
      $('#opslaan').disabled = false;
      toast('Deze sleutel werkt niet. Check de stappen hieronder.');
    }
  });
}

/* ---------- Router ---------- */
async function render() {
  const hash = decodeURIComponent(location.hash.slice(1)) || 'taken';
  const [tab, ...restDelen] = hash.split(':');
  const arg = restDelen.join(':');
  document.querySelectorAll('#tabs button').forEach((b) => {
    const actief = b.dataset.tab === tab || (tab === 'doc' && b.dataset.tab === 'meer') || (tab === 'installeren' && b.dataset.tab === 'meer') || ((tab === 'nieuw' || tab === 'insturen') && b.dataset.tab === 'taken');
    b.classList.toggle('active', actief);
  });
  if (!token()) { $('#tabs').hidden = true; return schermSetup(); }
  $('#tabs').hidden = false;
  offline = false;
  setStatus('laden…');
  try {
    if (tab === 'versturen') await schermVersturen(arg);
    else if (tab === 'bericht') await schermBericht();
    else if (tab === 'kansen') await schermDoc(M + 'KANSEN.md', false);
    else if (tab === 'doc') await schermDoc(arg, true);
    else if (tab === 'meer') schermMeer();
    else if (tab === 'installeren') schermInstalleren();
    else if (tab === 'insturen') {
      if (!naam()) await kiesNaam('#insturen');
      else if (arg === 'idee') schermIdee();
      else if (arg === 'cijfers') schermCijfers();
      else if (arg === 'optreden') schermOptreden();
      else await schermInsturen();
    }
    else if (tab === 'nieuw') { if (!naam()) await kiesNaam('#nieuw'); else { await readFile(M + 'TAKEN.md'); schermNieuweTaak(); } }
    else await schermTaken();
    laatsteLaad = Date.now();
    setStatus(offline ? 'offline' : '');
    if (NIEUW_TABS[tab]) markeerGezien(NIEUW_TABS[tab]);
    updateBadges();
    laadVoorBadges();
  } catch (e) {
    setStatus('');
    if (e.status === 401) { localStorage.removeItem(LS.token); return schermSetup('De sleutel werkt niet meer (verlopen of verwijderd). Vul een nieuwe in.'); }
    if (e.status === 403) { view.innerHTML = `<p class="note">GitHub geeft geen toegang. Misschien mag de sleutel niet bij het project, of is GitHub even te druk. Probeer het zo opnieuw.</p>`; return; }
    view.innerHTML = `<p class="note">Laden lukte niet. Heb je internet? <button class="btn btn--small" onclick="location.reload()">Opnieuw</button></p>`;
  }
  window.scrollTo(0, 0);
}

document.querySelectorAll('#tabs button').forEach((b) => b.addEventListener('click', () => {
  if (location.hash === '#' + b.dataset.tab) render();
  else location.hash = b.dataset.tab;
}));
$('#refresh').addEventListener('click', async () => {
  mem.clear();
  $('#refresh').classList.add('spin');
  await render();
  $('#refresh').classList.remove('spin');
  toast('Bijgewerkt');
});
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-copy]');
  if (b) { e.preventDefault(); kopieer(b.dataset.copy); }
});
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && token() && Date.now() - laatsteLaad > 5 * 60 * 1000) { mem.clear(); render(); }
});
window.addEventListener('hashchange', render);

if ('serviceWorker' in navigator && !isLocal()) navigator.serviceWorker.register('sw.js');
render();
