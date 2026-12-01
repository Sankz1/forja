// Vista "Resumen" (#resumen): funciones del mazo frente al rango orientativo, curva de maná y
// pros/contras. Portada de viewSummary en ART/app.js.
import { registerView } from '../ui/shell.js';
import { esc } from '../ui/common.js';

function render(state, E) {
  const r = state.rep, C = E.col, pc = E.prosCons(r);
  const maxScale = 45;
  const meters = Object.values(r.roles).map(x => {
    const scale = x.k === 'land' ? maxScale : 18;
    const w = v => Math.min(100, v / scale * 100);
    const st = x.st === 'low' ? 'bajo' : x.st === 'high' ? 'alto' : 'en rango';
    return '<div class="meter ' + x.st + '"><span class="ml">' + esc(x.label) + '</span>' +
      '<div class="bar" title="objetivo ' + x.min + '–' + x.max + '" role="img" aria-label="' + esc(x.label) + ': ' + x.n + ', objetivo ' + x.min + '–' + x.max + ' (' + st + ')">' +
        '<span class="band" style="left:' + w(x.min) + '%;width:' + (w(x.max) - w(x.min)) + '%"></span>' +
        '<span class="fill ' + x.st + '" style="width:' + w(x.n) + '%"></span></div>' +
      '<span class="val">' + x.n + '<small>/' + x.min + '–' + x.max + '</small></span></div>';
  }).join('');
  const mx = Math.max(1, ...r.curve);
  const curve = '<div class="curve" role="img" aria-label="Curva de maná: ' + r.curve.map((n, k) => (k === 7 ? '7+' : k) + ': ' + n).join(', ') + '">' +
    r.curve.map(n => '<div class="ccol"><div class="cbar" style="height:' + (n / mx * 100) + '%"><i>' + n + '</i></div></div>').join('') + '</div>' +
    '<div class="curvel">' + r.curve.map((n, k) => '<span>' + (k === 7 ? '7+' : k) + '</span>').join('') + '</div>';
  const tutors = r.main.filter(i => E.cards[i][C.ROLES] & E.R.tutor).length;
  return '<div class="grid2">' +
    '<section class="panel"><div class="ph"><h2>Funciones del mazo</h2><span class="legend"><i></i>rango B3</span></div><div class="pb">' +
      '<p class="sub">Barra = cuántas tienes; franja = rango orientativo para B3.</p>' + meters +
      '<p class="note">Tutores: ' + tutors + ' (sin límite en brackets desde octubre de 2025; los más eficientes son Game Changers).</p></div></section>' +
    '<section class="panel"><div class="ph"><h2>Curva de maná</h2><span class="meta">VM medio <b class="num">' + r.avgMV.toFixed(2) + '</b></span></div><div class="pb">' +
      '<p class="sub">Hechizos por valor de maná; VM medio ' + r.avgMV.toFixed(2) + '.</p>' + curve + '</div></section>' +
    '<section class="panel"><div class="ph"><h2>Pros</h2><span class="meta">' + pc.pros.length + '</span></div><ul class="pc pros">' + pc.pros.map(t => '<li>' + esc(t) + '</li>').join('') + '</ul></section>' +
    '<section class="panel"><div class="ph"><h2>Contras</h2><span class="meta">' + pc.cons.length + '</span></div><ul class="pc cons">' + (pc.cons.length ? pc.cons.map(t => '<li>' + esc(t) + '</li>').join('') : '<li class="none">Nada grave detectado.</li>') + '</ul></section>' +
  '</div>';
}

registerView('resumen', { render });
