#!/usr/bin/env node
// Reconstruye los datos para la versión web (GitHub Pages): node scripts/build-pages.js <carpeta de salida>
// Usa el mismo refresco que la app local y añade img.json (nombre → ruta en el CDN de Scryfall).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { refresh, defaultDownload } from '../server/refresh.js';
import { readImages } from '../server/build/images.js';

const out = path.resolve(process.argv[2] || 'data-out');
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'forja-pages-'));
const log = (...a) => console.log(...a);
let images = null;
const download = async (raw, o) => {
  const files = await defaultDownload(raw, o);
  images = await readImages(files.oracle);   // antes de que refresh borre raw/
  log('imágenes', Object.keys(images).length);
  return files;
};
const r = await refresh({ dataDir, download, log });
if (!r.ok) { console.error('reconstrucción fallida:', r.error); process.exit(1); }
fs.mkdirSync(out, { recursive: true });
const cur = path.join(dataDir, 'current');
for (const f of ['cards.json', 'combos.json', 'texts.json', 'status.json']) fs.copyFileSync(path.join(cur, f), path.join(out, f));
fs.cpSync(path.join(cur, 'combo-steps'), path.join(out, 'combo-steps'), { recursive: true });
fs.writeFileSync(path.join(out, 'img.json'), JSON.stringify(images));
fs.rmSync(dataDir, { recursive: true, force: true });
log('datos web en', out);
