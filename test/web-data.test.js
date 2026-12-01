import 'fake-indexeddb/auto';
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

const { loadData, loadTexts } = await import('../web/src/data.js');

let built = 'B1';
let calls = [];
beforeEach(() => {
  calls = [];
  globalThis.fetch = async (url) => {
    calls.push(String(url));
    const u = String(url);
    const body = u.endsWith('/api/status') ? { built }
      : u.endsWith('cards.json') ? { cards: [['A'], ['B']], scryfall: '2026-11-30' }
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
