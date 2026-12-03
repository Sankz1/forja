/* Estructura "Grimorio moderno": barra lateral + cabecera con KPIs + vista activa + barra de cambios.

   Contrato de vistas (Tareas 8 y 9 enchufan aquí sus vistas):

     import { registerView } from './shell.js';
     registerView('resumen', {
       render(state, E) -> string   // HTML de la vista; se pinta en #view. Siempre hay state.rep.
       bind?(root, state, E, { signal })  // opcional: tras pintar, engancha eventos sobre root (#view).
                                    // Pasa SIEMPRE { signal } a addEventListener: el router lo aborta
                                    // antes de cada repintado, así #view (que persiste) no acumula
                                    // manejadores de pintados anteriores.
       update?(root, state, E)      // opcional: si la vista ya está montada y cambia el análisis
                                    // (run(), aplicar, bracket…), se llama en vez de volver a pintar
                                    // (útil para no perder foco/cursor, como en la Lista).
     });

   Nombres válidos (hash): mazo (por defecto), lista, resumen, combos, mejoras, mana, manos, edhrec.
   Una vista sin registrar muestra "Vista en construcción".
   Para repintar tras cambiar estado propio de la vista: renderView(). Tras cambiar adds/cuts: renderDock().
   Botones con data-add / data-cut (cardRow) ya funcionan en cualquier vista: el shell los gestiona. */
import E from '../engine.js';
import { state, store } from '../state.js';
import { SAMPLE_DECK } from '../sample.js';
import { restorePlan, synergyFor } from '../gameplan.js';
import { pinSet, pinsKeyOf } from '../pins.js';
import { setOriginal, ensureOriginal, isModified, revertToOriginal } from '../original.js';
import { startDeck, routeFor, needsCmdNote } from '../first-run.js';
import { $, esc, money, addsCost, toast, ciPips, installImgFallback, installPreview } from './common.js';
import { sidebarHtml, tabbarHtml, updateSidebar, setNavCurrent, bindSidebar, initDataStatus, NAV } from './sidebar.js';

const C = E.col;
const VIEWS = {};
const NAMES = NAV.map(n => n[0]);
let mounted = null;   // nombre de la vista pintada en #view
let viewAbort = null; // AbortController de los manejadores de la vista montada

export function registerView(name, view) { VIEWS[name] = view; }
export function currentView() { return routeFor(location.hash.slice(1), !!(state.rep && state.rep.total), NAMES); }

export function renderView() {
  if (!state.rep) return;
  const v = currentView(), root = $('#view'), view = VIEWS[v];
  setNavCurrent(v);
  if (viewAbort) viewAbort.abort();   // quita los manejadores del pintado anterior
  viewAbort = new AbortController();
  root.innerHTML = view ? view.render(state, E) : '<div class="empty">Vista en construcción</div>';
  root.dataset.view = v;
  document.body.dataset.view = v;   // CSS: cifras completas solo en Resumen (móvil)
  mounted = v;
  if (view && view.bind) view.bind(root, state, E, { signal: viewAbort.signal });
}
function refreshView() {
  const v = currentView(), view = VIEWS[v];
  if (mounted === v && view && view.update) view.update($('#view'), state, E);
  else renderView();
}

// ---------- análisis (portado de ART/app.js:85-115) ----------
// opts.anim: sello animado y toast (como run(true) del original); opts.quiet: sin toast (arranque).
// Carga la lista de ejemplo (botón de la vista Lista en la primera visita).
export function loadSample() {
  state.deckText = SAMPLE_DECK; state.sample = true;
  setOriginal(SAMPLE_DECK);
  run();
}

export function run(opts = {}) {
  const text = state.deckText;
  store.set('deck', text);
  const parsed = E.parse(text);
  const changed = text !== state.lastText;
  state.parsed = parsed;
  if (changed) {
    // lista nueva: manda lo que traiga marcado; si no trae nada, se conserva solo lo que el usuario escribió a mano
    if (parsed.commanders.length) { state.cmdOverride = null; state.cmdTyped = false; }
    else if (!state.cmdTyped) state.cmdOverride = null;
  }
  const cmds = (state.cmdOverride && state.cmdOverride.length ? state.cmdOverride : parsed.commanders).slice(0, 2);
  // campos Comandante/Partner: deja a la vista lo que el usuario escribió mal
  state.cmdVals = state.cmdVals.map((v, k) => state.cmdInvalid[k] ? v : (cmds[k] >= 0 ? E.cards[cmds[k]][C.N] : ''));
  const keep = !changed;   // conserva cambios pendientes si la lista no cambió
  const prevAdds = keep ? new Set(state.adds) : new Set(), prevCuts = keep ? new Set(state.cuts) : new Set();
  // plan de juego: se restaura al cambiar de comandante
  if ((cmds.length ? E.edhrecSlug(cmds) : '') !== state.gameplanSlug) restorePlan(state, E, cmds);
  // protegidas del comandante (Mejoras): el análisis no las propone para cortar
  state.pinsKey = pinsKeyOf(state.gameplanSlug);
  state.rep = E.analyze(parsed, { bracket: state.bracket, commanders: cmds, plan: state.gameplan, synergy: synergyFor(state, E, cmds), pins: pinSet(E, state.gameplanSlug), pinsKey: state.pinsKey });
  document.body.classList.toggle('nodeck', !state.rep.total);   // sin lista: oculta veredicto y cifras vacías
  state.lastText = text;
  state.adds = new Set([...prevAdds].filter(i => !state.rep.inDeck.has(i)));
  state.cuts = new Set([...prevCuts].filter(i => state.rep.inDeck.has(i) && !cmds.includes(i)));
  state.sim = null; state.hand = []; state.plan = null;
  const notes = [];
  if (parsed.unknown.length) notes.push('<b>No reconocidas (' + parsed.unknown.length + '):</b> ' + parsed.unknown.slice(0, 20).map(u => { const g = E.suggestName(u, false); return esc(u) + (g >= 0 ? ' <span class="meta">(¿' + esc(E.cards[g][C.N]) + '?)</span>' : ''); }).join(', ') + (parsed.unknown.length > 20 ? '…' : '') + '. Los nombres deben ir en inglés.');
  if (needsCmdNote(parsed.list.length, cmds.length)) notes.push('<b>No encontré el comandante.</b> Escríbelo en el campo "Comandante" o márcalo en la lista con una sección "Commander" o con *CMDR*.');
  cmds.forEach(i => { if (!(E.cards[i][C.TB] & E.T.canCmd)) notes.push('<b>' + esc(E.cards[i][C.N]) + '</b> no puede ser comandante.'); });
  if (cmds.length === 2 && !cmds.every(i => E.cards[i][C.TB] & (E.T.partner | E.T.background))) notes.push('Dos comandantes solo valen con Partner, Friends forever, Background o similar: revisa la pareja.');
  if (state.cmdBad) { const g = E.suggestName(state.cmdBad, true); notes.push('No encuentro «' + esc(state.cmdBad) + '».' + (g >= 0 ? ' ¿Quisiste decir <button class="chip" data-cmdfix="' + g + '">' + esc(E.cards[g][C.N]) + '</button>?' : ' Escribe el nombre en inglés.')); }
  state.notes = notes;
  const ob = $('#origbar'); if (ob) ob.hidden = !isModified(state.deckText);
  renderVerdict(opts.anim);
  refreshView();
  renderDock();
  if (opts.anim && !opts.quiet) toast('Análisis actualizado');
}

// Precio del mazo en centavos (ignora cartas sin precio)
function deckPrice(r) {
  return r.deckIdx.reduce((a, i) => { const p = E.priceOf(i); return p < 0 ? a : a + p * (r.qty.get(i) || 1); }, 0);
}
const SRC_ES = { min: 'el más barato', tcg: 'TCGplayer', ck: 'Card Kingdom' };

// Veredicto: barra lateral + cabecera + KPIs (renderVerdict del original)
export function renderVerdict(anim) {
  const r = state.rep;
  updateSidebar(state, anim);
  const st = r.fails ? 'bad' : r.warns ? 'warn' : 'ok';
  const name = r.cmds.length ? r.cmds.map(i => E.cards[i][C.N]).join(' + ') : 'Sin comandante';
  const head = r.fails ? `${r.fails} regla${r.fails > 1 ? 's' : ''} rota${r.fails > 1 ? 's' : ''} para Bracket ${r.bracket}` : r.warns ? 'Cumple, con avisos para la mesa' : `Listo para mesas de Bracket ${r.bracket}`;
  const unk = state.parsed.unknown.length;
  $('#mhead').innerHTML =
    '<div><p class="eyebrow">Tu mazo</p><h1>' + esc(name) + '</h1>' +
    '<p class="msub">' + (r.cmds.length ? ciPips(r.ciL) + '<span>Identidad ' + esc(r.ciL) + '</span><span class="sep">·</span>' : '') + '<span>Se juega como B' + r.est + ' estimado</span></p></div>' +
    '<div class="mstat"><a class="status ' + st + '" href="#lista"><span class="dot ' + st + '"></span>' + esc(head) + '</a>' +
    (unk ? '<a class="status warn" href="#lista"><span class="dot warn"></span>' + unk + ' carta' + (unk > 1 ? 's' : '') + ' sin reconocer</a>' : '') + '</div>';
  const winCombos = r.included.filter(c => c.win || c.infinite).length;
  const kpi = (v, l, s, cls) => '<div class="kpi' + (cls ? ' ' + cls : '') + '"><span class="kl">' + l + '</span><b>' + v + '</b><span class="ks">' + s + '</span></div>';
  $('#kpis').innerHTML =
    kpi(r.total, 'Cartas', r.total === 100 ? 'mazo completo' : r.total < 100 ? 'faltan ' + (100 - r.total) : 'sobran ' + (r.total - 100), r.total === 100 ? '' : 'warn') +
    kpi(r.avgMV.toFixed(2), 'VM medio', 'sin tierras') +
    kpi(winCombos, 'Combos infinitos', r.almost.length + ' a 1 carta') +
    kpi(money(deckPrice(r)), 'Precio total', 'USD · ' + SRC_ES[state.src]);
}

// ---------- cambios pendientes ----------
export function renderDock() {
  const a = state.adds.size, c = state.cuts.size;
  $('#dock').classList.toggle('on', a + c > 0);
  document.body.classList.toggle('docked', a + c > 0);
  const total = state.rep ? state.rep.total + a - c : 0;
  const cost = addsCost(), lim = state.total * 100;
  $('#dockTxt').textContent = `${a + c} cambio${a + c !== 1 ? 's' : ''} · +${a} añadidas · −${c} cortadas · ${total} cartas` + (total !== 100 ? ' (ajusta a 100)' : '') + ` · coste ${money(cost)}` + (lim ? (cost > lim ? ` — te pasas ${money(cost - lim)} del presupuesto` : ` de ${money(lim)}`) : '');
}
function applyChanges() {
  state.undo.push(state.deckText);
  state.deckText = E.exportList(state.rep, state.adds, state.cuts);
  state.cmdOverride = state.rep.cmds.slice();
  state.adds.clear(); state.cuts.clear();
  run();
  toast('Cambios aplicados');
}
async function copyList() {
  const txt = state.adds.size || state.cuts.size ? E.exportList(state.rep, state.adds, state.cuts) : state.deckText;
  try { await navigator.clipboard.writeText(txt); toast('Lista copiada'); }
  catch {
    const ta = $('#deck');
    if (ta) { ta.value = txt; ta.select(); toast('Selecciona y copia desde el cuadro'); }
    else toast('No se pudo copiar la lista');
  }
}
export function toggleCard(set, attr, i) {
  set.has(i) ? set.delete(i) : set.add(i);
  document.querySelectorAll('[data-' + attr + '="' + i + '"]').forEach(b => b.setAttribute('aria-pressed', set.has(i)));
  renderDock();
  if (currentView() === 'mazo') renderView();
}
export function setBracket(b) {
  if (b === state.bracket) return;
  state.bracket = b;
  store.set('bracket', b);
  if (state.parsed) run();
}

// ---------- montaje ----------
function restore() {
  // primera visita: lista vacía y vista Lista (ver first-run.js); el ejemplo se carga con un botón
  state.deckText = startDeck(store.get('deck'));
  if (state.deckText) ensureOriginal(state.deckText);   // primera vez (o datos de antes de esta función): la lista actual es la original
  const b = +store.get('bracket'); if (b >= 2 && b <= 4) state.bracket = b;
  const bu = +store.get('budget'); if (bu > 0) state.budget = bu;
  const tt = +store.get('total'); if (tt > 0) state.total = tt;
  const sr = store.get('src'); if (sr === 'tcg' || sr === 'ck' || sr === 'min') state.src = sr;
  E.setPriceSource(state.src);
}

export function mountShell(root, { status = {} } = {}) {
  restore();
  root.innerHTML =
    '<div class="app">' +
      '<aside class="side" id="side">' + sidebarHtml(state.bracket) + '</aside>' +
      '<main class="main" id="main">' +
        '<header class="mhead" id="mhead"></header>' +
        '<section class="kpis" id="kpis" aria-label="Indicadores"></section>' +
        '<div class="origbar" id="origbar" role="status" hidden><span>Esta lista tiene cambios respecto a tu original.</span><button class="btn small ghost" id="revert" type="button">Volver al original</button></div>' +
        '<div class="view" id="view"></div>' +
      '</main>' +
    '</div>' +
    '<div class="scrim" id="scrim" hidden></div>' + tabbarHtml() +
    '<div class="dock" id="dock" aria-live="polite"><span id="dockTxt"></span><span class="dacts">' +
      '<button class="btn small ghost" id="discard" type="button">Descartar</button>' +
      '<button class="btn small ghost" id="copy" type="button">Copiar lista</button>' +
      '<button class="btn small" id="apply" type="button">Aplicar al mazo</button></span></div>' +
    '<div class="toast" id="toast" role="status"></div>' +
    '<datalist id="cmdlist"></datalist>';
  // Comandantes posibles para los campos de la Lista (una sola vez: son miles)
  $('#cmdlist').innerHTML = E.cards.map(c => (c[C.TB] & E.T.canCmd) && !(c[C.FLAGS] & 2) ? '<option value="' + esc(c[C.N]) + '">' : '').join('');
  installImgFallback();
  installPreview();
  bindSidebar();
  initDataStatus(status);

  document.addEventListener('click', e => {
    const t = e.target.closest('button'); if (!t) return;
    if (t.id === 'revert') {
      const prev = revertToOriginal(state);
      if (prev === null) return;
      run();
      toast('Mazo original restaurado', { action: { label: 'Deshacer', onClick: () => {
        if (state.undo[state.undo.length - 1] === prev) state.undo.pop();
        state.deckText = prev; store.set('deck', prev); run();
      } } });
      return;
    }
    if (t.dataset.add) {
      const i = +t.dataset.add;
      if (!state.adds.has(i) && state.total && addsCost() + Math.max(0, E.priceOf(i)) > state.total * 100) toast('Ojo: superas el presupuesto total');
      toggleCard(state.adds, 'add', i);
    } else if (t.dataset.cut) toggleCard(state.cuts, 'cut', +t.dataset.cut);
    else if (t.dataset.b) setBracket(+t.dataset.b);
    else if (t.id === 'apply') applyChanges();
    else if (t.id === 'discard') { state.adds.clear(); state.cuts.clear(); renderView(); renderVerdict(false); renderDock(); }
    else if (t.id === 'copy') copyList();
  });
  document.addEventListener('keydown', e => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); const ta = $('#deck'); if (ta) { state.deckText = ta.value; setOriginal(ta.value); } run({ anim: true }); }
    if ((e.ctrlKey || e.metaKey) && e.key === 'z' && document.activeElement !== $('#deck') && state.undo.length) { state.deckText = state.undo.pop(); run(); }
  });
  window.addEventListener('hashchange', () => { renderView(); window.scrollTo(0, 0); });

  run({ anim: true, quiet: true });
}
