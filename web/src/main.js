import './styles/tokens.css';
import './styles/app.css';
import './styles/views.css';
import E from './engine.js';
import { loadData } from './data.js';
import { mountShell } from './ui/shell.js';
import { setImgMap } from './ui/common.js';
import './ui/list-panel.js';
import './views/mazo.js';
import './views/resumen.js';
import './views/combos.js';
import './views/mejoras.js';
import './views/mana.js';
import './views/manos.js';
import './views/edhrec.js';
import { installCardModal } from './ui/card-modal.js';

const app = document.getElementById('app');
const msg = app.querySelector('.boot-msg');
try {
  const { status, cards, combos, img } = await loadData({ onProgress: m => { if (msg) msg.textContent = m; } });
  E.init(cards, combos);
  setImgMap(img);
  installCardModal();
  mountShell(app, { status });
} catch (e) {
  console.error(e);
  app.innerHTML = '<div class="boot"><div class="boot-logo">FORJA<em>.</em></div><p class="boot-msg">No se pudieron cargar los datos de cartas. Recarga la página.</p></div>';
}
