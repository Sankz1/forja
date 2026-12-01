import 'fake-indexeddb/auto';
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

const { loadData, loadTexts, simulateAsync, pageVersion } = await import('../web/src/data.js');

let built = 'B1';
let cardsBuilt = null;   // null = el de status; si no, cards.json de otra versión
let calls = [];
beforeEach(() => {
  calls = [];
  cardsBuilt = null;
  globalThis.fetch = async (url) => {
    calls.push(String(url));
    const u = String(url);
    const body = u.endsWith('/api/status') ? { built }
      : u.endsWith('cards.json') ? { built: cardsBuilt ?? built, cards: [['A'], ['B']], scryfall: '2026-11-30' }
      : u.endsWith('combos.json') ? { features: [], combos: [[1]] }
      : u.endsWith('texts.json') ? ['t1', 't2']
      : null;
    return { ok: body !== null, status: body ? 200 : 404, json: async () => body };
  };
});
const dataCalls = () => calls.filter(u => u.includes('/data/'));

test('primera carga descarga cards y combos', async () => {
  const msgs = [];
  const r = await loadData({ onProgress: m => msgs.push(m) });
  assert.equal(r.status.built, 'B1');
  assert.equal(r.cards.cards.length, 2);
  assert.equal(r.combos.combos.length, 1);
  assert.equal(dataCalls().length, 2);
  assert.ok(msgs.length > 0 && msgs.every(m => typeof m === 'string'));
});

test('segunda carga con mismo built usa caché', async () => {
  const r = await loadData();
  assert.equal(dataCalls().length, 0);
  assert.equal(r.cards.cards.length, 2);
});

test('built distinto vuelve a descargar', async () => {
  built = 'B2';
  const r = await loadData();
  assert.equal(r.status.built, 'B2');
  assert.equal(dataCalls().length, 2);
  await loadData();
  assert.equal(dataCalls().length, 2);
});

test('texts solo bajo demanda y cacheado', async () => {
  assert.deepEqual(await loadTexts(), ['t1', 't2']);
  assert.equal(dataCalls().length, 1);
  calls = [];
  assert.deepEqual(await loadTexts(), ['t1', 't2']);
  assert.equal(dataCalls().length, 0);
});

test('built cambia entre loadData y loadTexts → no devuelve textos de otra versión', async () => {
  built = 'C1';
  await loadData();
  assert.equal(pageVersion(), 'C1');
  built = 'C2';   // refresco en segundo plano: el servidor ya sirve otra versión
  calls = [];
  await assert.rejects(loadTexts(), e => e.stale === true);
  assert.equal(dataCalls().filter(u => u.endsWith('texts.json')).length, 0);
  built = 'C1';
});

test('textos ya cacheados con la versión de la página se usan aunque el servidor cambie', async () => {
  built = 'D1';
  await loadData();
  assert.deepEqual(await loadTexts(), ['t1', 't2']);
  built = 'D2';
  calls = [];
  assert.deepEqual(await loadTexts(), ['t1', 't2']);
  assert.equal(calls.length, 0);
});

test('cards.json de otra versión que status: reintenta y no cachea', async () => {
  built = 'E1';
  cardsBuilt = 'E0';
  const r = await loadData();
  assert.equal(r.cards.built, 'E0');
  assert.equal(pageVersion(), 'E0');                       // la página usa la versión real de sus cartas
  assert.equal(calls.filter(u => u.endsWith('cards.json')).length, 2);   // un reintento
  cardsBuilt = null;
  calls = [];
  await loadData();
  assert.equal(dataCalls().length, 2);                     // nada quedó cacheado bajo E1
  assert.equal(pageVersion(), 'E1');
});

test('sin IndexedDB: carga y textos por red, con la misma comprobación de versión', async () => {
  const idb = globalThis.indexedDB;
  globalThis.indexedDB = { open() { throw new Error('IndexedDB no disponible'); } };
  try {
    built = 'F1';
    const r = await loadData();
    assert.equal(r.cards.cards.length, 2);
    assert.equal(dataCalls().length, 2);
    assert.deepEqual(await loadTexts(), ['t1', 't2']);
    built = 'F2';
    await assert.rejects(loadTexts(), e => e.stale === true);
  } finally {
    globalThis.indexedDB = idb;
  }
});

test('el worker recibe las cartas de la página y no descarga nada', async () => {
  built = 'G1';
  const r = await loadData();
  const posted = [];
  globalThis.Worker = class { constructor() { this.onmessage = null; } postMessage(m) { posted.push(m); if (m.id) queueMicrotask(() => this.onmessage({ data: { id: m.id, result: 'ok' } })); } };
  try {
    built = 'G2';
    calls = [];
    assert.equal(await simulateAsync({ main: [0], qty: new Map() }, 10), 'ok');
    assert.equal(posted[0].init.cards, r.cards);
    assert.equal(posted[0].init.combos, r.combos);
    assert.equal(calls.length, 0);
  } finally {
    delete globalThis.Worker;
  }
});
