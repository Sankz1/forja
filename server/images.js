import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

export const SIZES = ['small', 'normal'];

export function imgSlug(name) {
  return String(name).split(' // ')[0]
    .normalize('NFD').replace(/[^\x00-\x7f]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
}

// Cola global: inicios de peticion a Scryfall separados >= delayMs.
let queue = Promise.resolve();
let lastStart = -Infinity;
function waitTurn(delayMs) {
  const turn = queue.then(async () => {
    for (let left = lastStart + delayMs - performance.now(); left > 0; left = lastStart + delayMs - performance.now()) {
      await new Promise(r => setTimeout(r, Math.ceil(left)));
    }
    lastStart = performance.now();
  });
  queue = turn;
  return turn;
}

const inflight = new Map();

async function download(name, size, file, { fetchFn, delayMs }) {
  await waitTurn(delayMs);
  const front = String(name).split(' // ')[0];
  const url = `https://api.scryfall.com/cards/named?exact=${encodeURIComponent(front)}&format=image&version=${size}`;
  const r = await fetchFn(url, { headers: { 'User-Agent': 'Forja/1.0', Accept: 'image/*' }, signal: AbortSignal.timeout(15000) });
  if (r.status === 404) return null;
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const buf = Buffer.from(await r.arrayBuffer());
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${crypto.randomUUID()}.tmp`;
  fs.writeFileSync(tmp, buf);
  fs.renameSync(tmp, file);
  return file;
}

export async function getImage(name, size, { imgDir, fetchFn = fetch, delayMs = 100 } = {}) {
  if (!SIZES.includes(size)) throw new Error(`size invalido: ${size}`);
  const slug = imgSlug(name);
  if (!slug) throw new Error('nombre invalido');
  const file = path.join(imgDir, size, `${slug}.jpg`);
  if (fs.existsSync(file)) return file;
  let p = inflight.get(file);
  if (!p) {
    p = download(name, size, file, { fetchFn, delayMs }).finally(() => inflight.delete(file));
    inflight.set(file, p);
  }
  return p;
}
