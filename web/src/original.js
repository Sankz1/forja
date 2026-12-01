// Lista original: lo último que el usuario escribió o pegó en Lista. Aplicar cambios de Forja,
// Ctrl+Z y "Volver al original" no la cambian. Se guarda en localStorage (forja:original).
import { store } from './state.js';

const norm = s => String(s ?? '').replace(/\r/g, '').split('\n').map(l => l.trim()).filter(Boolean).join('\n');

export const getOriginal = () => store.get('original');
export const setOriginal = text => store.set('original', text);
export function ensureOriginal(text) { if (getOriginal() === null) setOriginal(text); }
export function isModified(deckText) {
  const o = getOriginal();
  return o !== null && norm(o) !== norm(deckText);
}

// Devuelve la lista sustituida (para "Deshacer") o null si no hay original
export function revertToOriginal(state) {
  const o = getOriginal();
  if (o === null) return null;
  const prev = state.deckText;
  state.undo.push(prev);
  state.deckText = o;
  state.cmdOverride = null;
  state.adds.clear(); state.cuts.clear();
  store.set('deck', o);
  return prev;
}
