// Pasos de los combos (Commander Spellbook) repartidos en SHARDS archivos data/combo-steps/NN.json,
// para que la interfaz baje solo el fragmento del combo que se abre. Lo usan la reconstrucción y la web.
export const SHARDS = 64;
export function shardOf(id) {
  let h = 0;
  for (const ch of String(id)) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return h % SHARDS;
}
export const shardName = n => String(n).padStart(2, '0');
