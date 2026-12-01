// Vista "Mazo" (#mazo): el mazo en imágenes reales, agrupado por función (por defecto), tipo o coste.
// Portada de viewVisual/vcard/groupCards en ART/app.js: resaltar, sellos CORTAR/AÑADIR, columna de
// añadidas, insignias (cantidad, Game Changer, combo, rompe el bracket) y precio.
// Clic en una carta = detalle (card-modal); "−" = cortar (lo gestiona el shell); hover = vista ampliada.
import { registerView, renderView, currentView } from '../ui/shell.js';
import { store } from '../state.js';
import { esc, price, cardImg, drawnCard, primType, TYPE_ORDER, prefetchImgs, deckCards, ensureTexts } from '../ui/common.js';

// Orden fijo de grupos por función: cada carta va al PRIMER grupo que encaje.
const FN = [['ramp', 'Rampa'], ['draw', 'Robo'], ['removal', 'Remoción'], ['wipe', 'Barridos'], ['protection', 'Protección'], ['recursion', 'Recursión'], ['tutor', 'Tutores']];
const COL_ORDER = ['creature', 'planeswalker', 'instant', 'sorcery', 'artifact', 'enchantment', 'battle', 'land', 'other'];
const HL_OPTS = [['none', 'Nada'], ['gc', 'Game Changers'], ['combo', 'Piezas de combo'], ['bad', 'Rompen el bracket'], ['cut', 'Candidatas a salir'], ['ramp', 'Rampa'], ['draw', 'Robo'], ['removal', 'Remoción'], ['wipe', 'Barridos'], ['protection', 'Protección / counters'], ['recursion', 'Recursión'], ['tutor', 'Tutores']];

const VIS = { group: 'fn', layout: 'grid', hl: 'none', real: true };
{
  const g = store.get('vg'); if (g === 'fn' || g === 'type' || g === 'mv') VIS.group = g;
  const l = store.get('vl'); if (l === 'grid' || l === 'stack') VIS.layout = l;
  if (store.get('vr') === '0') VIS.real = false;
}

let flags = { rep: null };
function visFlags(r, E) {
  if (flags.rep === r) return flags;
  flags = {
    rep: r,
    combo: new Set(r.included.flatMap(c => c.cards)),
    bad: new Set(r.checks.filter(c => c.st === 'bad' && c.k !== 'gc').flatMap(c => c.cards)),
    cuts: new Set(E.cutCandidates(r, 10).map(x => x.i)),
  };
  return flags;
}
function matchesHl(i, r, E) {
  const h = VIS.hl, f = visFlags(r, E), C = E.col;
  if (h === 'none') return true;
  if (h === 'gc') return E.isGC(i);
  if (h === 'combo') return f.combo.has(i);
  if (h === 'bad') return f.bad.has(i);
  if (h === 'cut') return f.cuts.has(i);
  const bits = E.cards[i][C.ROLES];
  if (h === 'protection') return !!(bits & (E.R.protection | E.R.counter));
  return !!(bits & E.R[h]);
}

function fnGroup(i, E) {
  if (E.isLand(i)) return 'land';
  const bits = E.cards[i][E.col.ROLES];
  for (const [k] of FN) if (bits & (k === 'protection' ? E.R.protection | E.R.counter : E.R[k])) return k;
  return 'other';
}
function groups(r, E) {
  const C = E.col, g = new Map();
  const put = (k, i) => { if (!g.has(k)) g.set(k, []); g.get(k).push(i); };
  r.main.forEach(i => {
    if (VIS.group === 'type') put(primType(i), i);
    else if (VIS.group === 'mv') put(E.isLand(i) ? 'land' : 'mv' + Math.min(7, E.cards[i][C.MV]), i);
    else put(fnGroup(i, E), i);
  });
  const order = VIS.group === 'type' ? COL_ORDER : VIS.group === 'mv' ? ['mv0', 'mv1', 'mv2', 'mv3', 'mv4', 'mv5', 'mv6', 'mv7', 'land'] : [...FN.map(x => x[0]), 'other', 'land'];
  const label = k => k === 'land' ? 'Tierras' : k === 'other' ? (VIS.group === 'type' ? 'Otros' : 'Otras')
    : VIS.group === 'type' ? TYPE_ORDER.find(t => t[0] === k)[1]
    : VIS.group === 'mv' ? (k === 'mv7' ? 'Coste 7+' : 'Coste ' + k.slice(2))
    : FN.find(x => x[0] === k)[1];
  const sortFn = (a, b) => E.cards[a][C.MV] - E.cards[b][C.MV] || E.cards[a][C.N].localeCompare(E.cards[b][C.N]);
  return order.filter(k => g.has(k)).map(k => ({ k, label: label(k), list: g.get(k).sort(sortFn), n: g.get(k).reduce((a, i) => a + (r.qty.get(i) || 1), 0) }));
}

// Las primeras EAGER imágenes (lo visible al abrir) se piden ya; el resto, al acercarse con el scroll.
const EAGER = 30;
function tile(i, state, E, o = {}) {
  const r = state.rep, C = E.col, c = E.cards[i], f = visFlags(r, E);
  const cut = state.cuts.has(i), isCmd = r.cmds.includes(i);
  const cls = ['tile'];
  if (cut) cls.push('is-cut');
  if (o.add) cls.push('is-add');
  if (!matchesHl(i, r, E)) cls.push('dim');
  else if (VIS.hl !== 'none') cls.push('hl');
  const q = r.qty.get(i) || 1;
  const badges = [];
  if (E.isGC(i)) badges.push('<span class="vb gc" title="Game Changer">GC</span>');
  if (f.combo.has(i)) badges.push('<span class="vb co" title="Pieza de un combo de tu lista">Combo</span>');
  if (f.bad.has(i)) badges.push('<span class="vb bad">Rompe B' + r.bracket + '</span>');
  const stamp = cut ? '<span class="vstamp">CORTAR</span>' : o.add ? '<span class="vstamp add">AÑADIR</span>' : '';
  const face = VIS.real ? cardImg(i, 'small', '', o.eager) : drawnCard(i);
  let btn = '';
  if (o.add) btn = '<button class="tbtn2 undo" type="button" data-add="' + i + '" aria-pressed="true" aria-label="Quitar ' + esc(c[C.N]) + ' de añadidas" title="Quitar de añadidas">×</button>';
  else if (!isCmd) btn = '<button class="tbtn2" type="button" data-cut="' + i + '" aria-pressed="' + cut + '" aria-label="' + (cut ? 'No cortar ' : 'Cortar ') + esc(c[C.N]) + '" title="' + (cut ? 'Quitar de cortes' : 'Cortar') + '">' + (cut ? '↺' : '−') + '</button>';
  return '<div class="' + cls.join(' ') + '" data-preview="' + i + '">' +
    '<button class="tcard" type="button" data-card="' + i + '" aria-label="' + esc(c[C.N]) + (q > 1 ? ' ×' + q : '') + '">' +
      '<span class="tface">' + face + '</span>' +
      (badges.length ? '<span class="vbadges">' + badges.join('') + '</span>' : '') +
      (q > 1 ? '<span class="vq">×' + q + '</span>' : '') +
      '<span class="vprice">' + esc(price(i)) + '</span>' + stamp +
    '</button>' + btn + '</div>';
}

const sel = (id, opts, v) => '<select id="' + id + '">' + opts.map(([k, l]) => '<option value="' + k + '"' + (k === v ? ' selected' : '') + '>' + esc(l) + '</option>').join('') + '</select>';
const seg = (attr, opts, v, label) => '<div class="seg2" role="group" aria-label="' + label + '">' + opts.map(([k, l]) => '<button type="button" data-' + attr + '="' + k + '" aria-pressed="' + (k === v) + '">' + l + '</button>').join('') + '</div>';

function render(state, E) {
  const r = state.rep;
  if (!VIS.real) ensureTexts();

  const cols = [];
  if (r.cmds.length) cols.push({ k: 'cmd', label: r.cmds.length > 1 ? 'Comandantes' : 'Comandante', list: r.cmds, n: r.cmds.length });
  groups(r, E).forEach(g => cols.push(g));
  if (state.adds.size) cols.push({ k: 'add', label: 'Añadidas (pendientes)', list: [...state.adds], n: state.adds.size, add: true });
  const nHl = VIS.hl === 'none' ? 0 : [...r.cmds, ...r.main].filter(i => matchesHl(i, r, E)).length;

  const tools = '<div class="vtools">' +
    '<div><label for="vgroup">Agrupar por</label>' + sel('vgroup', [['fn', 'Función'], ['type', 'Tipo de carta'], ['mv', 'Coste de maná']], VIS.group) + '</div>' +
    '<div><label for="vhl">Resaltar</label>' + sel('vhl', HL_OPTS, VIS.hl) + '</div>' +
    '<div><span class="lbl">Cartas</span>' + seg('vr', [['1', 'Reales'], ['0', 'Dibujadas']], VIS.real ? '1' : '0', 'Tipo de carta') + '</div>' +
    '<div><span class="lbl">Vista</span>' + seg('vl', [['grid', 'Cuadrícula'], ['stack', 'Apilada']], VIS.layout, 'Vista') + '</div>' +
  '</div>';
  let n = 0;
  const sub = '<p class="sub vsub"><b>' + r.total + ' cartas</b>' + (VIS.hl !== 'none' ? ' · <b class="hlc">' + nHl + ' resaltadas</b>' : '') +
    '<span class="hint"> · Pasa el ratón sobre una carta para verla en grande; haz clic para ver detalles, combos y cortarla.</span></p>';
  const body = VIS.layout === 'stack'
    ? '<div class="deckvis">' + cols.map(c => '<section class="vcol g-' + c.k + '"><h3 class="gh">' + esc(c.label) + ' <span>' + c.n + '</span></h3><div class="stack">' + c.list.map(i => tile(i, state, E, { add: c.add, eager: n++ < EAGER })).join('') + '</div></section>').join('') + '</div>'
    : cols.map(c => '<section class="vsec g-' + c.k + '"><h3 class="gh">' + esc(c.label) + ' <span>' + c.n + '</span></h3><div class="vgrid">' + c.list.map(i => tile(i, state, E, { add: c.add, eager: n++ < EAGER })).join('') + '</div></section>').join('');
  return '<div class="mazo' + (VIS.hl !== 'none' ? ' hlon' : '') + (VIS.real ? '' : ' drawn') + '">' + tools + sub + body + '</div>';
}

function bind(root, state, E, { signal }) {
  prefetchImgs(deckCards(state), 'small');   // lote del servidor para todo el mazo
  // Imágenes "normal" (vista ampliada y detalle) un poco después, para no competir con las pequeñas
  const normalT = setTimeout(() => prefetchImgs(deckCards(state), 'normal'), 2500);
  signal.addEventListener('abort', () => clearTimeout(normalT));
  root.addEventListener('change', e => {
    if (e.target.id === 'vgroup') { VIS.group = e.target.value; store.set('vg', VIS.group); renderView(); }
    else if (e.target.id === 'vhl') { VIS.hl = e.target.value; renderView(); }
  }, { signal });
  root.addEventListener('click', e => {
    const t = e.target.closest('button'); if (!t) return;
    if (t.dataset.vr) { VIS.real = t.dataset.vr === '1'; store.set('vr', VIS.real ? '1' : '0'); renderView(); }
    else if (t.dataset.vl) { VIS.layout = t.dataset.vl; store.set('vl', VIS.layout); renderView(); }
  }, { signal });
  // Cartas dibujadas: repinta cuando llegan los textos Oracle
  if (!VIS.real && !state.texts) ensureTexts().then(t => { if (t && !signal.aborted && currentView() === 'mazo') renderView(); });
}

registerView('mazo', { render, bind });
