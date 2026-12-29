/* No Existance Crew: de band-app.
   Leest de bestanden uit het privé-project op GitHub (marketing/) met een eigen sleutel per telefoon.
   De app zelf bevat geen gegevens. */
'use strict';

const CFG = { owner: 'noexistancenl', repo: 'no-existance', branch: 'main' };
const M = 'marketing/';
const NAMEN = ['Jarno', 'Joey', 'Sam', 'Martin', 'Noah'];
// Openbaar deel van de meldingensleutel (mag in de app staan; het geheime deel staat alleen in GitHub).
const PUSH_SLEUTEL = 'BLrfMh0-XVQL-RbOZ-vN5_y43PMtwHXR6vhUxxkSQMg5Hiv189ntuIVq68u745tRifdwsiHPWea0s6snD93KXQY';
const MELDINGEN = 'marketing/MELDINGEN.json';
const LS = { token: 'ne_token', naam: 'ne_naam', cache: 'ne_cache:' };
const DOCS = [
  { path: M + 'CONTENTPLAN.md', titel: 'Posten deze week', sub: 'Contentplan, captions en het draaiboek voor woensdag' },
  { path: M + 'PLAN 90 DAGEN.md', titel: 'Plan tot Booy Pop', sub: 'Boeken, content, release en Booy Pop' },
  { path: M + 'BOEKINGEN.md', titel: 'Boekingen', sub: 'Wie is benaderd, en wat is de status' },
  { path: M + 'NODIG VAN DE BAND.md', titel: 'Nodig van de band', sub: 'Open vragen voor de band' },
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
const ic = (n) => `<svg class="ic" aria-hidden="true"><use href="#i-${n}"/></svg>`;

function toast(msg, actie) {
  const t = $('#toast');
  const ok = / ✓/.test(msg);
  t.textContent = msg.replace(/ ✓/, '');
  if (ok) t.insertAdjacentHTML('afterbegin', ic('check') + ' ');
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

/** Haalt een bestand weg uit het privé-project. */
async function deleteFile(path, bericht) {
  if (lokaal()) { mem.set(path, null); return; }
  const info = await gh(path);
  await gh(path, { method: 'DELETE', body: { message: bericht, sha: info.sha, branch: CFG.branch } });
  mem.set(path, null);
}

/* ---------- Markdown (veilig: alles wordt eerst ge-escaped) ---------- */
const safeUrl = (u) => /^(https?:|mailto:)/i.test(u.replace(/&amp;/g, '&'));

function codeSpan(c) {
  if (/concepten\/.+\.md$/.test(c)) {
    return `<a href="#versturen:${esc(encodeURIComponent(M + c.replace(/^marketing\//, '').replace(/&amp;/g, '&')))}" class="conceptlink">${ic('file')} tekst openen</a>`;
  }
  return `<code>${c}</code>`;
}

const BESTANDSNAMEN = { 'CONTENTPLAN.md': 'het contentplan (tab Content)', 'TAKEN.md': 'de takenlijst', 'OPTREDENS.md': 'de agenda', 'KANSEN.md': 'Kansen (onder Meer)', 'NODIG VAN DE BAND.md': 'Nodig van de band (onder Meer)', 'WEEKBERICHT.md': 'het weekbericht', 'BOEKINGEN.md': 'Boekingen (onder Meer)', 'INPAKLIJST.md': 'de inpaklijst', 'IDEEENBANK.md': 'de ideeënbank' };
const zonderClaude = (t) => String(t).replace(/`(?:marketing\/)?([A-Z][A-Z0-9 ]+\.md)`/g, (m, f) => BESTANDSNAMEN[f] || m).replace(/\bClaude\b/g, 'de automatische processen').replace(/\*\(van ([^)*]+)\)\*/g, '*(gevraagd door $1)*');
function inline(s) {
  let h = esc(zonderClaude(s));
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
      const vink = m[3].match(/^\[( |x|X)\]\s*/);
      const txt = vink ? m[3].slice(vink[0].length) : m[3];
      out.push(`<li>${vink ? ic(vink[1] === ' ' ? 'square' : 'check-square') + ' ' : ''}${inline(txt)}</li>`);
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
    if ((m = line.match(/^\s*[-*]\s+\[( |x|X)\]\s+(.*)/))) { cur.items.push({ type: 'taak', done: m[1] !== ' ', text: m[2], raw: line, groep }); continue; }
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
  if (klaar.length) html += `<details class="afgerond"><summary>${ic('check')} Afgerond (${klaar.length})</summary>${klaar.map(taakHtml).join('')}</details>`;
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
    // Dezelfde taak kan twee keer op het scherm staan ("Eerst dit" en de hele lijst).
    const zelfde = [...view.querySelectorAll('.task input')].filter((x) => x.dataset.raw === raw);
    for (const x of new Set([el, ...zelfde])) {
      x.dataset.raw = nieuweRegel;
      x.checked = aan;
      x.closest('.task')?.classList.toggle('done', aan);
    }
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
    .flatMap((s) => s.items.filter((i) => i.type === 'taak' && !i.done).map((i) => ({ ...i, band: /^de hele band/i.test(s.titel) })));
}

/** Zoekt de uiterste datum in een taak of kopje: "vóór 10 januari", "Za 26 december: ...", "Eind januari", "Februari". */
const MAAND_RE = '(januari|februari|maart|april|mei|juni|juli|augustus|september|oktober|november|december|jan|feb|mrt|apr|jun|jul|aug|sep|okt|nov|dec)\\b';
function dagenTot(dag, maand) {
  const nu = new Date();
  const d = new Date(nu.getFullYear(), maandNr(maand), dag, 12);
  const verschil = (d - nu) / 864e5;
  if (verschil > 200) d.setFullYear(d.getFullYear() - 1);
  if (verschil < -165) d.setFullYear(d.getFullYear() + 1);
  return dagVerschil(isoDag(d));
}
function uiterste(tekst) {
  const t = plain(tekst || '').toLowerCase();
  let m = t.match(new RegExp('(?:v[óo][óo]r|uiterlijk|uiterste datum(?: is)?|deadline:?|mijlpaal)\\s+(?:op\\s+)?(?:(?:ma|di|wo|do|vr|za|zo)[a-z]*\\s+)?(\\d{1,2})\\s+' + MAAND_RE))
    || t.match(new RegExp('^(?:(?:ma|di|wo|do|vr|za|zo)[a-z]*\\s+)?(\\d{1,2})\\s+' + MAAND_RE));
  if (m) return dagenTot(+m[1], m[2]);
  m = t.match(new RegExp('^(?:later:?\\s*)?(begin|half|eind)?\\s*' + MAAND_RE + '(?! tot)'));
  if (m) return dagenTot({ begin: 8, half: 15, eind: 28 }[m[1]] || 15, m[2]);
  return null;
}
/** Hoe dringend is een taak, in dagen: 0 = vandaag of te laat. Vaste klusjes en taken zonder datum komen achteraan. */
function dringend(it) {
  const eigen = uiterste(it.text);
  const nu = /^(nu\b|deze week)/i.test(it.groep || '') || /^\**deze week/i.test(it.text);
  const vast = /^\**elke /i.test(it.text) || /^elke /i.test(it.groep || '');
  const kandidaten = [eigen, uiterste(it.groep), nu ? 3 : null].filter((x) => x !== null).map((x) => Math.max(0, x));
  return kandidaten.length ? Math.min(...kandidaten) : vast ? 60 : 40;
}
const EERST = 3;
function opVolgorde(taken) {
  return taken.map((it, i) => ({ it, i, d: dringend(it) + (it.band ? 4 : 0), hard: uiterste(it.text) === null ? 1 : 0 }))
    .sort((a, b) => a.d - b.d || a.hard - b.hard || a.i - b.i).map((x) => x.it);
}
const bindTaken = () => view.querySelectorAll('.task input').forEach((cb) => cb.addEventListener('change', () => toggleTaak(cb.dataset.raw, cb.checked, cb)));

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
    zetBadge('taken', open.filter((t) => dringend(t) <= 7).length); // alleen wat deze week moet
    zetBadge('versturen', open.filter((t) => /concepten\/.+\.md/.test(t.text)).length);
  }
  let iets = false;
  for (const pad of Object.values(NIEUW_TABS)) {
    const txt = mem.get(pad);
    const gezien = localStorage.getItem(GEZIEN + pad);
    // De eerste keer telt alles als gezien: anders staat er meteen overal een bolletje.
    if (txt && !gezien) localStorage.setItem(GEZIEN + pad, hash(txt));
    if (txt && gezien && gezien !== hash(txt)) iets = true;
  }
  zetBadge('start', iets);
}
/** Haalt op de achtergrond de andere lijsten op, zodat de bolletjes kloppen. */
async function laadVoorBadges() {
  try { await Promise.all([M + 'TAKEN.md', ...Object.values(NIEUW_TABS)].map((p) => readFile(p))); } catch { /* geen ramp */ }
  updateBadges();
}

/* ---------- Schermen ---------- */
function installeerBanner() {
  // Staat de app al op het beginscherm (of is het Android)? Dan is de volgende stap: meldingen aanzetten.
  const meldKan = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  if (meldKan && Notification.permission === 'default' && !localStorage.getItem('ne_meldingen') && !localStorage.getItem('ne_meld_banner_weg') && (isStandalone() || !isIOS())) {
    return `<div class="note banner" data-soort="meld"><span>${ic('bell')} <a href="#meer" id="meldBanner">Zet meldingen aan</a>, dan krijg je een seintje bij een nieuwe taak.</span><button class="banner__x" id="bannerWeg" aria-label="Verbergen">×</button></div>`;
  }
  if (isStandalone() || localStorage.getItem('ne_banner_weg')) return '';
  return `<div class="note banner"><span>${ic('phone')} <a href="#installeren">Zet de app op je beginscherm</a>, dan open je hem met één tik.</span><button class="banner__x" id="bannerWeg" aria-label="Verbergen">×</button></div>`;
}
function bannerKnop() {
  $('#bannerWeg')?.addEventListener('click', () => { const b = $('#bannerWeg').closest('.banner'); localStorage.setItem(b.dataset.soort === 'meld' ? 'ne_meld_banner_weg' : 'ne_banner_weg', '1'); b.remove(); });
  $('#meldBanner')?.addEventListener('click', async (e) => { e.preventDefault(); try { if (await meldingenAan()) $('#meldBanner').closest('.banner').remove(); } catch { location.hash = 'meer'; } });
}

function kiesNaam(terug = '#start') {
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
  const eerst = opVolgorde(mijnOpenTaken() || []).slice(0, EERST);

  view.innerHTML = `
    ${installeerBanner()}
    <h1>Hoi ${esc(naam())}</h1>
    <p class="muted">${n ? `Je hebt <strong>${n}</strong> open ${n === 1 ? 'taak' : 'taken'}.` : 'Je hebt geen open taken. Lekker.'} Tik op het vakje als iets af is: dat gaat meteen naar de lijst van de band.</p>
    ${eerst.length ? `<h2>Eerst dit</h2><div class="card">${eerst.map(taakHtml).join('')}</div>${n > eerst.length ? `<p class="muted">De andere ${n - eerst.length} staan hieronder.</p>` : ''}` : ''}
    <div class="btnrow"><button class="btn btn--ghost btn--small" id="allesOpen">Alles open</button><button class="btn btn--ghost btn--small" id="allesDicht">Alles dicht</button></div>
    ${[mijn, band, ...rest].filter(Boolean).map((s) => {
      const key = 'ne_open2:' + s.titel;
      const bewaard = localStorage.getItem(key);
      const isOpen = bewaard === '1';
      const n = open(s);
      const isClaude = /^claude/i.test(s.titel);
      const tel = isClaude ? (n ? `${n} bezig` : 'loopt ' + ic('check')) : (n ? n + ' open' : 'klaar ' + ic('check'));
      const uitleg = isClaude ? `<p class="muted klein">${ic('refresh')} Wat hier staat, gaat vanzelf. Een nieuwe taak voor de automatische processen (via ${ic('plus')} Insturen → Taak) is meestal binnen een paar minuten klaar; daarna staat erachter wat er gedaan is.</p>` : '';
      return `<details class="persoon${s === mijn ? ' persoon--ik' : ''}${isClaude ? ' persoon--claude' : ''}" data-key="${esc(key)}"${isOpen ? ' open' : ''}><summary>${isClaude ? 'Automatische processen' : inline(s.titel)} <span class="tel${n && !isClaude ? ' tel--open' : ''}">${tel}</span></summary>${uitleg}${renderSectie(s)}</details>`;
    }).join('')}
    ${intro.length ? `<div class="muted klein">${md(intro.join('\n'))}</div>` : ''}
    <a class="fab" href="#insturen" aria-label="Insturen: taak, idee, cijfers of verslag van een optreden">${ic('plus')} Insturen</a>`;
  bindTaken();
  view.querySelectorAll('details.persoon').forEach((d) => d.addEventListener('toggle', () => localStorage.setItem(d.dataset.key, d.open ? '1' : '0')));
  const alles = (aan) => view.querySelectorAll('details.persoon').forEach((d) => { d.open = aan; });
  $('#allesOpen').addEventListener('click', () => alles(true));
  $('#allesDicht').addEventListener('click', () => alles(false));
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
  const keuzes = [...NAMEN.map((n) => [n, n]), ['band', 'De hele band'], ['Claude', 'Automatische processen']];
  view.innerHTML = `
    <button class="back" onclick="history.back()">‹ terug</button>
    <h1>Taak klaarzetten</h1>
    <p class="muted">De taak komt meteen in de lijst van de band. Kies je <strong>Automatische processen</strong>, dan wordt het binnen een paar minuten vanzelf gedaan: een mail schrijven, iets opzoeken, een plan of tekst maken. Versturen gebeurt nooit automatisch; dat komt dan als taak bij iemand van jullie.</p>
    <div class="label">Voor wie</div>
    <div class="person-pick" id="voor">${keuzes.map(([k, t]) => `<button class="btn btn--ghost btn--small" data-voor="${esc(k)}" aria-pressed="false">${esc(t)}</button>`).join('')}</div>
    <label class="label" for="wat">Wat moet er gebeuren</label>
    <textarea id="wat" class="field" rows="3" maxlength="300" placeholder="Bijvoorbeeld: de setlist voor het volgende optreden in de groep zetten"></textarea>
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
      toast(voor === 'Claude' ? 'Wordt automatisch gedaan ✓' : 'Klaargezet ✓');
      location.hash = 'taken';
    } catch (e) {
      knop.disabled = false;
      toast(e.status === 403 ? 'De sleutel mag niet schrijven.' : 'Opslaan lukte niet. Heb je internet?');
    }
  });
}

/* ---------- Insturen: idee, cijfers, verslag na een optreden ---------- */
const INBOX = M + 'INGESTUURD.md';
const INBOX_START = '# Ingestuurd via de app\n\nWat de band via de app instuurt. De automatische processen verwerken het binnen een paar minuten en zetten het daarna onder "Verwerkt".\n\n## Nieuw\n\n## Verwerkt\n';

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
    toast('Ingestuurd ✓. Wordt binnen een paar minuten verwerkt');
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
    <p class="muted">Geef iets door aan de marketingmachine. Het komt meteen bij de band, en wordt binnen een paar minuten automatisch verwerkt.</p>
    <a class="list-item" href="#nieuw">${ic('check-square')} Taak klaarzetten<span class="list-item__sub">Voor een bandlid, of om automatisch te laten doen</span></a>
    <a class="list-item" href="#insturen:idee">${ic('bulb')} Idee<span class="list-item__sub">Voor een post, Reel of actie. Wordt automatisch een post.</span></a>
    <a class="list-item" href="#insturen:cijfers">${ic('chart')} Cijfers van de week<span class="list-item__sub">5 getallen uit Instagram, liefst op maandag</span></a>
    <a class="list-item" href="#insturen:optreden">${ic('guitar')} Na een optreden<span class="list-item__sub">De bedankmail aan het podium en de posts worden automatisch geschreven</span></a>
    <h2>Nog niet verwerkt ${open.length ? `<span class="muted">(${open.length})</span>` : ''}</h2>
    ${open.length ? open.map((b) => {
      const [kop, ...rest] = b.split('\n');
      return `<details><summary>${inline(kop.replace(/^###\s*/, ''))}</summary>${md(rest.join('\n'))}</details>`;
    }).join('') : '<p class="empty">Alles is verwerkt.</p>'}`;
}

function schermIdee() {
  view.innerHTML = `${terugKnop}
    <h1>${ic('bulb')} Idee</h1>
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
    <h1>${ic('chart')} Cijfers van de week</h1>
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

function schermVerslag() {
  view.innerHTML = `${terugKnop}
    <h1>${ic('guitar')} Na een optreden</h1>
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
    <label class="label" for="verhaal">Wat moet er nog meer bij (mag leeg)</label>
    <textarea id="verhaal" class="field" rows="3" maxlength="600" placeholder="Hoogtepunt, wat ging mis, leuke reacties, wie er was…"></textarea>
    <button class="btn" id="stuurIn">Insturen</button>`;
  const pre = JSON.parse(sessionStorage.getItem('ne_prefill_optreden') || 'null');
  sessionStorage.removeItem('ne_prefill_optreden');
  if (pre) { $('#waar').value = pre.waar || ''; if (pre.datum) $('#wanneer').value = pre.datum; $('#contact').value = pre.contact || ''; }
  const hoe = keuzeKnoppen($('#hoe'), ['Top', 'Goed', 'Matig', 'Slecht']);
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
    <button class="back" onclick="history.back()">‹ terug</button>
    <h1>Klaar om te versturen</h1>
    <p class="muted">Mails en aanmeldingen die automatisch zijn geschreven. Tik erop voor de tekst en de knoppen.</p>
    ${sorted.length ? sorted.map((f) => {
      const c = conceptNaam(f);
      const chip = openTaak(f) ? '<span class="chip chip--rood">te doen</span>' : klaar(f) ? '<span class="chip">'+ic('check')+' verstuurd</span>' : '';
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
      ${mailto ? `<a class="btn btn--ghost" href="${esc(mailto)}">${ic('mail')} Open in mail</a>` : ''}
      ${c.url ? `<a class="btn btn--ghost" href="${esc(c.url)}" target="_blank" rel="noopener">${ic('external')} Open formulier</a>` : ''}
    </div>
    ${mailto ? '<p class="muted">Let op: kies in je mail-app booking@noexistance.nl als afzender.</p>' : ''}
    ${taakRegel ? '<div class="btnrow"><button class="btn btn--ghost" id="verstuurd">' + ic('check') + ' Verstuurd: vink af en zet in de boekingen</button></div>' : ''}
    ${c.na.trim() ? `<hr>${md(c.na)}` : ''}`;

  $('#kopTekst').addEventListener('click', () => kopieer(c.tekst, 'Tekst gekopieerd'));
  if (c.onderwerp) $('#kopOnd').addEventListener('click', () => kopieer(c.onderwerp, 'Onderwerp gekopieerd'));
  if (taakRegel) {
    $('#verstuurd').addEventListener('click', async (ev) => {
      await toggleTaak(taakRegel, true, ev.target);
      ev.target.innerHTML = ic('check') + ' Afgevinkt';
      try { await updateFile(M + 'BOEKINGEN.md', (oud) => boekingVerstuurd(oud, basename(pad)), `Verstuurd door ${wie()}: ${basename(pad)}`); } catch { /* de taak staat wel af */ }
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
    <button class="back" onclick="history.back()">‹ terug</button>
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
    <a class="list-item" href="#versturen">${ic('mail')} Klaar om te versturen<span class="list-item__sub">Mails en aanmeldingen die automatisch zijn geschreven</span></a>
    <a class="list-item" href="#mail">${ic('pen')} Zelf een mail opstellen<span class="list-item__sub">Met een begin voor bedankjes, opvolgen en aanvragen</span></a>
    <a class="list-item" href="#bericht">${ic('quote')} Weekbericht<span class="list-item__sub">Om in de bandgroep te plakken</span></a>
    <a class="list-item" href="#kas">${ic('wallet')} Kas<span class="list-item__sub">Gages, kosten en wie nog geld krijgt</span></a>
    <a class="list-item" href="#kansen">${ic('star')} Kansen<span class="list-item__sub">Optredens, jams en oproepen die automatisch zijn gevonden</span></a>
    <a class="list-item" href="#insturen">${ic('plus')} Insturen<span class="list-item__sub">Taak, idee, cijfers of verslag van een optreden</span></a>
    <h2>Lijsten</h2>
    ${DOCS.map((d) => `<a class="list-item" href="${d.path === NODIG ? '#vragen' : '#doc:' + encodeURIComponent(d.path)}">${esc(d.titel)}<span class="list-item__sub">${esc(d.sub)}</span></a>`).join('')}
    <h2>Meldingen</h2>
    <div id="meldingen"><p class="muted">Even kijken…</p></div>
    <h2>Instellingen</h2>
    <p>Je bent: <strong>${esc(naam() || 'nog niet gekozen')}</strong></p>
    <div class="btnrow">
      <button class="btn btn--ghost" id="wisselNaam">Andere naam kiezen</button>
      <a class="btn btn--ghost" href="#installeren">Op je beginscherm zetten</a>
      <button class="btn btn--ghost" id="uitloggen">Sleutel wissen</button>
    </div>
    <p class="muted">Gegevens komen uit het privé-project op GitHub (noexistancenl/no-existance). De automatische processen werken ze bij.${lokaal() ? ' <strong>Testmodus.</strong>' : ''}</p>`;
  meldingenBlok('#meldingen');
  $('#wisselNaam').addEventListener('click', () => kiesNaam('#meer'));
  $('#uitloggen').addEventListener('click', () => {
    if (!confirm('Sleutel van deze telefoon wissen? Je moet hem daarna opnieuw invullen.')) return;
    localStorage.removeItem(LS.token);
    Object.keys(localStorage).filter((k) => k.startsWith(LS.cache)).forEach((k) => localStorage.removeItem(k));
    mem.clear();
    render();
  });
}

/* ---------- Meldingen op de telefoon ---------- */
const kanMelden = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
const b64naarBytes = (b) => { const s = atob((b + '='.repeat((4 - (b.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/')); return Uint8Array.from(s, (c) => c.charCodeAt(0)); };
async function pushAbonnement() {
  if (!kanMelden()) return null;
  const reg = await navigator.serviceWorker.getRegistration();
  return reg ? reg.pushManager.getSubscription() : null;
}
function toestelNaam() {
  const u = navigator.userAgent;
  return /iphone/i.test(u) ? 'iPhone' : /ipad/i.test(u) ? 'iPad' : /android/i.test(u) ? 'Android' : 'computer';
}
async function bewaarAbonnement(sub, aan) {
  const ik = naam();
  const json = sub.toJSON();
  await updateFile(MELDINGEN, (oud) => {
    let d = {};
    try { d = JSON.parse(oud || '{}') || {}; } catch { d = {}; }
    for (const n of Object.keys(d)) d[n] = (d[n] || []).filter((x) => x.endpoint !== json.endpoint);
    if (aan) (d[ik] = d[ik] || []).push({ endpoint: json.endpoint, keys: json.keys, toestel: toestelNaam(), sinds: vandaagIso() });
    for (const n of Object.keys(d)) if (!d[n].length) delete d[n];
    return JSON.stringify(d, null, 2) + '\n';
  }, `Meldingen ${aan ? 'aangezet' : 'uitgezet'} door ${ik} (${toestelNaam()})`);
}
async function meldingenAan() {
  if (!naam()) { await kiesNaam(location.hash || '#meer'); return false; }
  const toestemming = await Notification.requestPermission();
  if (toestemming !== 'granted') { toast('Meldingen zijn niet toegestaan op deze telefoon'); return false; }
  const reg = await navigator.serviceWorker.ready;
  let sub = await reg.pushManager.getSubscription();
  if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64naarBytes(PUSH_SLEUTEL) });
  await bewaarAbonnement(sub, true);
  localStorage.setItem('ne_meldingen', 'aan');
  reg.showNotification('Meldingen staan aan', { body: 'Zo ziet een melding van de band-app eruit.', icon: 'icon-192.png', badge: 'icon-192.png', data: { url: '#start' } });
  toast('Meldingen staan aan ✓');
  return true;
}
async function meldingenUit() {
  const sub = await pushAbonnement();
  if (sub) { await bewaarAbonnement(sub, false); await sub.unsubscribe(); }
  localStorage.removeItem('ne_meldingen');
  toast('Meldingen staan uit');
}
/** Het blokje in Meer → Instellingen. */
async function meldingenBlok(doel) {
  const el = $(doel);
  if (!el) return;
  let html;
  if (!kanMelden()) {
    html = isIOS() && !isStandalone()
      ? `<p>Op een iPhone werken meldingen alleen als de app <strong>op je beginscherm</strong> staat. Zet hem daar eerst neer en open hem vanaf daar.</p><a class="btn btn--ghost" href="#installeren">${ic('phone')} Zo zet je hem op je beginscherm</a>`
      : '<p class="muted">Deze browser kan geen meldingen laten zien. Open de app in Chrome (Android) of vanaf je beginscherm (iPhone).</p>';
  } else if (Notification.permission === 'denied') {
    html = `<p>Meldingen zijn geblokkeerd voor deze app. Zet ze aan in de instellingen van je telefoon: ${isIOS() ? 'Instellingen → Meldingen → NE Crew' : 'tik lang op het app-icoon → App-info → Meldingen'}.</p>`;
  } else {
    const sub = await pushAbonnement();
    html = sub
      ? `<p>${ic('check')} Meldingen staan aan op deze telefoon.</p><button class="btn btn--ghost" id="meldUit">Meldingen uitzetten</button>`
      : `<p>Krijg een seintje bij een nieuwe taak voor jou, de dag voor een optreden of repetitie, en vlak voor een deadline. Hooguit een paar per dag.</p><button class="btn" id="meldAan">${ic('bell')} Meldingen aanzetten</button>`;
  }
  el.innerHTML = html;
  $('#meldAan')?.addEventListener('click', async (e) => { e.target.disabled = true; try { await meldingenAan(); } catch { toast('Aanzetten lukte niet. Probeer het nog eens.'); } meldingenBlok(doel); });
  $('#meldUit')?.addEventListener('click', async (e) => { e.target.disabled = true; try { await meldingenUit(); } catch { toast('Uitzetten lukte niet.'); } meldingenBlok(doel); });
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
      ${navigator.clipboard?.readText ? '<button class="btn btn--ghost btn--small pastebtn" id="plak">' + ic('clipboard') + ' Plak uit klembord</button>' : ''}
      <button class="btn" id="opslaan">Opslaan</button>
      <details class="note">
        <summary>Nog geen sleutel?</summary>
        Vraag Jarno om er een voor je te maken, of maak hem zelf:
        <ol>
          <li>Log in op GitHub als <strong>noexistancenl</strong> en open <a href="https://github.com/settings/personal-access-tokens/new" target="_blank" rel="noopener">deze pagina</a>.</li>
          <li>Naam: bijvoorbeeld <em>app Joey</em>. Vervaldatum: <em>No expiration</em>.</li>
          <li>Bij <strong>Repository access</strong>: kies <em>Only select repositories</em> en dan <em>no-existance</em> én <em>no-existance-media</em> (voor de video's).</li>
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
/* ======================================================================
   Overzicht: startscherm, agenda, muziek, beelden en mail
   ====================================================================== */
const OPTREDENS = M + 'OPTREDENS.md';
const BESCHIKBAAR = M + 'BESCHIKBAARHEID.md';
const NUMMERS = 'nummers';
const MEDIA = { repo: 'no-existance-media', map: 'beelden', max: 35 * 1024 * 1024 };
const OPT_START = '# Optredens\n\nAlle optredens van de band. Vorm: `### JJJJ-MM-DD · Naam` met regels `- Sleutel: waarde`.\n';
const NK_START = '# Wanneer kan wie niet\n\nVorm per regel: `- JJJJ-MM-DD · Naam · reden` of `- JJJJ-MM-DD t/m JJJJ-MM-DD · Naam · reden`.\n';

const vandaagIso = () => isoDag(new Date());
const dagVerschil = (iso) => Math.round((new Date(iso + 'T12:00') - new Date(vandaagIso() + 'T12:00')) / 864e5);
function wanneerTekst(iso) {
  const d = dagVerschil(iso);
  if (d === 0) return 'vandaag';
  if (d === 1) return 'morgen';
  if (d === -1) return 'gisteren';
  return d > 1 ? `over ${d} dagen` : `${-d} dagen geleden`;
}
const datumKort = (iso) => new Date(iso + 'T12:00').toLocaleDateString('nl-NL', { weekday: 'short', day: 'numeric', month: 'short' });
function datumBlok(iso) {
  const d = new Date(iso + 'T12:00');
  return `<div class="datum"><b>${d.getDate()}</b>${esc(d.toLocaleDateString('nl-NL', { month: 'short' }).replace('.', ''))}</div>`;
}
const veiligeNaam = (s) => eenRegel(s).replace(/[\\/:*?"<>|#%·]/g, '').replace(/\s+/g, ' ').trim().slice(0, 80);
const namenIn = (s) => NAMEN.filter((n) => new RegExp('\\b' + n + '\\b', 'i').test(s || ''));
/** Alleen een echte lijst met namen ("Sam, Noah"); vrije tekst zoals "te checken (Sam wil)" telt niet. */
const namenLijst = (s) => (new RegExp('^\\s*(?:(?:' + NAMEN.join('|') + ')\\s*(?:,|&|\\ben\\b|$)\\s*)*$', 'i').test(s || '') ? namenIn(s) : []);
let blobUrl = '';

/* ---------- Optredens ---------- */
const OPT_VELDEN = ['Plaats', 'Tijd', 'Status', 'Speelduur', 'Wie speelt', 'Kan niet', 'Setlist', 'Contact', 'Opmerking'];

function parseOptredens(txt) {
  const lijst = [];
  (txt || '').replace(/\r/g, '').split(/^(?=### )/m).forEach((b) => {
    const m = b.match(/^### (\d{4}-\d{2}-\d{2})\s*·\s*(.+)/);
    if (!m) return;
    const o = { datum: m[1], naam: m[2].trim(), kop: b.split('\n')[0].trim(), v: {} };
    for (const r of b.split('\n').slice(1)) {
      const f = r.match(/^\s*-\s*([^:]+):\s*(.*)$/);
      if (f) o.v[f[1].trim()] = f[2].trim();
    }
    lijst.push(o);
  });
  return lijst.sort((a, b) => a.datum.localeCompare(b.datum));
}

function optredenBlok(o) {
  const sleutels = [...OPT_VELDEN, ...Object.keys(o.v).filter((k) => !OPT_VELDEN.includes(k))];
  return [`### ${o.datum} · ${o.naam}`, ...sleutels.filter((k) => o.v[k]).map((k) => `- ${k}: ${eenRegel(o.v[k])}`)].join('\n');
}

/** Vervangt één optreden in OPTREDENS.md (op zijn oude kop), of voegt het toe. */
function zetOptreden(oud, kop, o) {
  const nl = oud.includes('\r\n') ? '\r\n' : '\n';
  let txt = oud.replace(/\r\n/g, '\n');
  const blok = optredenBlok(o) + '\n';
  const delen = txt.split(/^(?=### )/m);
  const i = kop ? delen.findIndex((d) => d.split('\n')[0].trim() === kop) : -1;
  if (i >= 0) { delen[i] = blok + '\n'; txt = delen.join('').replace(/\n{3,}/g, '\n\n').trimEnd() + '\n'; }
  else txt = txt.trimEnd() + '\n\n' + blok;
  return txt.split('\n').join(nl);
}

function parseNietKunnen(txt) {
  return (txt || '').replace(/\r/g, '').split('\n').map((r) => {
    const m = r.match(/^\s*-\s*(\d{4}-\d{2}-\d{2})(?:\s*t\/m\s*(\d{4}-\d{2}-\d{2}))?\s*·\s*([^·]+?)\s*(?:·\s*(.*))?$/);
    return m ? { van: m[1], tot: m[2] || m[1], wie: m[3].trim(), reden: (m[4] || '').trim(), raw: r } : null;
  }).filter(Boolean);
}
const wieKanNiet = (lijst, iso) => [...new Set(lijst.filter((x) => x.van <= iso && iso <= x.tot).map((x) => x.wie))];

/** De tabel "Deadlines" bovenaan KANSEN.md. */
function deadlineRijen(txt) {
  const regels = (txt || '').replace(/\r/g, '').split('\n');
  const start = regels.findIndex((r) => /^##\s.*deadline/i.test(r));
  if (start < 0) return [];
  const rijen = [];
  for (const r of regels.slice(start + 1)) {
    if (/^##\s/.test(r)) break;
    if (/^\s*\|/.test(r) && !/^\s*\|?\s*:?-{2,}/.test(r)) rijen.push(cells(r));
  }
  return rijen.slice(1).map((c) => ({ wanneer: c[0] || '', wat: c[1] || '', actie: c[3] || '', wie: c[4] || '' }));
}

/** Eén kaart per podium: "Podium A / Podium B" wordt gesplitst als elk deel een eigen aanmelding heeft. */
function splitsDeadlines(lijst, concepten) {
  return lijst.flatMap((d) => {
    const delen = d.wat.split(/\s+\/\s+/);
    if (delen.length < 2) return [d];
    const per = delen.map((wat) => ({ ...d, wat, actie: d.actie.replace(/concepten staan/i, 'concept staat') }));
    const eigen = per.map((x) => koppelDeadline(x, concepten, '').concept);
    return eigen.every(Boolean) && new Set(eigen).size === eigen.length ? per : [d];
  });
}

/** Zoekt bij een deadline het klaargezette concept (op naam van het podium) en de aanmeldlink uit KANSEN.md. */
const STOPWOORDEN = new Set(['open', 'podium', 'mail', 'vraag', 'vraagmail', 'sturen', 'band', 'bands', 'bandavond', 'aanmelding', 'speelverzoek', 'januari', 'december', 'eerst', 'zoeken', 'adres', 'live', 'avond']);
const sleutelWoorden = (t) => plain(t).toLowerCase().replace(/[^a-z0-9à-ÿ ]/g, ' ').split(/\s+/).filter((w) => w.length > 3 && !STOPWOORDEN.has(w) && !/^\d+$/.test(w));
function koppelDeadline(d, concepten, kansenTxt) {
  const woorden = sleutelWoorden(d.wat);
  const score = (t) => { const l = t.toLowerCase(); return woorden.filter((w) => l.includes(w)).length; };
  const gescoord = (concepten || []).map((f) => ({ f, s: score(basename(f)) })).filter((x) => x.s > 0).sort((a, b) => b.s - a.s);
  const concept = gescoord[0] ? gescoord[0].f : '';
  const extra = / \/ /.test(d.wat) ? gescoord.slice(1, 3).map((x) => x.f) : [];
  let link = '';
  const rij = (kansenTxt || '').split(/\r?\n/).filter((r) => /^\s*\|/.test(r) && !/deadline/i.test(r)).map((r) => ({ r, s: score(cells(r).slice(0, 2).join(' ')) })).sort((a, b) => b.s - a.s)[0];
  if (rij && rij.s > 0) { const m = rij.r.match(/\]\((https?:[^)\s]+)\)/); if (m && safeUrl(m[1])) link = m[1]; }
  return { concept, link, extra };
}
function deadlineKaart(d, concepten, kansenTxt) {
  const { concept, link, extra } = koppelDeadline(d, concepten, kansenTxt);
  const kortNaam = (f) => basename(f).replace(/\.md$/, '').replace(/^\d{4}-\d{2}-\d{2}\s*/, '');
  return `<div class="card deadline">
    ${concept ? `<a class="deadline__link" href="#versturen:${encodeURIComponent(concept)}">` : ''}<div class="card__title">${inline(d.wat)}${concept ? ` <span class="pijl">›</span>` : ''}</div>
    <div class="card__field"><span class="card__label">Wanneer</span>${inline(d.wanneer)}</div>
    ${d.actie ? `<div class="card__field"><span class="card__label">Actie${d.wie ? ` · ${inline(d.wie)}` : ''}</span>${inline(d.actie)}</div>` : ''}${concept ? '</a>' : ''}
    <div class="btnrow">${concept ? (extra.length ? [concept, ...extra].map((f) => `<a class="btn btn--small" href="#versturen:${encodeURIComponent(f)}">${ic('mail')} ${esc(kortNaam(f))}</a>`).join('') : `<a class="btn btn--small" href="#versturen:${encodeURIComponent(concept)}">${ic('mail')} Aanmelding openen</a>`) : `<a class="btn btn--ghost btn--small" href="#kansen">${ic('star')} Bekijk in Kansen</a>`}${link ? `<a class="btn btn--ghost btn--small" href="${esc(link)}" target="_blank" rel="noopener">${ic('external')} Website</a>` : ''}</div>
  </div>`;
}

/** "Te checken" = nog niet geboekt. Dan vragen we eerst of iedereen kan. */
const isMisschien = (o) => /^te checken/i.test(o.v.Status || '');
const zonderAntwoord = (o, nk) => !namenLijst(o.v['Wie speelt']).includes(naam()) && !namenLijst(o.v['Kan niet']).includes(naam()) && !wieKanNiet(nk, o.datum).includes(naam());

function optredenKaart(nk) {
  return ({ o, i }) => {
    const niet = [...new Set([...wieKanNiet(nk, o.datum), ...namenLijst(o.v['Kan niet'])])];
    const status = (o.v.Status || '').toLowerCase();
    const chip = /afgezegd/.test(status) ? '<span class="chip">afgezegd</span>'
      : /bevestigd/.test(status) ? '<span class="chip chip--groen">bevestigd</span>'
      : status ? `<span class="chip chip--rood">${esc(o.v.Status)}</span>` : '';
    const kan = namenLijst(o.v['Wie speelt']);
    const sub = [o.v.Plaats, o.v.Tijd && !/te checken/i.test(o.v.Tijd) ? o.v.Tijd : '', o.datum >= vandaagIso() ? wanneerTekst(o.datum) : ''].filter(Boolean).join(' · ');
    return `<a class="list-item gig" href="#agenda:${i}">${datumBlok(o.datum)}<span class="gig__info"><strong>${esc(o.naam)}</strong> ${chip}
      <span class="list-item__sub">${esc(sub)}</span>
      ${isMisschien(o) && o.datum >= vandaagIso() ? `<span class="list-item__sub">${kan.length} van ${NAMEN.length} kan${kan.length === 1 ? '' : 'nen'}${zonderAntwoord(o, nk) ? ' · <strong>jij nog niet gezegd</strong>' : ''}</span>` : ''}
      ${niet.length && o.datum >= vandaagIso() ? `<span class="list-item__sub waarschuw">${ic('alert')} Kan niet: ${esc(niet.join(', '))}</span>` : ''}</span></a>`;
  };
}

async function schermAgenda(arg) {
  if (arg === 'nieuw') return schermOptredenBewerk(null);
  if (arg && arg.startsWith('bewerk:')) return schermOptredenBewerk(+arg.slice(7));
  if (arg === 'nietkunnen') return schermNietKunnen();
  if (arg === 'rep-nieuw') return schermRepBewerk(null);
  if (arg && arg.startsWith('rep-bewerk:')) return schermRepBewerk(+arg.slice(11));
  if (arg && arg.startsWith('rep:')) return schermRep(+arg.slice(4));
  const [ot, bt, kt, rt, concepten] = await Promise.all([readFile(OPTREDENS), readFile(BESCHIKBAAR), readFile(M + 'KANSEN.md'), readFile(REPETITIES), listDir(M + 'concepten')]);
  const lijst = parseOptredens(ot);
  const nk = parseNietKunnen(bt);
  if (arg && /^\d+$/.test(arg)) return schermOptreden(lijst[+arg], +arg, nk);
  const v = vandaagIso();
  const alle = lijst.map((o, i) => ({ o, i }));
  const isAf = ({ o }) => /afgezegd/i.test(o.v.Status || '');
  const komend = alle.filter((x) => x.o.datum >= v && !isAf(x) && !isMisschien(x.o));
  const misschien = alle.filter((x) => x.o.datum >= v && isMisschien(x.o));
  const afgezegd = alle.filter((x) => x.o.datum >= v && isAf(x));
  const geweest = alle.filter(({ o }) => o.datum < v).reverse();
  const nkKomend = nk.filter((x) => x.tot >= v).sort((a, b) => a.van.localeCompare(b.van));
  const deadlines = deadlineRijen(kt);
  const reps = parseOptredens(rt).map((o, i) => ({ o, i })).filter(({ o }) => o.datum >= v);
  view.innerHTML = `
    <h1>Agenda</h1>
    <div class="btnrow"><a class="btn" href="#agenda:nieuw">${ic('plus')} Optreden</a><a class="btn btn--ghost" href="#agenda:rep-nieuw">${ic('plus')} Repetitie</a><a class="btn btn--ghost" href="#agenda:nietkunnen">${ic('ban')} Ik kan niet</a></div>
    <h2>Optredens</h2>
    ${komend.length ? komend.map(optredenKaart(nk)).join('') : '<p class="empty">Nog geen optredens gepland.</p>'}
    ${misschien.length ? `<h2>Misschien</h2><p class="muted">Nog niet geboekt. Tik erop en zeg of je kunt, dan weet Joey of hij jullie kan aanmelden.</p>${misschien.map(optredenKaart(nk)).join('')}` : ''}
    ${afgezegd.length ? `<details><summary>Afgezegd (${afgezegd.length})</summary>${afgezegd.map(optredenKaart(nk)).join('')}</details>` : ''}
    <h2>Repetities</h2>
    ${reps.length ? reps.slice(0, 4).map(repKaart(nk)).join('') + (reps.length > 4 ? `<details><summary>Nog ${reps.length - 4} later</summary>${reps.slice(4).map(repKaart(nk)).join('')}</details>` : '') : '<p class="muted">Nog geen repetities gepland. Tik op "Repetitie" en kies "Elke week" om er meteen een paar te plannen.</p>'}
    <h2>Wie kan wanneer niet</h2>
    ${nkKomend.length ? `<div class="card">${nkKomend.map((x) => `
      <div class="nk"><span><strong>${esc(x.wie)}</strong> · ${esc(datumKort(x.van))}${x.tot !== x.van ? ` t/m ${esc(datumKort(x.tot))}` : ''}${x.reden ? ` <span class="muted">(${esc(x.reden)})</span>` : ''}</span>
      ${x.wie.toLowerCase() === naam().toLowerCase() ? `<button class="nk__x" data-nk="${esc(x.raw)}" aria-label="Weghalen">×</button>` : ''}</div>`).join('')}</div>`
      : '<p class="muted">Niemand heeft iets doorgegeven. Kun je een keer niet? Tik op "Ik kan niet", dan houdt Joey er rekening mee bij het boeken.</p>'}
    ${deadlines.length ? `<h2>Aanmelden bij nieuwe optredens</h2><p class="muted">Tik erop voor de aanmelding die klaarstaat.</p>${splitsDeadlines(deadlines, concepten).map((d) => deadlineKaart(d, concepten, kt)).join('')}` : ''}
    ${geweest.length ? `<details><summary>Geweest (${geweest.length})</summary>${geweest.map(optredenKaart(nk)).join('')}</details>` : ''}`;
  view.querySelectorAll('[data-nk]').forEach((b) => b.addEventListener('click', async () => {
    if (!confirm('Deze datum weghalen?')) return;
    try {
      await updateFile(BESCHIKBAAR, (oud) => oud.split(/\r?\n/).filter((r) => r.trim() !== b.dataset.nk.trim()).join(oud.includes('\r\n') ? '\r\n' : '\n'),
        `Beschikbaarheid aangepast door ${wie()}`);
      toast('Weggehaald');
      render();
    } catch { toast('Opslaan lukte niet. Heb je internet?'); }
  }));
}

function routeLink(plaats) { return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(plaats)}`; }

function icsDownload(o) {
  const d = o.datum.replace(/-/g, '');
  const t = (o.v.Tijd || '').match(/(\d{1,2})[:.](\d{2})/);
  const e2 = (s) => String(s).replace(/[\\,;]/g, (m) => '\\' + m).replace(/\n/g, '\\n');
  let start;
  let eind;
  if (t) {
    const uur = +t[1];
    const eindDag = new Date(o.datum + 'T12:00');
    if (uur + 2 >= 24) eindDag.setDate(eindDag.getDate() + 1);
    start = `DTSTART:${d}T${pad2(uur)}${t[2]}00`;
    eind = `DTEND:${isoDag(eindDag).replace(/-/g, '')}T${pad2((uur + 2) % 24)}${t[2]}00`;
  } else {
    const volgende = new Date(o.datum + 'T12:00');
    volgende.setDate(volgende.getDate() + 1);
    start = `DTSTART;VALUE=DATE:${d}`;
    eind = `DTEND;VALUE=DATE:${isoDag(volgende).replace(/-/g, '')}`;
  }
  const info = ['Speelduur', 'Wie speelt', 'Setlist', 'Contact', 'Opmerking'].filter((k) => o.v[k]).map((k) => `${k}: ${o.v[k]}`).join('\n');
  const ics = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//No Existance//Crew//NL', 'BEGIN:VEVENT',
    `UID:${d}-${hash(o.naam).replace('-', 'm')}@noexistance.nl`, `DTSTAMP:${new Date().toISOString().replace(/[-:]/g, '').slice(0, 15)}Z`,
    start, eind, `SUMMARY:${e2('No Existance: ' + o.naam)}`, o.v.Plaats ? `LOCATION:${e2(o.v.Plaats)}` : '', info ? `DESCRIPTION:${e2(info)}` : '',
    'END:VEVENT', 'END:VCALENDAR'].filter(Boolean).join('\r\n');
  const url = URL.createObjectURL(new Blob([ics], { type: 'text/calendar' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = `No Existance ${o.datum}.ics`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 20000);
}

async function schermOptreden(o, i, nk) {
  if (!o) { view.innerHTML = '<a class="back" href="#agenda">‹ agenda</a><p class="empty">Dit optreden bestaat niet meer.</p>'; return; }
  const ik = naam();
  const speelt = namenLijst(o.v['Wie speelt']);
  const niet = [...new Set([...namenLijst(o.v['Kan niet']), ...wieKanNiet(nk, o.datum)])];
  const onbekend = NAMEN.filter((n) => !speelt.includes(n) && !niet.includes(n));
  const nummers = (await listDir(NUMMERS)).filter((p) => !/README\.md$/i.test(p));
  const setlist = (o.v.Setlist || '').split(/\s*,\s*/).filter(Boolean);
  const alleN = await alleNummers();
  const songLink = (s) => {
    const p = nummers.find((x) => basename(x).replace(/\.md$/, '').toLowerCase() === s.toLowerCase());
    return p ? `<a href="#nummer:${encodeURIComponent(p)}">${esc(s)}</a>` : esc(s);
  };
  const toekomst = o.datum >= vandaagIso();
  const velden = ['Plaats', 'Tijd', 'Status', 'Speelduur', 'Contact', 'Opmerking'].filter((k) => o.v[k])
    .map((k) => `<div class="card__field"><span class="card__label">${k}</span>${inline(o.v[k])}</div>`).join('');
  view.innerHTML = `
    <a class="back" href="#agenda">‹ agenda</a>
    <div class="gigkop">${datumBlok(o.datum)}<div><h1>${esc(o.naam)}</h1><p class="muted">${esc(datumKort(o.datum))} · ${esc(wanneerTekst(o.datum))}</p></div></div>
    <div class="card">${velden || '<span class="muted">Nog geen details.</span>'}</div>
    <h2>Wie speelt er</h2>
    <div class="card">
      <div class="card__field"><span class="card__label">Speelt mee</span>${speelt.length ? esc(speelt.join(', ')) : '<span class="muted">nog niemand</span>'}</div>
      ${niet.length ? `<div class="card__field"><span class="card__label">Kan niet</span>${esc(niet.join(', '))}</div>` : ''}
      ${onbekend.length ? `<div class="card__field"><span class="card__label">Nog niets gezegd</span>${esc(onbekend.join(', '))}</div>` : ''}
      ${o.v['Wie speelt'] && !speelt.length ? `<div class="card__field muted">${inline(o.v['Wie speelt'])}</div>` : ''}
    </div>
    ${toekomst && ik ? `<div class="btnrow"><button class="btn${speelt.includes(ik) ? '' : ' btn--ghost'}" id="ikSpeel">${ic('check')} Ik speel mee</button><button class="btn${niet.includes(ik) ? '' : ' btn--ghost'}" id="ikNiet">${ic('x')} Ik kan niet</button></div>` : ''}
    <h2>Setlist</h2>
    ${setlist.length ? `<ol class="setlist">${setlist.map((s) => `<li>${songLink(s)}</li>`).join('')}</ol>${setlistDuur(setlist, alleN, o.v.Speelduur)}` : '<p class="muted">Nog geen setlist. Zet hem erin via Aanpassen.</p>'}
    <div class="btnrow">
      ${o.v.Plaats ? `<a class="btn btn--ghost" href="${esc(routeLink(o.v.Plaats))}" target="_blank" rel="noopener">${ic('pin')} Route</a>` : ''}
      ${toekomst ? '<button class="btn btn--ghost" id="ics">' + ic('calendar-plus') + ' In mijn agenda</button>' : ''}
      <a class="btn" href="#podium:opt:${i}">${ic('mic')} Podiummodus</a>
      ${toekomst ? `<a class="btn btn--ghost" href="#inpak:${i}">${ic('check-square')} Inpaklijst</a>` : ''}
      <a class="btn btn--ghost" href="#agenda:bewerk:${i}">${ic('pen')} Aanpassen</a>
      <button class="btn btn--ghost" id="kasGig">${ic('wallet')} Gage of kosten</button>
      ${!toekomst || dagVerschil(o.datum) === 0 ? '<button class="btn" id="verslag">' + ic('guitar') + ' Verslag insturen</button>' : ''}
    </div>`;
  $('#ics')?.addEventListener('click', () => icsDownload(o));
  $('#kasGig')?.addEventListener('click', () => {
    sessionStorage.setItem('ne_prefill_kas', JSON.stringify({ wat: 'Gage ' + o.naam, datum: o.datum }));
    location.hash = 'kas:nieuw';
  });
  $('#verslag')?.addEventListener('click', () => {
    sessionStorage.setItem('ne_prefill_optreden', JSON.stringify({ waar: [o.naam, o.v.Plaats].filter(Boolean).join(', '), datum: o.datum, contact: o.v.Contact || '' }));
    location.hash = 'insturen:optreden';
  });
  const zetIk = async (speeltMee) => {
    const nieuw = { ...o, v: { ...o.v } };
    const s = new Set(namenLijst(o.v['Wie speelt']));
    const n = new Set(namenLijst(o.v['Kan niet']));
    // Oude vrije tekst ("te checken, Sam wil") bewaren als opmerking.
    const vrij = ['Wie speelt', 'Kan niet'].filter((k) => o.v[k] && !namenLijst(o.v[k]).length).map((k) => o.v[k]);
    if (vrij.length) nieuw.v.Opmerking = [o.v.Opmerking, `Eerder: ${vrij.join('; ')}`].filter(Boolean).join(' ');
    if (speeltMee) { s.add(ik); n.delete(ik); } else { n.add(ik); s.delete(ik); }
    const orde = (set) => NAMEN.filter((x) => set.has(x)).join(', ');
    nieuw.v['Wie speelt'] = orde(s);
    nieuw.v['Kan niet'] = orde(n);
    try {
      await updateFile(OPTREDENS, (oud) => zetOptreden(oud || OPT_START, o.kop, nieuw),
        `${ik} ${speeltMee ? 'speelt mee' : 'kan niet'}: ${o.naam} (${o.datum})`);
      toast(speeltMee ? 'Genoteerd: je speelt mee' : 'Genoteerd: je kunt niet');
      render();
    } catch { toast('Opslaan lukte niet. Heb je internet?'); }
  };
  $('#ikSpeel')?.addEventListener('click', () => zetIk(true));
  $('#ikNiet')?.addEventListener('click', () => zetIk(false));
}

async function schermOptredenBewerk(i) {
  const lijst = parseOptredens(await readFile(OPTREDENS));
  const o = i === null ? { datum: '', naam: '', kop: '', v: {} } : lijst[i];
  if (!o) { location.hash = 'agenda'; return; }
  const nummers = (await listDir(NUMMERS)).filter((p) => !/README\.md$/i.test(p)).map((p) => basename(p).replace(/\.md$/, ''));
  view.innerHTML = `
    <a class="back" href="${i === null ? '#agenda' : '#agenda:' + i}">‹ terug</a>
    <h1>${i === null ? 'Nieuw optreden' : 'Optreden aanpassen'}</h1>
    <label class="label" for="o-naam">Naam</label>
    <input id="o-naam" class="field" type="text" maxlength="80" value="${esc(o.naam)}" placeholder="Bijvoorbeeld: Open podium KOEL">
    <label class="label" for="o-datum">Datum</label>
    <input id="o-datum" class="field" type="date" value="${esc(o.datum)}">
    <label class="label" for="o-plaats">Plaats</label>
    <input id="o-plaats" class="field" type="text" maxlength="100" value="${esc(o.v.Plaats || '')}" placeholder="Zaal en plaats, bijvoorbeeld: KOEL, Driehuis">
    <label class="label" for="o-tijd">Tijd</label>
    <input id="o-tijd" class="field" type="text" maxlength="40" value="${esc(o.v.Tijd || '')}" placeholder="Bijvoorbeeld: 20:30 (opbouw 19:30)">
    <div class="label">Status</div>
    <div class="person-pick" id="o-status"></div>
    <label class="label" for="o-duur">Speelduur</label>
    <input id="o-duur" class="field" type="text" maxlength="60" value="${esc(o.v.Speelduur || '')}" placeholder="Bijvoorbeeld: 20 minuten">
    <label class="label" for="o-setlist">Setlist <span class="hulp">· één nummer per regel, of tik hieronder</span></label>
    <textarea id="o-setlist" class="field" rows="5">${esc((o.v.Setlist || '').split(/\s*,\s*/).filter(Boolean).join('\n'))}</textarea>
    <div class="songchips">${nummers.map((n) => `<button type="button" class="chip" data-song="${esc(n)}">${ic('plus')} ${esc(n)}</button>`).join('')}</div>
    <label class="label" for="o-contact">Contactpersoon <span class="hulp">· alleen de naam</span></label>
    <input id="o-contact" class="field" type="text" maxlength="80" value="${esc(o.v.Contact || '')}">
    <label class="label" for="o-opm">Opmerking</label>
    <input id="o-opm" class="field" type="text" maxlength="200" value="${esc(o.v.Opmerking || '')}">
    <button class="btn" id="o-opslaan">Opslaan</button>`;
  const opties = ['bevestigd', 'te checken', 'afgezegd', 'gespeeld'];
  const status = keuzeKnoppen($('#o-status'), opties);
  const huidig = view.querySelector(`#o-status [data-k="${(o.v.Status || '').split(/\s/)[0]}"]`)
    || [...view.querySelectorAll('#o-status [data-k]')].find((b) => (o.v.Status || '').startsWith(b.dataset.k));
  huidig?.click();
  view.querySelectorAll('[data-song]').forEach((b) => b.addEventListener('click', () => {
    const ta = $('#o-setlist');
    ta.value = (ta.value.trim() ? ta.value.trim() + '\n' : '') + b.dataset.song;
  }));
  $('#o-opslaan').addEventListener('click', async () => {
    const nieuw = { ...o, v: { ...o.v } };
    nieuw.naam = veiligeNaam($('#o-naam').value);
    nieuw.datum = $('#o-datum').value;
    if (!nieuw.naam) return toast('Vul een naam in');
    if (!nieuw.datum) return toast('Kies een datum');
    const zet = (k, val) => { if (val) nieuw.v[k] = val; else delete nieuw.v[k]; };
    zet('Plaats', eenRegel($('#o-plaats').value));
    zet('Tijd', eenRegel($('#o-tijd').value));
    const st = status()[0];
    zet('Status', st && (o.v.Status || '').startsWith(st) ? o.v.Status : st);
    zet('Speelduur', eenRegel($('#o-duur').value));
    zet('Setlist', $('#o-setlist').value.split('\n').map(eenRegel).filter(Boolean).join(', '));
    zet('Contact', eenRegel($('#o-contact').value));
    zet('Opmerking', eenRegel($('#o-opm').value));
    $('#o-opslaan').disabled = true;
    try {
      await updateFile(OPTREDENS, (oud) => zetOptreden(oud || OPT_START, o.kop, nieuw),
        `${o.kop ? 'Optreden aangepast' : 'Nieuw optreden'} door ${wie()}: ${nieuw.naam} (${nieuw.datum})`);
      const planningRaakt = !(isMisschien(nieuw) && (!o.kop || isMisschien(o))) && (!o.kop || o.datum !== nieuw.datum || o.naam !== nieuw.naam || (o.v.Status || '').split(' ')[0] !== (nieuw.v.Status || '').split(' ')[0]);
      toast(planningRaakt ? 'Opgeslagen ✓ De taken en het contentplan worden binnen een paar minuten bijgewerkt' : 'Opgeslagen ✓');
      const idx = parseOptredens(mem.get(OPTREDENS)).findIndex((x) => x.datum === nieuw.datum && x.naam === nieuw.naam);
      location.hash = idx >= 0 ? 'agenda:' + idx : 'agenda';
    } catch {
      $('#o-opslaan').disabled = false;
      toast('Opslaan lukte niet. Heb je internet?');
    }
  });
}

function schermNietKunnen() {
  view.innerHTML = `
    <a class="back" href="#agenda">‹ agenda</a>
    <h1>${ic('ban')} Ik kan niet</h1>
    <p class="muted">Vakantie, tentamen, werk? Zet het erin. Joey kijkt hier voordat hij iets boekt, en de automatische processen houden er rekening mee.</p>
    <label class="label" for="nk-van">Van</label>
    <input id="nk-van" class="field" type="date" value="${vandaagIso()}">
    <label class="label" for="nk-tot">Tot en met <span class="hulp">· leeg laten als het één dag is</span></label>
    <input id="nk-tot" class="field" type="date">
    <label class="label" for="nk-reden">Reden (mag leeg)</label>
    <input id="nk-reden" class="field" type="text" maxlength="60" placeholder="Bijvoorbeeld: vakantie">
    <button class="btn" id="stuurIn">Opslaan</button>`;
  $('#stuurIn').addEventListener('click', async () => {
    const van = $('#nk-van').value;
    let tot = $('#nk-tot').value;
    if (!van) return toast('Kies een datum');
    if (tot && tot < van) return toast('"Tot en met" ligt vóór "van"');
    if (tot === van) tot = '';
    const reden = eenRegel($('#nk-reden').value).replace(/·/g, '');
    const regel = `- ${van}${tot ? ` t/m ${tot}` : ''} · ${wie()}${reden ? ` · ${reden}` : ''}`;
    $('#stuurIn').disabled = true;
    try {
      await updateFile(BESCHIKBAAR, (oud) => {
        const nl = oud.includes('\r\n') ? '\r\n' : '\n';
        return (oud || NK_START).replace(/\s*$/, '') + nl + regel + nl;
      }, `${wie()} kan niet: ${van}${tot ? ' t/m ' + tot : ''}`);
      toast('Opgeslagen ✓');
      location.hash = 'agenda';
    } catch {
      $('#stuurIn').disabled = false;
      toast('Opslaan lukte niet. Heb je internet?');
    }
  });
}

/* ---------- Nummers ---------- */
function parseNummer(txt, pad) {
  const t = (txt || '').replace(/\r/g, '');
  const titel = (t.match(/^#\s+(.+)/m) || [])[1]?.trim() || basename(pad || '').replace(/\.md$/, '');
  const kopDeel = t.split(/^##\s/m)[0];
  const v = {};
  for (const r of kopDeel.split('\n')) { const f = r.match(/^\s*-\s*([^:]+):\s*(.*)$/); if (f) v[f[1].trim()] = f[2].trim(); }
  const sectie = (naam) => {
    const m = t.match(new RegExp('^##\\s+' + naam + '\\s*\\n([\\s\\S]*?)(?=^##\\s|(?![\\s\\S]))', 'mi'));
    return m ? m[1].replace(/^\n+|\s+$/g, '') : '';
  };
  return { titel, v, tekst: sectie('Tekst'), notities: sectie('Notities') };
}
const NUM_VELDEN = ['Soort', 'Status', 'Duur', 'Toonsoort', 'Tempo', 'Zang'];
const veiligBlok = (s) => String(s || '').replace(/\r/g, '').replace(/^(#{1,6})(\s)/gm, '＃$2').replace(/\s+$/, '');
function nummerBestand(n) {
  const sleutels = [...NUM_VELDEN, ...Object.keys(n.v).filter((k) => !NUM_VELDEN.includes(k))];
  const velden = sleutels.filter((k) => n.v[k]).map((k) => `- ${k}: ${eenRegel(n.v[k])}`).join('\n');
  return `# ${n.titel}\n\n${velden}${velden ? '\n\n' : ''}## Tekst\n${n.tekst ? '\n' + veiligBlok(n.tekst) + '\n' : ''}\n## Notities\n${n.notities ? '\n' + veiligBlok(n.notities) + '\n' : ''}`;
}

async function alleNummers() {
  const paden = (await listDir(NUMMERS)).filter((p) => !/README\.md$/i.test(p));
  const teksten = await Promise.all(paden.map((p) => readFile(p).catch(() => '')));
  return paden.map((p, i) => ({ pad: p, ...parseNummer(teksten[i], p) })).sort((a, b) => a.titel.localeCompare(b.titel));
}

async function schermNummer(pad) {
  const [txt, ot] = await Promise.all([readFile(pad), readFile(OPTREDENS)]);
  if (txt === null) { view.innerHTML = '<a class="back" href="#muziek">‹ muziek</a><p class="empty">Dit nummer bestaat niet meer.</p>'; return; }
  const n = parseNummer(txt, pad);
  const gespeeld = parseOptredens(ot).filter((o) => (o.v.Setlist || '').toLowerCase().split(/\s*,\s*/).includes(n.titel.toLowerCase()));
  view.innerHTML = `
    <a class="back" href="#muziek">‹ muziek</a>
    <h1>${esc(n.titel)}</h1>
    <p>${NUM_VELDEN.filter((k) => n.v[k]).map((k) => `<span class="chip">${esc(k === 'Soort' || k === 'Status' ? n.v[k] : k + ': ' + n.v[k])}</span>`).join('')}</p>
    <h2>Tekst</h2>
    ${n.tekst ? `<div class="copybox lyrics">${esc(n.tekst)}</div><div class="btnrow"><button class="btn btn--ghost btn--small" id="kopTekst">Kopieer tekst</button></div>` : '<p class="muted">Nog geen tekst. Tik op Aanpassen om hem erin te zetten.</p>'}
    <h2>Notities</h2>
    ${n.notities ? `<div class="copybox">${esc(n.notities)}</div>` : '<p class="muted">Akkoorden, opbouw, afspraken: zet het hier.</p>'}
    ${gespeeld.length ? `<h2>Op de setlist van</h2>${gespeeld.map((o) => `<p>${esc(datumKort(o.datum))}: ${esc(o.naam)}</p>`).join('')}` : ''}
    <div class="btnrow"><a class="btn" href="#nummer-bewerk:${encodeURIComponent(pad)}">${ic('pen')} Aanpassen</a></div>`;
  $('#kopTekst')?.addEventListener('click', () => kopieer(n.tekst, 'Tekst gekopieerd'));
}

async function schermNummerBewerk(pad) {
  const nieuw = !pad;
  const n = nieuw ? { titel: '', v: { Soort: 'eigen nummer', Status: 'idee' }, tekst: '', notities: '' } : parseNummer(await readFile(pad), pad);
  view.innerHTML = `
    <a class="back" href="${nieuw ? '#muziek' : '#nummer:' + encodeURIComponent(pad)}">‹ terug</a>
    <h1>${nieuw ? 'Nieuw nummer' : esc(n.titel)}</h1>
    <label class="label" for="n-titel">Titel</label><input id="n-titel" class="field" type="text" maxlength="80" value="${esc(n.titel)}" placeholder="Werktitel mag ook">
    <div class="label">Soort</div>
    <div class="person-pick" id="n-soort"></div>
    <input id="n-soort-vrij" class="field" type="text" maxlength="60" value="${esc(n.v.Soort || '')}" placeholder="eigen nummer, of cover (artiest)">
    <div class="label">Status</div>
    <div class="person-pick" id="n-status"></div>
    <input id="n-status-vrij" class="field" type="text" maxlength="60" value="${esc(n.v.Status || '')}">
    <label class="label" for="n-duur">Duur <span class="hulp">· minuten:seconden, voor de speelduur van de setlist</span></label>
    <input id="n-duur" class="field" type="text" inputmode="numeric" maxlength="8" value="${esc(n.v.Duur || '')}" placeholder="Bijvoorbeeld: 3:45">
    <label class="label" for="n-toon">Toonsoort</label>
    <input id="n-toon" class="field" type="text" maxlength="30" value="${esc(n.v.Toonsoort || '')}" placeholder="Bijvoorbeeld: E mineur">
    <label class="label" for="n-tempo">Tempo</label>
    <input id="n-tempo" class="field" type="text" maxlength="30" value="${esc(n.v.Tempo || '')}" placeholder="Bijvoorbeeld: 140 bpm">
    <label class="label" for="n-zang">Zang</label>
    <input id="n-zang" class="field" type="text" maxlength="60" value="${esc(n.v.Zang || '')}">
    <label class="label" for="n-tekst">Tekst</label>
    <textarea id="n-tekst" class="field mono" rows="14" placeholder="Couplet 1&#10;...&#10;&#10;Refrein&#10;...">${esc(n.tekst)}</textarea>
    <label class="label" for="n-notities">Notities <span class="hulp">· akkoorden, opbouw, afspraken</span></label>
    <textarea id="n-notities" class="field mono" rows="7">${esc(n.notities)}</textarea>
    <div class="btnrow"><button class="btn" id="n-opslaan">Opslaan</button>${nieuw ? '' : '<button class="btn btn--ghost" id="n-weg">' + ic('trash') + ' Verwijderen</button>'}</div>`;
  $('#n-weg')?.addEventListener('click', async () => {
    if (!confirm(`"${n.titel}" verwijderen? Tekst en notities zijn dan weg.`)) return;
    try {
      await deleteFile(pad, `Nummer verwijderd door ${wie()}: ${n.titel}`);
      mem.set('dir:' + NUMMERS, (mem.get('dir:' + NUMMERS) || []).filter((x) => x !== pad));
      toast('Verwijderd');
      location.hash = 'muziek';
    } catch { toast('Verwijderen lukte niet. Heb je internet?'); }
  });
  const vul = (id, waarden) => {
    keuzeKnoppen($(id), waarden);
    $(id).querySelectorAll('[data-k]').forEach((b) => b.addEventListener('click', () => { $(id + '-vrij').value = b.dataset.k; }));
  };
  vul('#n-soort', ['eigen nummer', 'cover']);
  vul('#n-status', ['idee', 'in de maak', 'tekst af', 'af', 'op de setlist']);
  $('#n-opslaan').addEventListener('click', async () => {
    const titel = veiligeNaam($('#n-titel').value);
    if (!titel) return toast('Vul een titel in');
    const hernoemd = !nieuw && titel !== n.titel;
    const doel = nieuw || hernoemd ? `${NUMMERS}/${titel}.md` : pad;
    if ((nieuw || (hernoemd && doel.toLowerCase() !== pad.toLowerCase())) && (await readFile(doel)) !== null) return toast('Er is al een nummer met die titel');
    const v = { ...n.v };
    const zet = (k, val) => { if (val) v[k] = val; else delete v[k]; };
    zet('Soort', eenRegel($('#n-soort-vrij').value));
    zet('Status', eenRegel($('#n-status-vrij').value));
    zet('Toonsoort', eenRegel($('#n-toon').value));
    zet('Tempo', eenRegel($('#n-tempo').value));
    const duur = duurSec($('#n-duur').value);
    zet('Duur', duur ? mmss(duur) : '');
    zet('Zang', eenRegel($('#n-zang').value));
    const inhoud = nummerBestand({ titel, v, tekst: $('#n-tekst').value, notities: $('#n-notities').value });
    $('#n-opslaan').disabled = true;
    try {
      await updateFile(doel, () => inhoud, `${nieuw ? 'Nieuw nummer' : hernoemd ? `Nummer hernoemd (${n.titel})` : 'Nummer aangepast'} door ${wie()}: ${titel}`);
      if (hernoemd && doel !== pad) await deleteFile(pad, `Oude naam weg: ${n.titel}`);
      const lijst = (mem.get('dir:' + NUMMERS) || []).filter((x) => x !== pad);
      if (!lijst.includes(doel)) lijst.push(doel);
      mem.set('dir:' + NUMMERS, lijst);
      toast('Opgeslagen ✓');
      location.hash = 'nummer:' + encodeURIComponent(doel);
    } catch {
      $('#n-opslaan').disabled = false;
      toast('Opslaan lukte niet. Heb je internet?');
    }
  });
}

/* ---------- Beelden (video's en foto's in een eigen privé-repo) ---------- */
const testMedia = new Map();
const mediaUrl = (pad) => `https://api.github.com/repos/${CFG.owner}/${MEDIA.repo}/contents/${encPath(pad)}`;
const ghKop = (extra = {}) => ({ Authorization: 'Bearer ' + token(), Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', ...extra });
const isVideo = (p) => /\.(mp4|mov|m4v|webm|3gp)$/i.test(p);
const MIME = { mp4: 'video/mp4', mov: 'video/quicktime', m4v: 'video/mp4', webm: 'video/webm', '3gp': 'video/3gpp', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', heic: 'image/heic', webp: 'image/webp', gif: 'image/gif' };
const mime = (p) => MIME[(p.match(/\.(\w+)$/) || [])[1]?.toLowerCase()] || 'application/octet-stream';
const mb = (n) => (n / 1048576).toFixed(n < 10485760 ? 1 : 0).replace('.', ',') + ' MB';

function beeldInfo(pad) {
  const b = basename(pad).replace(/\.\w+$/, '');
  const m = b.match(/^(\d{4}-\d{2}-\d{2})\s+(.*?)(?:\s+\(([^)]+)\))?$/);
  return m ? { datum: m[1], titel: m[2], wie: m[3] || '' } : { datum: '', titel: b, wie: '' };
}

async function mediaLijst() {
  if (mem.has('media')) return mem.get('media');
  let lijst = [];
  if (lokaal()) lijst = [...testMedia.entries()].map(([path, f]) => ({ path, size: f.size, sha: 'test' }));
  else {
    const r = await fetch(`https://api.github.com/repos/${CFG.owner}/${MEDIA.repo}/git/trees/${CFG.branch}?recursive=1`, { headers: ghKop(), cache: 'no-store' });
    if (r.status === 409) lijst = [];
    else if (!r.ok) { const e = new Error('media ' + r.status); e.status = r.status; throw e; }
    else lijst = (await r.json()).tree.filter((t) => t.type === 'blob' && t.path.startsWith(MEDIA.map + '/')).map((t) => ({ path: t.path, size: t.size, sha: t.sha }));
  }
  lijst.sort((a, b) => basename(b.path).localeCompare(basename(a.path)));
  mem.set('media', lijst);
  return lijst;
}

const beeldItem = (f) => {
  const b = beeldInfo(f.path);
  return `<a class="list-item beeld" href="#beeld:${encodeURIComponent(f.path)}"><span class="beeld__icoon">${isVideo(f.path) ? ic('film') : ic('camera')}</span><span>${esc(b.titel)}<span class="list-item__sub">${esc([b.datum && datumKort(b.datum), b.wie, mb(f.size)].filter(Boolean).join(' · '))}</span></span></a>`;
};

const GEEN_MEDIA = '<div class="note">Video\'s en foto\'s staan nog niet aan voor jouw sleutel. Vraag Jarno om bij jouw sleutel de repo <strong>no-existance-media</strong> aan te zetten.</div>';

async function schermMuziek() {
  const [nummers, media] = await Promise.all([alleNummers(), mediaLijst().catch((e) => ({ fout: e }))]);
  const eigen = nummers.filter((n) => !/cover/i.test(n.v.Soort || ''));
  const covers = nummers.filter((n) => /cover/i.test(n.v.Soort || ''));
  const songItem = (n) => `<a class="list-item" href="#nummer:${encodeURIComponent(n.pad)}">${esc(n.titel)}<span class="list-item__sub">${esc([/cover/i.test(n.v.Soort || '') ? n.v.Soort.replace(/^cover\s*/i, '') : '', n.v.Status, n.v.Duur, n.tekst ? 'met tekst' : 'nog geen tekst'].filter(Boolean).join(' · '))}</span></a>`;
  const beelden = media.fout ? (media.fout.status === 404 || media.fout.status === 403 ? GEEN_MEDIA : '<p class="muted">Beelden laden lukte niet.</p>')
    : media.length ? media.slice(0, 5).map(beeldItem).join('') + (media.length > 5 ? `<details><summary>Alle beelden (${media.length})</summary>${media.slice(5).map(beeldItem).join('')}</details>` : '')
    : '<p class="muted">Nog geen beelden. Upload de beste clip van de repetitie of het laatste optreden.</p>';
  view.innerHTML = `
    <h1>Muziek</h1>
    <div class="btnrow"><a class="btn" href="#podium:alle">${ic('mic')} Podiummodus</a><a class="btn" href="#beeld:nieuw">${ic('upload')} Video of foto uploaden</a><a class="btn btn--ghost" href="#nummer-bewerk:">${ic('plus')} Nummer</a></div>
    <h2>Beelden</h2>
    ${beelden}
    <h2>Eigen nummers</h2>
    ${eigen.map(songItem).join('') || '<p class="muted">Nog geen nummers.</p>'}
    ${covers.length ? `<h2>Covers</h2>${covers.map(songItem).join('')}` : ''}`;
}

async function schermBeeldNieuw() {
  const lijst = parseOptredens(await readFile(OPTREDENS));
  const v = vandaagIso();
  const recent = lijst.filter((o) => dagVerschil(o.datum) >= -30 && dagVerschil(o.datum) <= 1).reverse().slice(0, 4);
  view.innerHTML = `
    <a class="back" href="#muziek">‹ muziek</a>
    <h1>${ic('upload')} Uploaden</h1>
    <p class="muted">Een video of foto van een optreden of de repetitie. Iedereen in de band kan hem daarna bekijken, opslaan en delen. Maximaal ${mb(MEDIA.max)}: film in 1080p (niet 4K) of knip de video korter.</p>
    <label class="label" for="b-bestand">Bestand</label>
    <input id="b-bestand" class="field" type="file" accept="video/*,image/*">
    <div id="b-info" class="muted"></div>
    <label class="label" for="b-titel">Wat is het</label>
    <input id="b-titel" class="field" type="text" maxlength="60" placeholder="Bijvoorbeeld: Song 2, vanaf het podium">
    <div class="label">Waarbij</div>
    <div class="person-pick" id="b-bij"></div>
    <div class="progress" id="b-voortgang" hidden><div class="progress__bar"></div><span class="progress__txt"></span></div>
    <button class="btn" id="stuurIn">Uploaden</button>`;
  const opties = [...recent.map((o) => `${o.naam} (${datumKort(o.datum)})`), 'Repetitie', 'Anders'];
  const bij = keuzeKnoppen($('#b-bij'), opties);
  $('#b-bestand').addEventListener('change', () => {
    const f = $('#b-bestand').files[0];
    $('#b-info').innerHTML = f ? `${esc(f.name)} · <strong${f.size > MEDIA.max ? ' class="waarschuw"' : ''}>${mb(f.size)}</strong>${f.size > MEDIA.max ? ' · te groot' : ''}` : '';
  });
  $('#stuurIn').addEventListener('click', async () => {
    const f = $('#b-bestand').files[0];
    if (!f) return toast('Kies eerst een video of foto');
    if (f.size > MEDIA.max) return toast(`Te groot (${mb(f.size)}). Knip hem korter of film in 1080p.`);
    const keuze = bij()[0] || '';
    const o = recent.find((x) => keuze.startsWith(x.naam + ' ('));
    const datum = o ? o.datum : v;
    const waarbij = o ? o.naam : keuze === 'Anders' ? '' : keuze;
    const titel = veiligeNaam($('#b-titel').value) || (f.type.startsWith('image') ? 'Foto' : 'Video');
    const ext = ((f.name.match(/\.(\w{2,5})$/) || [])[1] || (f.type.startsWith('image') ? 'jpg' : 'mp4')).toLowerCase();
    const basis = veiligeNaam(`${datum} ${waarbij ? waarbij + ' - ' : ''}${titel}`) + ` (${wie()})`;
    const knop = $('#stuurIn');
    knop.disabled = true;
    const bar = $('#b-voortgang');
    bar.hidden = false;
    const zet = (p, t) => { bar.querySelector('.progress__bar').style.width = Math.round(p * 100) + '%'; bar.querySelector('.progress__txt').textContent = t; };
    try {
      zet(0, 'Voorbereiden…');
      const pad = await uploadBeeld(f, `${MEDIA.map}/${datum.slice(0, 7)}/${basis}`, ext, (p) => zet(p, p < 1 ? `Uploaden… ${Math.round(p * 100)}%` : 'Bijna klaar…'));
      zet(1, 'Klaar');
      mem.delete('media');
      try {
        await updateFile(INBOX, (oud) => voegInzendingToe(oud || INBOX_START,
          `### 🎬 Beelden · ${nlDatum(v)} · ${wie()}\n- Bestand: ${basename(pad)}\n- Waarbij: ${waarbij || 'anders'}\n- Soort: ${isVideo(pad) ? 'video' : 'foto'}\n${titel}`),
          `Beelden geüpload door ${wie()}: ${titel}`);
      } catch { /* het bestand staat er wel */ }
      toast('Geüpload ✓');
      location.hash = 'beeld:' + encodeURIComponent(pad);
    } catch (e) {
      knop.disabled = false;
      bar.hidden = true;
      toast(e.status === 404 || e.status === 403 ? 'Jouw sleutel mag nog niet bij de beelden. Vraag Jarno.' : e.status === 413 || e.status === 422 ? 'GitHub weigert dit bestand. Probeer een kortere video.' : 'Uploaden lukte niet. Heb je internet?');
    }
  });
}

function leesBase64(f) {
  return new Promise((ok, fout) => {
    const r = new FileReader();
    r.onload = () => ok(String(r.result).split(',')[1] || '');
    r.onerror = () => fout(r.error);
    r.readAsDataURL(f);
  });
}

/** Zet het bestand in de media-repo. Bestaat de naam al, dan komt er " 2" achter. */
async function uploadBeeld(f, basis, ext, voortgang) {
  if (lokaal()) {
    const pad = `${basis}.${ext}`;
    for (let p = 0; p <= 1; p += 0.25) { voortgang(p); await new Promise((r) => setTimeout(r, 120)); }
    testMedia.set(pad, f);
    return pad;
  }
  const inhoud = await leesBase64(f);
  for (let n = 1; n <= 5; n++) {
    const pad = `${basis}${n > 1 ? ' ' + n : ''}.${ext}`;
    const status = await new Promise((ok, fout) => {
      const x = new XMLHttpRequest();
      x.open('PUT', mediaUrl(pad));
      Object.entries(ghKop({ 'Content-Type': 'application/json' })).forEach(([k, val]) => x.setRequestHeader(k, val));
      x.upload.onprogress = (ev) => { if (ev.lengthComputable) voortgang(ev.loaded / ev.total); };
      x.onload = () => ok(x.status);
      x.onerror = () => fout(new Error('netwerk'));
      x.send(JSON.stringify({ message: `Beeld van ${wie()}: ${basename(pad)}`, content: inhoud, branch: CFG.branch }));
    });
    if (status === 201 || status === 200) return pad;
    if (status === 422 && n < 5) continue; // naam bestaat al
    const e = new Error('upload ' + status);
    e.status = status;
    throw e;
  }
  throw new Error('upload');
}

async function schermBeeld(pad) {
  if (pad === 'nieuw') return schermBeeldNieuw();
  const b = beeldInfo(pad);
  view.innerHTML = `
    <a class="back" href="#muziek">‹ muziek</a>
    <h1>${esc(b.titel)}</h1>
    <p class="muted">${esc([b.datum && datumKort(b.datum), b.wie && 'van ' + b.wie].filter(Boolean).join(' · '))}</p>
    <div id="speler" class="speler"><p class="muted">Laden… (een video kan even duren)</p></div>
    <div class="btnrow" id="beeldKnoppen" hidden>
      <button class="btn" id="delen">${ic('share')} Delen</button>
      <a class="btn btn--ghost" id="opslaan" download="${esc(basename(pad))}">⤓ Opslaan</a>
      <button class="btn btn--ghost" id="weg">${ic('trash')} Verwijderen</button>
    </div>
    <p class="muted">Met Delen zet je hem zo in Instagram, WhatsApp of je foto's.</p>`;
  let blob;
  try {
    if (lokaal()) blob = testMedia.get(pad);
    else {
      const r = await fetch(mediaUrl(pad) + `?ref=${CFG.branch}`, { headers: ghKop({ Accept: 'application/vnd.github.raw+json' }), cache: 'no-store' });
      if (!r.ok) throw Object.assign(new Error('media'), { status: r.status });
      blob = await r.blob();
    }
    if (!blob) throw Object.assign(new Error('weg'), { status: 404 });
  } catch (e) {
    $('#speler').innerHTML = e.status === 404 ? '<p class="empty">Dit bestand bestaat niet meer.</p>' : '<p class="note">Laden lukte niet. Heb je internet?</p>';
    return;
  }
  if (!location.hash.includes(encodeURIComponent(pad))) return; // al weggeklikt
  if (blobUrl) URL.revokeObjectURL(blobUrl);
  const getypt = new Blob([blob], { type: mime(pad) });
  blobUrl = URL.createObjectURL(getypt);
  $('#speler').innerHTML = isVideo(pad)
    ? `<video src="${blobUrl}" controls playsinline preload="metadata"></video>`
    : `<img src="${blobUrl}" alt="${esc(b.titel)}">`;
  $('#beeldKnoppen').hidden = false;
  $('#opslaan').href = blobUrl;
  $('#delen').addEventListener('click', async () => {
    const file = new File([getypt], basename(pad), { type: mime(pad) });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      try { await navigator.share({ files: [file], title: b.titel }); } catch { /* geannuleerd */ }
    } else toast('Delen kan niet op dit toestel. Gebruik Opslaan.');
  });
  $('#weg').addEventListener('click', async () => {
    if (!confirm(`"${b.titel}" verwijderen? Dan is hij voor de hele band weg.`)) return;
    try {
      if (lokaal()) testMedia.delete(pad);
      else {
        const info = await (await fetch(mediaUrl(pad) + `?ref=${CFG.branch}`, { headers: ghKop(), cache: 'no-store' })).json();
        const r = await fetch(mediaUrl(pad), { method: 'DELETE', headers: ghKop({ 'Content-Type': 'application/json' }), body: JSON.stringify({ message: `Beeld verwijderd door ${wie()}: ${basename(pad)}`, sha: info.sha, branch: CFG.branch }) });
        if (!r.ok) throw new Error('weg ' + r.status);
      }
      mem.delete('media');
      toast('Verwijderd');
      location.hash = 'muziek';
    } catch { toast('Verwijderen lukte niet.'); }
  });
}

/* ---------- Mail opstellen ---------- */
function handtekening() { return `Groet,\n${naam() || 'No Existance'}\nNo Existance\nnoexistance.nl · @noexistancenl`; }
const SJABLONEN = {
  'Bedankje na optreden': () => `Hoi [naam],\n\nNog bedankt dat we bij [podium] mochten spelen! We hadden het enorm naar ons zin en kregen leuke reacties uit het publiek.\n\nWe komen graag nog een keer terug. Is er binnenkort nog een avond waar we op kunnen?\n\n${handtekening()}`,
  'Opvolgen': () => `Hoi [naam],\n\nVorige week stuurden we een mail over een optreden bij [podium]. Ik wilde even checken of die goed is aangekomen.\n\nOp noexistance.nl staan live-video's, zodat je kunt horen hoe we klinken.\n\n${handtekening()}`,
  'Vraag om te spelen': () => `Hoi [naam],\n\nWij zijn No Existance, een rockband uit de Zaanstreek. We zouden graag een keer bij [podium] spelen. We hebben nu een set van ongeveer 20 minuten, en vanaf april 45 minuten.\n\nOp noexistance.nl staan live-video's, onder andere van Atlantic Jam. Song 2 was daar de meest bekeken video van de avond.\n\n${handtekening()}`,
  'Leeg': () => `\n\n${handtekening()}`,
};

function schermMail() {
  view.innerHTML = `
    <button class="back" onclick="history.back()">‹ terug</button>
    <h1>${ic('mail')} Mail opstellen</h1>
    <p class="muted">Kies een begin, pas het aan en tik op "Open in mail". Je mail-app opent met alles ingevuld. Kies daar <strong>booking@noexistance.nl</strong> als afzender.</p>
    <div class="label">Begin met</div>
    <div class="person-pick" id="m-sjabloon"></div>
    <label class="label" for="m-aan">Aan</label>
    <input id="m-aan" class="field" type="email" inputmode="email" autocomplete="off" placeholder="naam@podium.nl">
    <label class="label" for="m-onderwerp">Onderwerp</label>
    <input id="m-onderwerp" class="field" type="text" maxlength="120">
    <label class="label" for="m-tekst">Tekst</label>
    <textarea id="m-tekst" class="field" rows="12"></textarea>
    <div class="btnrow"><button class="btn" id="m-open">${ic('mail')} Open in mail</button><button class="btn btn--ghost" id="m-kopieer">Kopieer tekst</button></div>
    <p class="muted">Moet er een mail geschreven worden? Zet het als taak voor <strong>Automatische processen</strong> via ${ic('plus')} Insturen → Taak.</p>`;
  keuzeKnoppen($('#m-sjabloon'), Object.keys(SJABLONEN));
  $('#m-sjabloon').querySelectorAll('[data-k]').forEach((b) => b.addEventListener('click', () => {
    $('#m-tekst').value = SJABLONEN[b.dataset.k]();
    if (!$('#m-onderwerp').value) $('#m-onderwerp').value = b.dataset.k === 'Leeg' ? '' : 'No Existance';
  }));
  $('#m-open').addEventListener('click', () => {
    const aan = eenRegel($('#m-aan').value);
    const tekst = $('#m-tekst').value;
    if (/\[(naam|podium)\]/.test(tekst)) return toast('Vul eerst [naam] en [podium] in');
    location.href = `mailto:${encodeURIComponent(aan).replace(/%40/g, '@')}?subject=${encodeURIComponent($('#m-onderwerp').value)}&body=${encodeURIComponent(tekst)}`;
  });
  $('#m-kopieer').addEventListener('click', () => kopieer($('#m-tekst').value, 'Tekst gekopieerd'));
}

/** Na "Verstuurd": de regel in BOEKINGEN.md bijwerken (status, verstuurd op, opvolgen op). */
function boekingVerstuurd(oud, bestand) {
  const nl = oud.includes('\r\n') ? '\r\n' : '\n';
  const regels = oud.split(/\r?\n/);
  const nu = nlDatum(vandaagIso());
  const later = new Date();
  later.setDate(later.getDate() + 10);
  let kop = null;
  for (let i = 0; i < regels.length; i++) {
    const r = regels[i];
    if (!/^\s*\|/.test(r)) { kop = null; continue; }
    if (!kop) { kop = cells(r).map((c) => c.toLowerCase()); continue; }
    if (/^\s*\|?\s*:?-{2,}/.test(r) || !r.includes(bestand)) continue;
    const c = cells(r);
    const k = (naamDeel) => kop.findIndex((h) => h.startsWith(naamDeel));
    const st = k('status');
    if (st >= 0 && /concept/i.test(c[st] || '')) c[st] = 'verstuurd';
    const vo = k('verstuurd');
    if (vo >= 0 && !c[vo]) c[vo] = nu;
    const op = k('opvolgen');
    if (op >= 0) c[op] = nlDatum(isoDag(later));
    regels[i] = '| ' + c.join(' | ') + ' |';
  }
  return regels.join(nl);
}

/* ---------- Startscherm ---------- */
async function schermStart() {
  if (!naam()) return kiesNaam('#start');
  const [takenTxt, ot, bt, wb, kt, inbox, concepten, rt, nodigTxt, kasTxt, inpakTxt, ct] = await Promise.all([
    readFile(M + 'TAKEN.md'), readFile(OPTREDENS), readFile(BESCHIKBAAR), readFile(M + 'WEEKBERICHT.md'),
    readFile(M + 'KANSEN.md'), readFile(INBOX), listDir(M + 'concepten'), readFile(REPETITIES), readFile(NODIG), readFile(KAS), readFile(INPAK), readFile(CONTENT)]);
  const nk = parseNietKunnen(bt);
  const v = vandaagIso();
  const lijst = parseOptredens(ot);
  const volgendeIdx = lijst.findIndex((o) => o.datum >= v && !/afgezegd/i.test(o.v.Status || '') && !isMisschien(o));
  const volgende = lijst[volgendeIdx];
  const mijn = opVolgorde(mijnOpenTaken() || []);
  const vragen = lijst.map((o, i) => ({ o, i })).filter(({ o }) => o.datum >= v && isMisschien(o) && zonderAntwoord(o, nk));
  // Posts die vandaag moeten (of net te laat zijn): voor wie ze doet, en anders voor Jarno.
  const posts = teDoenPosts(parseContent(ct || '')).filter(({ p }) => (postWie(p) || 'Jarno') === naam()).slice(-2);
  const eerst = mijn.slice(0, Math.max(1, EERST - posts.length));
  const over = mijn.length - eerst.length;
  const repLijst = parseOptredens(rt);
  const nodig = parseNodig(nodigTxt);
  const nogNiet = nodig.vragen.filter((q) => !nodig.antw.some((a) => a.sleutel === q.sleutel && a.wie.toLowerCase() === naam().toLowerCase())).length;
  const repIdx = repLijst.findIndex((o) => o.datum >= v);
  const rep = repLijst[repIdx];
  const repStatus = rep ? (namenLijst(rep.v.Erbij).includes(naam()) ? 'je bent erbij' : namenLijst(rep.v['Kan niet']).includes(naam()) ? 'je kunt niet' : 'ben jij erbij? tik om het te zeggen') : '';
  const teVersturen = (takenTxt || '').split(/\r?\n/).filter((l) => /^\s*[-*]\s+\[ \]/.test(l) && /concepten\/.+\.md/.test(l)).length;
  const week = wb ? weekSecties(wb)[0] : null;
  const weekNieuw = wb && localStorage.getItem(GEZIEN + M + 'WEEKBERICHT.md') !== hash(wb);
  const deadlines = splitsDeadlines(deadlineRijen(kt), concepten).slice(0, 3);
  const open = openInzendingen(inbox);
  const ikNiet = volgende ? namenLijst(volgende.v['Kan niet']).includes(naam()) || wieKanNiet(nk, volgende.datum).includes(naam()) : false;
  const ikWel = volgende ? namenLijst(volgende.v['Wie speelt']).includes(naam()) : false;
  view.innerHTML = `
    ${installeerBanner()}
    <h1>Hoi ${esc(naam())}</h1>
    ${volgende ? `
      <a class="card hero" href="#agenda:${volgendeIdx}">
        ${datumBlok(volgende.datum)}
        <span class="hero__info"><span class="card__label">Volgende optreden · ${esc(wanneerTekst(volgende.datum))}</span>
        <strong>${esc(volgende.naam)}</strong>
        <span class="list-item__sub">${esc([volgende.v.Plaats, /te checken/i.test(volgende.v.Tijd || '') ? '' : volgende.v.Tijd].filter(Boolean).join(' · '))}</span>
        ${!ikWel && !ikNiet ? '<span class="list-item__sub waarschuw">Speel jij mee? Tik om het door te geven.</span>' : ''}</span>
      </a>` : '<p class="muted">Er staat nog geen optreden in de agenda.</p>'}
    ${vragen.map(({ o, i }) => `<div class="card seintje"><div class="seintje__kop"><strong>Kun jij op ${esc(datumKort(o.datum))}?</strong></div>
      <span class="list-item__sub"><a href="#agenda:${i}">${esc(o.naam)}</a> · ${esc([o.v.Plaats, o.v.Tijd].filter(Boolean).join(' · '))}. Nog niet geboekt.</span>
      <div class="btnrow"><button class="btn btn--small" data-kan="${i}">${ic('check')} Ik kan</button><button class="btn btn--ghost btn--small" data-kanniet="${i}">${ic('x')} Ik kan niet</button></div></div>`).join('')}
    ${startSeintjes(lijst, inbox, kasTxt, inpakTxt)}
    ${rep ? `<a class="list-item" href="#agenda:rep:${repIdx}">${ic('calendar')} Repetitie ${esc(wanneerTekst(rep.datum))}<span class="list-item__sub">${esc([datumKort(rep.datum), rep.v.Tijd, repStatus].filter(Boolean).join(' · '))}</span></a>` : ''}
    <div class="snel">
      <a href="#insturen">${ic('plus')}<span>Insturen</span></a>
      <a href="#beeld:nieuw">${ic('upload')}<span>Uploaden</span></a>
      <a href="#mail">${ic('mail')}<span>Mailen</span></a>
      <a href="#agenda:nietkunnen">${ic('ban')}<span>Kan niet</span></a>
    </div>
    <h2>Eerst dit</h2>
    ${posts.map(({ p, i, d }) => `<a class="minitaak minitaak--link" href="#content:${i}">${ic('film')} <strong>${d === vandaagIso() ? 'Vandaag posten' : `Nog posten (${esc(p.v.dag)})`}:</strong> ${esc(p.v.post || '')}${leeg(p.v.tekst) ? '' : ` ${inline(p.v.tekst)}`} ›</a>`).join('')}
    ${eerst.map(taakHtml).join('')}
    ${!posts.length && !eerst.length ? '<p class="muted">Geen open taken. Lekker.</p>' : ''}
    ${over > 0 ? `<a class="meerlink" href="#taken">Nog ${over} ${over === 1 ? 'taak' : 'taken'} ›</a>` : ''}
    ${teVersturen ? `<a class="list-item accent" href="#versturen">${ic('mail')} ${teVersturen} ${teVersturen === 1 ? 'mail of aanmelding staat' : 'mails en aanmeldingen staan'} klaar<span class="list-item__sub">Tekst klaar, alleen nog versturen${naam() === 'Joey' ? '' : ' (Joey)'}</span></a>` : ''}
    ${week ? `<a class="list-item" href="#bericht">${ic('quote')} Weekbericht ${weekNieuw ? '<span class="chip chip--rood">nieuw</span>' : ''}<span class="list-item__sub">${esc(week.titel)}</span></a>` : ''}
    ${nogNiet ? `<a class="list-item" href="#vragen">${ic('pen')} Nodig van de band<span class="list-item__sub">${nogNiet} ${nogNiet === 1 ? 'vraag' : 'vragen'} waar jij nog niet op antwoordde</span></a>` : ''}
    ${deadlines.length ? `<h2>Deadlines</h2>${deadlines.map((d) => { const c = koppelDeadline(d, concepten, kt).concept; return c ? `<a class="minitaak minitaak--link" href="#versturen:${encodeURIComponent(c)}"><strong>${inline(d.wanneer)}</strong> · ${inline(d.wat)} ›</a>` : `<div class="minitaak"><strong>${inline(d.wanneer)}</strong> · ${inline(d.wat)}</div>`; }).join('')}<a class="meerlink" href="#agenda">Agenda ›</a>` : ''}
    ${open.length ? `<p class="muted">${ic('inbox')} ${open.length} ${open.length === 1 ? 'inzending wacht' : 'inzendingen wachten'} op verwerking. <a href="#insturen">Bekijk</a></p>` : ''}
    <p class="muted klein">${concepten.length} teksten in Versturen · <a href="#kansen">Kansen</a> · <a href="#meer">Meer</a></p>`;
  bannerKnop();
  bindSeintjes(lijst);
  bindTaken();
  const antwoord = (b, i, ja) => {
    b.closest('.btnrow').querySelectorAll('button').forEach((x) => { x.disabled = true; });
    const o = lijst[i];
    zetAanwezig({ bestand: OPTREDENS, start: OPT_START, o, veldJa: 'Wie speelt', ja, bericht: `${naam()} ${ja ? 'kan' : 'kan niet'}: ${o.naam} (${o.datum})` })
      .finally(() => b.closest('.btnrow')?.querySelectorAll('button').forEach((x) => { x.disabled = false; }));
  };
  view.querySelectorAll('[data-kan]').forEach((b) => b.addEventListener('click', () => antwoord(b, +b.dataset.kan, true)));
  view.querySelectorAll('[data-kanniet]').forEach((b) => b.addEventListener('click', () => antwoord(b, +b.dataset.kanniet, false)));
}

/* ======================================================================
   v11: repetities, podiummodus en kas
   ====================================================================== */
const REPETITIES = M + 'REPETITIES.md';
const KAS = M + 'KAS.md';
const REP_START = '# Repetities\n\nDe repetities van de band. Vorm: `### JJJJ-MM-DD · Repetitie` met regels `- Sleutel: waarde` (Tijd, Plaats, Erbij, Kan niet, Oefenen, Opmerking). Oefenen is één regel, met komma\'s ertussen.\n';
const KAS_START = '# Kas\n\nGages en kosten van de band. Bedrag met + (binnen) of - (uitgegeven). Wie: wie het geld kreeg of voorschoot, of "Pot" als het via de bandpot ging. Verrekend: "ja" als het met de pot is rechtgezet.\n\n| Datum | Omschrijving | Bedrag | Wie | Verrekend |\n|---|---|---|---|---|\n';
const lijstVan = (s) => (s || '').split(/\s*,\s*/).map((x) => x.trim()).filter(Boolean);
const nlRegel = (oud) => ((oud || '').includes('\r\n') ? '\r\n' : '\n');

function songLinker(paden) {
  return (s) => {
    const p = paden.find((x) => basename(x).replace(/\.md$/, '').toLowerCase() === s.toLowerCase());
    return p ? `<a href="#nummer:${encodeURIComponent(p)}">${esc(s)}</a>` : esc(s);
  };
}

/** Zet "ik ben erbij / ik kan niet" in een blok van REPETITIES.md. */
async function zetAanwezig({ bestand, start, o, veldJa, ja, bericht }) {
  const ik = naam();
  const nieuw = { ...o, v: { ...o.v } };
  const s = new Set(namenLijst(o.v[veldJa]));
  const n = new Set(namenLijst(o.v['Kan niet']));
  const vrij = [veldJa, 'Kan niet'].filter((k) => o.v[k] && !namenLijst(o.v[k]).length).map((k) => o.v[k]);
  if (vrij.length) nieuw.v.Opmerking = [o.v.Opmerking, `Eerder: ${vrij.join('; ')}`].filter(Boolean).join(' ');
  if (ja) { s.add(ik); n.delete(ik); } else { n.add(ik); s.delete(ik); }
  const orde = (set) => NAMEN.filter((x) => set.has(x)).join(', ');
  nieuw.v[veldJa] = orde(s);
  nieuw.v['Kan niet'] = orde(n);
  try {
    await updateFile(bestand, (oud) => zetOptreden(oud || start, o.kop, nieuw), bericht);
    toast(ja ? 'Genoteerd: je bent erbij' : 'Genoteerd: je kunt niet');
    render();
  } catch { toast('Opslaan lukte niet. Heb je internet?'); }
}

/* ---------- Repetities ---------- */
function repKaart(nk) {
  return ({ o, i }) => {
    const erbij = namenLijst(o.v.Erbij);
    const niet = [...new Set([...namenLijst(o.v['Kan niet']), ...wieKanNiet(nk, o.datum)])];
    const sub = [o.v.Tijd, o.v.Plaats, wanneerTekst(o.datum)].filter(Boolean).join(' · ');
    return `<a class="list-item gig" href="#agenda:rep:${i}">${datumBlok(o.datum)}<span class="gig__info"><strong>${esc(o.naam)}</strong> <span class="chip${erbij.length === NAMEN.length ? ' chip--groen' : ''}">${erbij.length}/${NAMEN.length} erbij</span>
      <span class="list-item__sub">${esc(sub)}</span>
      ${niet.length ? `<span class="list-item__sub waarschuw">${ic('alert')} Kan niet: ${esc(niet.join(', '))}</span>` : ''}</span></a>`;
  };
}

async function schermRep(i) {
  const [rt, bt, paden] = await Promise.all([readFile(REPETITIES), readFile(BESCHIKBAAR), listDir(NUMMERS)]);
  const o = parseOptredens(rt)[i];
  if (!o) { view.innerHTML = '<a class="back" href="#agenda">‹ agenda</a><p class="empty">Deze repetitie bestaat niet meer.</p>'; return; }
  const nk = parseNietKunnen(bt);
  const ik = naam();
  const erbij = namenLijst(o.v.Erbij);
  const niet = [...new Set([...namenLijst(o.v['Kan niet']), ...wieKanNiet(nk, o.datum)])];
  const onbekend = NAMEN.filter((n) => !erbij.includes(n) && !niet.includes(n));
  const oefenen = lijstVan(o.v.Oefenen);
  const songLink = songLinker(paden);
  const toekomst = o.datum >= vandaagIso();
  const alleN = await alleNummers();
  const velden = ['Tijd', 'Plaats', 'Voorbereiding', 'Opmerking'].filter((k) => o.v[k])
    .map((k) => `<div class="card__field"><span class="card__label">${k}</span>${inline(o.v[k])}</div>`).join('');
  view.innerHTML = `
    <a class="back" href="#agenda">‹ agenda</a>
    <div class="gigkop">${datumBlok(o.datum)}<div><h1>${esc(o.naam)}</h1><p class="muted">${esc(datumKort(o.datum))} · ${esc(wanneerTekst(o.datum))}</p></div></div>
    ${velden ? `<div class="card">${velden}</div>` : ''}
    <h2>Wie is erbij</h2>
    <div class="card">
      <div class="card__field"><span class="card__label">Erbij</span>${erbij.length ? esc(erbij.join(', ')) : '<span class="muted">nog niemand</span>'}</div>
      ${niet.length ? `<div class="card__field"><span class="card__label">Kan niet</span>${esc(niet.join(', '))}</div>` : ''}
      ${onbekend.length ? `<div class="card__field"><span class="card__label">Nog niets gezegd</span>${esc(onbekend.join(', '))}</div>` : ''}
    </div>
    ${toekomst && ik ? `<div class="btnrow"><button class="btn${erbij.includes(ik) ? '' : ' btn--ghost'}" id="ikJa">${ic('check')} Ik ben erbij</button><button class="btn${niet.includes(ik) ? '' : ' btn--ghost'}" id="ikNee">${ic('x')} Ik kan niet</button></div>` : ''}
    <h2>Wat we oefenen</h2>
    ${oefenen.length ? `<ol class="setlist">${oefenen.map((s) => `<li>${songLink(s)}</li>`).join('')}</ol>${setlistDuur(oefenen, alleN, '')}` : '<p class="muted">Nog niets gekozen. Zet het erin via Aanpassen, of laat het leeg: het wordt de dag ervoor automatisch ingevuld met de setlist van het volgende optreden.</p>'}
    <div class="btnrow">
      <a class="btn" href="#podium:rep:${i}">${ic('mic')} Podiummodus</a>
      ${o.v.Plaats ? `<a class="btn btn--ghost" href="${esc(routeLink(o.v.Plaats))}" target="_blank" rel="noopener">${ic('pin')} Route</a>` : ''}
      ${toekomst ? `<button class="btn btn--ghost" id="ics">${ic('calendar-plus')} In mijn agenda</button>` : ''}
      <a class="btn btn--ghost" href="#agenda:rep-bewerk:${i}">${ic('pen')} Aanpassen</a>
    </div>`;
  $('#ics')?.addEventListener('click', () => icsDownload({ ...o, v: { ...o.v, Setlist: o.v.Oefenen } }));
  const zet = (ja) => zetAanwezig({ bestand: REPETITIES, start: REP_START, o, veldJa: 'Erbij', ja, bericht: `${ik} ${ja ? 'is erbij' : 'kan niet'}: repetitie ${o.datum}` });
  $('#ikJa')?.addEventListener('click', () => zet(true));
  $('#ikNee')?.addEventListener('click', () => zet(false));
}

async function schermRepBewerk(i) {
  const lijst = parseOptredens(await readFile(REPETITIES));
  const vorige = lijst[lijst.length - 1];
  const o = i === null ? { datum: '', naam: 'Repetitie', kop: '', v: { Tijd: vorige?.v.Tijd || '', Plaats: vorige?.v.Plaats || '' } } : lijst[i];
  if (!o) { location.hash = 'agenda'; return; }
  const nummers = (await listDir(NUMMERS)).filter((p) => !/README\.md$/i.test(p)).map((p) => basename(p).replace(/\.md$/, ''));
  view.innerHTML = `
    <a class="back" href="${i === null ? '#agenda' : '#agenda:rep:' + i}">‹ terug</a>
    <h1>${i === null ? 'Nieuwe repetitie' : 'Repetitie aanpassen'}</h1>
    <label class="label" for="r-datum">Datum</label>
    <input id="r-datum" class="field" type="date" value="${esc(o.datum)}">
    ${i === null ? '<div class="label">Herhalen</div><div class="person-pick" id="r-herhaal"></div>' : ''}
    <label class="label" for="r-tijd">Tijd</label>
    <input id="r-tijd" class="field" type="text" maxlength="40" value="${esc(o.v.Tijd || '')}" placeholder="Bijvoorbeeld: 19:30 tot 22:00">
    <label class="label" for="r-plaats">Plaats</label>
    <input id="r-plaats" class="field" type="text" maxlength="100" value="${esc(o.v.Plaats || '')}" placeholder="Oefenruimte en plaats">
    <label class="label" for="r-oef">Wat we oefenen <span class="hulp">· één nummer per regel, of tik hieronder</span></label>
    <textarea id="r-oef" class="field" rows="5">${esc(lijstVan(o.v.Oefenen).join('\n'))}</textarea>
    <div class="songchips">${nummers.map((n) => `<button type="button" class="chip" data-song="${esc(n)}">${ic('plus')} ${esc(n)}</button>`).join('')}</div>
    <label class="label" for="r-opm">Opmerking</label>
    <input id="r-opm" class="field" type="text" maxlength="200" value="${esc(o.v.Opmerking || '')}">
    <div class="btnrow"><button class="btn" id="r-opslaan">Opslaan</button>${i === null ? '' : `<button class="btn btn--ghost" id="r-weg">${ic('trash')} Weghalen</button>`}</div>`;
  const herhaal = i === null ? keuzeKnoppen($('#r-herhaal'), ['Eén keer', 'Elke week, 4x', 'Elke week, 8x', 'Om de week, 4x']) : () => [];
  if (i === null) view.querySelector('#r-herhaal [data-k]').click();
  view.querySelectorAll('[data-song]').forEach((b) => b.addEventListener('click', () => {
    const ta = $('#r-oef');
    ta.value = (ta.value.trim() ? ta.value.trim() + '\n' : '') + b.dataset.song;
  }));
  $('#r-weg')?.addEventListener('click', async () => {
    if (!confirm('Deze repetitie weghalen?')) return;
    try {
      await updateFile(REPETITIES, (oud) => {
        const delen = (oud || '').replace(/\r\n/g, '\n').split(/^(?=### )/m).filter((d) => d.split('\n')[0].trim() !== o.kop);
        return delen.join('').replace(/\n{3,}/g, '\n\n').trimEnd().split('\n').join(nlRegel(oud)) + nlRegel(oud);
      }, `Repetitie ${o.datum} weggehaald door ${wie()}`);
      toast('Weggehaald');
      location.hash = 'agenda';
    } catch { toast('Opslaan lukte niet. Heb je internet?'); }
  });
  $('#r-opslaan').addEventListener('click', async () => {
    const datum = $('#r-datum').value;
    if (!datum) return toast('Kies een datum');
    const basis = { ...o, v: { ...o.v } };
    const zet = (k, val) => { if (val) basis.v[k] = val; else delete basis.v[k]; };
    zet('Tijd', eenRegel($('#r-tijd').value));
    zet('Plaats', eenRegel($('#r-plaats').value));
    zet('Oefenen', $('#r-oef').value.split('\n').map(eenRegel).filter(Boolean).join(', '));
    zet('Opmerking', eenRegel($('#r-opm').value));
    const keuze = herhaal()[0] || 'Eén keer';
    const aantal = /8x/.test(keuze) ? 8 : /4x/.test(keuze) ? 4 : 1;
    const stap = /Om de week/.test(keuze) ? 14 : 7;
    const datums = Array.from({ length: aantal }, (_, k) => { const d = new Date(datum + 'T12:00'); d.setDate(d.getDate() + k * stap); return isoDag(d); });
    $('#r-opslaan').disabled = true;
    try {
      await updateFile(REPETITIES, (oud) => {
        let txt = oud || REP_START;
        datums.forEach((d, k) => {
          const blok = { ...basis, datum: d, v: { ...basis.v } };
          if (k > 0) { delete blok.v.Erbij; delete blok.v['Kan niet']; }
          txt = zetOptreden(txt, k === 0 ? o.kop : '', blok);
        });
        return txt;
      }, `${o.kop ? 'Repetitie aangepast' : aantal > 1 ? aantal + ' repetities gepland' : 'Repetitie gepland'} door ${wie()} (${datum})`);
      toast(aantal > 1 ? `${aantal} repetities gepland ✓` : 'Opgeslagen ✓');
      const idx = parseOptredens(mem.get(REPETITIES)).findIndex((x) => x.datum === datum);
      location.hash = idx >= 0 ? 'agenda:rep:' + idx : 'agenda';
    } catch {
      $('#r-opslaan').disabled = false;
      toast('Opslaan lukte niet. Heb je internet?');
    }
  });
}

/* ---------- Podiummodus: setlist en teksten groot, werkt offline ---------- */
let wakeLock = null;
function podiumUit() {
  document.body.classList.remove('podium');
  try { wakeLock?.release(); } catch { /* al los */ }
  wakeLock = null;
}

async function schermPodium(arg) {
  const [soort, nr] = (arg || '').split(':');
  const rep = soort === 'rep';
  const alle = soort === 'alle';
  const terug = alle ? '#muziek' : rep ? `#agenda:rep:${nr}` : `#agenda:${nr}`;
  const nummers = await alleNummers(); // leest alle teksten: daarna werken ze ook offline
  const o = alle ? { naam: 'Alle nummers', v: {} } : parseOptredens(await readFile(rep ? REPETITIES : OPTREDENS))[+nr];
  if (!o) { view.innerHTML = `<a class="back" href="${terug}">‹ terug</a><p class="empty">Dit bestaat niet meer.</p>`; return; }
  let lijst = lijstVan(rep ? o.v.Oefenen : o.v.Setlist);
  const geenSetlist = !alle && !lijst.length;
  if (!lijst.length) lijst = nummers.map((x) => x.titel);
  if (!lijst.length) { view.innerHTML = `<a class="back" href="${terug}">‹ terug</a><p class="empty">Er staan nog geen nummers in de app.</p>`; return; }
  const sleutel = (x) => x.toLowerCase().trim();
  const vind = (s) => nummers.find((x) => sleutel(x.titel) === sleutel(s) || sleutel(basename(x.pad).replace(/\.md$/, '')) === sleutel(s));
  document.body.classList.add('podium');
  const LSG = 'ne_podium_grootte';
  let pos = -1;
  const teken = () => {
    if (pos < 0) {
      view.innerHTML = `
        <div class="podium__balk"><a class="podium__knop" href="${terug}">${ic('x')} Sluiten</a><span class="podium__naam">${esc(o.naam)}</span></div>
        ${geenSetlist ? `<p class="muted">Hier staat nog geen setlist, dus je ziet alle nummers. Zet de setlist erin via <a href="${rep ? `#agenda:rep-bewerk:${nr}` : `#agenda:bewerk:${nr}`}">Aanpassen</a>.</p>` : ''}
        <ol class="podium__lijst">${lijst.map((s, k) => `<li><button data-pos="${k}"><span>${esc(s)}</span>${vind(s)?.tekst ? '' : '<small>geen tekst</small>'}</button></li>`).join('')}</ol>
        <p class="muted klein">Tik op een nummer voor de tekst. Het scherm blijft aan. Heb je dit één keer geopend, dan werkt het ook zonder internet.</p>`;
      view.querySelectorAll('[data-pos]').forEach((b) => b.addEventListener('click', () => { pos = +b.dataset.pos; teken(); }));
    } else {
      const s = lijst[pos];
      const n = vind(s);
      const grootte = +localStorage.getItem(LSG) || 1.5;
      view.innerHTML = `
        <div class="podium__balk"><button class="podium__knop" id="p-lijst">‹ Lijst</button><span class="podium__naam">${pos + 1} / ${lijst.length}</span>
          <span class="podium__maat"><button class="podium__knop" id="p-klein" aria-label="Kleiner">${ic('minus')}</button><button class="podium__knop" id="p-groot" aria-label="Groter">${ic('plus')}</button></span></div>
        <h1 class="podium__titel">${esc(s)}</h1>
        <div class="podium__tekst" style="font-size:${grootte}rem">${n?.tekst ? esc(n.tekst) : n?.notities ? '<span class="card__label">Notities (nog geen tekst)</span>\n' + esc(n.notities) : '<span class="muted">Nog geen tekst voor dit nummer.</span>'}</div>
        <div class="podium__nav">
          <button id="p-vorige" ${pos === 0 ? 'disabled' : ''}>‹ ${esc(lijst[pos - 1] || '')}</button>
          <button id="p-volgende" ${pos === lijst.length - 1 ? 'disabled' : ''}>${esc(lijst[pos + 1] || '')} ›</button>
        </div>`;
      $('#p-lijst').addEventListener('click', () => { pos = -1; teken(); });
      $('#p-vorige').addEventListener('click', () => { pos--; teken(); });
      $('#p-volgende').addEventListener('click', () => { pos++; teken(); });
      const maat = (d) => { localStorage.setItem(LSG, String(Math.min(3.5, Math.max(0.9, grootte + d)))); teken(); };
      $('#p-klein').addEventListener('click', () => maat(-0.2));
      $('#p-groot').addEventListener('click', () => maat(0.2));
    }
    window.scrollTo(0, 0);
  };
  teken();
  try { wakeLock = await navigator.wakeLock?.request('screen'); } catch { wakeLock = null; }
}

/* ---------- Kas: gages en kosten ---------- */
const bedragVan = (s) => {
  const t = String(s || '').replace(/[€\s]/g, '');
  const n = parseFloat(/,\d{1,2}$/.test(t) ? t.replace(/\./g, '').replace(',', '.') : t.replace(/,/g, ''));
  return Number.isFinite(n) ? n : 0;
};
const euro = (n) => n.toLocaleString('nl-NL', { style: 'currency', currency: 'EUR' });
function parseKas(txt) {
  return (txt || '').replace(/\r/g, '').split('\n')
    .filter((r) => /^\s*\|/.test(r) && !/^\s*\|?\s*:?-{2,}/.test(r))
    .map((r) => { const c = cells(r); return { raw: r, datum: c[0] || '', wat: c[1] || '', bedrag: bedragVan(c[2]), wie: c[3] || 'Pot', verrekend: /^ja/i.test(c[4] || '') }; })
    .filter((r) => /^\d{4}-\d{2}-\d{2}$/.test(r.datum));
}
const kasOpen = (r) => !/^pot$/i.test(r.wie) && !r.verrekend;

async function schermKas(arg) {
  if (arg === 'nieuw') return schermKasNieuw();
  const rijen = parseKas(await readFile(KAS));
  const saldo = rijen.reduce((s, r) => s + r.bedrag, 0);
  const inPot = rijen.filter((r) => !kasOpen(r)).reduce((s, r) => s + r.bedrag, 0);
  const jaar = vandaagIso().slice(0, 4);
  const ditJaar = rijen.filter((r) => r.datum.startsWith(jaar));
  const binnen = ditJaar.filter((r) => r.bedrag > 0).reduce((s, r) => s + r.bedrag, 0);
  const uit = ditJaar.filter((r) => r.bedrag < 0).reduce((s, r) => s + r.bedrag, 0);
  const perPersoon = {};
  rijen.filter(kasOpen).forEach((r) => { perPersoon[r.wie] = (perPersoon[r.wie] || 0) + r.bedrag; });
  const open = Object.entries(perPersoon).filter(([, b]) => Math.abs(b) >= 0.005);
  view.innerHTML = `
    <a class="back" href="#meer">‹ meer</a>
    <h1>${ic('wallet')} Kas</h1>
    <div class="card kas__saldo"><span class="card__label">Saldo van de band</span><b class="${saldo < 0 ? 'min' : ''}">${euro(saldo)}</b>
      <span class="list-item__sub">Nu in de pot: ${euro(inPot)}${open.length ? '. De rest staat nog open bij bandleden.' : ''}</span></div>
    <div class="kas__jaar"><div class="card"><span class="card__label">Binnen in ${jaar}</span>${euro(binnen)}</div><div class="card"><span class="card__label">Uitgegeven in ${jaar}</span>${euro(-uit)}</div></div>
    <div class="btnrow"><a class="btn" href="#kas:nieuw">${ic('plus')} Gage of kosten</a></div>
    ${open.length ? `<h2>Nog verrekenen</h2><div class="card">${open.map(([w, b]) => `<div class="card__field">${b < 0 ? `De pot moet <strong>${esc(w)}</strong> nog ${euro(-b)} terugbetalen` : `<strong>${esc(w)}</strong> heeft nog ${euro(b)} van de band (moet in de pot)`}</div>`).join('')}</div>` : ''}
    <h2>Alles</h2>
    ${rijen.length ? [...rijen].reverse().map((r) => `
      <div class="kas__rij">
        <span class="kas__wat">${esc(r.wat)}<span class="list-item__sub">${esc(datumKort(r.datum))} · ${esc(r.wie)}${kasOpen(r) ? ' · <span class="waarschuw">nog verrekenen</span>' : ''}</span></span>
        <b class="${r.bedrag < 0 ? 'min' : 'plus'}">${r.bedrag > 0 ? '+' : ''}${euro(r.bedrag)}</b>
        <span class="kas__acties">${kasOpen(r) ? `<button class="btn btn--ghost btn--small" data-verreken="${esc(r.raw)}">${ic('check')} Verrekend</button>` : ''}<button class="nk__x" data-weg="${esc(r.raw)}" aria-label="Weghalen">×</button></span>
      </div>`).join('') : '<p class="muted">Nog niets ingevuld. Begin met de gage van het laatste optreden.</p>'}
    <p class="muted klein">Staat in marketing/KAS.md. De automatische processen lezen mee, maar veranderen niets aan de kas.</p>`;
  const wijzigRegel = async (raw, nieuw, bericht) => {
    try {
      await updateFile(KAS, (oud) => (oud || '').split(/\r?\n/).flatMap((r) => (r.trim() === raw.trim() ? (nieuw === null ? [] : [nieuw]) : [r])).join(nlRegel(oud)), bericht);
      toast('Opgeslagen ✓');
      render();
    } catch { toast('Opslaan lukte niet. Heb je internet?'); }
  };
  view.querySelectorAll('[data-verreken]').forEach((b) => b.addEventListener('click', () => {
    const c = cells(b.dataset.verreken);
    while (c.length < 5) c.push('');
    c[4] = 'ja';
    wijzigRegel(b.dataset.verreken, '| ' + c.slice(0, 5).join(' | ') + ' |', `Kas: verrekend door ${wie()}`);
  }));
  view.querySelectorAll('[data-weg]').forEach((b) => b.addEventListener('click', () => {
    if (confirm('Deze regel uit de kas halen?')) wijzigRegel(b.dataset.weg, null, `Kas: regel weggehaald door ${wie()}`);
  }));
}

function schermKasNieuw() {
  const pre = JSON.parse(sessionStorage.getItem('ne_prefill_kas') || 'null') || {};
  sessionStorage.removeItem('ne_prefill_kas');
  view.innerHTML = `
    <a class="back" href="#kas">‹ kas</a>
    <h1>Gage of kosten</h1>
    <div class="label">Wat is het?</div>
    <div class="person-pick" id="k-soort"></div>
    <label class="label" for="k-bedrag">Bedrag in euro</label>
    <input id="k-bedrag" class="field" type="text" inputmode="decimal" maxlength="12" placeholder="Bijvoorbeeld: 150 of 24,50">
    <label class="label" for="k-wat">Omschrijving</label>
    <input id="k-wat" class="field" type="text" maxlength="80" value="${esc(pre.wat || '')}" placeholder="Bijvoorbeeld: gage Atlantic Jam, nieuwe snaren, flyers">
    <label class="label" for="k-datum">Datum</label>
    <input id="k-datum" class="field" type="date" value="${esc(pre.datum || vandaagIso())}">
    <div class="label" id="k-wielabel">Wie kreeg het geld?</div>
    <div class="person-pick" id="k-wie"></div>
    <p class="muted klein">Kies "Pot" als het via de bandpot ging. Kies een naam als iemand het geld kreeg of voorschoot: dan zie je in de kas wat er nog verrekend moet worden.</p>
    <button class="btn" id="k-opslaan">Opslaan</button>`;
  const soort = keuzeKnoppen($('#k-soort'), ['Gage of inkomsten', 'Kosten']);
  const wieK = keuzeKnoppen($('#k-wie'), ['Pot', ...NAMEN]);
  $('#k-soort').addEventListener('click', () => { $('#k-wielabel').textContent = soort()[0] === 'Kosten' ? 'Wie betaalde?' : 'Wie kreeg het geld?'; });
  view.querySelector(`#k-soort [data-k="${pre.soort === 'kosten' ? 'Kosten' : 'Gage of inkomsten'}"]`).click();
  view.querySelector('#k-wie [data-k="Pot"]').click();
  $('#k-opslaan').addEventListener('click', async () => {
    const bedrag = Math.abs(bedragVan($('#k-bedrag').value));
    const wat = eenRegel($('#k-wat').value).replace(/\|/g, '/');
    const datum = $('#k-datum').value;
    if (!bedrag) return toast('Vul een bedrag in');
    if (!wat) return toast('Vul een omschrijving in');
    if (!datum) return toast('Kies een datum');
    const min = soort()[0] === 'Kosten';
    const w = wieK()[0] || 'Pot';
    const regel = `| ${datum} | ${wat} | ${min ? '-' : '+'}${bedrag.toFixed(2).replace('.', ',')} | ${w} | ${w === 'Pot' ? 'ja' : ''} |`;
    $('#k-opslaan').disabled = true;
    try {
      await updateFile(KAS, (oud) => {
        const nl = nlRegel(oud);
        const r = (oud || KAS_START).replace(/\r\n/g, '\n').replace(/\s*$/, '').split('\n');
        let laatste = -1;
        r.forEach((x, k) => { if (/^\s*\|/.test(x)) laatste = k; });
        if (laatste < 0) { r.push('', '| Datum | Omschrijving | Bedrag | Wie | Verrekend |', '|---|---|---|---|---|'); laatste = r.length - 1; }
        r.splice(laatste + 1, 0, regel);
        return r.join(nl) + nl;
      }, `Kas: ${min ? 'kosten' : 'inkomsten'} ${wat} (${wie()})`);
      toast('Opgeslagen ✓');
      location.hash = 'kas';
    } catch {
      $('#k-opslaan').disabled = false;
      toast('Opslaan lukte niet. Heb je internet?');
    }
  });
}

/* ---------- Nodig van de band: vragen beantwoorden ---------- */
const NODIG = M + 'NODIG VAN DE BAND.md';
const ANTW_KOP = '## Antwoorden van de band';

/** Haalt de vragen uit het bestand: rijen van de tabel onder "## Open" en genummerde vragen. */
function parseNodig(txt) {
  const regels = (txt || '').replace(/\r/g, '').split('\n');
  const vragen = [];
  let sectie = '';
  let tabelKop = true;
  for (const r of regels) {
    const h = r.match(/^##\s+(.+)/);
    if (h) { sectie = h[1].trim(); tabelKop = true; continue; }
    if (/^geregeld|^antwoorden|^verwerkte antwoorden/i.test(sectie)) continue;
    if (/^\s*\|/.test(r)) {
      if (/^\s*\|?\s*:?-{2,}/.test(r)) continue;
      if (tabelKop) { tabelKop = false; continue; }
      const c = cells(r);
      if (c[0]) vragen.push({ sleutel: eenRegel(c[0].replace(/\*/g, '')).slice(0, 70), tekst: c[0], extra: [c[2] && `Wie: ${c[2]}`, c[3] && `Voor: ${c[3]}`].filter(Boolean).join(' · '), sectie });
      continue;
    }
    const n = r.match(/^\s*(\d+)\.\s+(.+)/);
    if (n) vragen.push({ sleutel: `Vraag ${n[1]}`, tekst: n[2], extra: '', sectie });
  }
  // Antwoorden: "- Sleutel · Naam · datum: tekst"
  const antw = [];
  [ANTW_KOP, '## Verwerkte antwoorden'].forEach((kop) => {
    const start = regels.findIndex((r) => r.trim() === kop);
    if (start < 0) return;
    for (const r of regels.slice(start + 1)) {
      if (/^##\s/.test(r)) break;
      const m = r.match(/^\s*-\s*(.+?)\s*·\s*([^·]+?)\s*·\s*([^:]+?):\s*(.*)$/);
      if (m) antw.push({ sleutel: m[1].trim(), wie: m[2].trim(), datum: m[3].trim(), tekst: m[4].trim() });
    }
  });
  return { vragen, antw };
}

async function schermVragen() {
  const txt = await readFile(NODIG);
  if (txt === null) { view.innerHTML = '<a class="back" href="#meer">‹ meer</a><p class="empty">Er staan geen vragen open.</p>'; return; }
  const { vragen, antw } = parseNodig(txt);
  const sleutels = new Set(vragen.map((v) => v.sleutel));
  const los = antw.filter((a) => !sleutels.has(a.sleutel));
  const antwHtml = (lijst) => lijst.map((a) => `<div class="antw"><strong>${esc(a.wie)}</strong> <span class="muted klein">${esc(a.datum)}</span><br>${inline(a.tekst)}</div>`).join('');
  const groepen = [...new Set(vragen.map((v) => v.sectie))];
  view.innerHTML = `
    <a class="back" href="#meer">‹ meer</a>
    <h1>Nodig van de band</h1>
    <p class="muted">Tik op <strong>Antwoorden</strong> bij een vraag. Je antwoord wordt binnen een paar minuten automatisch verwerkt: het plan wordt bijgewerkt en de vraag gaat naar "Geregeld".</p>
    ${groepen.map((g) => `<h2>${esc(g)}</h2>${vragen.map((v, k) => ({ v, k })).filter(({ v }) => v.sectie === g).map(({ v, k }) => {
      const mijn = antw.filter((a) => a.sleutel === v.sleutel);
      return `<div class="card vraag">
        <div>${inline(v.tekst)}</div>
        ${v.extra ? `<div class="list-item__sub">${inline(v.extra)}</div>` : ''}
        ${mijn.length ? `<div class="antwoorden">${antwHtml(mijn)}</div>` : ''}
        <div class="vraag__form" id="vf-${k}" hidden>
          <textarea class="field" rows="3" maxlength="1000" placeholder="Jouw antwoord"></textarea>
          <button class="btn btn--small" data-opslaan="${k}">Opslaan</button>
        </div>
        <button class="btn btn--ghost btn--small" data-open="${k}">${ic('pen')} Antwoorden</button>
      </div>`;
    }).join('')}`).join('')}
    ${los.length ? `<h2>Andere antwoorden</h2><div class="card">${antwHtml(los)}</div>` : ''}
    <details><summary>Het hele bestand</summary><div class="doc">${md(txt)}</div></details>`;
  view.querySelectorAll('[data-open]').forEach((b) => b.addEventListener('click', () => {
    const f = $('#vf-' + b.dataset.open);
    f.hidden = false;
    b.hidden = true;
    f.querySelector('textarea').focus();
  }));
  view.querySelectorAll('[data-opslaan]').forEach((b) => b.addEventListener('click', async () => {
    const v = vragen[+b.dataset.opslaan];
    const tekst = eenRegel(b.previousElementSibling.value);
    if (!tekst) return toast('Typ eerst een antwoord');
    const regel = `- ${v.sleutel.replace(/·/g, '-')} · ${wie()} · ${nlDatum(isoDag(new Date()))}: ${tekst}`;
    b.disabled = true;
    try {
      await updateFile(NODIG, (oud) => {
        const nl = nlRegel(oud);
        const r = (oud || '').replace(/\r\n/g, '\n').replace(/\s*$/, '').split('\n');
        let i = r.findIndex((x) => x.trim() === ANTW_KOP);
        if (i < 0) { r.push('', ANTW_KOP, '', 'Wat bandleden in de app antwoordden. Vorm: `- vraag · naam · datum: antwoord`.', ''); i = r.length - 1; }
        let eind = r.findIndex((x, k) => k > i && /^##\s/.test(x));
        if (eind < 0) eind = r.length;
        while (eind > i + 1 && !r[eind - 1].trim()) eind--;
        r.splice(eind, 0, regel);
        return r.join(nl) + nl;
      }, `Antwoord van ${wie()} op: ${v.sleutel}`);
      toast('Antwoord opgeslagen ✓');
      render();
    } catch {
      b.disabled = false;
      toast('Opslaan lukte niet. Heb je internet?');
    }
  }));
}

/* ======================================================================
   v14: inpaklijst, seintje na een optreden, speelduur
   ====================================================================== */
const INPAK = M + 'INPAKLIJST.md';
const INPAK_START = '# Inpaklijst\n\nWat er mee moet naar een optreden. De vaste lijst staat bovenaan; per optreden maakt de app een eigen lijst met afvinkvakjes. Vorm: `- [ ] Spullen · Naam` (de naam mag leeg).\n\n## Vaste lijst\n\n- Gitaren en reservesnaren\n- Basgitaar\n- Versterkers\n- Bekkens, snaredrum en pedaal\n- Microfoons en standaards\n- Jack-kabels en XLR-kabels\n- Stekkerdoos en verlengsnoer\n- Stemapparaat\n- Setlist (geprint, groot)\n- Merch\n';
const VAST = 'Vaste lijst';

function parseInpak(txt) {
  const secties = {};
  let huidig = null;
  for (const r of (txt || '').replace(/\r/g, '').split('\n')) {
    const h = r.match(/^##\s+(.+)/);
    if (h) { huidig = h[1].trim(); secties[huidig] = []; continue; }
    const m = r.match(/^\s*[-*]\s+(?:\[( |x|X)\]\s*)?(.+?)\s*(?:·\s*([^·]*?))?\s*$/);
    if (huidig && m) secties[huidig].push({ klaar: !!m[1] && m[1] !== ' ', wat: m[2].trim(), wie: (m[3] || '').trim() });
  }
  return secties;
}
const inpakRegel = (x, vinkje = true) => `- ${vinkje ? `[${x.klaar ? 'x' : ' '}] ` : ''}${x.wat}${x.wie ? ` · ${x.wie}` : ''}`;
const veiligItem = (s) => eenRegel(s).replace(/·/g, '-').replace(/^\[.?\]\s*/, '').slice(0, 80);

/** Vervangt (of maakt) de sectie "## kop" in een markdown-bestand. */
function zetSectie(oud, kop, regels) {
  const nl = nlRegel(oud);
  const r = (oud || '').replace(/\r\n/g, '\n').replace(/\s*$/, '').split('\n');
  const i = r.findIndex((x) => x.trim() === '## ' + kop);
  const blok = ['## ' + kop, '', ...regels];
  if (i < 0) r.push('', ...blok);
  else {
    let e = r.findIndex((x, k) => k > i && /^##\s/.test(x));
    if (e < 0) e = r.length;
    r.splice(i, e - i, ...blok, '');
  }
  return r.join('\n').replace(/\n{3,}/g, '\n\n').trimEnd().split('\n').join(nl) + nl;
}

function inpakVoor(secties, kop) {
  const vast = secties[VAST] || parseInpak(INPAK_START)[VAST];
  return (secties[kop] || vast.map((x) => ({ ...x, klaar: false }))).map((x) => ({ ...x }));
}

async function schermInpak(arg) {
  if (arg === 'lijst') return schermInpakLijst();
  const [ot, it] = await Promise.all([readFile(OPTREDENS), readFile(INPAK)]);
  const i = +arg;
  const o = parseOptredens(ot)[i];
  if (!o) { view.innerHTML = '<a class="back" href="#agenda">‹ agenda</a><p class="empty">Dit optreden bestaat niet meer.</p>'; return; }
  const kop = `${o.datum} · ${o.naam}`;
  const items = inpakVoor(parseInpak(it), kop);
  const klaar = items.filter((x) => x.klaar).length;
  const ik = naam();
  view.innerHTML = `
    <a class="back" href="#agenda:${i}">‹ ${esc(o.naam)}</a>
    <h1>Inpaklijst</h1>
    <p class="muted">${esc(o.naam)} · ${esc(datumKort(o.datum))} · ${esc(wanneerTekst(o.datum))}</p>
    <div class="progress"><div class="progress__bar" style="width:${items.length ? Math.round((klaar / items.length) * 100) : 0}%"></div><span class="progress__txt">${klaar} van ${items.length} ingepakt</span></div>
    <div class="card">${items.map((x, k) => `
      <div class="inpak">
        <label class="inpak__vink"><input type="checkbox" data-vink="${k}"${x.klaar ? ' checked' : ''}> <span>${esc(x.wat)}</span></label>
        ${x.wie ? `<span class="chip${x.wie === ik ? ' chip--groen' : ''}">${esc(x.wie)}</span>` : ''}
        ${x.wie !== ik ? `<button class="btn btn--ghost btn--small" data-ik="${k}">Ik neem het mee</button>` : ''}
      </div>`).join('')}</div>
    <label class="label" for="inpak-nieuw">Iets toevoegen voor dit optreden</label>
    <div class="btnrow"><input id="inpak-nieuw" class="field" type="text" maxlength="80" placeholder="Bijvoorbeeld: extra snaredrum"><button class="btn" id="inpak-plus">${ic('plus')} Toevoegen</button></div>
    <p class="muted klein">Wat vaak mee moet, zet je in de <a href="#inpak:lijst">vaste lijst</a>. Die wordt gebruikt voor elk nieuw optreden.</p>`;
  const muteer = async (fn, bericht) => {
    try {
      await updateFile(INPAK, (oud) => {
        const basis = oud || INPAK_START;
        const lijst = inpakVoor(parseInpak(basis), kop);
        fn(lijst);
        return zetSectie(basis, kop, lijst.map((x) => inpakRegel(x)));
      }, bericht);
      render();
    } catch { toast('Opslaan lukte niet. Heb je internet?'); }
  };
  view.querySelectorAll('[data-vink]').forEach((c) => c.addEventListener('change', () => {
    const wat = items[+c.dataset.vink].wat;
    muteer((l) => { const x = l.find((y) => y.wat === wat); if (x) x.klaar = c.checked; }, `Inpaklijst ${o.naam}: ${wat} ${c.checked ? 'ingepakt' : 'niet ingepakt'} (${wie()})`);
  }));
  view.querySelectorAll('[data-ik]').forEach((b) => b.addEventListener('click', () => {
    const wat = items[+b.dataset.ik].wat;
    muteer((l) => { const x = l.find((y) => y.wat === wat); if (x) x.wie = ik; }, `Inpaklijst ${o.naam}: ${ik} neemt ${wat} mee`);
  }));
  $('#inpak-plus').addEventListener('click', () => {
    const wat = veiligItem($('#inpak-nieuw').value);
    if (!wat) return toast('Typ eerst wat er mee moet');
    muteer((l) => { if (!l.some((y) => y.wat.toLowerCase() === wat.toLowerCase())) l.push({ wat, wie: '', klaar: false }); }, `Inpaklijst ${o.naam}: ${wat} toegevoegd (${wie()})`);
  });
}

async function schermInpakLijst() {
  const vast = inpakVoor(parseInpak(await readFile(INPAK)), VAST);
  view.innerHTML = `
    <button class="back" onclick="history.back()">‹ terug</button>
    <h1>Vaste inpaklijst</h1>
    <p class="muted">Eén ding per regel. Neemt altijd dezelfde persoon het mee? Zet de naam erachter met een punt ertussen, zo: <code>Versterkers · Sam</code>.</p>
    <textarea id="vast" class="field" rows="14">${esc(vast.map((x) => x.wat + (x.wie ? ' · ' + x.wie : '')).join('\n'))}</textarea>
    <button class="btn" id="vast-opslaan">Opslaan</button>
    <p class="muted klein">Optredens waarvoor al iets is afgevinkt, houden hun eigen lijst.</p>`;
  $('#vast-opslaan').addEventListener('click', async () => {
    const regels = $('#vast').value.split('\n').map((r) => {
      const [wat, wieN] = r.split(/\s*·\s*/);
      const w = veiligItem(wat || '');
      return w ? inpakRegel({ wat: w, wie: veiligItem(wieN || ''), klaar: false }, false) : '';
    }).filter(Boolean);
    try {
      await updateFile(INPAK, (oud) => zetSectie(oud || INPAK_START, VAST, regels), `Vaste inpaklijst aangepast door ${wie()}`);
      toast('Opgeslagen ✓');
      history.back();
    } catch { toast('Opslaan lukte niet. Heb je internet?'); }
  });
}

/* ---------- Speelduur ---------- */
const duurSec = (s) => {
  const t = String(s || '').trim();
  let m = t.match(/^(\d+):(\d{1,2})$/);
  if (m) return +m[1] * 60 + +m[2];
  m = t.match(/^(\d+(?:[.,]\d+)?)\s*(?:min|m)?$/i);
  return m ? Math.round(parseFloat(m[1].replace(',', '.')) * 60) : 0;
};
const mmss = (sec) => `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;

function setlistDuur(lijst, nummers, speelduur) {
  if (!lijst.length) return '';
  const vind = (s) => nummers.find((x) => x.titel.toLowerCase() === s.toLowerCase() || basename(x.pad).replace(/\.md$/, '').toLowerCase() === s.toLowerCase());
  let totaal = 0;
  const onbekend = [];
  lijst.forEach((s) => { const d = duurSec(vind(s)?.v.Duur); if (d) totaal += d; else onbekend.push(s); });
  const max = +((speelduur || '').match(/(\d+)\s*min/i) || [])[1] || 0;
  const oordeel = max && totaal ? (totaal > max * 60 ? ` · <span class="waarschuw">${ic('alert')} langer dan ${max} min</span>` : ` · past binnen ${max} min`) : '';
  return `<p class="muted">${ic('music')} ${lijst.length} nummers${totaal ? ` · samen ${mmss(totaal)}${onbekend.length ? ' (zonder de nummers hieronder)' : ''}` : ''}${oordeel}</p>
    ${onbekend.length ? `<p class="muted klein">Nog geen duur bij: ${esc(onbekend.join(', '))}. Vul hem in bij het nummer (Muziek → Aanpassen → Duur).</p>` : ''}`;
}

/* ---------- Seintjes op Start rond een optreden ---------- */
function startSeintjes(lijst, inbox, kasTxt, inpakTxt) {
  const uit = [];
  const kas = parseKas(kasTxt);
  const inpak = parseInpak(inpakTxt);
  const inbox_ = (inbox || '').toLowerCase();
  lijst.forEach((o, i) => {
    if (/afgezegd/i.test(o.v.Status || '') || isMisschien(o)) return;
    const d = dagVerschil(o.datum);
    const sleutel = 'ne_seintje_' + o.datum + '_' + hash(o.naam);
    if (d >= 0 && d <= 2) {
      const items = inpakVoor(inpak, `${o.datum} · ${o.naam}`);
      const k = items.filter((x) => x.klaar).length;
      uit.push(`<a class="list-item accent" href="#inpak:${i}">${ic('check-square')} Inpaklijst ${esc(o.naam)}<span class="list-item__sub">${k} van ${items.length} ingepakt · ${esc(wanneerTekst(o.datum))}</span></a>`);
    }
    if (d <= -1 && d >= -7 && !localStorage.getItem(sleutel)) {
      const verslag = inbox_.includes(o.naam.toLowerCase());
      const gage = kas.some((r) => r.datum === o.datum);
      if (verslag && gage) return;
      uit.push(`<div class="card seintje"><div class="seintje__kop"><strong>Hoe ging ${esc(o.naam)}?</strong><button class="nk__x" data-seintje-weg="${esc(sleutel)}" aria-label="Verbergen">×</button></div>
        <span class="list-item__sub">${esc(wanneerTekst(o.datum))}. ${!verslag ? 'Met een kort verslag worden de bedankmail en de posts automatisch geschreven.' : 'Het verslag is binnen.'}</span>
        <div class="btnrow">${!verslag ? `<button class="btn btn--small" data-seintje-verslag="${i}">${ic('guitar')} Verslag insturen</button>` : ''}${!gage ? `<button class="btn btn--ghost btn--small" data-seintje-gage="${i}">${ic('wallet')} Gage invullen</button>` : ''}</div></div>`);
    }
  });
  return uit.join('');
}

function bindSeintjes(lijst) {
  view.querySelectorAll('[data-seintje-weg]').forEach((b) => b.addEventListener('click', () => { localStorage.setItem(b.dataset.seintjeWeg, '1'); b.closest('.seintje').remove(); }));
  view.querySelectorAll('[data-seintje-verslag]').forEach((b) => b.addEventListener('click', () => {
    const o = lijst[+b.dataset.seintjeVerslag];
    sessionStorage.setItem('ne_prefill_optreden', JSON.stringify({ waar: [o.naam, o.v.Plaats].filter(Boolean).join(', '), datum: o.datum, contact: o.v.Contact || '' }));
    location.hash = 'insturen:optreden';
  }));
  view.querySelectorAll('[data-seintje-gage]').forEach((b) => b.addEventListener('click', () => {
    const o = lijst[+b.dataset.seintjeGage];
    sessionStorage.setItem('ne_prefill_kas', JSON.stringify({ wat: 'Gage ' + o.naam, datum: o.datum }));
    location.hash = 'kas:nieuw';
  }));
}

/* ======================================================================
   v18: Content (contentplan als eigen tab, met taken)
   ====================================================================== */
const CONTENT = M + 'CONTENTPLAN.md';
const MAANDEN = ['jan', 'feb', 'mrt', 'apr', 'mei', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'dec'];
const maandNr = (s) => {
  const k = String(s || '').toLowerCase().slice(0, 3).replace('maa', 'mrt');
  const i = MAANDEN.indexOf(k === 'mar' ? 'mrt' : k);
  return i;
};
const CONTENT_STATUS = ['idee', 'filmen', 'klaar', 'gepost'];
const splitRij = (r) => r.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => c.trim());

/** "Komende 7 dagen: vr 25 tot en met do 31 december (aangevuld op 24 december)" → zonder begin en aanvulling. */
const weekTitel = (s) => s.trim().replace(/^komende \d+ dagen:\s*/i, '').replace(/\s*\((?:aangevuld|bijgewerkt)[^)]*\)\s*$/i, '').replace(/^./, (c) => c.toUpperCase());
const postWie = (p) => { const m = String(p.v.status || '').match(/·\s*([^·]+)$/); return m ? m[1].trim() : ''; };
/** Posts van vandaag en de 3 dagen ervoor die nog niet gepost zijn. Ouder laten we los. */
function teDoenPosts(plan) {
  return plan.weken.flatMap((w) => w.posts).map((p, i) => ({ p, i, d: postDatum(p.v.dag, p.week) }))
    .filter(({ p, d }) => d && dagVerschil(d) <= 0 && dagVerschil(d) >= -3 && !['gepost', 'vervallen'].includes(statusVan(p.v.status)));
}

/** Leest de weektabellen uit CONTENTPLAN.md. Geeft weken met posts, plus de overige tekst. */
function parseContent(txt) {
  const regels = (txt || '').replace(/\r/g, '').split('\n');
  const weken = [];
  const intro = [];
  const rest = [];
  let week = null;
  let kop = null;
  let elders = false;
  regels.forEach((r, nr) => {
    const h = r.match(/^##\s+(.+)/);
    if (h) {
      kop = null;
      // Een week herken je aan een tabel die met "Dag" begint, hoe het kopje ook heet.
      const volgende = regels.findIndex((x, k) => k > nr && /^##\s/.test(x));
      const heeftWeektabel = regels.slice(nr + 1, volgende < 0 ? undefined : volgende).some((x) => /^\s*\|\s*dag\s*\|/i.test(x));
      if (heeftWeektabel) { week = { titel: weekTitel(h[1]), posts: [] }; weken.push(week); elders = false; }
      else { week = null; elders = true; rest.push(r); }
      return;
    }
    if (week && /^\s*\|/.test(r)) {
      const cellen = splitRij(r);
      if (!kop) { kop = cellen.map((c) => c.toLowerCase()); return; }
      if (cellen.every((c) => /^:?-{2,}:?$/.test(c))) return;
      const v = {};
      kop.forEach((k, i) => { const w = k.split(' ')[0]; v[{ platform: 'post', locatietag: 'locatie' }[w] || w] = cellen[i] || ''; });
      week.posts.push({ nr, raw: r, cellen, kop, v, week: week.titel });
      return;
    }
    if (elders) rest.push(r);
    else if (!week) intro.push(r);
  });
  return { weken, intro: intro.join('\n').trim(), rest: rest.join('\n').trim() };
}

/** "ma 14" in week "14 tot 20 december" → 2026-12-14. */
function postDatum(dag, weekTitel) {
  const m = String(dag).match(/(\d{1,2})(?:\s+([a-z]+))?/i);
  if (!m) return '';
  const d = +m[1];
  let maand = m[2] ? maandNr(m[2]) : -1;
  if (maand < 0) {
    const ms = [...weekTitel.matchAll(/(\d{1,2})?\s*(januari|februari|maart|april|mei|juni|juli|augustus|september|oktober|november|december)/gi)].map((x) => maandNr(x[2]));
    const begin = +((weekTitel.match(/(\d{1,2})/) || [])[1] || 1);
    if (ms.length === 1) maand = ms[0];
    else if (ms.length > 1) maand = d >= begin ? ms[0] : ms[1];
    else return '';
  }
  const nu = new Date();
  let jaar = nu.getFullYear();
  let dt = new Date(jaar, maand, d, 12);
  if (dt - nu > 200 * 864e5) dt = new Date(--jaar, maand, d, 12);
  if (nu - dt > 200 * 864e5) dt = new Date(++jaar, maand, d, 12);
  return isoDag(dt);
}

const statusVan = (s) => {
  const t = String(s || '').toLowerCase();
  if (/vervall|vervalt|afgezegd|niet posten|gaat niet door/.test(t)) return 'vervallen';
  if (/gepost|online|geplaatst/.test(t)) return 'gepost';
  if (/^klaar|klaar om|staat klaar/.test(t)) return 'klaar';
  if (/film|verzamel|opnem/.test(t)) return 'filmen';
  return 'idee';
};
const CONTENT_WOORDEN = /\b(post|posten|reel|reels|story|story's|film|filmen|gefilmd|instagram|content|contentplan|video|foto|caption)\b/i;

function postKaart(p, i) {
  const v = p.v;
  const st = statusVan(v.status);
  const wie = postWie(p);
  const d = postDatum(v.dag, p.week);
  const dv = d ? dagVerschil(d) : null;
  const laat = dv !== null && dv < 0 && !['gepost', 'vervallen'].includes(st);
  const veld = (k, label) => v[k] && v[k] !== '–' && v[k] !== '-' ? `<div class="post__veld"><span>${label}</span>${inline(v[k])}</div>` : '';
  return `<details class="card post post--${st}${laat ? ' post--laat' : ''}" data-i="${i}">
    <summary>
      <span class="post__dag">${esc(v.dag || '')}</span>
      <span class="post__wat"><strong>${esc(v.post || '')}</strong>${v.soort ? ` · ${esc(v.soort)}` : ''}<span class="list-item__sub">${inline((v.filmen || v.hook || '').slice(0, 90))}</span></span>
      <span class="chip chip--${st}">${esc(st)}${wie ? ' · ' + esc(wie) : ''}</span>
    </summary>
    ${veld('hook', 'Hook (eerste 2 sec)')}${veld('filmen', 'Filmen')}${veld('tekst', 'Tekst in beeld')}${veld('caption', 'Caption')}${veld('locatie', 'Locatie')}
    ${v.status ? `<div class="post__veld"><span>Notitie</span>${inline(v.status)}</div>` : ''}
    <div class="label">Status</div>
    <div class="person-pick">${CONTENT_STATUS.map((s) => `<button class="btn btn--small${s === st ? '' : ' btn--ghost'}" data-status="${s}" data-i="${i}">${s}</button>`).join('')}</div>
    <div class="btnrow">
      ${naam() && wie !== naam() ? `<button class="btn btn--ghost btn--small" data-ikdoe="${i}">${ic('check')} Ik doe deze</button>` : ''}
      ${v.caption && v.caption !== '–' ? `<button class="btn btn--ghost btn--small" data-kopieer="${i}">${ic('clipboard')} Caption kopiëren</button>` : ''}
      <a class="btn btn--small" href="#content:${i}">${ic('clipboard')} Stappenplan</a>
    </div>
  </details>`;
}

async function schermContent() {
  const [ct, tt] = await Promise.all([readFile(CONTENT), readFile(M + 'TAKEN.md')]);
  if (ct === null) { view.innerHTML = '<h1>Content</h1><p class="empty">Er is nog geen contentplan. Dat wordt bij de volgende weekronde gemaakt.</p>'; return; }
  const plan = parseContent(ct);
  const alle = plan.weken.flatMap((w) => w.posts);
  const metDatum = alle.map((p, i) => ({ p, i, d: postDatum(p.v.dag, p.week) }));
  const binnen = (p, van, tot) => p.d && dagVerschil(p.d) >= van && dagVerschil(p.d) <= tot;
  const posten = teDoenPosts(plan);
  const filmen = metDatum.filter((x) => binnen(x, 1, 10) && ['idee', 'filmen'].includes(statusVan(x.p.v.status)));
  const taken = parseTaken(tt || '').secties.filter((s) => !/^claude/i.test(s.titel))
    .flatMap((s) => s.items.filter((it) => it.type === 'taak' && !it.done && CONTENT_WOORDEN.test(it.text)).map((it) => ({ ...it, wie: s.persoon })));
  const isOud = (w) => w.posts.length && w.posts.every((p) => { const d = postDatum(p.v.dag, w.titel); return d && dagVerschil(d) < 0; });
  const ouder = plan.weken.filter(isOud);
  const nieuwer = plan.weken.filter((w) => !isOud(w));
  const weekBlok = (w) => `<details class="week"${w === nieuwer[0] ? ' open' : ''}><summary>${inline(w.titel)} <span class="tel">${w.posts.filter((p) => statusVan(p.v.status) === 'gepost').length}/${w.posts.filter((p) => statusVan(p.v.status) !== 'vervallen').length} gepost</span></summary>
      ${w.posts.map((p) => postKaart(p, alle.indexOf(p))).join('')}</details>`;
  const lijst = (xs) => xs.map(({ p, i, d }) => `<a class="list-item" href="#content:${i}">${esc(p.v.dag)} · ${esc(p.v.post || '')}${p.v.soort ? ' · ' + esc(p.v.soort) : ''}<span class="list-item__sub">${inline((p.v.filmen || '').slice(0, 80))}${d && dagVerschil(d) < 0 ? ' · <strong>te laat</strong>' : ''}</span></a>`).join('');
  view.innerHTML = `
    <h1>Content</h1>
    <p class="muted">Het contentplan voor Instagram: wat er gefilmd en gepost moet worden. Tik op een post voor de hook, de tekst en de caption, en zet de status als je iets gedaan hebt.</p>
    <h2>${ic('check-square')} Taken</h2>
    ${posten.length ? `<div class="label">Nu posten</div>${lijst(posten)}` : ''}
    ${filmen.length ? `<div class="label">Filmen (komende dagen)</div>${lijst(filmen)}` : ''}
    ${taken.length ? `<div class="label">Uit de takenlijst</div>${taken.map((it) => `<div class="content-taak">${taakHtml(it)}<span class="chip">${esc(it.wie)}</span></div>`).join('')}` : ''}
    ${!posten.length && !filmen.length && !taken.length ? '<p class="empty">Niets te doen voor content. Lekker.</p>' : ''}
    <h2>${ic('film')} Planning</h2>
    ${nieuwer.map(weekBlok).join('') || '<p class="muted">Er staat nog niets gepland. Elke donderdag komt er een week bij.</p>'}
    ${ouder.length ? `<details class="card"><summary><strong>Eerdere weken (${ouder.length})</strong></summary>${ouder.map(weekBlok).join('')}</details>` : ''}
    ${plan.rest ? `<details class="card"><summary><strong>Draaiboek en uitleg</strong></summary>${md(plan.rest)}</details>` : ''}
    ${plan.intro ? `<details class="card"><summary><strong>Hashtags en afspraken</strong></summary>${md(plan.intro.replace(/^#\s.*$/m, ''))}</details>` : ''}`;

  const zet = async (i, fn, bericht) => {
    const doel = alle[i];
    try {
      let gevonden = false;
      await updateFile(CONTENT, (oud) => {
        const nl = nlRegel(oud);
        const r = oud.replace(/\r\n/g, '\n').split('\n');
        let j = r.findIndex((x) => x.trim() === doel.raw.trim());
        if (j < 0) j = r.findIndex((x) => /^\s*\|/.test(x) && splitRij(x)[0] === doel.cellen[0] && splitRij(x)[1] === doel.cellen[1] && splitRij(x)[2] === doel.cellen[2]);
        if (j < 0) return oud;
        gevonden = true;
        const cellen = splitRij(r[j]);
        const si = doel.kop.findIndex((k) => k.startsWith('status'));
        const at = si < 0 ? cellen.length - 1 : si;
        cellen[at] = fn(cellen[at] || '').replace(/\|/g, '/');
        r[j] = '| ' + cellen.join(' | ') + ' |';
        return r.join(nl);
      }, bericht);
      if (!gevonden && !lokaal()) return toast('Het plan is net veranderd. Vernieuw even.');
      toast('Opgeslagen ✓');
      await render();
      const open = view.querySelector(`.post[data-i="${i}"]`);
      if (open) { for (let d = open; d; d = d.parentElement.closest('details')) d.open = true; }
    } catch (e) { toast(e.status === 403 ? 'De sleutel mag niet schrijven.' : 'Opslaan lukte niet. Heb je internet?'); }
  };
  const wieDeel = (s) => { const m = String(s).match(/·\s*([^·]+)$/); return m ? ' · ' + m[1].trim() : ''; };
  view.querySelectorAll('[data-status]').forEach((b) => b.addEventListener('click', () => {
    const i = +b.dataset.i;
    zet(i, (oud) => b.dataset.status + (b.dataset.status === 'gepost' ? '' : wieDeel(oud)), `Contentplan: ${alle[i].v.dag} ${alle[i].v.post} → ${b.dataset.status} (${wie()})`);
  }));
  view.querySelectorAll('[data-ikdoe]').forEach((b) => b.addEventListener('click', () => {
    const i = +b.dataset.ikdoe;
    zet(i, (oud) => `${statusVan(oud) === 'idee' ? 'filmen' : statusVan(oud)} · ${naam()}`, `Contentplan: ${naam()} doet ${alle[i].v.dag} ${alle[i].v.post}`);
  }));
  view.querySelectorAll('[data-kopieer]').forEach((b) => b.addEventListener('click', async () => {
    const c = plain(alle[+b.dataset.kopieer].v.caption).replace(/^"|"$/g, '');
    try { await navigator.clipboard.writeText(c); toast('Caption gekopieerd ✓'); } catch { toast('Kopiëren lukte niet'); }
  }));
  bindTaken();
}

/* ======================================================================
   v19: stappenplan per post (in gewone taal, zonder marketing-kennis)
   ====================================================================== */
const CONTENT_MAP = M + 'content';
const WAAROM_SOORT = {
  aankondiging: 'Zo weten mensen wanneer en waar ze jullie kunnen zien. Hoe vaker ze het zien, hoe groter de kans dat ze komen.',
  'achter de schermen': 'Mensen volgen een band omdat ze jullie leren kennen, niet alleen om de muziek. Dit soort filmpjes laat zien wie jullie zijn.',
  live: 'Beelden van een optreden zijn bewijs: nieuwe podia zien dat jullie echt spelen en dat er publiek is. Dit helpt Joey bij het boeken.',
  bandleden: 'Persoonlijke filmpjes worden het vaakst bekeken en gedeeld. Mensen onthouden gezichten beter dan een bandnaam.',
};
const waaromVan = (soort) => {
  const k = Object.keys(WAAROM_SOORT).find((x) => String(soort || '').toLowerCase().includes(x));
  return k ? WAAROM_SOORT[k] : 'Regelmatig iets posten houdt jullie in beeld bij wie jullie volgt.';
};
const leeg = (s) => !s || /^[–-]$/.test(String(s).trim());
const slugPost = (p) => `${postDatum(p.v.dag, p.week) || 'zonder datum'} ${plain(p.v.post || 'post')} ${plain(p.v.soort || '')}`.replace(/[\\/:*?"<>|'’]/g, '').replace(/\s+/g, ' ').trim();

async function schermContentPost(arg) {
  const i = +arg;
  const ct = await readFile(CONTENT);
  const plan = parseContent(ct || '');
  const alle = plan.weken.flatMap((w) => w.posts);
  const p = alle[i];
  if (!p) { view.innerHTML = '<a class="back" href="#content">‹ content</a><p class="empty">Deze post staat niet meer in het plan.</p>'; return; }
  const v = p.v;
  const isReel = /reel/i.test(v.post || '');
  const isStory = /story/i.test(v.post || '');
  const d = postDatum(v.dag, p.week);
  const st = statusVan(v.status);
  const tags = ((/#\w/.test(v.hashtags || '') ? v.hashtags : (plan.intro.match(/hashtags[^:]*:\**\s*(.+)/i) || [])[1] || '#noexistance #zaanstreek #rockband')).match(/#\w+/g).slice(0, 5).join(' ');
  const uitwerkPad = `${CONTENT_MAP}/${slugPost(p)}.md`;
  const uitwerking = await readFile(uitwerkPad);
  const vinkKey = 'ne_stap_' + hash(p.raw);
  const gedaan = JSON.parse(localStorage.getItem(vinkKey) || '{}');
  const caption = leeg(v.caption) ? '' : plain(v.caption).replace(/^"|"$/g, '');

  const stappen = [
    {
      kop: '1. Filmen',
      klaarBij: ['filmen', 'klaar', 'gepost'].includes(st) && st !== 'filmen',
      punten: [
        leeg(v.filmen) ? 'Film iets dat past bij de post hierboven.' : `<strong>Wat je filmt:</strong> ${inline(v.filmen)}`,
        'Houd de telefoon <strong>rechtop</strong> (staand), niet dwars. Instagram vult dan het hele scherm.',
        'Film <strong>twee keer zo lang</strong> als nodig, en elk shot twee keer. Knippen kan altijd, opnieuw filmen niet.',
        'Houd de telefoon stil (tegen een muur of standaard) en zorg voor licht van voren, niet van achteren.',
        isReel ? 'Een Reel is een kort filmpje: <strong>10 tot 15 seconden</strong> is genoeg. Kort wordt vaker tot het eind bekeken.' : '',
        isStory ? 'Een Story verdwijnt na 24 uur. Losse stukjes van <strong>5 tot 10 seconden</strong> zijn prima, en het hoeft niet perfect.' : '',
        'Zet de beelden in het gedeelde album of upload ze via <a href="#muziek">Muziek → Beelden</a>.',
      ],
    },
    {
      kop: '2. Klaarmaken',
      punten: [
        leeg(v.hook) ? 'Begin met het spannendste moment, niet met een rustige opbouw.' : `<strong>De eerste 2 seconden:</strong> ${inline(v.hook)}. <span class="muted">Waarom: mensen scrollen binnen 2 seconden door als er niets gebeurt.</span>`,
        leeg(v.tekst) ? '' : `<strong>Tekst in beeld:</strong> zet „${inline(v.tekst)}” groot in het filmpje, in de eerste seconden. <span class="muted">Waarom: de meeste mensen kijken zonder geluid.</span>`,
        'Knip alles weg wat saai is. Twijfel je over een stuk? Weg ermee.',
        isReel ? 'Kies een <strong>omslagfoto</strong> (cover) waarop iets te zien is: die staat straks op jullie profiel.' : '',
        'Handig gratis programma: <strong>CapCut</strong> (knippen, tekst erop, ondertiteling). Het kan ook in Instagram zelf.',
      ],
    },
    {
      kop: '3. Posten',
      punten: [
        `<strong>Wanneer:</strong> ${d ? esc(datumKort(d)) + ' (' + esc(wanneerTekst(d)) + ')' : esc(v.dag || 'zo snel mogelijk')}, het liefst tussen <strong>18:00 en 21:00</strong>. <span class="muted">Waarom: dan zitten de meeste mensen uit de buurt op hun telefoon.</span>`,
        caption ? `<strong>Tekst onder de post:</strong><div class="caption">${esc(caption)}</div><button class="btn btn--ghost btn--small" id="kopCaption">${ic('clipboard')} Kopiëren</button>` : (isStory ? 'Een Story heeft geen tekst eronder nodig.' : 'Schrijf er een korte zin onder, in het Engels, een beetje droog.'),
        isStory ? '' : `<strong>Hashtags</strong> (onder de tekst plakken): <code>${esc(tags)}</code> <button class="btn btn--ghost btn--small" id="kopTags">${ic('clipboard')} Kopiëren</button><br><span class="muted">Waarom: zo vinden mensen die op die woorden zoeken jullie.</span>`,
        leeg(v.locatie) ? 'Voeg de plaats toe (Krommenie of Zaandam). <span class="muted">Waarom: Instagram laat het dan zien aan mensen uit de buurt.</span>' : `<strong>Locatie toevoegen:</strong> ${inline(v.locatie)}. <span class="muted">Waarom: Instagram laat het dan zien aan mensen uit de buurt.</span>`,
        /live|aankondiging/i.test(v.soort || '') ? '<strong>Tag het podium</strong> (bijvoorbeeld @ van de zaal). Nog beter: gebruik <strong>Samenwerking</strong> (Collab) bij "Mensen taggen", dan staat de post ook op hun profiel.' : 'Tag de bandleden die erin staan.',
      ],
    },
    {
      kop: '4. Na het posten',
      punten: [
        'Reageer het <strong>eerste uur</strong> op elke reactie. <span class="muted">Waarom: Instagram laat een post aan meer mensen zien als er snel gereageerd wordt.</span>',
        isStory ? 'Zet een vraag- of poll-sticker in de Story. Mensen klikken die graag aan.' : 'Deel de post ook in jullie <strong>Story</strong> (het pijltje onder de post).',
        'Vraag de bandleden om hem te delen in hun eigen Story.',
        'Zet hieronder de status op <strong>gepost</strong>. Maandag komen de cijfers in de app (Insturen → Cijfers).',
      ],
    },
  ];

  view.innerHTML = `
    <a class="back" href="#content">‹ content</a>
    <h1>${esc(v.dag || '')}: ${esc(v.post || 'Post')}</h1>
    <p class="muted">${esc(v.soort || '')}${d ? ' · ' + esc(wanneerTekst(d)) : ''} · status: <strong>${esc(statusVan(v.status))}</strong></p>
    ${statusVan(v.status) === 'vervallen' ? `<p class="notice">Deze post gaat niet door: ${inline(v.status)}</p>` : ''}
    <div class="card"><strong>Waarom deze post?</strong><p>${esc(waaromVan(v.soort))}</p></div>
    ${uitwerking ? `<details class="card" open><summary><strong>${ic('star')} Uitgewerkt plan</strong></summary>${md(uitwerking.replace(/^#\s.*$/m, ''))}</details>` : ''}
    ${stappen.map((s, k) => `<div class="card stap${gedaan[k] ? ' stap--klaar' : ''}">
      <label class="stap__kop"><input type="checkbox" data-stap="${k}"${gedaan[k] ? ' checked' : ''}> <strong>${s.kop}</strong></label>
      <ul class="stap__lijst">${s.punten.filter(Boolean).map((x) => `<li>${x}</li>`).join('')}</ul></div>`).join('')}
    <div class="label">Status</div>
    <div class="person-pick">${CONTENT_STATUS.map((s) => `<button class="btn btn--small${s === st ? '' : ' btn--ghost'}" data-pstatus="${s}">${s}</button>`).join('')}</div>
    <div class="btnrow">
      ${naam() && !String(v.status || '').includes(naam()) ? `<button class="btn btn--ghost" id="ikDoe">${ic('check')} Ik doe deze</button>` : ''}
      ${uitwerking ? '' : `<button class="btn btn--ghost" id="uitwerken">${ic('pen')} Laat het precies uitwerken</button>`}
    </div>
    ${uitwerking ? '' : '<p class="muted klein">Met <strong>Laat het precies uitwerken</strong> maken de automatische processen binnen een paar minuten een draaiboek voor deze ene post: welke shots, wat er per seconde in beeld komt, en de tekst. Het verschijnt dan bovenaan deze pagina.</p>'}`;

  view.querySelectorAll('[data-stap]').forEach((c) => c.addEventListener('change', () => {
    gedaan[c.dataset.stap] = c.checked;
    localStorage.setItem(vinkKey, JSON.stringify(gedaan));
    c.closest('.stap').classList.toggle('stap--klaar', c.checked);
  }));
  const kopieer = async (t, wat) => { try { await navigator.clipboard.writeText(t); toast(wat + ' gekopieerd ✓'); } catch { toast('Kopiëren lukte niet'); } };
  $('#kopCaption')?.addEventListener('click', () => kopieer(caption, 'Tekst'));
  $('#kopTags')?.addEventListener('click', () => kopieer(tags, 'Hashtags'));

  const zetStatus = async (fn, bericht) => {
    try {
      let gevonden = false;
      await updateFile(CONTENT, (oud) => {
        const nl = nlRegel(oud);
        const r = oud.replace(/\r\n/g, '\n').split('\n');
        let j = r.findIndex((x) => x.trim() === p.raw.trim());
        if (j < 0) j = r.findIndex((x) => /^\s*\|/.test(x) && splitRij(x).slice(0, 3).join('|') === p.cellen.slice(0, 3).join('|'));
        if (j < 0) return oud;
        gevonden = true;
        const cellen = splitRij(r[j]);
        const si = p.kop.findIndex((k) => k.startsWith('status'));
        const at = si < 0 ? cellen.length - 1 : si;
        cellen[at] = fn(cellen[at] || '').replace(/\|/g, '/');
        r[j] = '| ' + cellen.join(' | ') + ' |';
        return r.join(nl);
      }, bericht);
      if (!gevonden && !lokaal()) return toast('Het plan is net veranderd. Vernieuw even.');
      toast('Opgeslagen ✓');
      render();
    } catch (e) { toast(e.status === 403 ? 'De sleutel mag niet schrijven.' : 'Opslaan lukte niet. Heb je internet?'); }
  };
  const wieDeel = (s) => { const m = String(s).match(/·\s*([^·]+)$/); return m ? ' · ' + m[1].trim() : ''; };
  view.querySelectorAll('[data-pstatus]').forEach((b) => b.addEventListener('click', () => {
    const s = b.dataset.pstatus;
    zetStatus((oud) => s + (s === 'gepost' ? '' : wieDeel(oud)), `Contentplan: ${v.dag} ${v.post} → ${s} (${wie()})`);
  }));
  $('#ikDoe')?.addEventListener('click', () => zetStatus((oud) => `${statusVan(oud) === 'idee' ? 'filmen' : statusVan(oud)} · ${naam()}`, `Contentplan: ${naam()} doet ${v.dag} ${v.post}`));
  $('#uitwerken')?.addEventListener('click', async (e) => {
    const regel = `- [ ] Werk de post van ${plain(v.dag)} uit het contentplan (${plain(v.post)}, ${plain(v.soort || '')}, week "${plain(p.week)}") uit tot een draaiboek in \`${uitwerkPad}\`: in gewone taal voor iemand zonder marketing-kennis, met de shots om te filmen (wat, hoe lang, waarvandaan), wat er per seconde in beeld komt, de tekst in beeld, de tekst onder de post, hashtags en de beste dag en tijd *(van ${naam() || 'de app'})*`;
    e.target.disabled = true;
    try {
      await updateFile(M + 'TAKEN.md', (oud) => voegTaakToe(oud || '# Takenlijst No Existance\n', 'Claude', regel), `Uitwerking gevraagd door ${naam() || 'de app'}: ${plain(v.dag)} ${plain(v.post)}`);
      toast('Wordt uitgewerkt. Kijk over een paar minuten nog eens ✓');
    } catch { e.target.disabled = false; toast('Opslaan lukte niet. Heb je internet?'); }
  });
}

const TAB_VAN = { inpak: 'agenda', vragen: 'meer', kas: 'meer', podium: 'agenda',  doc: 'meer', installeren: 'meer', versturen: 'meer', bericht: 'meer', kansen: 'meer', mail: 'meer', nieuw: 'taken', insturen: 'start', nummer: 'muziek', 'nummer-bewerk': 'muziek', beeld: 'muziek' };

async function render() {
  const hash = decodeURIComponent(location.hash.slice(1)) || 'start';
  const [tab, ...restDelen] = hash.split(':');
  const arg = restDelen.join(':');
  podiumUit();
  document.querySelectorAll('#tabs button').forEach((b) => {
    const actief = b.dataset.tab === (TAB_VAN[tab] || tab);
    b.classList.toggle('active', actief);
  });
  if (!token()) { $('#tabs').hidden = true; return schermSetup(); }
  $('#tabs').hidden = false;
  offline = false;
  setStatus('laden…');
  try {
    if (tab === 'start') await schermStart();
    else if (tab === 'agenda') await schermAgenda(arg);
    else if (tab === 'muziek') await schermMuziek();
    else if (tab === 'nummer') await schermNummer(arg);
    else if (tab === 'nummer-bewerk') await schermNummerBewerk(arg);
    else if (tab === 'beeld') await schermBeeld(arg);
    else if (tab === 'mail') schermMail();
    else if (tab === 'kas') await schermKas(arg);
    else if (tab === 'inpak') await schermInpak(arg);
    else if (tab === 'content') { if (arg) await schermContentPost(arg); else await schermContent(); }
    else if (tab === 'vragen') { if (!naam()) await kiesNaam('#vragen'); else await schermVragen(); }
    else if (tab === 'podium') await schermPodium(arg);
    else if (tab === 'versturen') await schermVersturen(arg);
    else if (tab === 'bericht') await schermBericht();
    else if (tab === 'kansen') await schermDoc(M + 'KANSEN.md', true);
    else if (tab === 'doc') await schermDoc(arg, true);
    else if (tab === 'meer') schermMeer();
    else if (tab === 'installeren') schermInstalleren();
    else if (tab === 'insturen') {
      if (!naam()) await kiesNaam('#insturen');
      else if (arg === 'idee') schermIdee();
      else if (arg === 'cijfers') schermCijfers();
      else if (arg === 'optreden') schermVerslag();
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
  if (document.visibilityState === 'visible' && token() && !document.body.classList.contains('podium') && Date.now() - laatsteLaad > 5 * 60 * 1000) { mem.clear(); render(); }
});
window.addEventListener('hashchange', render);

if ('serviceWorker' in navigator && !isLocal()) navigator.serviceWorker.register('sw.js');
render();
