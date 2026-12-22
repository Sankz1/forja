// Vista "Mejoras" (#mejoras): plan automático con presupuesto, ajuste de Game Changers, combos a una
// carta, huecos por función y candidatas a salir. Portada de viewImprove/planHtml en ART/app.js.
import { registerView, renderDock, run, currentView } from '../ui/shell.js';
import { loadThemes, setPlan, planStale } from '../gameplan.js';
import { loadComboSteps } from '../data.js';
import { esc, money, cardRow, toast, prefetchImgs, ST_ES } from '../ui/common.js';
import { synLineHtml, pinsPanelHtml, planPin } from './mejoras-syn.js';
import { togglePin, getPins } from '../pins.js';

// Nombre visible del plan de juego elegido
function planName(state, E) {
  const g = state.gameplan;
  if (!g || (g.kind === 'theme' && !g.score)) return '';
  return g.kind === 'goal' ? (E.GOALS.find(x => x.id === g.id) || {}).label || '' : g.name;
}

function selectorHtml(state, E) {
  const g = state.gameplan, th = state.themes;
  const on = (k, id) => !!g && g.kind === k && g.id === id;
  const chip = (attrs, label, pressed, disabled) => '<button class="chip" type="button" ' + attrs + ' aria-pressed="' + pressed + '"' + (disabled ? ' disabled' : '') + '>' + esc(label) + '</button>';
  const cmd = state.rep.cmds.map(i => E.cards[i][E.col.N].split(',')[0]).join(' + ');
  let themes;
  if (!state.rep.cmds.length) themes = '<p class="note">Elige comandante para ver sus temas.</p>';
  else if (!th || th.status === 'loading') themes = '<p class="note" role="status">Cargando temas…</p>';
  else if (th.status === 'error') themes = '<p class="note">Temas no disponibles sin EDHREC.</p>';
  else if (th.status === 'none') themes = '<p class="note">EDHREC no tiene temas para este comandante.</p>';
  else themes = '<div class="filt" role="group" aria-label="Temas del comandante">' + th.list.map(t => chip('data-gtheme="' + esc(t.slug) + '" data-gname="' + esc(t.name) + '"', t.name, on('theme', t.slug))).join('') + '</div>';
  let status = '';
  if (g && g.kind === 'theme' && !g.score) status = g.error ? '<p class="note tbad">' + (th && th.status === 'error' ? 'El tema ' + esc(g.name) + ' no está disponible sin EDHREC: las mejoras no lo tienen en cuenta.' : 'No se pudieron cargar las cartas del tema ' + esc(g.name) + '. Vuelve a elegirlo para reintentar.') + '</p>' : '<p class="note" role="status">Cargando cartas del tema ' + esc(g.name) + '…</p>';
  return '<section class="panel gameplan"><div class="ph"><h2>Plan de juego</h2></div><div class="pb">' +
    '<p class="sub">Elige cómo quieres jugar el mazo y las mejoras se adaptan. Presupuesto, bracket y Game Changers siguen mandando.</p>' +
    '<div class="filt" role="group" aria-label="Objetivo">' + chip('data-gnone="1"', 'Ninguno', !g) + E.GOALS.map(x => chip('data-ggoal="' + x.id + '"', x.label, on('goal', x.id))).join('') + '</div>' +
    (state.rep.cmds.length ? '<h3 class="gp-h">Temas de ' + esc(cmd) + '</h3>' : '') + themes + status +
  '</div></section>';
}

function themeHtml(state, E, row) {
  const g = state.gameplan;
  if (!g || g.kind !== 'theme' || !g.score) return '';
  const list = E.themeSuggest(state.rep, 12, { budget: state.budget });
  return sec('Cartas del tema ' + esc(g.name), 'Las más jugadas en los mazos de ese tema en EDHREC, filtradas por tu identidad, bracket y presupuesto.',
    list.length ? '<div class="cards">' + list.map(x => row(x.i, { meta: 'en el ' + Math.round(x.incl * 100) + ' % de esos mazos' })).join('') + '</div>' : '<div class="empty">Sin cartas del tema con este presupuesto y bracket.</div>');
}

// "Cómo funciona" de una carta que completa combos: piezas, resultado, bracket y (al abrir) pasos.
function comboPieces(c, m, r, E) {
  return '<ul class="cpieces">' + c.cards.map((i, k) => '<li class="' + (i === m ? 'new' : 'have') + '">' + (i === m ? '➕ ' : '✓ ') + esc(E.cards[i][E.col.N]) +
    '<span class="meta">' + (i === m ? 'esta carta' : r.cmds.includes(i) ? 'tu comandante' : 'ya en tu mazo') + (c.cmdr.includes(k) ? ' · debe ser comandante' : '') + '</span></li>').join('') + '</ul>';
}
function howHtml(x, r, E) {
  const c = x.best, name = esc(E.cards[x.m][E.col.N]);
  const others = x.combos.filter(o => o !== c).slice(0, 3);
  return '<details class="howto" data-combo="' + esc(c.id) + '"><summary>Cómo funciona</summary><div class="hb">' +
    '<p><b>Por qué esta carta:</b> con ' + name + ' completas ' + x.combos.length + ' combo' + (x.combos.length > 1 ? 's' : '') + ' usando piezas que ya juegas.</p>' +
    comboPieces(c, x.m, r, E) +
    '<p><b>Resultado:</b> ' + esc(c.feats.join(' · ')) + '</p>' +
    '<p><b>Bracket:</b> <span class="pill ' + c.b3.st + '">' + ST_ES[c.b3.st] + '</span> ' + esc(c.b3.why) + ' · maná ' + c.manaNeeded + (c.req ? ' · ' + c.req + ' requisito' + (c.req > 1 ? 's' : '') + ' extra' : '') + '</p>' +
    '<div class="steps" data-steps="' + esc(c.id) + '"><p class="note" role="status">Cargando pasos…</p></div>' +
    (others.length ? '<p><b>Otros combos con esta carta:</b></p><ul class="cothers">' + others.map(o => '<li>' + o.cards.map(i => esc(E.cards[i][E.col.N])).join(' + ') + ' <span class="meta">' + esc(o.feats.slice(0, 2).join(' · ')) + '</span></li>').join('') + '</ul>' : '') +
    '<a class="ext" href="https://commanderspellbook.com/combo/' + encodeURIComponent(c.id) + '/" target="_blank" rel="noopener">Ver en Commander Spellbook ↗</a>' +
  '</div></details>';
}
function stepsHtml(st) {
  if (!st) return '<p class="note">No hay pasos guardados para este combo: míralos en Commander Spellbook.</p>';
  const [desc, easy, notable] = st;
  const lines = String(desc).split(/\n+/).map(t => t.trim()).filter(Boolean);
  const req = [easy, notable].map(t => String(t || '').trim()).filter(Boolean);
  return (req.length ? '<p><b>Antes de empezar:</b> ' + req.map(esc).join(' · ') + '</p>' : '') +
    (lines.length ? '<p><b>Pasos</b> <span class="meta">(en inglés, de Commander Spellbook)</span></p><ol class="csteps">' + lines.map(t => '<li>' + esc(t) + '</li>').join('') + '</ol>' : '<p class="note">Sin pasos detallados en Commander Spellbook.</p>');
}

function planHtml(state, E, row) {
  const r = state.rep;
  if (!state.plan) state.plan = E.autoPlan(r, { total: state.total, perCard: state.budget });
  const p = state.plan;
  const lim = state.total > 0 ? state.total * 100 : 0;
  const bar = lim ? '<div class="budgetbar" aria-hidden="true"><span class="' + (p.spent > lim ? 'over' : '') + '" style="width:' + Math.min(100, p.spent / lim * 100) + '%"></span></div>' : '';
  const steps = p.steps.map(st => '<div class="swap">' +
      (st.cut >= 0 ? row(st.cut, { toggle: false, pin: planPin(st, state.gameplanSlug), tag: '<span class="pill bad">sale</span>' }) : '<div class="swap-none">—</div>') +
      '<span class="arrow" aria-hidden="true">→</span>' +
      (st.add >= 0 ? row(st.add, { toggle: false, tag: '<span class="pill ok">entra</span>' }) : '<div class="empty slim">Sin reemplazo dentro del presupuesto: pon una tierra básica.</div>') +
      '<span class="why">' + esc(st.why) + '</span></div>').join('');
  return '<section class="panel plan"><div class="ph"><h2>Plan automático' + (planName(state, E) ? ' <span class="num">· ajustado a: ' + esc(planName(state, E)) + '</span>' : '') + '</h2>' +
      (p.steps.length ? '<button class="btn small" type="button" id="useplan">Cargar plan en cambios</button>' : '') + '</div><div class="pb">' +
      '<div class="tot"><b>' + money(p.spent) + '</b><span>' + (lim ? 'de ' + money(lim) + ' de presupuesto' : 'sin límite de presupuesto') + ' · ' + p.steps.length + ' cambio' + (p.steps.length !== 1 ? 's' : '') + (state.budget ? ' · máx. ' + money(state.budget * 100) + ' por carta' : '') + '</span></div>' + bar +
      (p.steps.length ? '<div class="swaps">' + steps + '</div>' : '<div class="empty">Nada que arreglar con estas reglas y este presupuesto.</div>') +
      ((p.notes || []).length ? p.notes.map(n => '<p class="note tbad">' + esc(n) + '</p>').join('') : '') +
      '<p class="note">El presupuesto se ajusta en <a href="#lista">Lista</a>.</p>' +
    '</div></section>';
}

const sec = (title, sub, inner, cls) => '<section class="panel' + (cls ? ' ' + cls : '') + '"><div class="ph"><h2>' + title + '</h2></div><div class="pb">' + (sub ? '<p class="sub">' + sub + '</p>' : '') + inner + '</div></section>';

function render(state, E) {
  const r = state.rep, C = E.col, opts = { budget: state.budget };
  const row = cardRow;
  // qué sinergia está usando el motor para cortar y añadir, y las protegidas a mano
  const inDeckNames = new Set([...(r.pins || [])].map(i => E.cards[i][C.N]));
  const outside = getPins(state.gameplanSlug).filter(n => !inDeckNames.has(n) && !r.inDeck.has(E.find(n)));
  const synLine = synLineHtml(r, E) + pinsPanelHtml(r, E, row, outside);
  let html = synLine + selectorHtml(state, E) + planHtml(state, E, row);
  // 1. Game Changers
  const g = E.gcAdvice(r, opts);
  if (g.mode === 'cut') {
    html += sec('Recorta ' + g.over + ' Game Changer' + (g.over > 1 ? 's' : '') + (r.gcs.length > r.gcMax ? '' : ' de maná rápido'), (r.gcs.length > r.gcMax ? 'Tienes ' + r.gcs.length + ' y el límite de B' + r.bracket + ' es ' + r.gcMax + '.' : 'Tienes ' + r.fast.length + ' de maná rápido y B' + r.bracket + ' admite ' + r.fastMax + '.') + ' Ordenados de menos a más imprescindible para este mazo, con un reemplazo que cubre la misma función.',
      '<div class="cards">' + g.list.map((i, k) => { const rp = E.replacementFor(r, i, opts); return row(i, { tag: k < g.over ? '<span class="pill bad">cortar</span>' : '' }) + (rp >= 0 && k < g.over ? row(rp, { why: 'reemplazo de ' + E.cards[i][C.N] }) : ''); }).join('') + '</div>', 'alert');
  } else if (g.mode === 'add') {
    html += sec('Te quedan ' + g.left + ' cupo' + (g.left > 1 ? 's' : '') + ' de Game Changer', 'Los más jugados en tu identidad, primero los que tapan huecos de tu lista.', '<div class="cards">' + g.list.map(i => row(i)).join('') + '</div>');
  }
  // 2. Combos a una carta
  const groups = E.groupAlmost(r).filter(x => r.bracket >= 4 || x.st !== 'bad');
  const winG = groups.filter(x => x.win || x.infinite).slice(0, 8);
  html += sec('Mejorar combos: añade una carta', 'Cartas que completan un combo con piezas que ya juegas, filtradas para que no rompan B' + r.bracket + '.',
    winG.length ? '<div class="cards">' + winG.map(x => '<div class="combo-sug">' + row(x.m, { why: x.combos.length + ' combo' + (x.combos.length > 1 ? 's' : '') + ': ' + x.best.feats.slice(0, 2).join(' · ') + ' (con ' + x.best.cards.filter(i => i !== x.m).map(i => E.cards[i][C.N]).join(' + ') + ')', tag: '<span class="pill ' + x.st + '">' + ST_ES[x.st] + '</span>' }) + howHtml(x, r, E) + '</div>').join('') + '</div>' : '<div class="empty">No hay combos infinitos a una carta que respeten el bracket.</div>');
  html += themeHtml(state, E, row);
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
    sec('Candidatas a salir', 'Cartas que aportan menos según rol, coste, uso en EDHREC y combos.', '<div class="cards one">' + E.cutCandidates(r, 8).map(x => row(x.i, { pin: !!state.gameplanSlug, why: x.why.join(', ') })).join('') + '</div>') +
  '</div>';
  return '<div class="mejoras">' + html + '</div>';
}

// Tras un cambio de plan o la llegada de datos: reanaliza con el plan (run repinta la vista)
const refresh = () => { if (currentView() === 'mejoras') run({ quiet: true }); };

function bind(root, state, E, { signal }) {
  if (planStale(state)) { queueMicrotask(refresh); return; }
  prefetchImgs([...root.querySelectorAll('[data-card]')].map(b => +b.dataset.card), 'small');
  const slug = state.rep.cmds.length ? E.edhrecSlug(state.rep.cmds) : '';
  if (slug && (!state.themes || state.themes.slug !== slug)) loadThemes(state, E, { onChange: refresh });
  // "Cómo funciona": los pasos se bajan al abrirlo (toggle no burbujea: captura)
  root.addEventListener('toggle', e => {
    const d = e.target;
    if (!d.matches || !d.matches('details.howto') || !d.open || d.dataset.loaded) return;
    d.dataset.loaded = '1';
    const box = d.querySelector('[data-steps]');
    loadComboSteps(d.dataset.combo).then(st => { if (box.isConnected) box.innerHTML = stepsHtml(st); });
  }, { capture: true, signal });
  root.addEventListener('click', e => {
    const b = e.target.closest('[data-gnone],[data-ggoal],[data-gtheme]');
    if (!b) return;
    const sel = b.dataset.gnone ? null : b.dataset.ggoal ? { kind: 'goal', id: b.dataset.ggoal } : { kind: 'theme', id: b.dataset.gtheme, name: b.dataset.gname };
    const p = setPlan(state, E, sel, { onChange: refresh });
    refresh();
    p.catch(() => {});
  }, { signal });
  root.addEventListener('click', e => {
    const g = e.target.closest('[data-pinname]');
    if (g && state.gameplanSlug) { togglePin(state.gameplanSlug, g.dataset.pinname); toast('Ya no está protegida'); refresh(); return; }
    const b = e.target.closest('[data-pin]');
    if (!b || !state.gameplanSlug) return;
    const i = +b.dataset.pin, on = togglePin(state.gameplanSlug, E.cards[i][E.col.N]);
    if (on) state.cuts.delete(i);
    toast(on ? 'Protegida: no se propondrá cortarla' : 'Ya no está protegida');
    refresh();
  }, { signal });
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
