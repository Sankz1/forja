// Vista "EDHREC" (#edhrec): compara tu lista con los mazos de EDHREC del comandante y bracket.
// Los datos llegan en vivo de /api/edhrec/:slug/:bracket (el servidor cachea 3 días); aquí se
// guardan en memoria por clave "<slug>~b<bracket>" para que volver a la pestaña sea instantáneo.
import { registerView, renderView } from '../ui/shell.js';
import { esc, cardRow, cardImg, ciBar, prefetchImgs } from '../ui/common.js';

const BR_NAME = { 1: 'Exhibition', 2: 'Core', 3: 'Upgraded', 4: 'Optimized', 5: 'cEDH' };
const TOP = 24;
const cache = new Map();      // clave -> { doc } | { missing } | { error }
const inflight = new Set();   // claves que se están pidiendo
let peek = null;              // bracket de EDHREC que se mira sin cambiar el de la app
let peekFor = '';             // bracket de la app + comandante con los que se fijó peek
let showAll = false;
let shownKey = '';           // clave de la que depende showAll
const ERR_TTL = 30000;        // un error se reintenta solo pasado este tiempo
const TIMEOUT = () => window.__edhTimeout || 15000;

function getEntry(key) {
  const e = cache.get(key);
  if (e && e.error && Date.now() - e.at > ERR_TTL) { cache.delete(key); return undefined; }
  return e;
}
// edhrecCompare una vez por (entrada, lista, presupuesto): render y bind comparten el resultado
function compare(e, state, E) {
  if (!e.cmp || e.cmpRep !== state.rep || e.cmpBudget !== state.budget) { e.cmp = E.edhrecCompare(state.rep, e.doc, { budget: state.budget }); e.cmpRep = state.rep; e.cmpBudget = state.budget; }
  return e.cmp;
}

const dateOf = s => String(s || '').slice(0, 10);

function ctx(state, E) {
  const r = state.rep;
  if (!r.cmds.length) return null;
  const slug = E.edhrecSlug(r.cmds);
  if (peekFor !== slug + state.bracket) { peek = null; peekFor = slug + state.bracket; }
  const b = peek || state.bracket;
  const key = slug + '~b' + b;
  if (shownKey !== key) { showAll = false; shownKey = key; }
  return { b, slug, key, name: r.cmds.map(i => E.cards[i][E.col.N]).join(' + ') };
}

const chips = (b, app) => '<div class="filt edh-br" role="group" aria-label="Bracket de EDHREC">' +
  [1, 2, 3, 4, 5].map(n => '<button class="chip" type="button" data-eb="' + n + '" aria-pressed="' + (n === b) + '">B' + n + ' ' + BR_NAME[n] + (n === app ? ' <span class="cn">tu bracket</span>' : '') + '</button>').join('') + '</div>';

function head(c, d, app) {
  return '<div class="vhead edh-head"><h2>' + esc(c.name) + ' <span class="num">B' + c.b + ' ' + BR_NAME[c.b] + '</span></h2>' +
    (d ? '<p class="sub">Fuente: EDHREC · ' + esc(dateOf(d.fetched)) + ' · ' + Number(d.decks || 0).toLocaleString('es') + ' mazos</p>' : '') + '</div>' + chips(c.b, app);
}

function skeleton() {
  return '<div class="edh-load" role="status"><span class="spinner" aria-hidden="true"></span><p>Cargando datos de EDHREC…</p></div>' +
    '<div class="edh-grid sk" aria-hidden="true">' + '<span class="edh-tile"></span>'.repeat(12) + '</div>';
}

function missTile(x, state, E) {
  const i = x.i, name = E.cards[i][E.col.N];
  return '<div class="edh-tile" data-preview="' + i + '"><button class="edh-img" type="button" data-card="' + i + '" aria-label="Ver ' + esc(name) + '" style="--ci:' + ciBar(E.cards[i][E.col.CI]) + '">' + cardImg(i, 'small', '') + '</button>' +
    '<div class="edh-bar"><span class="edh-pct" title="En el ' + Math.round(x.incl * 100) + ' % de los mazos"><b>' + Math.round(x.incl * 100) + '%</b></span><button class="tg add" type="button" data-add="' + i + '" aria-pressed="' + state.adds.has(i) + '" aria-label="Añadir ' + esc(name) + '">+</button></div></div>';
}

function render(state, E) {
  const c = ctx(state, E);
  if (!c) return '<div class="empty">Elige un comandante para comparar con EDHREC.</div>';
  const e = getEntry(c.key), app = state.bracket;
  if (!e) return head(c, null, app) + skeleton();
  if (e.missing) return head(c, null, app) + '<div class="empty">EDHREC aún no tiene datos de ' + esc(c.name) + '.</div>';
  if (e.error) return head(c, null, app) + '<div class="empty edh-err">EDHREC no responde y no hay datos guardados.<br><button class="btn small" type="button" id="edhretry">Reintentar</button></div>';

  const d = e.doc, cmp = compare(e, state, E);
  const pctOv = cmp.nonBasic ? Math.round(cmp.overlap / cmp.nonBasic * 100) : 0;
  const kpi = (v, l, s) => '<div class="kpi"><span class="kl">' + l + '</span><b>' + v + '</b><span class="ks">' + s + '</span></div>';
  const notices = (d.stale ? '<div class="warnbox">Datos guardados del ' + esc(dateOf(d.fetched)) + ', EDHREC no responde.</div>' : '') +
    (d.bracketFallback ? '<div class="warnbox">EDHREC no tiene datos de B' + c.b + ' para este comandante; se usan los generales.</div>' : '') +
    (cmp.partial ? '<div class="warnbox">Datos parciales (' + cmp.rows + ' cartas): la lista de poco comunes puede exagerar.</div>' : '');
  const miss = cmp.missing, shown = showAll ? miss : miss.slice(0, TOP);
  const rare = cmp.rare.slice(0, 12);
  const themes = (d.themes || []).slice(0, 8);
  return head(c, d, app) + notices +
    '<div class="kpis edh-kpis">' +
      kpi(pctOv + '%', 'Coincidencia', cmp.overlap + ' de ' + cmp.nonBasic + ' cartas están en sus listas') +
      kpi(cmp.synAvg.toFixed(2), 'Sinergia media', 'de lo que ya juegas') +
      kpi(miss.length, 'Populares que te faltan', 'en tu identidad y reglas') + '</div>' +
    (themes.length ? '<div class="edh-themes" aria-label="Temas"><span class="lbl">Temas</span>' + themes.map(t => '<span class="edh-theme">' + esc(t.name) + ' <span class="cn">' + Number(t.count || 0).toLocaleString('es') + '</span></span>').join('') + '</div>' : '') +
    '<section class="panel"><div class="ph"><h2>Populares que te faltan <span class="num">' + miss.length + '</span></h2></div><div class="pb">' +
      (shown.length ? '<p class="sub">El porcentaje es la parte de los mazos de EDHREC que la juega. En tu identidad y dentro de las reglas del bracket.</p><div class="edh-grid">' + shown.map(x => missTile(x, state, E)).join('') + '</div>' +
        (miss.length > TOP ? '<p class="edh-more"><button class="btn ghost small" type="button" id="edhmore" aria-expanded="' + showAll + '">' + (showAll ? 'Ver menos' : 'Ver más (' + (miss.length - TOP) + ')') + '</button></p>' : '')
        : '<div class="empty slim">Nada que sugerir con estos filtros.</div>') + '</div></section>' +
    '<section class="panel"><div class="ph"><h2>Poco comunes en tu lista <span class="num">' + cmp.rare.length + '</span></h2></div><div class="pb">' +
      '<p class="sub">Menos del 5 % de los mazos o fuera de las listas de EDHREC.</p>' +
      (rare.length ? '<div class="cards">' + rare.map(i => cardRow(i)).join('') + '</div>' : '<div class="empty slim">Todo lo que juegas es habitual en EDHREC.</div>') + '</div></section>';
}

// La respuesta se guarda siempre (aunque el usuario ya haya cambiado de vista) y solo
// repinta si la clave pedida sigue siendo la visible y la vista no se abortó.
function load(c, state, E) {
  if (inflight.has(c.key)) return;
  inflight.add(c.key);
  const done = entry => {
    if (entry.error) entry.at = Date.now();
    inflight.delete(c.key);
    cache.set(c.key, entry);
    const now = location.hash === '#edhrec' ? ctx(state, E) : null;
    if (now && now.key === c.key) renderView();
  };
  fetch('/api/edhrec/' + encodeURIComponent(c.slug) + '/' + c.b, { signal: AbortSignal.timeout(TIMEOUT()) })
    .then(async r => {
      if (r.status === 404) return done({ missing: true });
      if (!r.ok) return done({ error: true });
      const doc = await r.json();
      done(Array.isArray(doc.cards) ? { doc } : { error: true });
    })
    .catch(() => done({ error: true }));
}

function bind(root, state, E, { signal }) {
  const c = ctx(state, E); if (!c) return;
  const e = getEntry(c.key);
  if (!e) load(c, state, E);
  if (e && e.doc) {
    const cmp = compare(e, state, E);
    prefetchImgs([...cmp.missing.slice(0, showAll ? 200 : TOP).map(x => x.i), ...cmp.rare.slice(0, 12)], 'small');
  }
  root.addEventListener('click', ev => {
    const t = ev.target.closest('button'); if (!t) return;
    if (t.dataset.eb) { const n = +t.dataset.eb; peek = n === state.bracket ? null : n; renderView(); }
    else if (t.id === 'edhmore') { showAll = !showAll; renderView(); }
    else if (t.id === 'edhretry') { cache.delete(c.key); renderView(); }
  }, { signal });
}

registerView('edhrec', { render, bind });
