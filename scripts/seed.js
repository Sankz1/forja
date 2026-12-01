import fs from 'node:fs';
import path from 'node:path';
import { resolveDataDir, paths, ensureDirs } from '../server/config.js';

const src = process.argv[2];
if (!src) { console.error('Uso: node scripts/seed.js <carpeta con los JSON>'); process.exit(1); }

const dataDir = resolveDataDir();
const { current } = paths(dataDir);
if (fs.existsSync(path.join(current, 'cards.json'))) {
  console.log(`Ya existe ${path.join(current, 'cards.json')}; nada que hacer.`);
  process.exit(0);
}
const FILES = ['cards.json', 'combos.json', 'texts.json', 'status.json'];
const missing = FILES.filter(f => !fs.existsSync(path.join(src, f)));
if (missing.length) {
  console.error(`Faltan en ${src}: ${missing.join(', ')}. No se ha copiado nada.`);
  process.exit(1);
}
ensureDirs(dataDir);
for (const f of FILES) {
  fs.copyFileSync(path.join(src, f), path.join(current, f));
  console.log('copiado', f);
}
