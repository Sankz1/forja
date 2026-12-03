// Detalle de carta (portado de openCard/closeCard en ART/app.js): imagen grande a la izquierda,
// datos a la derecha (tipo, texto Oracle, funciones, precios, EDHREC, Game Changer, combos en los
// que participa y a una carta de completar), cortar/añadir y enlace a Scryfall.
// Se abre con clic en cualquier [data-card]. Esc o el fondo lo cierran; el foco queda atrapado
// dentro y vuelve al elemento que lo abrió.
import E from '../engine.js';
import { state } from '../state.js';
import { esc, money, price, rolesOf, sfLink, cardImg, oracleHtml, comboCard, ensureTexts, addsCost, toast } from './common.js';
import { toggleCard, renderView, currentView } from './shell.js';
import { bindSheetDrag } from './sheet-drag.js';

const C = E.col;
const RARITY = { c: 'común', u: 'infrecuente', r: 'rara', m: 'mítica', s: 'especial', b: 'bonus' };
let box = null, current = -1, opener = null, textsFailed = false;

function body(i) {
  const c = E.cards[i], tx = state.texts && state.texts[i], r = state.rep;
  const inDeck = r.inDeck.has(i), isCmd = r.cmds.includes(i);
  const combos = r.included.filter(co => co.cards.includes(i));
  const almost = r.almost.filter(co => co.cards.includes(i)).slice(0, 4);
  const tcg = c[C.PRICE], ck = c[C.CK];
  const q = r.qty.get(i) || 0;
  const status = isCmd ? '<span class="pill ok">Comandante</span>'
    : state.cuts.has(i) ? '<span class="pill bad">Marcada para cortar</span>'
    : state.adds.has(i) ? '<span class="pill ok">Pendiente de añadir</span>'
    : inDeck ? '<span class="pill s">En tu mazo' + (q > 1 ? ' ×' + q : '') + '</span>' : '<span class="pill s">Fuera del mazo</span>';
  const typeLine = tx ? esc(tx[0]) + (tx[3] && RARITY[tx[3]] ? ' · ' + RARITY[tx[3]] : '') : '';
  return '<div class="mart"><span class="mimg">' + cardImg(i, 'normal', c[C.N], true) + '</span>' +
      '<div class="mprice"><span>' + esc(price(i)) + '</span>' + (E.isGC(i) ? '<span class="pill gc">Game Changer</span>' : '') + '</div></div>' +
    '<div class="minfo">' +
      '<div class="mstat">' + status + '</div>' +
      '<h2 id="mTitle">' + esc(c[C.N]) + '</h2>' +
      '<p class="mtype">' + typeLine + '</p>' +
      '<div class="oracle">' + (tx ? oracleHtml(tx[1]) + (tx[2] ? '<b class="mpt">' + esc(tx[2].replace(/^L/, 'Lealtad ').replace(/^D/, 'Defensa ')) + '</b>' : '') : '<span class="loadtxt">' + (state.textsStale ? 'Los datos se han actualizado: recarga la página para ver el texto.' : textsFailed ? 'No se pudo cargar el texto.' : 'Cargando texto…') + '</span>') + '</div>' +
      '<dl class="facts">' +
        '<dt>Funciones</dt><dd>' + esc(rolesOf(i).join(', ') || '—') + '</dd>' +
        '<dt>Precio</dt><dd>TCGplayer ' + (tcg >= 0 ? money(tcg) : '—') + ' · Card Kingdom ' + (ck >= 0 ? money(ck) : '—') + '</dd>' +
        '<dt>EDHREC</dt><dd>' + (c[C.RANK] < 999999 ? 'puesto #' + c[C.RANK].toLocaleString('es') + ' en Commander' : 'sin datos') + '</dd>' +
        '<dt>Bracket</dt><dd>' + (E.isGC(i) ? 'Game Changer (cuenta para el límite de 3)' : 'no es Game Changer') + '</dd>' +
      '</dl>' +
      (combos.length ? '<h3>Combos en tu mazo <span>' + combos.length + '</span></h3><div class="mcombos">' + combos.slice(0, 4).map(co => comboCard(co)).join('') + '</div>' : '') +
      (almost.length ? '<h3>A una carta de un combo</h3><div class="mcombos">' + almost.map(co => comboCard(co, co.missing)).join('') + '</div>' : '') +
      '<div class="actions mact">' +
        (inDeck && !isCmd ? '<button class="btn' + (state.cuts.has(i) ? ' ghost' : ' danger') + '" type="button" data-mcut="' + i + '">' + (state.cuts.has(i) ? 'Quitar de cortes' : 'Marcar para cortar') + '</button>' : '') +
        (!inDeck ? '<button class="btn' + (state.adds.has(i) ? ' ghost' : '') + '" type="button" data-madd="' + i + '">' + (state.adds.has(i) ? 'Quitar de añadidas' : 'Añadir al mazo') + '</button>' : '') +
        '<a class="btn ghost" href="' + sfLink(c[C.N]) + '" target="_blank" rel="noopener">Ver en Scryfall ↗</a>' +
      '</div>' +
    '</div>';
}

const focusables = () => [...box.querySelectorAll('button, a[href], [tabindex]:not([tabindex="-1"])')].filter(el => !el.disabled && el.offsetParent !== null);

function paint(i) {
  const scroll = box.querySelector('.mpanel').scrollTop;
  box.querySelector('.mbody').innerHTML = body(i);
  box.querySelector('.mpanel').scrollTop = scroll;
  // el repintado destruye el botón enfocado: el foco vuelve al diálogo (si no, Esc y Tab dejan de funcionar)
  if (current >= 0 && !box.hidden && !box.contains(document.activeElement)) box.querySelector('.mclose').focus({ preventScroll: true });
}

export function openCard(i, from) {
  install();
  const wasOpen = current >= 0, other = wasOpen && i !== current;
  current = i;
  if (!wasOpen) opener = from || document.activeElement;
  paint(i);
  box.hidden = false;
  document.body.classList.add('modal-open');
  if (!wasOpen || other) { box.querySelector('.mpanel').scrollTop = 0; box.querySelector('.mclose').focus(); }
  if (!state.texts) {
    textsFailed = false;
    ensureTexts().then(t => { textsFailed = !t; if (current === i) paint(i); });
  }
}

export function closeCard() {
  if (!box || current < 0) return;
  box.hidden = true;
  current = -1;
  document.body.classList.remove('modal-open');
  // si la vista se repintó (cortar desde el detalle), vuelve a la misma carta en la vista nueva
  const back = opener && opener.isConnected ? opener : opener && opener.dataset && opener.dataset.card ? document.querySelector('#view [data-card="' + opener.dataset.card + '"]') : null;
  if (back) back.focus({ preventScroll: true });
  opener = null;
}

function install() {
  if (box) return;
  box = document.createElement('div');
  box.className = 'mbackdrop';
  box.hidden = true;
  box.innerHTML = '<div class="mpanel" role="dialog" aria-modal="true" aria-labelledby="mTitle">' +
    '<div class="mgrab" aria-hidden="true"></div><button class="mclose" type="button" aria-label="Cerrar">×</button><div class="mbody"></div></div>';
  document.body.appendChild(box);
  bindSheetDrag(box.querySelector('.mpanel'), box, closeCard);   // móvil: deslizar el asa hacia abajo cierra
  box.addEventListener('click', e => {
    if (!e.target.closest('.mpanel')) { closeCard(); return; }
    const t = e.target.closest('button'); if (!t) return;
    if (t.classList.contains('mclose')) { closeCard(); return; }
    if (t.dataset.mcut || t.dataset.madd) {
      const i = +(t.dataset.mcut || t.dataset.madd);
      if (t.dataset.madd && !state.adds.has(i) && state.total && addsCost() + Math.max(0, E.priceOf(i)) > state.total * 100) toast('Ojo: superas el presupuesto total');
      toggleCard(t.dataset.mcut ? state.cuts : state.adds, t.dataset.mcut ? 'cut' : 'add', i);
      if (currentView() !== 'mazo') renderView();   // toggleCard ya repinta Mazo; el resto, aquí (como el original)
      paint(current);
      const again = box.querySelector(t.dataset.mcut ? '[data-mcut]' : '[data-madd]');
      if (again) again.focus();
      return;
    }
    if (t.dataset.card && +t.dataset.card !== current) openCard(+t.dataset.card);   // pieza de un combo
  });
  // En document y no en el diálogo: funciona aunque el foco se haya perdido
  document.addEventListener('keydown', e => {
    if (current < 0) return;
    if (e.key === 'Escape') { e.preventDefault(); closeCard(); return; }
    if (e.key !== 'Tab') return;
    const f = focusables(); if (!f.length) return;
    const first = f[0], last = f[f.length - 1];
    if (!box.contains(document.activeElement)) { e.preventDefault(); first.focus(); }
    else if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  });
  // Si el foco se escapa (clic fuera con teclado, etc.), vuelve al diálogo
  document.addEventListener('focusin', e => { if (current >= 0 && !box.contains(e.target)) box.querySelector('.mclose').focus(); });
}

// Clic en cualquier carta con data-card (rejilla del mazo, miniaturas de filas y combos, mano)
export function installCardModal() {
  document.addEventListener('click', e => {
    const t = e.target.closest('[data-card]');
    if (!t || (box && box.contains(t))) return;
    e.preventDefault();
    openCard(+t.dataset.card, t);
  });
}
