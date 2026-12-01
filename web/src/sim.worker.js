import E from './engine.js';
import { loadData } from './data.js';

let ready = null;
function init() {
  if (!ready) {
    ready = loadData().then(({ cards, combos }) => E.init(cards, combos));
    ready.catch(() => { ready = null; });
  }
  return ready;
}

self.onmessage = async ({ data: { id, rep, n } }) => {
  try {
    await init();
    self.postMessage({ id, result: E.simulate(rep, n) });
  } catch (e) {
    self.postMessage({ id, error: String(e && e.message || e) });
  }
};
