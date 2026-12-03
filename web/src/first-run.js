// Primera visita: la app empieza con la lista vacía y en la vista Lista, para que el usuario pegue
// la suya antes de ver ningún análisis. Mientras no haya cartas, cualquier vista lleva a Lista.
export const VIEW_NAMES = ['mazo', 'lista', 'resumen', 'combos', 'mejoras', 'mana', 'manos', 'edhrec'];
// Aviso de "no encontré el comandante": solo cuando ya hay cartas en la lista
export const needsCmdNote = (cards, cmds) => cards > 0 && cmds === 0;
export const startDeck = saved => (saved && saved.trim() ? saved : '');
export function routeFor(hash, hasDeck, names = VIEW_NAMES) {
  if (!hasDeck) return 'lista';
  return names.includes(hash) ? hash : 'mazo';
}
