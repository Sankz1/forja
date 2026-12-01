// Vista "Manos" (#manos): mano inicial de 7 en imágenes reales (nueva mano / robar una) y
// probabilidades de 20 000 simulaciones. Portada de viewHands/newHand/handHtml en ART/app.js.
// La simulación corre en un worker (simulateAsync) con "Calculando…" y se guarda por mazo:
// volver a la pestaña con la misma lista no recalcula.
import { registerView } from '../ui/shell.js';
import { esc, pct, cardImg, prefetchImgs, deckCards } from '../ui/common.js';
import { simulateAsync } from '../data.js';

const N = 20000;
const cache = new Map();     // clave del mazo -> resultado
const running = new Map();   // clave del mazo -> promesa en curso
const deckKey = r => r.main.map(i => i + 'x' + r.qty.get(i)).join(',');

const PROBS = [
  ['keep', 'Mano de 7 con 2–4 tierras', .75],
  ['ramp2', 'Rampa de VM ≤2 en el turno 2 (en el play)', .5],
  ['land4', '4 tierras en mesa al turno 4'],
  ['draw4', 'Fuente de robo vista al turno 4'],
  ['screw', 'Mano con 0–1 tierras'],
  ['flood', 'Mano con 6–7 tierras'],
];

function deal(state, E) {
  state.lib = E.shuffle(E.deckArray(state.rep), Math.random);
  state.hand = state.lib.splice(0, 7);
}

function handHtml(state, E) {
  const C = E.col;
  const lands = state.hand.filter(E.isLand).length;
  const verdict = lands >= 2 && lands <= 4 && state.hand.length >= 7 ? ['ok', 'mano jugable'] : lands < 2 ? ['bad', 'pocas tierras: mulligan probable'] : lands > 4 ? ['warn', 'inundada'] : ['s', ''];
  return '<div class="hand">' + state.hand.map((i, k) => '<button type="button" class="hcard" style="--k:' + k + '" data-card="' + i + '" data-preview="' + i + '" aria-label="' + esc(E.cards[i][C.N]) + '">' + cardImg(i, 'normal') + '</button>').join('') + '</div>' +
    '<p class="handsum"><span>' + state.hand.length + ' cartas · ' + lands + ' tierra' + (lands !== 1 ? 's' : '') + '</span>' + (verdict[1] ? '<span class="pill ' + verdict[0] + '">' + verdict[1] + '</span>' : '') + '</p>';
}

function probHtml(s) {
  if (!s) return '<div class="calc" role="status"><span class="spinner sm" aria-hidden="true"></span>Calculando…</div>';
  return '<div class="prob">' + PROBS.map(([k, l, goal]) => {
    const v = s[k], st = goal ? (v >= goal ? 'ok' : 'warn') : '';
    return '<div class="prow"><span class="pl">' + l + '</span><b class="' + st + '">' + pct(v) + '</b>' +
      '<span class="pbar" aria-hidden="true"><span class="' + st + '" style="width:' + (v * 100).toFixed(1) + '%"></span>' + (goal ? '<i style="left:' + goal * 100 + '%"></i>' : '') + '</span></div>';
  }).join('') + '</div>';
}

function render(state, E) {
  if (!state.hand.length) deal(state, E);
  const s = cache.get(deckKey(state.rep));
  if (s) state.sim = s;
  return '<div class="grid2 manos">' +
    '<section class="panel"><div class="ph"><h2>Mano inicial</h2><div class="actions"><button class="btn small" type="button" id="h7">Nueva mano</button><button class="btn small ghost" type="button" id="hdraw">Robar una</button></div></div>' +
      '<div class="pb" id="hand">' + handHtml(state, E) + '</div></section>' +
    '<section class="panel"><div class="ph"><h2>Probabilidades</h2><span class="meta">' + N.toLocaleString('es') + ' simulaciones</span></div><div class="pb">' +
      '<div id="prob" aria-live="polite">' + probHtml(s) + '</div>' +
      '<p class="note">Sin mulligans. Una mesa de B3 suele querer ≥75 % de manos jugables y ≥50 % de rampa temprana.</p></div></section>' +
  '</div>';
}

function bind(root, state, E, { signal }) {
  prefetchImgs(deckCards(state), 'normal');   // manos nuevas: imágenes ya en caché
  const paintHand = () => { root.querySelector('#hand').innerHTML = handHtml(state, E); };
  root.addEventListener('click', e => {
    const t = e.target.closest('button'); if (!t) return;
    if (t.id === 'h7') { deal(state, E); paintHand(); }
    else if (t.id === 'hdraw' && state.lib.length) { state.hand.push(state.lib.shift()); paintHand(); }
  }, { signal });

  const key = deckKey(state.rep);
  if (cache.has(key)) return;
  let p = running.get(key);
  if (!p) {
    p = simulateAsync(state.rep, N).then(res => { cache.set(key, res); return res; }).finally(() => running.delete(key));
    running.set(key, p);
  }
  p.then(res => {
    if (signal.aborted) return;
    if (deckKey(state.rep) === key) state.sim = res;
    root.querySelector('#prob').innerHTML = probHtml(res);
  }, err => {
    if (signal.aborted) return;
    console.warn('simulación', err);
    root.querySelector('#prob').innerHTML = '<div class="empty slim">No se pudo calcular la simulación.</div>';
  });
}

registerView('manos', { render, bind });
