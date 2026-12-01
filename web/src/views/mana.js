// Vista "Maná" (#mana): símbolos de cada color frente a fuentes, número de tierras recomendado y
// tierras que entran giradas. Portada de viewMana en ART/app.js.
import { registerView } from '../ui/shell.js';
import { esc, pct, manaCost, cardImg } from '../ui/common.js';

const COLOR_ES = { W: 'Blanco', U: 'Azul', B: 'Negro', R: 'Rojo', G: 'Verde' };
const TAPPED = /Temple|Guildgate|Gain|Hollow|Backwater|Falls|Aqueduct|Chamber|Rot Farm|Karoo|Evolving|Terramorphic|Myriad|Bojuka/i;

function render(state, E) {
  const r = state.rep, C = E.col;
  const rows = r.mana.map(m => {
    const ok = m.st === 'ok';
    const w = Math.min(100, m.want ? m.sources / m.want * 100 : 100);
    return '<tr><th scope="row"><span class="cname">' + manaCost('{' + m.c + '}') + ' ' + COLOR_ES[m.c] + '</span></th>' +
      '<td class="n">' + m.pips + '</td><td class="n">' + pct(m.share) + '</td>' +
      '<td><span class="srcs"><span class="n">' + m.sources + '</span><span class="sbar" aria-hidden="true"><span class="' + (ok ? 'ok' : 'bad') + '" style="width:' + w + '%"></span></span></span></td>' +
      '<td class="n">' + m.want + '</td><td><span class="pill ' + (ok ? 'ok' : 'bad') + '">' + (ok ? 'suficiente' : 'corto') + '</span></td></tr>';
  }).join('');
  const ln = r.roles.land.n;
  const tappedList = r.main.filter(E.isLand).filter(i => TAPPED.test(E.cards[i][C.N]));
  const tapped = tappedList.length;
  const diff = ln - r.landRec;
  return '<div class="grid2 mana">' +
    '<section class="panel"><div class="ph"><h2>Símbolos de maná vs fuentes</h2></div><div class="pb">' +
      '<p class="sub">Fuentes = tierras que producen el color + medio punto por rocas o rampa que lo dan.</p>' +
      '<div class="scroll"><table class="tbl"><thead><tr><th>Color</th><th class="n">Símbolos</th><th class="n">%</th><th>Fuentes</th><th class="n">Meta</th><th></th></tr></thead><tbody>' + rows + '</tbody></table></div>' +
    '</div></section>' +
    '<section class="panel"><div class="ph"><h2>Número de tierras</h2></div><div class="pb">' +
      '<div class="bignum"><b>' + ln + '</b><span>→ ~' + r.landRec + ' sugeridas</span>' +
        (Math.abs(diff) >= 2 ? '<span class="pill ' + (diff < 0 ? 'bad' : 'warn') + '">' + (diff < 0 ? 'faltan ' + -diff : 'sobran ' + diff) + '</span>' : '<span class="pill ok">en rango</span>') + '</div>' +
      '<p class="note">Heurística: 31 + 2,2 × VM medio, menos medio punto por cada pieza de rampa por encima de 10 (tienes ' + r.roles.ramp.n + ').</p>' +
      '<p class="note">Tierras que suelen entrar giradas o tardan (estimado por nombre): <b class="' + (tapped > 8 ? 'tbad' : 'tok') + '">' + tapped + '</b>. En B3 conviene no pasar de 6–8.</p>' +
      (tapped ? '<div class="landrow" aria-label="Tierras que entran giradas">' + tappedList.map(i => '<button type="button" class="lthumb" data-card="' + i + '" data-preview="' + i + '" aria-label="Ver ' + esc(E.cards[i][C.N]) + '">' + cardImg(i, 'small') + '</button>').join('') + '</div>' : '') +
    '</div></section>' +
  '</div>';
}

registerView('mana', { render });
