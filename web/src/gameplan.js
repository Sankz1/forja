// Plan de juego del mazo: un objetivo propio (E.GOALS) o un tema de EDHREC del comandante.
// Se guarda por comandante en localStorage (clave gameplan:<slug>). state.plan es el plan automático:
// cualquier cambio de plan de juego lo anula para que Mejoras lo recalcule.
import { store } from './state.js';
import { getCommander, getTheme } from './edhrec-client.js';

const MAX_THEMES = 8;
const slugOf = (E, cmds) => (cmds && cmds.length ? E.edhrecSlug(cmds) : '');
let seq = 0;   // descarta respuestas de tema que llegan después de otro cambio de plan

function save(slug, sel) {
  if (!slug) return;
  if (!sel) store.del('gameplan:' + slug);
  else store.set('gameplan:' + slug, JSON.stringify(sel.kind === 'goal' ? { kind: 'goal', id: sel.id } : { kind: 'theme', id: sel.id, name: sel.name }));
}

export function restorePlan(state, E, cmds) {
  const slug = slugOf(E, cmds);
  state.gameplanSlug = slug;
  state.gameplan = null;
  seq++;
  if (!slug) return;
  let v = null;
  try { v = JSON.parse(store.get('gameplan:' + slug) || 'null'); } catch { v = null; }
  if (v && v.kind === 'goal' && E.GOALS.some(g => g.id === v.id)) state.gameplan = { kind: 'goal', id: v.id };
  else if (v && v.kind === 'theme' && typeof v.id === 'string' && v.id) state.gameplan = { kind: 'theme', id: v.id, name: String(v.name || v.id), score: null };
}

async function loadScore(state, E, sel, onChange) {
  const my = ++seq, slug = state.gameplanSlug;
  let score = null, error = false;
  try {
    const d = await getTheme(slug, sel.id);
    const doc = d.missing ? null : d;
    if (doc) score = E.themeScore(doc); else error = true;
  } catch { error = true; }
  if (my !== seq || state.gameplanSlug !== slug) return;
  state.gameplan = error ? { kind: 'theme', id: sel.id, name: sel.name, score: null, error: true } : { kind: 'theme', id: sel.id, name: sel.name, score };
  state.plan = null;
  if (onChange) onChange();
}

export async function loadThemes(state, E, { onChange } = {}) {
  const slug = slugOf(E, state.rep && state.rep.cmds);
  if (!slug) { state.themes = { slug: '', status: 'none', list: [] }; if (onChange) onChange(); return; }
  state.themes = { slug, status: 'loading', list: [] };
  if (state.cmdSyn && state.cmdSyn.slug !== slug) state.cmdSyn = null;
  let doc;
  try { const d = await getCommander(slug, state.bracket); doc = d.missing ? null : d; } catch { doc = undefined; }
  if (!state.themes || state.themes.slug !== slug) return;
  const all = doc && Array.isArray(doc.themes) ? doc.themes.filter(t => t && t.slug).slice().sort((a, b) => b.count - a.count) : [];
  const list = all.slice(0, MAX_THEMES);
  state.themes = { slug, status: doc === undefined ? 'error' : list.length ? 'ok' : 'none', list };
  // sinergia con el comandante (cartas más jugadas en su página de EDHREC): ajusta cortes y adiciones sin elegir tema
  state.cmdSyn = doc && Array.isArray(doc.cards) && doc.cards.length ? { slug, score: E.themeScore(doc) } : null;
  const gp = state.gameplan;
  if (gp && gp.kind === 'theme' && !gp.score && state.themes.status === 'error' && state.gameplanSlug === slug) {
    state.gameplan = { ...gp, error: true };   // sin EDHREC: el tema guardado se conserva pero no ajusta nada
  } else if (gp && gp.kind === 'theme' && state.themes.status !== 'error' && state.gameplanSlug === slug) {
    // existe aunque haya caído fuera del top: se conserva y se añade su chip
    const t = all.find(x => x.slug === gp.id);
    if (t && !list.includes(t)) list.push(t);
    if (!t) { state.gameplan = null; state.plan = null; save(slug, null); }
    else if (!gp.score) { if (onChange) onChange(); await loadScore(state, E, { id: gp.id, name: t.name }, onChange); return; }
  }
  if (onChange) onChange();
}

export async function setPlan(state, E, sel, { onChange } = {}) {
  const slug = state.gameplanSlug || slugOf(E, state.rep && state.rep.cmds);
  state.gameplanSlug = slug;
  state.plan = null;
  seq++;
  if (!sel) { state.gameplan = null; save(slug, null); return; }
  save(slug, sel);
  if (sel.kind === 'goal') { state.gameplan = { kind: 'goal', id: sel.id }; return; }
  state.gameplan = { kind: 'theme', id: sel.id, name: sel.name, score: null };
  await loadScore(state, E, sel, onChange);
}

// El análisis actual se hizo con otro plan (p. ej. el tema llegó mientras se veía otra vista)
// Sinergia del comandante que corresponde a estos comandantes (o null)
export const synergyFor = (state, E, cmds) => (state.cmdSyn && cmds && cmds.length && state.cmdSyn.slug === E.edhrecSlug(cmds) ? state.cmdSyn.score : null);
export const planStale = state => !!state.rep && (state.rep.plan !== (state.gameplan || null) || (state.rep.synergy || null) !== (state.cmdSyn ? state.cmdSyn.score : null) || (state.rep.pinsKey || '') !== (state.pinsKey || ''));
