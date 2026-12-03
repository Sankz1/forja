// Funciones de presentación compartidas por todas las vistas (portadas de ART/app.js 1–61
// y de la carta dibujada `vcard`), más cardImg (imagen real con respaldo dibujado),
// toast y la vista ampliada al pasar el ratón.
import E from '../engine.js';
import { state } from '../state.js';
import { loadTexts } from '../data.js';
import { mode } from '../mode.js';

const C = E.col;
export const $ = s => document.querySelector(s);
export const esc = v => String(v).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
export const pct = x => Math.round(x * 100) + '%';
export const CI_COL = { W: '#efe3b8', U: '#2c78c4', B: '#5a5257', R: '#d4372c', G: '#1f7a43', C: '#b9b2ae' };
export const ROLE_ES = { ramp: 'rampa', draw: 'robo', removal: 'remoción', wipe: 'barrido', counter: 'contrahechizo', protection: 'protección', recursion: 'recursión', tutor: 'tutor', mld: 'MLD', extra: 'turno extra' };
export const ST_ES = { ok: 'Apto B3', warn: 'Aviso', bad: 'Rompe B3' };

// ---------- toast ----------
// toast(msg) como el original; opts.action = { label, onClick } añade un botón; opts.ms = duración.
export function toast(msg, opts = {}) {
  const t = $('#toast'); if (!t) return;
  t.innerHTML = '<span>' + esc(msg) + '</span>' + (opts.action ? '<button class="tbtn" type="button">' + esc(opts.action.label) + '</button>' : '');
  if (opts.action) t.querySelector('.tbtn').addEventListener('click', () => { t.classList.remove('on'); opts.action.onClick(); });
  t.classList.toggle('act', !!opts.action);
  t.classList.add('on');
  clearTimeout(toast.t);
  toast.t = setTimeout(() => t.classList.remove('on'), opts.ms || (opts.action ? 12000 : 1800));
}

// Aviso único "datos nuevos": lo usan la barra lateral (refresco terminado) y la carga de textos
// (el servidor ya sirve otra versión que la de la página).
export function reloadToast() {
  toast('Datos actualizados — recarga para usarlos', { action: { label: 'Recargar', onClick: () => location.reload() } });
}

// ---------- maná ----------
const PIPC = { W: '#f8f1d8', U: '#2c78c4', B: '#2a2526', R: '#d4372c', G: '#1f7a43', C: '#cfc8c5' };
export function pip(s, extra) {
  const cols = (s.match(/[WUBRG]/g) || []);
  if (/^[WUBRG]$/.test(s)) return '<i class="m' + s + (extra || '') + '"></i>';
  if (cols.length === 2) return '<i class="mC' + (extra || '') + '" style="background:linear-gradient(135deg,' + PIPC[cols[0]] + ' 50%,' + PIPC[cols[1]] + ' 50%)"></i>';
  const col = cols[0] || 'C';
  const txt = s === 'T' ? '↷' : s === 'Q' ? '↶' : s.replace(/\/P/, 'ᵖ').replace(/^[WUBRG]\//, '').slice(0, 2);
  return '<i class="m' + col + (extra || '') + '">' + esc(cols.length && s.length > 1 ? txt.replace(/[WUBRG]/, '') : txt) + '</i>';
}
export function manaCost(cost) {
  if (!cost) return '';
  const parts = cost.split(' // ')[0].match(/\{[^}]+\}/g) || [];
  return '<span class="ms" aria-label="' + esc(cost) + '">' + parts.slice(0, 9).map(p => pip(p.slice(1, -1))).join('') + '</span>';
}
export function ciBar(ci) {
  const cols = E.COLORS.filter((c, k) => ci & (1 << k));
  if (!cols.length) return CI_COL.C;
  if (cols.length === 1) return CI_COL[cols[0]];
  return 'linear-gradient(' + cols.map(c => CI_COL[c]).join(',') + ')';
}
// Símbolos de la identidad de color (letras de E.ciLetters)
export const ciPips = letters => '<span class="ms">' + [...letters].map(l => pip(l)).join('') + '</span>';

// ---------- cartas ----------
export const sfLink = name => 'https://scryfall.com/search?q=' + encodeURIComponent('!"' + name + '"');
export function rolesOf(i) { const r = E.cards[i][C.ROLES]; return Object.keys(E.R).filter(k => r & E.R[k]).map(k => ROLE_ES[k]); }
// $2,368 (sin céntimos desde $100) · $31.00
export const money = c => { const d = c >= 10000 ? 0 : 2; return '$' + (c / 100).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d }); };
export function price(i) { const p = E.priceOf(i); return p < 0 ? 'sin precio' : money(p); }
export const addsCost = () => [...state.adds].reduce((a, i) => a + Math.max(0, E.priceOf(i)), 0);

let imgMap = {};
export const setImgMap = m => { imgMap = m || {}; };
// Local: /api/img (caché en disco). Web: CDN de Scryfall con la ruta de img.json; sin ruta, la API por nombre.
export function imgUrl(i, size) {
  const name = E.cards[i][C.N];
  if (!mode.static) return '/api/img?name=' + encodeURIComponent(name) + '&size=' + size;
  const p = imgMap[name];
  return p ? 'https://cards.scryfall.io/' + size + '/front/' + p : 'https://api.scryfall.com/cards/named?exact=' + encodeURIComponent(name.split(' // ')[0]) + '&format=image&version=' + size;
}

// Imagen real de Scryfall (vía /api/img). Si falla, installImgFallback la cambia por la carta dibujada.
// eager: carga aunque esté oculta (p. ej. el comandante dentro del menú plegado en móvil).
export function cardImg(i, size = 'small', alt = '', eager = false) {
  return '<img class="cimg" loading="' + (eager ? 'eager' : 'lazy') + '" decoding="async" src="' + imgUrl(i, size) + '" alt="' + esc(alt) + '" data-fallback="' + i + '">';
}

export function cardRow(i, o) {
  o = o || {};
  const c = E.cards[i];
  const inDeck = state.rep && state.rep.inDeck.has(i);
  const tags = [];
  if (E.isGC(i)) tags.push('<span class="pill gc">Game Changer</span>');
  if (o.tag) tags.push(o.tag);
  const meta = [o.meta || rolesOf(i).join(', '), price(i)].filter(Boolean).join(' · ');
  let btn = '';
  if (o.toggle !== false) {
    if (inDeck && !state.rep.cmds.includes(i)) btn = '<button class="tg cut" data-cut="' + i + '" aria-pressed="' + state.cuts.has(i) + '" aria-label="Cortar ' + esc(c[C.N]) + '">−</button>';
    else if (!inDeck) btn = '<button class="tg add" data-add="' + i + '" aria-pressed="' + state.adds.has(i) + '" aria-label="Añadir ' + esc(c[C.N]) + '">+</button>';
  }
  // candado (Mejoras): protege la carta de los cortes propuestos
  if (o.pin) {
    const on = !!(state.rep && state.rep.pins && state.rep.pins.has(i));
    const lock = '<button class="tg pin" type="button" data-pin="' + i + '" aria-pressed="' + on + '" aria-label="' + (on ? 'Desproteger ' : 'Proteger ') + esc(c[C.N]) + '" title="' + (on ? 'Protegida: toca para quitar' : 'Proteger: no proponer cortarla') + '"><svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="' + (on ? 'M8 11V7a4 4 0 0 1 8 0v4' : 'M8 11V7a4 4 0 0 1 7.5-2') + '"/></svg></button>';
    btn = '<div class="acts">' + lock + btn + '</div>';
  }
  return '<div class="card" data-preview="' + i + '"><button class="thumb" type="button" data-card="' + i + '" aria-label="Ver ' + esc(c[C.N]) + '" style="--ci:' + ciBar(c[C.CI]) + '">' + cardImg(i, 'small') + '</button><div><div class="nm"><a href="' + sfLink(c[C.N]) + '" target="_blank" rel="noopener">' + esc(c[C.N]) + '</a>' + manaCost(c[C.COST]) + tags.join(' ') + '</div><div class="meta">' + esc(meta) + (o.why ? ' — ' + esc(o.why) : '') + '</div></div>' + btn + '</div>';
}

// ---------- carta dibujada (respaldo sin imagen; portada de vcard en ART/app.js) ----------
export const TYPE_ORDER = [['land', 'Tierras'], ['creature', 'Criaturas'], ['planeswalker', 'Planeswalkers'], ['battle', 'Batallas'], ['instant', 'Instantáneos'], ['sorcery', 'Conjuros'], ['artifact', 'Artefactos'], ['enchantment', 'Encantamientos']];
const TYPE_ONE = { land: 'Tierra', creature: 'Criatura', planeswalker: 'Planeswalker', battle: 'Batalla', instant: 'Instantáneo', sorcery: 'Conjuro', artifact: 'Artefacto', enchantment: 'Encantamiento', other: '' };
export const GLYPH = {
  creature: '<path d="M30 78 L44 22 M46 80 L58 20 M62 78 L72 26" stroke-width="7" stroke-linecap="round"/>',
  instant: '<path d="M58 12 L30 54 H50 L40 88 L72 42 H52 Z" stroke-width="4" stroke-linejoin="round"/>',
  sorcery: '<path d="M50 88 C26 76 26 52 40 40 C40 52 48 56 50 50 C46 36 54 22 64 12 C62 30 78 40 74 62 C72 78 62 86 50 88 Z" stroke-width="4" stroke-linejoin="round"/>',
  artifact: '<circle cx="50" cy="50" r="15" stroke-width="7"/><path d="M50 18 V30 M50 70 V82 M18 50 H30 M70 50 H82 M27 27 L36 36 M64 64 L73 73 M73 27 L64 36 M36 64 L27 73" stroke-width="7" stroke-linecap="round"/>',
  enchantment: '<path d="M50 14 L58 42 L86 50 L58 58 L50 86 L42 58 L14 50 L42 42 Z" stroke-width="4" stroke-linejoin="round"/>',
  planeswalker: '<path d="M50 14 L50 86 M30 34 L50 14 L70 34 M30 58 L50 38 L70 58" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/>',
  battle: '<path d="M22 22 L78 78 M78 22 L22 78 M18 30 L30 18 M70 18 L82 30" stroke-width="7" stroke-linecap="round"/>',
  land: '<path d="M10 80 L38 34 L52 54 L64 40 L90 80 Z" stroke-width="4" stroke-linejoin="round"/>',
  other: '<circle cx="50" cy="50" r="26" stroke-width="7"/>'
};
export function primType(i) {
  const tb = E.cards[i][C.TB];
  for (const [k] of TYPE_ORDER) if (tb & E.T[k]) return k;
  return 'other';
}
export function frameClass(i) {
  const tx = state.texts && state.texts[i];
  const cols = tx ? tx[4] : E.ciLetters(E.cards[i][C.CI]).replace('C', '');
  const tb = E.cards[i][C.TB];
  if (cols.length > 1) return 'f-M';
  if (cols.length === 1) return 'f-' + cols;
  if (tb & E.T.land) return 'f-L';
  if (tb & E.T.artifact) return 'f-A';
  return 'f-C';
}
export function artBg(i) {
  const ci = E.COLORS.filter((c, k) => E.cards[i][C.CI] & (1 << k));
  const pal = { W: '#f6edc8', U: '#7fb2e0', B: '#6d6468', R: '#e7836a', G: '#7dbb85' };
  const a = ci.length ? pal[ci[0]] : '#b9b4ae', b = ci.length > 1 ? pal[ci[ci.length - 1]] : a;
  return 'background:radial-gradient(120% 90% at 30% 20%,rgba(255,255,255,.55),transparent 60%),linear-gradient(135deg,' + a + ',' + b + ')';
}
export function oracleHtml(t) {
  return esc(t).replace(/\{([^}]+)\}/g, (m, s) => pip(s, ' mi')).replace(/\n/g, '<br>');
}
// o.extra: HTML extra dentro del marco (sellos, insignias). Devuelve un <span>: el contenedor decide si es botón.
export function drawnCard(i, o = {}) {
  const c = E.cards[i], tx = state.texts && state.texts[i];
  const type = primType(i);
  const tb = c[C.TB];
  const typeLine = tx ? tx[0] : ((tb & E.T.legendary ? 'Legendario · ' : '') + TYPE_ONE[type]);
  return '<span class="vcard ' + frameClass(i) + '" role="img" aria-label="' + esc(c[C.N]) + '"><span class="vin">' +
    '<span class="vn"><b>' + esc(c[C.N].split(' // ')[0]) + '</b>' + manaCost(c[C.COST]) + '</span>' +
    '<span class="vart" style="' + artBg(i) + '"><svg viewBox="0 0 100 100" aria-hidden="true" fill="rgba(255,255,255,.28)" stroke="rgba(0,0,0,.35)">' + (GLYPH[type] || GLYPH.other) + '</svg></span>' +
    '<span class="vt">' + esc(typeLine) + '</span>' +
    '<span class="vx">' + (tx ? oracleHtml(tx[1]) : '') + '</span>' +
    '<span class="vf"><span>' + esc(price(i)) + '</span>' + (tx && tx[2] ? '<b class="vpt">' + esc(tx[2].replace(/^L/, '✦').replace(/^D/, '⛨')) + '</b>' : '') + '</span>' +
    (o.extra || '') + '</span></span>';
}

// Cambia cualquier <img data-fallback> que falle por la carta dibujada. Se instala una vez.
export function installImgFallback() {
  document.addEventListener('error', e => {
    const im = e.target;
    if (!im || im.tagName !== 'IMG' || !im.dataset.fallback) return;
    const tmp = document.createElement('span');
    tmp.innerHTML = drawnCard(+im.dataset.fallback);
    im.replaceWith(tmp.firstChild);
  }, true);
}

// Vista ampliada (imagen normal) al pasar el ratón sobre [data-preview]. Solo con ratón.
export function installPreview() {
  if (!matchMedia('(hover: hover) and (pointer: fine)').matches) return;
  const box = document.createElement('div');
  box.className = 'preview'; box.setAttribute('aria-hidden', 'true');
  document.body.appendChild(box);
  let cur = null;
  document.addEventListener('mouseover', e => {
    const el = e.target.closest('[data-preview]');
    if (el === cur) return;
    cur = el;
    if (!el) { box.classList.remove('on'); return; }
    const i = +el.dataset.preview;
    box.innerHTML = cardImg(i, 'normal');
    const r = el.getBoundingClientRect(), w = 250, h = w * 88 / 63;
    // cartas sueltas (rejilla, mano, piezas): al lado de la carta, sin taparla; filas anchas: junto al cursor
    const a = r.width < 240 ? r.right + 14 : e.clientX + 28, b = r.width < 240 ? r.left - w - 14 : e.clientX - w - 28;
    const left = a + w < innerWidth - 8 ? a : Math.max(8, b);
    const top = Math.min(Math.max(8, r.top + r.height / 2 - h / 2), innerHeight - h - 8);
    box.style.left = left + 'px'; box.style.top = top + 'px';
    box.classList.add('on');
  });
  document.addEventListener('scroll', () => { cur = null; box.classList.remove('on'); }, true);
}

// ---------- precarga de imágenes en el servidor ----------
// Una vez por (conjunto de cartas, tamaño): el servidor resuelve y descarga en lote, y los
// <img loading="lazy"> encuentran la caché. No bloquea: se ignora cualquier fallo.
const prefetched = new Set();
export function prefetchImgs(indices, size = 'small') {
  if (mode.static) return;   // web: el CDN sirve las imágenes directamente
  const names = [...new Set(indices.filter(i => i >= 0).map(i => E.cards[i][C.N]))].slice(0, 250);
  if (!names.length) return;
  const key = size + '|' + [...names].sort().join('|');
  if (prefetched.has(key)) return;
  prefetched.add(key);
  fetch('/api/img/prefetch', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ names, size }) })
    .then(r => { if (!r.ok) prefetched.delete(key); }, () => prefetched.delete(key));
}
// Todas las cartas del mazo (comandantes + principal + añadidas pendientes)
export const deckCards = s => [...s.rep.cmds, ...s.rep.main, ...s.adds];

// ---------- textos Oracle (texts.json, carga perezosa) ----------
let textsP = null;
export function ensureTexts() {
  if (state.texts) return Promise.resolve(state.texts);
  if (state.textsStale) return Promise.resolve(null);
  if (!textsP) {
    state.textsLoading = true;
    textsP = loadTexts().then(t => { state.texts = t; return t; })
      .catch(e => {
        textsP = null;
        // Otra versión en el servidor: sin textos (serían de otras cartas) y aviso de recarga.
        if (e && e.stale) { state.textsStale = true; reloadToast(); }
        return null;
      })
      .finally(() => { state.textsLoading = false; });
  }
  return textsP;
}

// ---------- combos ----------
// Tarjeta de combo (portada de comboCard en ART/app.js) con las piezas en imagen real.
// missing: índice de la pieza que falta (combos a una carta).
export function comboCard(c, missing) {
  const pcs = c.cards.map(i => (i === missing ? '<u>' + esc(E.cards[i][C.N]) + '</u>' : esc(E.cards[i][C.N]))).join(' + ');
  const tag = E.TAGS[c.tag] || { es: c.tag };
  const art = c.cards.map(i => '<button type="button" class="cpc' + (i === missing ? ' miss' : '') + '" data-card="' + i + '" data-preview="' + i + '" aria-label="Ver ' + esc(E.cards[i][C.N]) + '">' + cardImg(i, 'small') + (i === missing ? '<span class="cmiss">falta</span>' : '') + '</button>').join('');
  return '<article class="combo ' + c.b3.st + '"><div class="cpcs">' + art + '</div><div class="cbody">' +
    '<div class="pcs">' + pcs + (c.req ? ' <span class="meta">+ ' + c.req + ' requisito' + (c.req > 1 ? 's' : '') + '</span>' : '') + '</div>' +
    '<div class="res">' + esc(c.feats.join(' · ')) + '</div>' +
    '<div class="ft"><span class="pill ' + c.b3.st + '">' + ST_ES[c.b3.st] + '</span><span class="why">' + esc(c.b3.why) + '</span><span class="pill s">' + esc(tag.es) + '</span><span class="meta">' + c.pop.toLocaleString('es') + ' mazos · maná ' + c.manaNeeded + '</span>' + (c.needsCmd ? '<span class="pill warn">requiere que sea comandante</span>' : '') +
    '<a class="ext" href="https://commanderspellbook.com/combo/' + encodeURIComponent(c.id) + '/" target="_blank" rel="noopener">Pasos en Spellbook ↗</a></div></div></article>';
}
