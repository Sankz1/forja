import 'fake-indexeddb/auto';
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

const { mode, dataUrl, statusUrl } = await import('../web/src/mode.js');
const { loadData, pageImg } = await import('../web/src/data.js');
const { getCommander, getTheme, clearEdhCache } = await import('../web/src/edhrec-client.js');
const E = (await import('../web/src/engine.js')).default;
const { setImgMap, imgUrl } = await import('../web/src/ui/common.js');
const { makeDb } = await import('./helpers/mini-cards.js');
const fx = (await import('./fixtures/edhrec-muldrotha-upgraded.json', { with: { type: 'json' } })).default;

let calls, routes;
beforeEach(() => {
  calls = []; routes = {};
  mode.static = true; mode.base = '/forja/';
  clearEdhCache();
  globalThis.fetch = async url => {
    const u = String(url); calls.push(u);
    const r = routes[u];
    if (r instanceof Error) throw r;
    const [status, body] = r || [404, {}];
    return { ok: status >= 200 && status < 300, status, json: async () => body };
  };
});

test('rutas de datos en modo web y local', () => {
  assert.equal(dataUrl('cards'), '/forja/data/cards.json');
  assert.equal(dataUrl('cards', 'B 1'), '/forja/data/cards.json?v=B%201');
  assert.equal(statusUrl(), '/forja/data/status.json');
  mode.static = false;
  assert.equal(dataUrl('cards', 'B1'), '/data/cards.json');
  assert.equal(statusUrl(), '/api/status');
});

test('loadData web: solo /forja/data, incluye img.json, sin StaleDataError', async () => {
  routes['/forja/data/status.json'] = [200, { built: 'W1' }];
  routes['/forja/data/cards.json?v=W1'] = [200, { built: 'W1', cards: [['A']] }];
  routes['/forja/data/combos.json?v=W1'] = [200, { features: [], combos: [] }];
  routes['/forja/data/img.json?v=W1'] = [200, { A: '0/0/x.jpg?1' }];
  const r = await loadData({});
  assert.equal(r.status.built, 'W1');
  assert.deepEqual(r.img, { A: '0/0/x.jpg?1' });
  assert.deepEqual(pageImg(), { A: '0/0/x.jpg?1' });
  assert.ok(calls.every(u => u.startsWith('/forja/data/')), calls.join(' '));
});

test('imgUrl web: CDN con ruta del mapa; sin ruta, respaldo de la API; local intacto', () => {
  const db = makeDb(); E.init(db.cards, db.combos);
  const i = E.find('Forest'), j = E.find('Tema Cara');
  setImgMap({ Forest: 'a/b/id.jpg?7' });
  assert.equal(imgUrl(i, 'small'), 'https://cards.scryfall.io/small/front/a/b/id.jpg?7');
  assert.equal(imgUrl(i, 'normal'), 'https://cards.scryfall.io/normal/front/a/b/id.jpg?7');
  assert.equal(imgUrl(j, 'small'), 'https://api.scryfall.com/cards/named?exact=Tema%20Cara&format=image&version=small');
  mode.static = false;
  assert.equal(imgUrl(i, 'small'), '/api/img?name=Forest&size=small');
});

const EDH = 'https://json.edhrec.com/pages/commanders/muldrotha-the-gravetide';
test('getCommander web: EDHREC directo, normalizado y en caché', async () => {
  routes[EDH + '/upgraded.json'] = [200, fx];
  const d = await getCommander('muldrotha-the-gravetide', 3);
  assert.equal(d.decks, 2783);
  assert.equal(d.bracketFallback, false);
  assert.ok(d.fetched);
  assert.equal(d.themes[0].slug, 'reanimator');
  await getCommander('muldrotha-the-gravetide', 3);
  assert.equal(calls.length, 1);
});

test('getCommander web: respaldo general, 404/403 → missing, fallo → lanza', async () => {
  routes[EDH + '.json'] = [200, fx];
  routes[EDH + '/core.json'] = [403, {}];
  assert.equal((await getCommander('muldrotha-the-gravetide', 2)).bracketFallback, true);
  assert.deepEqual(await getCommander('nadie', 3), { missing: true });
  routes['https://json.edhrec.com/pages/commanders/caido/upgraded.json'] = new Error('CORS');
  await assert.rejects(getCommander('caido', 3));
});

test('getTheme web: sin respaldo general', async () => {
  routes[EDH + '.json'] = [200, fx];
  assert.deepEqual(await getTheme('muldrotha-the-gravetide', 'clones'), { missing: true });
  routes[EDH + '/reanimator.json'] = [200, fx];
  assert.ok((await getTheme('muldrotha-the-gravetide', 'reanimator')).cards.length > 0);
});

test('modo local: getCommander y getTheme usan /api', async () => {
  mode.static = false;
  routes['/api/edhrec/x/3'] = [200, { decks: 1, cards: [] }];
  routes['/api/edhrec-theme/x/t'] = [404, { missing: true }];
  assert.equal((await getCommander('x', 3)).decks, 1);
  assert.deepEqual(await getTheme('x', 't'), { missing: true });
  routes['/api/edhrec/y/3'] = [502, { error: 'x' }];
  await assert.rejects(getCommander('y', 3));
});

// ---- Revisión final ----
import fs from 'node:fs';
const { startRefresh } = await import('../web/src/ui/sidebar.js');

test('web: [hidden] gana a .btn en el CSS y startRefresh no llama a /api', async () => {
  const css = fs.readFileSync(new URL('../web/src/styles/app.css', import.meta.url), 'utf8');
  assert.match(css, /\[hidden\]\s*\{\s*display:\s*none\s*!important/);
  await startRefresh();
  assert.equal(calls.length, 0);
});

test('loadData web: status sin caché HTTP y datos versionados por built', async () => {
  const opts = [];
  const prev = globalThis.fetch;
  globalThis.fetch = async (url, o) => { opts.push([String(url), o]); return prev(url, o); };
  routes['/forja/data/status.json'] = [200, { built: 'W2' }];
  routes['/forja/data/cards.json?v=W2'] = [200, { built: 'W2', cards: [['A']] }];
  routes['/forja/data/combos.json?v=W2'] = [200, { features: [], combos: [] }];
  routes['/forja/data/img.json?v=W2'] = [200, { A: '0/0/y.jpg?1' }];
  const r = await loadData({});
  assert.equal(r.status.built, 'W2');
  assert.deepEqual(r.img, { A: '0/0/y.jpg?1' });
  const st = opts.filter(([u]) => u === '/forja/data/status.json');
  assert.ok(st.length && st.every(([, o]) => o && o.cache === 'no-cache'));
});

test('loadData web: si img.json falla no se guarda un mapa vacío', async () => {
  routes['/forja/data/status.json'] = [200, { built: 'W3' }];
  routes['/forja/data/cards.json?v=W3'] = [200, { built: 'W3', cards: [['A']] }];
  routes['/forja/data/combos.json?v=W3'] = [200, { features: [], combos: [] }];
  routes['/forja/data/img.json?v=W3'] = new Error('red caída');
  assert.deepEqual((await loadData({})).img, {});
  routes['/forja/data/img.json?v=W3'] = [200, { A: 'z' }];
  assert.deepEqual((await loadData({})).img, { A: 'z' });
});

// ---- Pasos de combos bajo demanda ----
const { loadComboSteps, clearComboSteps } = await import('../web/src/data.js');
const { shardOf, shardName } = await import('../shared/combo-shard.js');
test('loadComboSteps web: baja solo el fragmento del combo, versionado y en caché', async () => {
  clearComboSteps();
  routes['/forja/data/status.json'] = [200, { built: 'W9' }];
  routes['/forja/data/cards.json?v=W9'] = [200, { built: 'W9', cards: [['A']] }];
  routes['/forja/data/combos.json?v=W9'] = [200, { features: [], combos: [] }];
  routes['/forja/data/img.json?v=W9'] = [200, {}];
  await loadData({});
  const url = '/forja/data/combo-steps/' + shardName(shardOf('1-2')) + '.json?v=W9';
  routes[url] = [200, { '1-2': ['Paso 1\nPaso 2', 'fácil', 'notable'] }];
  calls = [];
  assert.deepEqual(await loadComboSteps('1-2'), ['Paso 1\nPaso 2', 'fácil', 'notable']);
  assert.equal(await loadComboSteps('no-esta-' + '1-2'.length), null);
  await loadComboSteps('1-2');
  assert.equal(calls.filter(u => u === url).length, 1);
});

test('loadComboSteps local usa /data y un fallo devuelve null sin romper', async () => {
  clearComboSteps(); mode.static = false;
  routes['/data/combo-steps/' + shardName(shardOf('7')) + '.json'] = new Error('red caída');
  assert.equal(await loadComboSteps('7'), null);
});
