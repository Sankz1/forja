// Piezas de Mejoras sin DOM: qué sinergia usa el motor y el panel de cartas protegidas.
import { esc } from '../ui/common.js';

// Línea "Sinergia detectada": tribu, reductores, mecánicas y EDHREC del comandante
export function synLineHtml(r, E) {
  const C = E.col, bits = [];
  const nRed = r.main.filter(i => E.cards[i][C.ROLES] & E.R.reducer).length;
  if (r.tribe && r.tribe.types.length) bits.push('tribu ' + r.tribe.types.map(esc).join(' y ') + ' (' + r.tribe.n + ' cartas)');
  if (nRed) bits.push(nRed + ' reductor' + (nRed > 1 ? 'es' : '') + ' de coste');
  const names = m => Object.keys(E.M).filter(k => m & E.M[k]).map(k => E.MECH_ES[k]);
  if (r.mech && r.mech.cmd) bits.push(names(r.mech.cmd).join(', ') + ' (como ' + esc(r.synCtx.cmdName) + ')');
  if (r.mech && r.mech.deck) bits.push(names(r.mech.deck).join(', ') + ' (plan del mazo)');
  if (r.synergy) bits.push('cartas más jugadas con ' + esc(r.synCtx.cmdName) + ' en EDHREC');
  return bits.length ? '<p class="note synline"><b>Sinergia detectada:</b> ' + bits.join(' · ') + '. Estas cartas no se proponen como corte y pesan más al sugerir.</p>' : '';
}

// Panel "Protegidas": las que el usuario marcó con el candado; vacío si no hay
export function pinsPanelHtml(r, E, row, outside = []) {
  const list = r.pins ? [...r.pins] : [];
  if (!list.length && !outside.length) return '';
  const gone = outside.map(n => '<div class="card gone"><div></div><div><div class="nm">' + esc(n) + '</div><div class="meta">ya no está en el mazo</div></div><button class="tg pin" type="button" data-pinname="' + esc(n) + '" aria-pressed="true" aria-label="Desproteger ' + esc(n) + '">×</button></div>').join('');
  return '<section class="panel pins"><div class="ph"><h2>Protegidas <span class="num">' + (list.length + outside.length) + '</span></h2></div><div class="pb">' +
    '<p class="sub">No se proponen para cortar, salvo que incumplan el Bracket. Toca el candado para quitarlas.</p>' +
    '<div class="cards one">' + list.map(i => row(i, { pin: true, toggle: false })).join('') + gone + '</div></div></section>';
}

// Candado en un paso del plan: hace falta comandante, y los cortes forzados (reglas, tierras) no se protegen
export const planPin = (st, slug) => !!slug && st.cut >= 0 && st.kind !== 'rule' && st.kind !== 'land';
