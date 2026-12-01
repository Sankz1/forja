import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { resolveDataDir, paths, ensureDirs, recoverCurrent } from '../server/config.js';
import { createApp } from '../server/app.js';

test('resolveDataDir: FORJA_DATA manda', () => {
  assert.equal(resolveDataDir({ FORJA_DATA: 'X:\\a' }), 'X:\\a');
});
test('resolveDataDir: G: disponible', () => {
  assert.equal(resolveDataDir({}, p => p.startsWith('G:')), 'G:\\Forja\\data');
});
test('resolveDataDir: respaldo LOCALAPPDATA', () => {
  assert.equal(resolveDataDir({ LOCALAPPDATA: 'C:\\L' }, () => false), 'C:\\L\\Forja\\data');
});
test('resolveDataDir: sin LOCALAPPDATA usa el perfil del usuario', () => {
  assert.equal(resolveDataDir({}, () => false), path.win32.join(os.homedir(), 'AppData', 'Local', 'Forja', 'data'));
});

test('seed: falta un archivo => error claro y no copia nada', () => {
  const src = fs.mkdtempSync(path.join(os.tmpdir(), 'forja-seed-src-'));
  const data = fs.mkdtempSync(path.join(os.tmpdir(), 'forja-seed-data-'));
  for (const f of ['cards.json', 'combos.json', 'status.json']) fs.writeFileSync(path.join(src, f), '{}');
  const r = spawnSync(process.execPath, [path.join(import.meta.dirname, '..', 'scripts', 'seed.js'), src], {
    env: { ...process.env, FORJA_DATA: data }, encoding: 'utf8'
  });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /texts\.json/);
  assert.equal(fs.existsSync(path.join(paths(data).current, 'cards.json')), false);
  fs.rmSync(src, { recursive: true, force: true });
  fs.rmSync(data, { recursive: true, force: true });
});

let tmp, server, base;
before(async () => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'forja-test-'));
  ensureDirs(tmp);
  const status = { scryfall: '2026-11-30', built: '2026-11-30T00:00:00Z', pad: 'x'.repeat(4000) };
  fs.writeFileSync(path.join(paths(tmp).current, 'status.json'), JSON.stringify(status));
  const app = createApp({ dataDir: tmp });
  await new Promise(r => { server = app.listen(0, '127.0.0.1', r); });
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => {
  server.close();
  fs.rmSync(tmp, { recursive: true, force: true });
});

test('ensureDirs crea subcarpetas', () => {
  for (const d of Object.values(paths(tmp))) assert.ok(fs.statSync(d).isDirectory());
});
test('/api/ping', async () => {
  const r = await fetch(`${base}/api/ping`);
  assert.equal(r.status, 200);
  assert.deepEqual(await r.json(), { ok: true });
});
test('/api/status incluye dataDir', async () => {
  const j = await (await fetch(`${base}/api/status`)).json();
  assert.equal(j.dataDir, tmp);
  assert.equal(j.refreshing, false);
  assert.equal(j.scryfall, '2026-11-30');
});
test('/data/status.json comprimido', async () => {
  const r = await fetch(`${base}/data/status.json`, { headers: { 'Accept-Encoding': 'gzip' } });
  assert.equal(r.status, 200);
  assert.match(r.headers.get('content-encoding') || '', /gzip|br/);
});

test('web/dist: assets con hash inmutables, index.html sin caché', async () => {
  const dist = fs.mkdtempSync(path.join(os.tmpdir(), 'forja-dist-'));
  fs.mkdirSync(path.join(dist, 'assets'));
  fs.writeFileSync(path.join(dist, 'index.html'), '<!doctype html><title>Forja</title>');
  fs.writeFileSync(path.join(dist, 'assets', 'main-abc123.js'), 'console.log(1)');
  const app = createApp({ dataDir: tmp, webDist: dist });
  const s = await new Promise(r => { const x = app.listen(0, '127.0.0.1', () => r(x)); });
  const b = `http://127.0.0.1:${s.address().port}`;
  try {
    const a = await fetch(`${b}/assets/main-abc123.js`);
    assert.equal(a.status, 200);
    assert.equal(a.headers.get('cache-control'), 'public, max-age=31536000, immutable');
    for (const u of ['/', '/index.html']) {
      const r = await fetch(b + u);
      assert.equal(r.status, 200);
      assert.equal(r.headers.get('cache-control'), 'no-cache');
    }
    assert.equal((await fetch(`${b}/assets/nope.js`)).status, 404);
  } finally {
    s.close();
    fs.rmSync(dist, { recursive: true, force: true });
  }
});

test('recoverCurrent: sin current/cards.json pero con prev → restaura prev', () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'forja-rec-'));
  try {
    fs.mkdirSync(path.join(d, 'prev'));
    fs.writeFileSync(path.join(d, 'prev', 'cards.json'), '{"built":"P"}');
    fs.mkdirSync(path.join(d, 'current'));   // vacía, p. ej. creada por ensureDirs
    const logs = [];
    assert.equal(recoverCurrent(d, m => logs.push(m)), true);
    assert.equal(fs.readFileSync(path.join(d, 'current', 'cards.json'), 'utf8'), '{"built":"P"}');
    assert.equal(fs.existsSync(path.join(d, 'prev')), false);
    assert.equal(logs.length, 1);
    // current ya sano: no toca nada
    fs.mkdirSync(path.join(d, 'prev'));
    fs.writeFileSync(path.join(d, 'prev', 'cards.json'), '{"built":"Q"}');
    assert.equal(recoverCurrent(d), false);
    assert.equal(fs.readFileSync(path.join(d, 'current', 'cards.json'), 'utf8'), '{"built":"P"}');
  } finally { fs.rmSync(d, { recursive: true, force: true }); }
});

test('recoverCurrent: sin prev no hace nada', () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'forja-rec-'));
  try { assert.equal(recoverCurrent(d), false); assert.equal(fs.existsSync(path.join(d, 'current')), false); }
  finally { fs.rmSync(d, { recursive: true, force: true }); }
});
