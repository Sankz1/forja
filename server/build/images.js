// Mapa nombre → ruta de imagen en el CDN de Scryfall (cards.scryfall.io/<tamaño>/front/<ruta>), para el modo web.
import fs from 'node:fs';
import zlib from 'node:zlib';
import readline from 'node:readline';

const PREFIX = /^https:\/\/cards\.scryfall\.io\/small\/front\//;

export async function readImages(oraclePath) {
  const out = {};
  const rl = readline.createInterface({ input: fs.createReadStream(oraclePath).pipe(zlib.createGunzip()), crlfDelay: Infinity });
  for await (const line of rl) {
    if (!line.trim()) continue;
    let c; try { c = JSON.parse(line); } catch { continue; }
    const small = (c.image_uris || (c.card_faces && c.card_faces[0] && c.card_faces[0].image_uris) || {}).small;
    if (c.name && small && PREFIX.test(small) && !(c.name in out)) out[c.name] = small.replace(PREFIX, '');
  }
  return out;
}
