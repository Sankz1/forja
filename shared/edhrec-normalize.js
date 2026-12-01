// Normalización de páginas de EDHREC: la usan el servidor local y el modo web (navegador).
export const themeSlug = s => String(s ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

export function normalize(json, { bracketFallback = false } = {}) {
  const seen = new Map();
  for (const list of json.container?.json_dict?.cardlists ?? []) {
    for (const c of list.cardviews ?? []) {
      if (!seen.has(c.name)) seen.set(c.name, [c.name, c.num_decks, c.potential_decks, c.synergy]);
    }
  }
  return {
    decks: json.container?.json_dict?.card?.num_decks ?? 0,
    cards: [...seen.values()],
    fetched: null,
    partial: false,
    bracketFallback,
    stale: false,
    themes: (json.panels?.taglinks ?? []).map(t => ({ name: t.value, slug: t.slug || themeSlug(t.value), count: t.count })),
    curve: json.panels?.mana_curve ?? {},
  };
}
