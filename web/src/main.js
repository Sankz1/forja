import E from './engine.js';
import { loadData } from './data.js';

const app = document.getElementById('app');
try {
  const { cards, combos } = await loadData({ onProgress: m => { app.textContent = m; } });
  const info = E.init(cards, combos);
  app.textContent = `Forja lista: ${info.cards} cartas, ${info.combos} combos`;
} catch (e) {
  app.textContent = 'No se pudieron cargar los datos de cartas. Recarga la página.';
}
