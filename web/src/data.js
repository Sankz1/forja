// Carga de datos con caché en IndexedDB, versionada por status.built.
const DB_NAME = 'forja';
const STORE = 'data';

function openDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function cacheGet(key) {
  try {
    const db = await openDb();
    return await new Promise((resolve, reject) => {
      const req = db.transaction(STORE).objectStore(STORE).get(key);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    }).finally(() => db.close());
  } catch { return undefined; }
}

async function cachePut(key, value) {
  try {
    const db = await openDb();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).put(value, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    }).finally(() => db.close());
  } catch { /* sin caché: se sigue con la red */ }
}

async function getJson(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`);
  return r.json();
}

async function cached(key, version, url, onProgress, msg) {
  const hit = await cacheGet(key);
  if (hit && hit.version === version && hit.data) return hit.data;
  if (onProgress) onProgress(msg);
  const data = await getJson(url);
  await cachePut(key, { version, data });
  return data;
}

export async function loadData({ onProgress } = {}) {
  const status = await getJson('/api/status');
  const v = status.built;
  const [cards, combos] = await Promise.all([
    cached('cards', v, '/data/cards.json', onProgress, 'Descargando cartas…'),
    cached('combos', v, '/data/combos.json', onProgress, 'Descargando combos…'),
  ]);
  if (onProgress) onProgress('Preparando…');
  return { status, cards, combos };
}

export async function loadTexts() {
  const status = await getJson('/api/status');
  return cached('texts', status.built, '/data/texts.json');
}

let worker = null;
let seq = 0;
const pending = new Map();

function getWorker() {
  if (worker) return worker;
  worker = new Worker(new URL('./sim.worker.js', import.meta.url), { type: 'module' });
  worker.onmessage = ({ data }) => {
    const p = pending.get(data.id);
    if (!p) return;
    pending.delete(data.id);
    if (data.error) p.reject(new Error(data.error)); else p.resolve(data.result);
  };
  worker.onerror = (e) => {
    for (const p of pending.values()) p.reject(new Error(e.message || 'worker error'));
    pending.clear();
    worker = null;
  };
  return worker;
}

// E.simulate solo lee rep.main (índices de cartas) y rep.qty (Map índice → copias).
export function simulateAsync(rep, n) {
  const id = ++seq;
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject });
    getWorker().postMessage({ id, rep: { main: rep.main, qty: rep.qty }, n });
  });
}
