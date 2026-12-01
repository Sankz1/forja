// Vista "Mejoras" (#mejoras): plan automático con presupuesto, ajuste de Game Changers, combos a una
// carta, huecos por función y candidatas a salir. Portada de viewImprove/planHtml en ART/app.js.
import { registerView, renderDock } from '../ui/shell.js';
import { esc, money, cardRow, toast, prefetchImgs, ST_ES } from '../ui/common.js';

function planHtml(state, E, row) {
  const r = state.rep;
  if (!state.plan) state.plan = E.autoPlan(r, { total: state.total, perCard: state.budget });
  const p = state.plan;
  const lim = state.total > 0 ? state.total * 100 : 0;
  const bar = lim ? '<div class="budgetbar" aria-hidden="true"><span class="' + (p.spent > lim ? 'over' : '') + '" style="width:' + Math.min(100, p.spent / lim * 100) + '%"></span></div>' : '';
  const steps = p.steps.map(st => '<div class="swap">' +
      (st.cut >= 0 ? row(st.cut, { toggle: false, tag: '<span class="pill bad">sale</span>' }) : '<div class="swap-none">—</div>') +
      '<span class="arrow" aria-hidden="true">→</span>' +
      (st.add >= 0 ? row(st.add, { toggle: false, tag: '<span class="pill ok">entra</span>' }) : '<div class="empty slim">Sin reemplazo dentro del presupuesto: pon una tierra básica.</div>') +
      '<span class="why">' + esc(st.why) + '</span></div>').join('');
  return '<section class="panel plan"><div class="ph"><h2>Plan automático</h2>' +
      (p.steps.length ? '<button class="btn small" type="button" id="useplan">Cargar plan en cambios</button>' : '') + '</div><div class="pb">' +
      '<div class="tot"><b>' + money(p.spent) + '</b><span>' + (lim ? 'de ' + money(lim) + ' de presupuesto' : 'sin límite de presupuesto') + ' · ' + p.steps.length + ' cambio' + (p.steps.length !== 1 ? 's' : '') + (state.budget ? ' · máx. ' + money(state.budget * 100) + ' por carta' : '') + '</span></div>' + bar +
      (p.steps.length ? '<div class="swaps">' + steps + '</div>' : '<div class="empty">Nada que arreglar con estas reglas y este presupuesto.</div>') +
      '<p class="note">El presupuesto se ajusta en <a href="#lista">Lista</a>.</p>' +
    '</div></section>';
}

const sec = (title, sub, inner, cls) => '<section class="panel' + (cls ? ' ' + cls : '') + '"><div class="ph"><h2>' + title + '</h2></div><div class="pb">' + (sub ? '<p class="sub">' + sub + '</p>' : '') + inner + '</div></section>';

function render(state, E) {
  const r = state.rep, C = E.col, opts = { budget: state.budget };
  const shown = [];
  const row = (i, o) => { shown.push(i); return cardRow(i, o); };
  let html = planHtml(state, E, row);
  // 1. Game Changers
  const g = E.gcAdvice(r, opts);
  if (g.mode === 'cut') {
    html += sec('Recorta ' + g.over + ' Game Changer' + (g.over > 1 ? 's' : ''), 'Tienes ' + r.gcs.length + ' y el límite de B3 es 3. Ordenados de menos a más imprescindible para este mazo, con un reemplazo que cubre la misma función.',
      '<div class="cards">' + g.list.map((i, k) => { const rp = E.replacementFor(r, i, opts); return row(i, { tag: k < g.over ? '<span class="pill bad">cortar</span>' : '' }) + (rp >= 0 && k < g.over ? row(rp, { why: 'reemplazo de ' + E.cards[i][C.N] }) : ''); }).join('') + '</div>', 'alert');
  } else if (g.mode === 'add') {
    html += sec('Te quedan ' + g.left + ' cupo' + (g.left > 1 ? 's' : '') + ' de Game Changer', 'Los más jugados en tu identidad, primero los que tapan huecos de tu lista.', '<div class="cards">' + g.list.map(i => row(i)).join('') + '</div>');
  }
  // 2. Combos a una carta
  const groups = E.groupAlmost(r).filter(x => r.bracket >= 4 || x.st !== 'bad');
  const winG = groups.filter(x => x.win || x.infinite).slice(0, 8);
  html += sec('Mejorar combos: añade una carta', 'Cartas que completan un combo con piezas que ya juegas, filtradas para que no rompan B' + r.bracket + '.',
    winG.length ? '<div class="cards">' + winG.map(x => row(x.m, { why: x.combos.length + ' combo' + (x.combos.length > 1 ? 's' : '') + ': ' + x.best.feats.slice(0, 2).join(' · ') + ' (con ' + x.best.cards.filter(i => i !== x.m).map(i => E.cards[i][C.N]).join(' + ') + ')', tag: '<span class="pill ' + x.st + '">' + ST_ES[x.st] + '</span>' })).join('') + '</div>' : '<div class="empty">No hay combos infinitos a una carta que respeten el bracket.</div>');
  // 3. Huecos por función
  const used = new Set();
  const low = Object.values(r.roles).filter(x => x.st === 'low');
  const extra = low.length ? low : Object.values(r.roles).filter(x => x.k !== 'land').sort((a, b) => (a.n - a.min) - (b.n - b.min)).slice(0, 2);
  html += '<div class="grid2">' + extra.map(x => {
    const s = E.suggest(r, x.k, 6, Object.assign({ exclude: used }, opts)); s.forEach(i => used.add(i));
    return sec((x.st === 'low' ? 'Falta ' : 'Refuerza ') + esc(x.label.toLowerCase()) + ' <span class="num ' + (x.st === 'low' ? 'tbad' : '') + '">' + x.n + '/' + x.min + '</span>', '',
      '<div class="cards one">' + (s.length ? s.map(i => row(i, { meta: 'VM ' + E.cards[i][C.MV] + ' · EDHREC #' + E.cards[i][C.RANK] })).join('') : '<div class="empty">Sin candidatas con este presupuesto.</div>') + '</div>');
  }).join('') +
  // 4. Cortes
    sec('Candidatas a salir', 'Cartas que aportan menos según rol, coste, uso en EDHREC y combos.', '<div class="cards one">' + E.cutCandidates(r, 8).map(x => row(x.i, { why: x.why.join(', ') })).join('') + '</div>') +
  '</div>';
  prefetchImgs(shown, 'small');
  return '<div class="mejoras">' + html + '</div>';
}

function bind(root, state, E, { signal }) {
  root.addEventListener('click', e => {
    if (!e.target.closest('#useplan')) return;
    state.adds.clear(); state.cuts.clear();
    state.plan.steps.forEach(st => { if (st.add >= 0) state.adds.add(st.add); if (st.cut >= 0) state.cuts.add(st.cut); });
    root.querySelectorAll('[data-add]').forEach(b => b.setAttribute('aria-pressed', state.adds.has(+b.dataset.add)));
    root.querySelectorAll('[data-cut]').forEach(b => b.setAttribute('aria-pressed', state.cuts.has(+b.dataset.cut)));
    renderDock();
    toast('Plan cargado: revisa y aplica');
  }, { signal });
}

registerView('mejoras', { render, bind });
