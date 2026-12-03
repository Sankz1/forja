// Vista "Lista" (#lista): la lista pegada, comandante/partner, presupuesto y fuente de precio,
// Analizar/Vaciar, avisos de nombres no reconocidos y, debajo, las reglas del bracket (r.checks).
import { setOriginal } from '../original.js';
import { registerView, run, renderVerdict, renderDock, loadSample } from './shell.js';
import { store } from '../state.js';
import { quickCount } from '../first-run.js';
import { esc, cardRow } from './common.js';

const DOT_ES = { ok: 'cumple', warn: 'aviso', bad: 'infracción' };

function checksHtml(r) {
  // sin lista no hay reglas que comprobar: nada en rojo antes de pegar
  if (!r.total) return '<div class="ph"><h2 id="h-rules">Reglas de Bracket ' + r.bracket + '</h2></div><div class="pb"><p class="empty">Pega una lista para comprobar las reglas.</p></div>';
  const nb = r.checks.filter(c => c.st === 'bad').length, nw = r.checks.filter(c => c.st === 'warn').length;
  const sum = nb || nw ? [nb ? nb + ' rota' + (nb > 1 ? 's' : '') : '', nw ? nw + ' aviso' + (nw > 1 ? 's' : '') : ''].filter(Boolean).join(' · ') : 'todo en regla';
  return '<div class="ph"><h2 id="h-rules">Reglas de Bracket ' + r.bracket + '</h2><span class="meta">' + sum + '</span></div>' +
    '<ul class="checks">' + r.checks.map(ch => '<li><details' + (ch.st !== 'ok' && ch.cards.length ? ' open' : '') + '><summary><span class="dot ' + ch.st + '" role="img" aria-label="' + DOT_ES[ch.st] + '"></span><span>' + esc(ch.label) + '</span><span class="val ' + ch.st + '">' + esc(ch.val) + '</span>' + (ch.cards.length ? '<span class="chev" aria-hidden="true"></span>' : '') + '</summary>' +
      (ch.cards.length ? '<div class="cl"><div class="cards">' + ch.cards.map(i => cardRow(i)).join('') + '</div></div>' : '') + '</details></li>').join('') + '</ul>';
}

const notesHtml = notes => notes.map(n => '<div class="warnbox">' + n + '</div>').join('');

function render(state) {
  const r = state.rep;
  const cmdInput = (k, id, label, ph) => '<div><label for="' + id + '">' + label + '</label><input id="' + id + '" list="cmdlist" autocomplete="off" placeholder="' + ph + '" value="' + esc(state.cmdVals[k]) + '"' + (state.cmdInvalid[k] ? ' aria-invalid="true"' : '') + '></div>';
  return '<div class="listview">' +
    '<section class="panel" aria-labelledby="h-list">' +
      '<div class="ph"><h2 id="h-list">Tu lista</h2><span class="meta" id="count">' + r.total + ' cartas</span></div>' +
      '<div class="pb listgrid">' +
        '<div class="deckcol">' +
          (!r.total && !state.deckText.trim() ? '<div class="welcome"><h3>Empieza pegando tu lista</h3><p>Cópiala desde Moxfield, Archidekt, MTGO o Arena (nombres en inglés, una carta por línea) y pulsa <b>Analizar</b>. Después verás el mazo, las mejoras y los combos.</p><button class="btn ghost small" id="sample" type="button">Usar una lista de ejemplo</button></div>' : '') +
          '<textarea id="deck" spellcheck="false" aria-label="Lista del mazo" placeholder="Commander&#10;1 Miirym, Sentinel Wyrm&#10;&#10;Deck&#10;1 Sol Ring&#10;…">' + esc(state.deckText) + '</textarea>' +
          (state.sample ? '<p class="note" id="samplenote">Lista de ejemplo (Muldrotha, con fallos a propósito). Pega la tuya desde Moxfield, Archidekt, MTGO o Arena: nombres en inglés, una carta por línea.</p>' : '') +
        '</div>' +
        '<div class="formcol">' +
          '<div class="row2">' + cmdInput(0, 'cmd', 'Comandante', 'Se detecta de la lista') + cmdInput(1, 'cmd2', 'Partner / Background', 'Opcional') + '</div>' +
          '<div class="row2">' +
            '<div><label for="total">Presupuesto total (USD)</label><input id="total" type="number" min="0" step="5" value="' + state.total + '" inputmode="numeric"></div>' +
            '<div><label for="budget">Máximo por carta (USD)</label><input id="budget" type="number" min="0" step="1" value="' + state.budget + '" inputmode="numeric"></div>' +
          '</div>' +
          '<label for="src">Precio de referencia</label>' +
          '<select id="src">' + [['min', 'El más barato (TCGplayer o Card Kingdom)'], ['tcg', 'TCGplayer'], ['ck', 'Card Kingdom']].map(([v, l]) => '<option value="' + v + '"' + (state.src === v ? ' selected' : '') + '>' + l + '</option>').join('') + '</select>' +
          '<p class="note">0 = sin límite. El presupuesto total limita el plan automático y lo que vayas añadiendo.</p>' +
          '<div class="actions"><button class="btn" id="go" type="button">Analizar</button><button class="btn ghost" id="clear" type="button">Vaciar</button><span class="kbd">Ctrl + Enter</span></div>' +
          '<div id="unknown">' + notesHtml(state.notes) + '</div>' +
        '</div>' +
      '</div>' +
    '</section>' +
    '<section class="panel" aria-labelledby="h-rules" id="rules">' + checksHtml(r) + '</section>' +
  '</div>';
}

function update(root, state) {
  const ta = root.querySelector('#deck');
  if (ta.value !== state.deckText) ta.value = state.deckText;
  [['#cmd', 0], ['#cmd2', 1]].forEach(([id, k]) => {
    const el = root.querySelector(id);
    if (state.cmdInvalid[k]) el.setAttribute('aria-invalid', 'true'); else { el.removeAttribute('aria-invalid'); el.value = state.cmdVals[k]; }
  });
  root.querySelector('#count').textContent = state.rep.total + ' cartas';
  root.querySelector('#unknown').innerHTML = notesHtml(state.notes);
  root.querySelector('#rules').innerHTML = checksHtml(state.rep);
}

function bind(root, state, E, { signal }) {
  const on = { signal };
  const $ = s => root.querySelector(s);
  const ta = $('#deck');
  let saveT;
  ta.addEventListener('input', () => {
    state.deckText = ta.value;
    const cnt = $('#count'); if (cnt) cnt.textContent = quickCount(ta.value) + ' cartas';   // en vivo, antes de Analizar
    if (state.sample) { state.sample = false; const n = $('#samplenote'); if (n) n.remove(); }
    clearTimeout(saveT); saveT = setTimeout(() => { saveT = null; store.set('deck', state.deckText); setOriginal(state.deckText); }, 400);
  }, on);

  // Comandante escrito a mano (portado de cmdChanged/readCmdInputs del original)
  let lastCmdVals = state.cmdVals.join('|');
  const cmdChanged = () => {
    if (!state.parsed) return;
    const els = [$('#cmd'), $('#cmd2')];
    const vals = els.map(el => el.value.trim()).join('|');
    if (vals === lastCmdVals) return;      // el blur repite el evento: no re-renderizar (se perdería el clic)
    lastCmdVals = vals;
    const out = [], bad = [];
    els.forEach((el, k) => {
      const v = el.value.trim();
      state.cmdInvalid[k] = false; state.cmdVals[k] = v;
      if (!v) return;
      const i = E.find(v);
      if (i < 0) { bad.push(v); state.cmdInvalid[k] = true; return; }
      if (!out.includes(i)) out.push(i);
    });
    state.cmdBad = bad[0] || '';
    state.cmdOverride = out;      // vacío = volver a lo detectado en la lista
    state.cmdTyped = out.length > 0;
    run();
    lastCmdVals = state.cmdVals.join('|');
  };
  $('#cmd').addEventListener('change', cmdChanged, on);
  $('#cmd2').addEventListener('change', cmdChanged, on);

  const budgetChanged = () => {
    const nb = Math.max(0, +$('#budget').value || 0), nt = Math.max(0, +$('#total').value || 0), ns = $('#src').value;
    if (nb === state.budget && nt === state.total && ns === state.src) return;
    const srcChanged = ns !== state.src;
    state.budget = nb; state.total = nt; state.src = ns;
    E.setPriceSource(state.src); store.set('budget', state.budget); store.set('total', state.total); store.set('src', state.src);
    state.plan = null; renderVerdict(false); renderDock();
    if (srcChanged) $('#rules').innerHTML = checksHtml(state.rep);   // precios de las filas
  };
  let budgetT;
  ['#budget', '#total', '#src'].forEach(id => { $(id).addEventListener('change', budgetChanged, on); $(id).addEventListener('input', () => { clearTimeout(budgetT); budgetT = setTimeout(() => { budgetT = null; budgetChanged(); }, 450); }, on); });

  // Al desmontar la vista (el router aborta signal antes de sustituir el DOM): aplica lo que
  // esperaba su temporizador y lo cancela, para no perder ediciones ni disparar sobre otra vista.
  signal.addEventListener('abort', () => {
    if (saveT) { clearTimeout(saveT); saveT = null; store.set('deck', state.deckText); setOriginal(state.deckText); }
    if (budgetT) { clearTimeout(budgetT); budgetT = null; budgetChanged(); }
  }, { once: true });

  root.addEventListener('click', e => {
    const t = e.target.closest('button'); if (!t) return;
    // primera lista: tras analizarla se pasa al mazo
    const toDeck = () => { if (state.rep.total && (!location.hash || location.hash === '#lista')) location.hash = 'mazo'; };
    if (t.id === 'go') { const first = !state.rep.total; state.deckText = ta.value; setOriginal(ta.value); run({ anim: true }); if (first) toDeck(); }
    else if (t.id === 'sample') { loadSample(); toDeck(); }
    else if (t.id === 'clear') { state.undo.push(ta.value); ta.value = ''; state.deckText = ''; ta.focus(); }
    else if (t.dataset.cmdfix) {
      const k = state.cmdInvalid[0] ? 0 : 1, el = $(k ? '#cmd2' : '#cmd');
      state.cmdInvalid[k] = false; el.removeAttribute('aria-invalid');
      el.value = E.cards[+t.dataset.cmdfix][E.col.N];
      cmdChanged();
    }
  }, on);
}

registerView('lista', { render, update, bind });
