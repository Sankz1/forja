// Carga de datos con caché en IndexedDB, versionada por status.built.
import { mode, dataUrl, statusUrl, statusOpts } from './mode.js';
import { shardOf, shardName } from '../../shared/combo-shard.js';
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

async function getJson(url, opts) {
  const r = await (opts ? fetch(url, opts) : fetch(url));
  if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`);
  return r.json();
}

// Versión de datos con la que arrancó la página (status.built de loadData) y sus datos.
// Textos y worker usan exactamente esta versión aunque el servidor refresque después:
// cards.json va en el orden de Scryfall y los índices cambian entre versiones.
let page = { version: null, cards: null, combos: null, img: null };
export const pageVersion = () => page.version;
export const pageImg = () => page.img;

// "El servidor ya tiene otra versión de datos": hay que recargar la página.
export class StaleDataError extends Error {
  constructor() { super('Los datos del servidor han cambiado: recarga la página'); this.stale = true; }
}

async function hitOf(key, version) {
  const hit = await cacheGet(key);
  return hit && hit.version === version && hit.data ? hit.data : null;
}

// Una pasada: status → cards/combos (caché o red) → comprueba que todo es de status.built.
async function loadOnce(onProgress) {
  const status = await getJson(statusUrl(), statusOpts());
  const v = status.built;
  const [cHit, kHit] = await Promise.all([hitOf('cards', v), hitOf('combos', v)]);
  if (cHit && kHit) return { status, cards: cHit, combos: kHit, ok: true, fresh: [] };
  const fresh = [];
  const net = (key, msg) => {
    if (onProgress) onProgress(msg);
    return getJson(dataUrl(key, v)).then(d => { fresh.push(key); return d; });
  };
  const [cards, combos] = await Promise.all([
    cHit || net('cards', 'Descargando cartas…'),
    kHit || net('combos', 'Descargando combos…'),
  ]);
  // cards.json lleva su propio built; combos.json no, así que además el status no debe
  // haber cambiado durante la descarga.
  let ok = !cards.built || cards.built === v;
  if (ok) ok = (await getJson(statusUrl(), statusOpts())).built === v;
  return { status, cards, combos, ok, fresh };
}

export async function loadData({ onProgress } = {}) {
  let r = await loadOnce(onProgress);
  if (!r.ok) r = await loadOnce(onProgress);   // cambio de versión a mitad: un reintento
  const { status, cards, combos } = r;
  if (r.ok) {
    for (const k of r.fresh) await cachePut(k, { version: status.built, data: k === 'cards' ? cards : combos });
  }
  // Sin validar no se cachea nada; la versión de la página es la de las cartas que tiene.
  page = { version: r.ok ? status.built : (cards.built || status.built), cards, combos, img: null };
  // Web: mapa nombre → imagen del CDN de Scryfall (lo genera la reconstrucción diaria)
  if (mode.static) {
    let img = await hitOf('img', page.version);
    if (!img) { if (onProgress) onProgress('Descargando imágenes…'); const got = await getJson(dataUrl('img', page.version)).catch(() => null); img = got || {}; if (got && r.ok) await cachePut('img', { version: status.built, data: got }); }
    page.img = img;
  }
  if (onProgress) onProgress('Preparando…');
  return { status, cards, combos, img: page.img };
}

// Textos Oracle de la versión de la página. Si la caché no los tiene y el servidor ya sirve
// otra versión, lanza StaleDataError en vez de devolver textos de otras cartas.
export async function loadTexts() {
  const v = page.version;
  const hit = await hitOf('texts', v);
  if (hit) return hit;
  if ((await getJson(statusUrl(), statusOpts())).built !== v) throw new StaleDataError();
  const texts = await getJson(dataUrl('texts', v));
  const n = page.cards && Array.isArray(page.cards.cards) ? page.cards.cards.length : null;
  if ((n !== null && texts.length !== n) || (await getJson(statusUrl(), statusOpts())).built !== v) throw new StaleDataError();
  await cachePut('texts', { version: v, data: texts });
  return texts;
}

let worker = null;
let seq = 0;
const pending = new Map();

// El worker no descarga nada: recibe las cartas y combos de la página al crearse.
function getWorker() {
  if (worker) return worker;
  if (!page.cards || !page.combos) throw new Error('datos no cargados');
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
  worker.postMessage({ init: { cards: page.cards, combos: page.combos } });
  return worker;
}

// E.simulate solo lee rep.main (índices de cartas) y rep.qty (Map índice → copias).
export function simulateAsync(rep, n) {
  const id = ++seq;
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject });
    try { getWorker().postMessage({ id, rep: { main: rep.main, qty: rep.qty }, n }); }
    catch (e) { pending.delete(id); reject(e); }
  });
}

// Pasos de un combo de Commander Spellbook: [descripción, requisitos fáciles, requisitos notables] o null.
// Baja solo el fragmento data/combo-steps/NN.json del combo, una vez por versión de datos.
const stepShards = new Map();   // NN -> Promise<objeto>
export const clearComboSteps = () => stepShards.clear();
export async function loadComboSteps(id) {
  const n = shardName(shardOf(id));
  let p = stepShards.get(n);
  if (!p) {
    p = getJson(dataUrl('combo-steps/' + n, page.version));
    stepShards.set(n, p);
    p.catch(() => stepShards.delete(n));   // un fallo se reintenta la próxima vez
  }
  try { const o = await p; return (o && o[id]) || null; } catch { return null; }
}
