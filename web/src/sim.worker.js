import E from './engine.js';

// Las cartas y combos llegan del hilo principal (los de la versión que cargó la página)
// en el primer mensaje; el worker nunca descarga datos por su cuenta.
let ready = false;

self.onmessage = ({ data }) => {
  if (data.init) {
    E.init(data.init.cards, data.init.combos);
    ready = true;
    return;
  }
  const { id, rep, n } = data;
  try {
    if (!ready) throw new Error('worker sin datos');
    self.postMessage({ id, result: E.simulate(rep, n) });
  } catch (e) {
    self.postMessage({ id, error: String(e && e.message || e) });
  }
};
