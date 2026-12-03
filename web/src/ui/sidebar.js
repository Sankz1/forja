// Barra lateral: logo, comandante(s) en imagen real, veredicto del bracket, selector B2/B3/B4,
// navegación, fecha de los datos y botón "Actualizar datos".
// En ≤ 860 px se pliega en una barra superior con botón de menú (ver app.css).
import { mode, statusUrl } from '../mode.js';
import E from '../engine.js';
import { esc, cardImg, toast, reloadToast } from './common.js';
import { pageVersion } from '../data.js';

const C = E.col;

const ICON = {
  mazo: '<rect x="3" y="4" width="7" height="10" rx="1.5"/><rect x="14" y="4" width="7" height="10" rx="1.5"/><path d="M3 18h18M3 21h12"/>',
  lista: '<path d="M8 6h13M8 12h13M8 18h13"/><circle cx="4" cy="6" r="1"/><circle cx="4" cy="12" r="1"/><circle cx="4" cy="18" r="1"/>',
  resumen: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
  combos: '<path d="M12 12c-2-2.7-3.6-4-5.5-4a4 4 0 0 0 0 8c1.9 0 3.5-1.3 5.5-4zm0 0c2 2.7 3.6 4 5.5 4a4 4 0 0 0 0-8c-1.9 0-3.5 1.3-5.5 4z"/>',
  mejoras: '<path d="M12 3l2.2 5.6L20 10l-5.8 1.4L12 17l-2.2-5.6L4 10l5.8-1.4z"/><path d="M19 17l.8 2.2L22 20l-2.2.8L19 23l-.8-2.2L16 20l2.2-.8z"/>',
  mana: '<path d="M12 3c3.5 4.6 6 8 6 11a6 6 0 0 1-12 0c0-3 2.5-6.4 6-11z"/>',
  manos: '<rect x="2.5" y="6" width="9" height="13" rx="1.5" transform="rotate(-12 7 12.5)"/><rect x="12" y="5" width="9" height="13" rx="1.5" transform="rotate(8 16.5 11.5)"/>',
  edhrec: '<circle cx="9" cy="8" r="3.2"/><path d="M3 20c.6-3.4 3-5.5 6-5.5s5.4 2.1 6 5.5"/><circle cx="17" cy="9" r="2.4"/><path d="M16.5 14.6c2.6.1 4.1 2 4.5 4.9"/>',
};
export const NAV = [['lista', 'Lista'], ['mazo', 'Mazo'], ['resumen', 'Resumen'], ['combos', 'Combos'], ['mejoras', 'Mejoras'], ['mana', 'Maná'], ['manos', 'Manos'], ['edhrec', 'EDHREC']];
const icon = k => '<svg viewBox="0 0 24 24" aria-hidden="true">' + ICON[k] + '</svg>';

// Barra inferior (móvil): las 4 vistas más usadas a un toque del pulgar; "Más" abre el menú completo
export const TABS = ['lista', 'mazo', 'mejoras', 'resumen'];
export function tabbarHtml() {
  const label = k => NAV.find(x => x[0] === k)[1];
  return '<nav class="tabbar" id="tabbar" aria-label="Secciones principales">' +
    TABS.map(k => '<a href="#' + k + '" data-tab="' + k + '">' + icon(k) + '<span>' + label(k) + '</span></a>').join('') +
    '<button type="button" id="moreBtn" aria-expanded="false" aria-controls="sideBody"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="19" cy="12" r="1.6"/></svg><span>Más</span></button>' +
  '</nav>';
}

export function sidebarHtml(bracket) {
  return '<div class="side-top">' +
      '<a class="logo" href="#lista" aria-label="Forja, inicio">FORJA<em>.</em></a>' +
      '<span class="vchip" id="vchip"></span>' +
      '<button class="menu" id="menuBtn" type="button" aria-expanded="false" aria-controls="sideBody" aria-label="Menú"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16"/></svg></button>' +
    '</div>' +
    '<div class="side-body" id="sideBody">' +
      '<div class="cmdart" id="cmdArt"></div>' +
      '<div class="verdict" id="verdict" aria-live="polite"></div>' +
      '<div class="seg" id="seg" role="group" aria-label="Bracket objetivo" title="Bracket objetivo">' +
        [2, 3, 4].map(b => '<button type="button" data-b="' + b + '" aria-pressed="' + (b === bracket) + '">B' + b + '</button>').join('') +
      '</div>' +
      '<nav class="nav" id="nav" aria-label="Secciones">' +
        NAV.map(([k, l]) => '<a href="#' + k + '" data-nav="' + k + '">' + icon(k) + '<span>' + l + '</span></a>').join('') +
      '</nav>' +
      '<div class="datafoot"><p class="dataline" id="dataLine">Datos: …</p>' +
        '<button class="btn ghost small" id="refreshBtn" type="button">Actualizar datos</button></div>' +
    '</div>';
}

// Comandante(s) y veredicto. anim = sello recién puesto (tras pulsar Analizar).
export function updateSidebar(state, anim) {
  const r = state.rep;
  const st = r.fails ? 'bad' : r.warns ? 'warn' : 'ok';
  const word = st === 'ok' ? 'APTO' : st === 'warn' ? 'REVISAR' : 'NO APTO';
  const gcMax = r.gcMax === Infinity ? '∞' : r.gcMax;
  const art = document.getElementById('cmdArt');
  const key = r.cmds.join(',');
  if (art.dataset.key !== key) {
    art.dataset.key = key;
    art.className = 'cmdart n' + r.cmds.length;
    art.innerHTML = r.cmds.length
      ? r.cmds.map(i => '<span class="cmdcard" data-preview="' + i + '">' + cardImg(i, 'normal', E.cards[i][C.N], true) + '</span>').join('')
      : '<a class="cmdnone" href="#lista">Sin comandante<small>Indícalo en la Lista</small></a>';
  }
  const v = document.getElementById('verdict');
  v.className = 'verdict ' + st;
  if (anim) { void v.offsetWidth; v.classList.add('fresh'); }   // reinicia la animación del sello
  v.innerHTML =
    '<div class="vword"><b>' + word + '</b><span>B' + r.bracket + '</span></div>' +
    '<div class="vgc"><span>Game Changers</span><b class="' + (r.gcs.length > r.gcMax ? 'over' : '') + '">' + r.gcs.length + '/' + gcMax + '</b></div>';
  const chip = document.getElementById('vchip');
  chip.className = 'vchip ' + st;
  chip.textContent = word + ' · B' + r.bracket;
  document.querySelectorAll('#seg button').forEach(b => b.setAttribute('aria-pressed', +b.dataset.b === r.bracket));
}

export function setNavCurrent(view) {
  document.querySelectorAll('#tabbar a').forEach(a => { if (a.dataset.tab === view) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
  document.querySelectorAll('#nav a').forEach(a => {
    if (a.dataset.nav === view) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  });
}

// ---------- menú (móvil) ----------
export function bindSidebar() {
  const btn = document.getElementById('menuBtn'), side = document.getElementById('side');
  const more = document.getElementById('moreBtn'), scrim = document.getElementById('scrim');
  const set = open => { side.classList.toggle('open', open); btn.setAttribute('aria-expanded', open); if (more) more.setAttribute('aria-expanded', open); if (scrim) scrim.hidden = !open; };
  btn.addEventListener('click', () => set(!side.classList.contains('open')));
  if (more) more.addEventListener('click', () => set(!side.classList.contains('open')));
  if (scrim) scrim.addEventListener('click', () => set(false));   // tocar fuera cierra
  const tb = document.getElementById('tabbar'); if (tb) tb.addEventListener('click', e => { if (e.target.closest('a')) set(false); });
  document.getElementById('nav').addEventListener('click', e => { if (e.target.closest('a')) set(false); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && side.classList.contains('open')) { set(false); btn.focus(); } });
  document.getElementById('refreshBtn').addEventListener('click', startRefresh);
}

// ---------- fecha de datos y actualización ----------
const MES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
function shortDate(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(s || ''));
  return m ? (+m[3]) + ' ' + MES[+m[2] - 1] + (+m[1] === new Date().getFullYear() ? '' : ' ' + m[1]) : '?';
}
let builtAtLoad = null, polling = null, lastStatus = {};
const DAY = 864e5, POLL_MS = 5000, WATCH_MS = 120000;

// Misma regla que needsRefresh del servidor: built ausente/ilegible o con > 24 h.
export function dataIsOld(status, now = Date.now()) {
  const t = Date.parse(status && status.built || '');
  return Number.isNaN(t) || now - t > DAY;
}

// Un paso del sondeo. w = { builtAtLoad, lastRun, auto, seen, until }.
// Devuelve 'wait' (seguir), 'quiet' (parar sin aviso), 'reload', 'error' o 'same'.
export function pollStep(s, w, now = Date.now()) {
  if (s.built && s.built !== w.builtAtLoad) return 'reload';
  if (s.refreshing) { w.seen = true; return 'wait'; }
  // un refresco empezó y acabó entre dos sondeos: lastRun cambió
  if (!w.seen && s.lastRun && s.lastRun !== w.lastRun) w.seen = true;
  if (!w.seen) return now < w.until ? 'wait' : 'quiet';
  if (s.lastError) return 'error';
  return w.auto ? 'quiet' : 'same';
}

// Al cargar: si hay un refresco en curso o los datos tienen > 24 h (el servidor lanza el
// refresco 2 s después de arrancar, quizá tras cargar la página), se sondea cada 5 s hasta que
// el refresco termine o pasen ~2 min sin que empiece.
export function initDataStatus(status) {
  builtAtLoad = pageVersion() || status.built || null;   // versión de los datos que usa la página
  showStatus(status);
  if (mode.static) { document.getElementById('refreshBtn').hidden = true; return; }   // web: la actualiza GitHub Actions cada día
  if (status.refreshing || dataIsOld(status)) poll({ auto: true, lastRun: status.lastRun || null });
}

function showStatus(s) {
  lastStatus = s;
  const line = document.getElementById('dataLine'), btn = document.getElementById('refreshBtn');
  line.innerHTML = '<span>Datos: Scryfall ' + esc(shortDate(s.scryfall)) + '</span> · <span>Spellbook ' + esc(shortDate(s.spellbook)) + '</span>';
  const built = Date.parse(s.built || s.scryfall || '');
  const days = built ? Math.floor((Date.now() - built) / 864e5) : null;
  line.classList.toggle('old', days !== null && days > 3);
  line.title = days === null ? 'Fecha de datos desconocida' : days <= 0 ? 'Datos de hoy: baneos y Game Changers al día' : `Datos de hace ${days} día${days > 1 ? 's' : ''}` + (days > 3 ? ' — la actualización diaria no ha corrido' : '');
  btn.disabled = !!s.refreshing;
  btn.textContent = s.refreshing ? 'Actualizando…' : 'Actualizar datos';
  btn.classList.toggle('busy', !!s.refreshing);
}

async function getStatus() {
  const r = await fetch(statusUrl());
  if (!r.ok) throw new Error('HTTP ' + r.status);
  return r.json();
}

export async function startRefresh() {
  if (mode.static) return;   // web: no hay servidor; los datos los actualiza GitHub Actions
  let r;
  try { r = await fetch('/api/refresh', { method: 'POST' }); } catch { toast('No se pudo contactar con el servidor'); return; }
  if (r.status === 409) { toast('Ya se está actualizando'); poll({ seen: true }); return; }
  if (!r.ok) { toast('Actualizar no está disponible ahora'); return; }
  showStatus({ ...(await getStatus().catch(() => lastStatus)), refreshing: true });   // si falla, conserva la fecha mostrada
  poll({ seen: true });
}

function poll({ auto = false, seen = false, lastRun = lastStatus.lastRun || null } = {}) {
  if (polling) {   // pulsar "Actualizar" durante el sondeo automático: avisar del resultado
    if (!auto) Object.assign(polling.w, { auto: false, seen: true });
    return;
  }
  const w = { builtAtLoad, lastRun, auto, seen, until: Date.now() + WATCH_MS };
  const id = setInterval(async () => {
    let s;
    try { s = await getStatus(); } catch { return; }   // servidor ocupado: se reintenta en 5 s
    showStatus(s);
    const step = pollStep(s, w);
    if (step === 'wait') return;
    clearInterval(id); polling = null;
    if (step === 'reload') reloadToast();
    else if (step === 'error') toast('No se pudo actualizar: ' + s.lastError, { ms: 6000 });
    else if (step === 'same') toast('Los datos ya estaban al día');
  }, POLL_MS);
  polling = { id, w };
}
