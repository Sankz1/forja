// Deslizar hacia abajo para cerrar la ficha de carta en móvil (hoja inferior).
// Mientras el dedo está apoyado la hoja sigue al dedo 1:1 (transform directo, sin transición);
// Se arrastra desde el asa (.mgrab, touch-action: none) para que el scroll del panel no cancele el gesto.
// al soltar, se cierra si pasó el 30 % de su altura o con un gesto rápido, y si no vuelve rápido.
const EASE = 'cubic-bezier(.32, .72, 0, 1)';   // curva de hoja de iOS

export const shouldDismiss = (dy, vy, h) => dy > 0 && (dy > h * 0.3 || (vy > 0.5 && dy > 24));
export const rubber = dy => (dy >= 0 ? dy : -Math.sqrt(-dy) * 2.5);   // hacia arriba: resistencia

export function bindSheetDrag(panel, backdrop, onClose) {
  const mobile = () => matchMedia('(max-width: 860px)').matches;
  let start = null, last = null, dy = 0, dragging = false;
  const set = (y, anim) => {
    panel.style.transition = anim ? 'transform .3s ' + EASE : 'none';
    backdrop.style.transition = anim ? 'background-color .3s ' + EASE : 'none';
    panel.style.transform = y ? 'translateY(' + y + 'px)' : '';
    backdrop.style.backgroundColor = y > 0 ? 'rgba(6, 7, 10, ' + (0.7 * Math.max(0, 1 - y / panel.offsetHeight)).toFixed(3) + ')' : '';
  };
  panel.addEventListener('pointerdown', e => {
    if (!mobile() || e.pointerType === 'mouse' || !e.target.closest('.mgrab')) return;
    start = { y: e.clientY, x: e.clientX, id: e.pointerId }; last = { y: e.clientY, t: e.timeStamp, v: 0 }; dy = 0; dragging = false;
  });
  panel.addEventListener('pointermove', e => {
    if (!start || e.pointerId !== start.id) return;
    const d = e.clientY - start.y;
    if (!dragging) {
      // solo un arrastre vertical hacia abajo desde arriba del todo; el resto es scroll normal
      if (Math.abs(d) < 4) return;
      dragging = true;
      try { panel.setPointerCapture(e.pointerId); } catch { /* puntero sintético */ }
    }
    const dt = Math.max(1, e.timeStamp - last.t);
    last = { y: e.clientY, t: e.timeStamp, v: (e.clientY - last.y) / dt };
    dy = d; set(rubber(d), false);
  });
  const end = e => {
    if (!start || e.pointerId !== start.id) return;
    const was = dragging;
    start = null; dragging = false;
    if (!was) return;
    if (shouldDismiss(dy, last.v, panel.offsetHeight)) {
      set(panel.offsetHeight, true);
      panel.addEventListener('transitionend', () => { set(0, false); onClose(); }, { once: true });
    } else set(0, true);
  };
  panel.addEventListener('pointerup', end);
  panel.addEventListener('pointercancel', end);
}
