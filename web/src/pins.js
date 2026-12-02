// Cartas protegidas: el usuario las marca en Mejoras y ni "Candidatas a salir" ni el plan automático
// las cortan (salvo reglas de Bracket). Se guardan por comandante (clave pins:<slug EDHREC>) como
// nombres, no índices, para que sobrevivan a reconstrucciones de datos.
import { store } from './state.js';

export function getPins(slug) {
  if (!slug) return [];
  try {
    const v = JSON.parse(store.get('pins:' + slug) || '[]');
    return Array.isArray(v) ? v.filter(n => typeof n === 'string') : [];
  } catch { return []; }
}

// Devuelve si la carta queda protegida
export function togglePin(slug, name) {
  if (!slug) return false;
  const list = getPins(slug);
  const k = list.indexOf(name), on = k < 0;
  if (on) list.push(name); else list.splice(k, 1);
  if (list.length) store.set('pins:' + slug, JSON.stringify(list)); else store.del('pins:' + slug);
  return on;
}

export const pinSet = (E, slug) => new Set(getPins(slug).map(n => E.find(n)).filter(i => i >= 0));
// Huella de las protegidas: planStale la compara con la del análisis
export const pinsKeyOf = slug => getPins(slug).slice().sort().join('|');
