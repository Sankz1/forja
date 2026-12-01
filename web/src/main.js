import './styles/tokens.css';
import './styles/app.css';
import E from './engine.js';
import { loadData } from './data.js';
import { mountShell } from './ui/shell.js';
import './ui/list-panel.js';

const app = document.getElementById('app');
const msg = app.querySelector('.boot-msg');
try {
  const { status, cards, combos } = await loadData({ onProgress: m => { if (msg) msg.textContent = m; } });
  E.init(cards, combos);
  mountShell(app, { status });
} catch (e) {
  console.error(e);
  app.innerHTML = '<div class="boot"><div class="boot-logo">FORJA<em>.</em></div><p class="boot-msg">No se pudieron cargar los datos de cartas. Recarga la página.</p></div>';
}
