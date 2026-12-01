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

// Descargas en curso por fichero destino: getImage y prefetchImages comparten el mapa,
// así una petición GET /api/img espera a la descarga del prefetch en vez de repetirla.
const inflight = new Map();

// Cartas sin imagen en Scryfall (404 / not_found), por fichero destino (tamaño + slug):
// se recuerdan NOT_FOUND_TTL para no volver a preguntar en cada repintado.
export const NOT_FOUND_TTL = 24 * 3600 * 1000;
const notFound = new Map();   // file -> caduca (ms)
function isNotFound(file, now) {
  const until = notFound.get(file);
  if (until === undefined) return false;
  if (now < until) return true;
  notFound.delete(file);
  return false;
}
const markNotFound = (file, now, ttl) => { notFound.set(file, now + ttl); };

function writeAtomic(file, buf) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${crypto.randomUUID()}.tmp`;
  fs.writeFileSync(tmp, buf);
  fs.renameSync(tmp, file);
  return file;
}

async function download(name, size, file, { fetchFn, delayMs, now, notFoundTtl }) {
  await waitTurn(delayMs);
  const front = String(name).split(' // ')[0];
  const url = `https://api.scryfall.com/cards/named?exact=${encodeURIComponent(front)}&format=image&version=${size}`;
  const r = await fetchFn(url, { headers: { 'User-Agent': 'Forja/1.0', Accept: 'image/*' }, signal: AbortSignal.timeout(15000) });
  if (r.status === 404) { markNotFound(file, now(), notFoundTtl); return null; }
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return writeAtomic(file, Buffer.from(await r.arrayBuffer()));
}

export async function getImage(name, size, { imgDir, fetchFn = fetch, delayMs = 100, now = Date.now, notFoundTtl = NOT_FOUND_TTL } = {}) {
  if (!SIZES.includes(size)) throw new Error(`size invalido: ${size}`);
  const slug = imgSlug(name);
  if (!slug) throw new Error('nombre invalido');
  const file = path.join(imgDir, size, `${slug}.jpg`);
  if (fs.existsSync(file)) return file;
  if (isNotFound(file, now())) return null;
  let p = inflight.get(file);
  if (!p) {
    p = download(name, size, file, { fetchFn, delayMs, now, notFoundTtl }).finally(() => inflight.delete(file));
    inflight.set(file, p);
  }
  return p;
}

const COLLECTION_URL = 'https://api.scryfall.com/cards/collection';
export const PREFETCH_MAX = 250;

function deferred() {
  let resolve, reject;
  const promise = new Promise((res, rej) => { resolve = res; reject = rej; });
  promise.catch(() => {});   // quien espere (getImage) recibe el rechazo; aquí no es "no manejado"
  return { promise, resolve, reject };
}

// Ejecuta fn sobre items con como mucho `limit` a la vez.
async function pool(items, limit, fn) {
  let next = 0;
  const worker = async () => { while (next < items.length) await fn(items[next++]); };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
}

// Precarga en lote: resuelve las URL con POST /cards/collection (75 por lote, misma cola de
// >= delayMs que getImage) y descarga los JPEG del CDN (cards.scryfall.io) con `concurrency`
// descargas a la vez. Escribe donde getImage los busca y registra cada fichero en `inflight`
// antes de cualquier await. No rechaza: devuelve un resumen.
export async function prefetchImages(names, size, { imgDir, fetchFn = fetch, delayMs = 100, concurrency = 8, batchSize = 75, now = Date.now, notFoundTtl = NOT_FOUND_TTL } = {}) {
  if (!SIZES.includes(size)) throw new Error(`size invalido: ${size}`);
  const res = { requested: 0, cached: 0, fetched: 0, notFound: 0, failed: 0 };
  const todo = new Map();   // slug -> { front, file, d }
  for (const name of names) {
    const slug = imgSlug(name);
    if (!slug || todo.has(slug)) continue;
    const file = path.join(imgDir, size, `${slug}.jpg`);
    if (isNotFound(file, now())) {
      res.requested++; res.notFound++; todo.set(slug, null);
      continue;
    }
    if (fs.existsSync(file) || inflight.has(file)) {
      res.requested++; res.cached++; todo.set(slug, null);
      continue;
    }
    res.requested++;
    const d = deferred();
    inflight.set(file, d.promise);
    d.promise.finally(() => { if (inflight.get(file) === d.promise) inflight.delete(file); }).catch(() => {});
    todo.set(slug, { front: String(name).split(' // ')[0], file, d });
  }
  const jobs = [...todo.values()].filter(Boolean);
  const headers = { 'User-Agent': 'Forja/1.0', Accept: 'application/json', 'Content-Type': 'application/json' };
  const ready = [];   // { job, url }
  for (let k = 0; k < jobs.length; k += batchSize) {
    const batch = jobs.slice(k, k + batchSize);
    try {
      await waitTurn(delayMs);
      const r = await fetchFn(COLLECTION_URL, { method: 'POST', headers, body: JSON.stringify({ identifiers: batch.map(j => ({ name: j.front })) }), signal: AbortSignal.timeout(30000) });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const body = await r.json();
      const urls = new Map();
      for (const card of body.data || []) {
        const url = card.image_uris?.[size] || card.card_faces?.[0]?.image_uris?.[size];
        if (url) urls.set(imgSlug(card.name), url);
      }
      for (const job of batch) {
        const url = urls.get(imgSlug(job.front));
        if (url) ready.push({ job, url });
        else { res.notFound++; markNotFound(job.file, now(), notFoundTtl); job.d.resolve(null); }
      }
    } catch (e) {
      res.failed += batch.length;
      batch.forEach(j => j.d.reject(e));
    }
  }
  await pool(ready, concurrency, async ({ job, url }) => {
    try {
      const r = await fetchFn(url, { headers: { 'User-Agent': 'Forja/1.0', Accept: 'image/*' }, signal: AbortSignal.timeout(15000) });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      job.d.resolve(writeAtomic(job.file, Buffer.from(await r.arrayBuffer())));
      res.fetched++;
    } catch (e) {
      res.failed++;
      job.d.reject(e);
    }
  });
  return res;
}
