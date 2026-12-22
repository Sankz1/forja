// Vista "Combos" (#combos): combos de Commander Spellbook presentes en la lista, con filtro
// (todos, infinitos/ganadores, rompen el bracket, aptos). Portada de viewCombos en ART/app.js;
// cada combo muestra sus piezas en imagen real (clic = detalle).
import { registerView, renderView } from '../ui/shell.js';
import { esc, comboCard, prefetchImgs } from '../ui/common.js';

const FILTERS = [['all', 'Todos'], ['win', 'Infinitos / ganadores'], ['bad', 'Rompen el bracket'], ['ok', 'Aptos']];
const inFilter = (c, f) => f === 'all' || (f === 'win' ? (c.win || c.infinite) : c.b3.st === f);

function render(state, E) {
  const r = state.rep, f = state.comboFilter;
  const list = r.included.filter(c => inFilter(c, f));
  const chips = FILTERS.map(([k, l]) => '<button class="chip" type="button" data-cf="' + k + '" aria-pressed="' + (f === k) + '">' + l + ' <span class="cn">' + r.included.filter(c => inFilter(c, k)).length + '</span></button>').join('');
  const cmdCombos = r.included.filter(c => c.cards.some(i => r.cmds.includes(i))).length;
  const shown = list.slice(0, 60);
  return '<div class="vhead"><h2>Combos en tu lista <span class="num">' + r.included.length + '</span></h2>' +
    '<p class="sub">' + cmdCombos + ' usan a tu comandante. Fuente: Commander Spellbook, exportación del ' + esc((E.meta.spellbook || '').slice(0, 10)) + '.</p></div>' +
    '<div class="filt" role="group" aria-label="Filtrar combos">' + chips + '</div>' +
    (shown.length ? '<div class="combos">' + shown.map(c => comboCard(c)).join('') + '</div>' + (list.length > 60 ? '<p class="note">Mostrando 60 de ' + list.length + '.</p>' : '') : '<div class="empty">No hay combos en este filtro.</div>');
}

function bind(root, state, E, { signal }) {
  prefetchImgs([...root.querySelectorAll('[data-card]')].map(b => +b.dataset.card), 'small');
  root.addEventListener('click', e => {
    const t = e.target.closest('button[data-cf]'); if (!t) return;
    state.comboFilter = t.dataset.cf;
    renderView();
  }, { signal });
}

registerView('combos', { render, bind });
