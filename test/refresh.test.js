import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { paths, ensureDirs } from '../server/config.js';
import { needsRefresh, refresh, scheduleRefresh, defaultDownload, SOURCES } from '../server/refresh.js';
import { createApp } from '../server/app.js';

const H = 3600 * 1000;
const quiet = () => {};

test('needsRefresh: sin status, reciente, viejo', () => {
  assert.equal(needsRefresh(null), true);
  assert.equal(needsRefresh({}), true);
  assert.equal(needsRefresh({ built: 'basura' }), true);
  assert.equal(needsRefresh({ built: '2026-11-30T19:32Z' }, Date.parse('2026-11-30T20:00Z')), false);
  assert.equal(needsRefresh({ built: '2026-11-30T19:32Z' }, Date.parse('2026-11-30T19:32Z') + 25 * H), true);
});

const OLD_STATUS = { scryfall: '2026-11-01', built: '2026-11-01T00:00Z', game_changers: ['Viejo'] };

function setupDir() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'forja-refresh-'));
  ensureDirs(dir);
  const { current } = paths(dir);
  fs.writeFileSync(path.join(current, 'status.json'), JSON.stringify(OLD_STATUS));
  fs.writeFileSync(path.join(current, 'cards.json'), '{"viejo":true}');
  return dir;
}
const readJson = f => JSON.parse(fs.readFileSync(f, 'utf8'));
const sha = s => crypto.createHash('sha256').update(s).digest('hex');

// Descarga falsa: escribe en raw/ los mismos nombres que la real y un manifiesto con sumas de lo descomprimido
function fakeDownload({ badChecksum = false } = {}) {
  return async rawDir => {
    const oracle = '{"name":"x"}\n', tags = '{"id":"t"}\n';
    const w = (name, content) => { const p = path.join(rawDir, name); fs.writeFileSync(p, content); return p; };
    const files = {
      oracle: w('oracle_cards.jsonl.gz', zlib.gzipSync(oracle)),
      tags: w('oracle_tags.jsonl.gz', zlib.gzipSync(tags)),
      ck: w('cardkingdom_pricelist.json.gz', zlib.gzipSync('{}')),
      spellbook: w('spellbook_variants.json.gz', zlib.gzipSync('{}'))
    };
    files.manifest = w('manifest.json', JSON.stringify({
      bulk: [
        { type: 'default_cards', file: 'default_cards.jsonl.gz', sha256_uncompressed: 'no-importa', scryfall_updated_at: '2026-11-29T10:00:00+00:00' },
        { type: 'oracle_cards', file: 'oracle_cards.jsonl.gz', sha256_uncompressed: badChecksum ? sha('otra cosa') : sha(oracle), scryfall_updated_at: '2026-11-30T10:01:59.362+00:00' },
        { type: 'oracle_tags', file: 'oracle_tags.jsonl.gz', sha256_uncompressed: sha(tags), scryfall_updated_at: '2026-11-30T09:00:00+00:00' }
      ]
    }));
    return files;
  };
}

// build falso: n cartas, las dos primeras Game Changers y la tercera prohibida
function fakeBuild(n, { gc = 2 } = {}) {
  const calls = [];
  const fn = async args => {
    calls.push(args);
    const cards = Array.from({ length: n }, (_, i) => [`Carta ${String(i).padStart(5, '0')}`, 0, 0, 0, '00000', 1, (i < gc ? 1 : 0) | (i === gc ? 2 : 0), i % 3, -1, 0, '', -1]);
    return {
      cardsJson: { v: 2, scryfall: args.scryfall, spellbook: '2026-11-29T10:00:00Z', cardkingdom: '2026-11-28', tagger: true, built: '2026-11-30T20:00Z', cards },
      textsJson: cards.map(() => ['', '', '', 'c', '']),
      combosJson: { features: ['Infinite mana'], combos: [] },
      comboSteps: [{ a: ['paso', '', ''] }, {}]
    };
  };
  fn.calls = calls;
  return fn;
}

test('refresh: pocas cartas => ok:false y current intacto', async () => {
  const dir = setupDir();
  const r = await refresh({ dataDir: dir, download: fakeDownload(), build: fakeBuild(100), log: quiet });
  assert.equal(r.ok, false);
  assert.match(r.error, /30000|cartas/);
  const p = paths(dir);
  assert.deepEqual(readJson(path.join(p.current, 'status.json')), OLD_STATUS);
  assert.equal(fs.existsSync(path.join(dir, 'prev')), false);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('refresh: sin Game Changers => ok:false', async () => {
  const dir = setupDir();
  const r = await refresh({ dataDir: dir, download: fakeDownload(), build: fakeBuild(31000, { gc: 0 }), log: quiet });
  assert.equal(r.ok, false);
  assert.match(r.error, /Game Changers/);
  assert.deepEqual(readJson(path.join(paths(dir).current, 'status.json')), OLD_STATUS);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('refresh: 31 000 cartas => current nuevo, prev con el anterior, raw y tmp limpios', async () => {
  const dir = setupDir();
  fs.mkdirSync(path.join(dir, 'prev'));
  fs.writeFileSync(path.join(dir, 'prev', 'basura.txt'), 'x');
  const build = fakeBuild(31000);
  const r = await refresh({ dataDir: dir, download: fakeDownload(), build, log: quiet });
  assert.equal(r.ok, true, r.error);
  const p = paths(dir);
  assert.equal(build.calls[0].scryfall, '2026-11-30');
  assert.equal(build.calls[0].oraclePath, path.join(p.raw, 'oracle_cards.jsonl.gz'));
  assert.equal(build.calls[0].spellbookPath, path.join(p.raw, 'spellbook_variants.json.gz'));
  const st = readJson(path.join(p.current, 'status.json'));
  assert.deepEqual(st, {
    scryfall: '2026-11-30', built: '2026-11-30T20:00Z', spellbook: '2026-11-29', cardkingdom: '2026-11-28',
    game_changers: ['Carta 00000', 'Carta 00001'], banned: ['Carta 00002']
  });
  assert.deepEqual(r.status, st);
  assert.equal(fs.readFileSync(path.join(p.current, 'status.json'), 'utf8'), JSON.stringify(st, null, 1));
  assert.deepEqual(readJson(path.join(p.current, 'combo-steps', '00.json')), { a: ['paso', '', ''] });
  assert.deepEqual(readJson(path.join(p.current, 'combo-steps', '01.json')), {});
  assert.equal(readJson(path.join(p.current, 'cards.json')).cards.length, 31000);
  assert.equal(readJson(path.join(p.current, 'texts.json')).length, 31000);
  assert.deepEqual(readJson(path.join(p.current, 'combos.json')), { features: ['Infinite mana'], combos: [] });
  assert.deepEqual(readJson(path.join(dir, 'prev', 'status.json')), OLD_STATUS);
  assert.equal(fs.existsSync(path.join(dir, 'prev', 'basura.txt')), false);
  assert.deepEqual(fs.readdirSync(p.raw), []);
  assert.deepEqual(fs.readdirSync(p.tmp), []);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('refresh: checksum distinto => ok:false', async () => {
  const dir = setupDir();
  const build = fakeBuild(31000);
  const r = await refresh({ dataDir: dir, download: fakeDownload({ badChecksum: true }), build, log: quiet });
  assert.equal(r.ok, false);
  assert.match(r.error, /checksum/);
  assert.equal(build.calls.length, 0);
  assert.deepEqual(readJson(path.join(paths(dir).current, 'status.json')), OLD_STATUS);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('refresh: descarga que falla => ok:false con el error', async () => {
  const dir = setupDir();
  const r = await refresh({ dataDir: dir, download: async () => { throw new Error('sin red'); }, build: fakeBuild(31000), log: quiet });
  assert.deepEqual([r.ok, r.error], [false, 'sin red']);
  assert.deepEqual(readJson(path.join(paths(dir).current, 'status.json')), OLD_STATUS);
  fs.rmSync(dir, { recursive: true, force: true });
});

const busy = () => Object.assign(new Error('EBUSY: resource busy'), { code: 'EBUSY' });

test('refresh: rename ocupado una vez => reintenta y termina bien', async () => {
  const dir = setupDir();
  let fails = 1;
  const rename = async (a, b) => { if (fails-- > 0) throw busy(); return fs.promises.rename(a, b); };
  const r = await refresh({ dataDir: dir, download: fakeDownload(), build: fakeBuild(31000), rename, retryDelay: 1, log: quiet });
  assert.equal(r.ok, true, r.error);
  assert.equal(readJson(path.join(paths(dir).current, 'status.json')).scryfall, '2026-11-30');
  fs.rmSync(dir, { recursive: true, force: true });
});

test('refresh: tmp -> current bloqueado siempre => conserva el current anterior', async () => {
  const dir = setupDir();
  const rename = async (a, b) => { if (a.endsWith('out')) throw busy(); return fs.promises.rename(a, b); };
  const r = await refresh({ dataDir: dir, download: fakeDownload(), build: fakeBuild(31000), rename, retryDelay: 1, log: quiet });
  assert.equal(r.ok, false);
  assert.match(r.error, /EBUSY/);
  assert.deepEqual(readJson(path.join(paths(dir).current, 'status.json')), OLD_STATUS);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('refresh: current -> prev bloqueado siempre => current intacto', async () => {
  const dir = setupDir();
  const rename = async () => { throw busy(); };
  const r = await refresh({ dataDir: dir, download: fakeDownload(), build: fakeBuild(31000), rename, retryDelay: 1, log: quiet });
  assert.equal(r.ok, false);
  assert.deepEqual(readJson(path.join(paths(dir).current, 'status.json')), OLD_STATUS);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('refresh: sin current previo => crea current', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'forja-refresh-'));
  ensureDirs(dir);
  fs.rmSync(paths(dir).current, { recursive: true });
  const r = await refresh({ dataDir: dir, download: fakeDownload(), build: fakeBuild(31000), log: quiet });
  assert.equal(r.ok, true, r.error);
  assert.ok(fs.existsSync(path.join(paths(dir).current, 'cards.json')));
  fs.rmSync(dir, { recursive: true, force: true });
});

// Temporizadores falsos: se guardan las llamadas y se disparan a mano
function fakeTimers() {
  const t = { timeouts: [], intervals: [] };
  t.setTimeout = (fn, ms) => { t.timeouts.push({ fn, ms }); return { unref() {} }; };
  t.setInterval = (fn, ms) => { t.intervals.push({ fn, ms }); return { unref() {} }; };
  return t;
}
function deferred() {
  let resolve;
  const promise = new Promise(r => { resolve = r; });
  return { promise, resolve };
}

test('scheduleRefresh: a los 2 s refresca si hace falta y luego cada 24 h', async () => {
  const dir = setupDir(); // built 2026-11-01: viejo
  const timers = fakeTimers();
  let calls = 0;
  const s = scheduleRefresh(dir, { refreshFn: async () => { calls++; return { ok: true }; }, now: () => Date.parse('2026-11-30T20:00Z'), ...timers });
  assert.deepEqual(timers.timeouts.map(t => t.ms), [2000]);
  assert.deepEqual(timers.intervals.map(t => t.ms), [24 * H]);
  assert.equal(calls, 0);
  timers.timeouts[0].fn();
  await s.done();
  assert.equal(calls, 1);
  assert.deepEqual(s.state(), { refreshing: false, lastError: null, lastRun: '2026-11-30T20:00:00.000Z' });
  timers.intervals[0].fn();
  await s.done();
  assert.equal(calls, 2);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('scheduleRefresh: datos recientes => no refresca al arrancar', async () => {
  const dir = setupDir();
  const timers = fakeTimers();
  let calls = 0;
  scheduleRefresh(dir, { refreshFn: async () => { calls++; return { ok: true }; }, now: () => Date.parse('2026-11-01T05:00Z'), ...timers });
  timers.timeouts[0].fn();
  await new Promise(r => setImmediate(r));
  assert.equal(calls, 0);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('scheduleRefresh: estado durante la ejecución, sin solapes, lastError', async () => {
  const dir = setupDir();
  const gate = deferred();
  let calls = 0;
  const s = scheduleRefresh(dir, { refreshFn: async () => { calls++; await gate.promise; return { ok: false, error: 'checksum mismatch' }; }, ...fakeTimers() });
  assert.equal(s.run(), true);
  assert.equal(s.state().refreshing, true);
  assert.equal(s.run(), false);
  gate.resolve();
  await s.done();
  assert.equal(calls, 1);
  assert.equal(s.state().refreshing, false);
  assert.equal(s.state().lastError, 'checksum mismatch');
  fs.rmSync(dir, { recursive: true, force: true });
});

test('scheduleRefresh: refreshFn que lanza => lastError', async () => {
  const dir = setupDir();
  const s = scheduleRefresh(dir, { refreshFn: async () => { throw new Error('boom'); }, ...fakeTimers() });
  s.run();
  await s.done();
  assert.equal(s.state().lastError, 'boom');
  assert.equal(s.state().refreshing, false);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('POST /api/refresh: 202 y 409 mientras corre; /api/status con estado', async () => {
  const dir = setupDir();
  const gate = deferred();
  const refresher = scheduleRefresh(dir, { refreshFn: async () => { await gate.promise; return { ok: false, error: 'falló' }; }, ...fakeTimers() });
  const app = createApp({ dataDir: dir, refresher });
  const server = await new Promise(r => { const s = app.listen(0, '127.0.0.1', () => r(s)); });
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    assert.equal((await fetch(`${base}/api/refresh`, { method: 'POST' })).status, 202);
    assert.equal((await fetch(`${base}/api/refresh`, { method: 'POST' })).status, 409);
    let st = await (await fetch(`${base}/api/status`)).json();
    assert.equal(st.refreshing, true);
    assert.equal(st.scryfall, '2026-11-01');
    assert.equal(st.dataDir, dir);
    gate.resolve();
    await refresher.done();
    st = await (await fetch(`${base}/api/status`)).json();
    assert.equal(st.refreshing, false);
    assert.equal(st.lastError, 'falló');
    assert.match(st.lastRun, /^\d{4}-/);
  } finally {
    server.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('defaultDownload: guarda cada fuente en raw/ con User-Agent', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'forja-dl-'));
  const seen = [];
  const fetchFn = async (url, opts) => {
    seen.push({ url, ua: opts.headers['User-Agent'], signal: opts.signal instanceof AbortSignal });
    return new Response(`contenido de ${url}`);
  };
  const files = await defaultDownload(dir, { fetchFn });
  assert.deepEqual(Object.keys(files).sort(), ['ck', 'manifest', 'oracle', 'spellbook', 'tags']);
  for (const [k, f] of Object.entries(files)) {
    assert.equal(path.dirname(f), dir);
    assert.equal(fs.readFileSync(f, 'utf8'), `contenido de ${SOURCES[k].url}`);
  }
  assert.equal(seen.length, 5);
  assert.ok(seen.every(s => s.ua === 'Forja/1.0' && s.signal));
  fs.rmSync(dir, { recursive: true, force: true });
});

test('defaultDownload: HTTP no OK => error con la URL', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'forja-dl-'));
  const fetchFn = async () => new Response('no', { status: 404 });
  await assert.rejects(defaultDownload(dir, { fetchFn }), /404.*manifest\.json/);
  fs.rmSync(dir, { recursive: true, force: true });
});
