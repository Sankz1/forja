import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { bracketPage, validSlug, normalize, getEdhrec, getEdhrecTheme } from '../server/edhrec.js';
import { createApp } from '../server/app.js';

const fixture = JSON.parse(fs.readFileSync(new URL('./fixtures/edhrec-muldrotha-upgraded.json', import.meta.url), 'utf8'));
const SLUG = 'muldrotha-the-gravetide';
const DAY = 86400000;
const tmpDir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'forja-edh-'));
const res = (status, body) => ({ ok: status >= 200 && status < 300, status, json: async () => body });
function fakeFetch(map) {
  const calls = [];
  const fn = async (url, opts) => {
    calls.push({ url, opts });
    if (map instanceof Error) throw map;
    const hit = url.includes(`/${SLUG}/`) || url.endsWith(`/${SLUG}.json`) ? map[url.split('/').pop()] : null;
    return hit ? res(200, hit) : res(404, {});
  };
  fn.calls = calls;
  return fn;
}

test('bracketPage', () => {
  assert.equal(bracketPage(3), 'upgraded');
  assert.equal(bracketPage(5), 'cedh');
  assert.throws(() => bracketPage(9));
});

test('validSlug', () => {
  assert.equal(validSlug(SLUG), true);
  assert.equal(validSlug('../x'), false);
});

test('normalize: fixture real', () => {
  const d = normalize(fixture, { bracketFallback: false });
  assert.equal(d.decks, 2783);
  assert.ok(d.cards.length >= 250);
  assert.equal(new Set(d.cards.map(c => c[0])).size, d.cards.length);
  const l = d.cards.find(c => c[0] === 'Liliana the Repentant');
  assert.deepEqual(l.slice(0, 3), ['Liliana the Repentant', 58, 909]);
  assert.ok(Math.abs(l[3] - 0.0349) < 0.0001);
  assert.equal(d.partial, false);
  assert.equal(d.bracketFallback, false);
  assert.equal(d.stale, false);
  assert.deepEqual(d.themes[0], { name: 'Reanimator', slug: 'reanimator', count: 426 });
  assert.deepEqual(d.curve, fixture.panels.mana_curve);
});

test('getEdhrec: caché 3 días', async () => {
  const cacheDir = tmpDir();
  const f = fakeFetch({ 'upgraded.json': fixture });
  let t = 1_000_000_000_000;
  const o = { cacheDir, fetchFn: f, now: () => t };
  const a = await getEdhrec(SLUG, 3, o);
  assert.equal(f.calls.length, 1);
  assert.equal(f.calls[0].url, `https://json.edhrec.com/pages/commanders/${SLUG}/upgraded.json`);
  assert.equal(f.calls[0].opts.headers['User-Agent'], 'Forja/1.0');
  assert.ok(f.calls[0].opts.signal);
  assert.ok(fs.existsSync(path.join(cacheDir, `${SLUG}~b3.json`)));
  assert.equal(a.fetched, new Date(t).toISOString());
  t += 2 * DAY;
  const b = await getEdhrec(SLUG, 3, o);
  assert.equal(f.calls.length, 1);
  assert.equal(b.fetched, a.fetched);
  assert.equal(b.decks, 2783);
  t += 2 * DAY;
  await getEdhrec(SLUG, 3, o);
  assert.equal(f.calls.length, 2);
});

test('getEdhrec: respaldo general y missing', async () => {
  const f = fakeFetch({ [`${SLUG}.json`]: fixture });
  const d = await getEdhrec(SLUG, 3, { cacheDir: tmpDir(), fetchFn: f });
  assert.equal(d.bracketFallback, true);
  assert.equal(f.calls.length, 2);
  const cacheDir = tmpDir();
  const m = await getEdhrec('carta-nueva', 3, { cacheDir, fetchFn: fakeFetch({}) });
  assert.deepEqual(m, { missing: true });
  assert.equal(fs.readdirSync(cacheDir).length, 0);
});

test('getEdhrec: caché vieja stale si falla la red; sin caché rechaza', async () => {
  const cacheDir = tmpDir();
  let t = 1_000_000_000_000;
  await getEdhrec(SLUG, 3, { cacheDir, fetchFn: fakeFetch({ 'upgraded.json': fixture }), now: () => t });
  t += 10 * DAY;
  const d = await getEdhrec(SLUG, 3, { cacheDir, fetchFn: fakeFetch(new Error('red caída')), now: () => t });
  assert.equal(d.stale, true);
  assert.equal(d.decks, 2783);
  await assert.rejects(
    getEdhrec(SLUG, 4, { cacheDir, fetchFn: fakeFetch(new Error('red caída')) }),
    /EDHREC no responde/,
  );
});

test('getEdhrec: caché corrupta = sin caché', async () => {
  const cacheDir = tmpDir();
  fs.writeFileSync(path.join(cacheDir, `${SLUG}~b3.json`), '{rota');
  const f = fakeFetch({ 'upgraded.json': fixture });
  const d = await getEdhrec(SLUG, 3, { cacheDir, fetchFn: f });
  assert.equal(d.decks, 2783);
  assert.equal(f.calls.length, 1);
});

test('ruta /api/edhrec', async () => {
  const dataDir = tmpDir();
  const app = createApp({ dataDir, fetchFn: fakeFetch({ 'upgraded.json': fixture }) });
  const server = await new Promise(r => { const s = app.listen(0, '127.0.0.1', () => r(s)); });
  const base = `http://127.0.0.1:${server.address().port}/api/edhrec`;
  try {
    const ok = await fetch(`${base}/${SLUG}/3`);
    assert.equal(ok.status, 200);
    assert.equal((await ok.json()).decks, 2783);
    const miss = await fetch(`${base}/carta-nueva/3`);
    assert.equal(miss.status, 404);
    assert.deepEqual(await miss.json(), { missing: true });
    assert.equal((await fetch(`${base}/Bad_Slug/3`)).status, 400);
    assert.equal((await fetch(`${base}/${SLUG}/9`)).status, 400);
    assert.equal((await fetch(`${base}/${SLUG}/abc`)).status, 400);
  } finally { server.close(); }
});

test('normalize: temas con slug (y slug derivado si falta)', () => {
  const d = normalize({ panels: { taglinks: [{ value: 'Clones', slug: 'clones', count: 1241 }, { value: 'Big Mana', count: 5 }] } });
  assert.deepEqual(d.themes, [{ name: 'Clones', slug: 'clones', count: 1241 }, { name: 'Big Mana', slug: 'big-mana', count: 5 }]);
});

test('getEdhrecTheme: descarga y cachea 3 días', async () => {
  const cacheDir = tmpDir();
  const f = fakeFetch({ 'reanimator.json': fixture });
  let t = 1_000_000_000_000;
  const o = { cacheDir, fetchFn: f, now: () => t };
  const a = await getEdhrecTheme(SLUG, 'reanimator', o);
  assert.equal(f.calls[0].url, `https://json.edhrec.com/pages/commanders/${SLUG}/reanimator.json`);
  assert.ok(a.cards.length > 0);
  assert.equal(a.fetched, new Date(t).toISOString());
  assert.ok(fs.existsSync(path.join(cacheDir, `${SLUG}~t~reanimator.json`)));
  t += DAY;
  await getEdhrecTheme(SLUG, 'reanimator', o);
  assert.equal(f.calls.length, 1);
});

test('getEdhrecTheme: 404 → missing, sin respaldo general', async () => {
  const f = fakeFetch({ [`${SLUG}.json`]: fixture });
  const m = await getEdhrecTheme(SLUG, 'clones', { cacheDir: tmpDir(), fetchFn: f });
  assert.deepEqual(m, { missing: true });
  assert.equal(f.calls.length, 1);
});

test('getEdhrecTheme: caché vieja stale si falla la red; sin caché rechaza', async () => {
  const cacheDir = tmpDir();
  let t = 1_000_000_000_000;
  await getEdhrecTheme(SLUG, 'reanimator', { cacheDir, fetchFn: fakeFetch({ 'reanimator.json': fixture }), now: () => t });
  t += 10 * DAY;
  const d = await getEdhrecTheme(SLUG, 'reanimator', { cacheDir, fetchFn: fakeFetch(new Error('red caída')), now: () => t });
  assert.equal(d.stale, true);
  await assert.rejects(getEdhrecTheme(SLUG, 'tokens', { cacheDir, fetchFn: fakeFetch(new Error('red caída')) }), /EDHREC no responde/);
});

test('ruta /api/edhrec-theme', async () => {
  const app = createApp({ dataDir: tmpDir(), fetchFn: fakeFetch({ 'reanimator.json': fixture }) });
  const server = await new Promise(r => { const s = app.listen(0, '127.0.0.1', () => r(s)); });
  const base = `http://127.0.0.1:${server.address().port}/api/edhrec-theme`;
  try {
    const ok = await fetch(`${base}/${SLUG}/reanimator`);
    assert.equal(ok.status, 200);
    assert.ok((await ok.json()).cards.length > 0);
    assert.equal((await fetch(`${base}/${SLUG}/clones`)).status, 404);
    assert.equal((await fetch(`${base}/..%2Fx/clones`)).status, 400);
    assert.equal((await fetch(`${base}/${SLUG}/Clones!`)).status, 400);
  } finally { server.close(); }
});
