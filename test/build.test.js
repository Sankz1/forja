import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { classify } from '../server/build/classify.js';
import { buildData, readTimestamp } from '../server/build/build.js';

const FIX = path.join(import.meta.dirname, 'fixtures', 'oracle-sample.jsonl');
const oracleCards = fs.readFileSync(FIX, 'utf8').trim().split('\n').map(l => JSON.parse(l));
const card = name => oracleCards.find(c => c.name === name);
const oid = name => card(name).oracle_id;

// Igual que build.py: texto de las caras si no hay oracle_text global
const textOf = c => (c.card_faces?.length && !c.oracle_text) ? c.card_faces.map(f => f.oracle_text ?? '').join('\n') : (c.oracle_text || '');
const roles = name => { const c = card(name); return classify(c, c.type_line.split(' // ')[0], textOf(c)); };
const R = { ramp: 1, draw: 2, removal: 4, wipe: 8, counter: 16, protection: 32, recursion: 64, tutor: 128, mld: 256, extra: 512 };
const has = (b, k) => (b & R[k]) !== 0;

test('classify sin Tagger: roles por regex', () => {
  assert.ok(has(roles('Sol Ring'), 'ramp'));
  assert.ok(has(roles('Rhystic Study'), 'draw'));
  const deluge = roles('Toxic Deluge');
  assert.ok(has(deluge, 'wipe'));
  assert.ok(!has(deluge, 'removal'));
  assert.ok(has(roles('Armageddon'), 'mld'));
  assert.ok(has(roles('Counterspell'), 'counter'));
  assert.ok(has(roles('Demonic Tutor'), 'tutor'));
  const cultivate = roles('Cultivate');
  assert.ok(has(cultivate, 'ramp'));
  assert.ok(!has(cultivate, 'tutor'));
  assert.ok(has(roles('Time Warp'), 'extra'));
  assert.ok(!has(roles('Command Tower'), 'ramp'));
  assert.ok(has(roles('Swords to Plowshares'), 'removal'));
  assert.ok(has(roles('Animate Dead'), 'recursion'));
  assert.ok(has(roles('Lightning Greaves'), 'protection'));
});

const gz = (dir, name, content) => { const p = path.join(dir, name); fs.writeFileSync(p, zlib.gzipSync(content)); return p; };
const variant = (id, names, extra = {}) => ({
  id, status: 'OK', legalities: { commander: true }, popularity: 100, bracketTag: 'R', manaValueNeeded: null,
  uses: names.map(n => ({ card: { name: n, oracleId: oid(n) }, mustBeCommander: false })),
  requires: [], produces: [{ feature: { name: 'Infinite mana' } }], ...extra
});

function setup({ tags, ck } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'forja-build-'));
  const spellbook = {
    timestamp: '2026-11-29T10:00:00Z',
    variants: [
      variant('1-2', ['Muldrotha, the Gravetide', 'Animate Dead'], { description: 'Cast Animate Dead\nLoop it', easyPrerequisites: 'All cards on the battlefield', notablePrerequisites: 'Muldrotha is your commander', requires: [{}], produces: [{ feature: { name: 'Infinite ETB' } }, { feature: { name: 'Infinite mana' } }] }),
      variant('3-4', ['Thrasios, Triton Hero', 'Sol Ring']),
      variant('5', ['Sol Ring', 'Counterspell'], { status: 'NW' }),
      variant('6', ['Sol Ring', 'Counterspell', 'Time Warp'], { popularity: 7 }),
      { ...variant('7', ['Sol Ring']), uses: [{ card: { name: 'Desconocida', oracleId: 'no-existe' } }] }
    ]
  };
  spellbook.variants[1].uses[0].mustBeCommander = true;
  return {
    dir,
    oraclePath: gz(dir, 'oracle.jsonl.gz', fs.readFileSync(FIX)),
    spellbookPath: gz(dir, 'spellbook.json.gz', JSON.stringify(spellbook)),
    tagsPath: tags && gz(dir, 'tags.jsonl.gz', tags.map(t => JSON.stringify(t)).join('\n') + '\n'),
    ckPath: ck && gz(dir, 'ck.json.gz', JSON.stringify(ck))
  };
}

test('buildData: cartas, textos y combos con la forma de build.py', async () => {
  const s = setup();
  const { cardsJson, textsJson, combosJson } = await buildData({ ...s, scryfall: '2026-11-29' });
  assert.equal(cardsJson.v, 2);
  assert.equal(cardsJson.scryfall, '2026-11-29');
  assert.equal(cardsJson.spellbook, '2026-11-29T10:00:00Z');
  assert.equal(cardsJson.cardkingdom, '');
  assert.equal(cardsJson.tagger, false);
  assert.match(cardsJson.built, /^\d{4}-\d\d-\d\dT\d\d:\d\dZ$/);
  assert.equal(cardsJson.cards.length, 15);
  assert.equal(textsJson.length, 15);
  const row = n => cardsJson.cards.find(c => c[0] === n);
  for (const r of cardsJson.cards) { assert.equal(r.length, 15); assert.equal(typeof r[14], "number"); }

  const mul = row('Muldrotha, the Gravetide');
  assert.ok(mul[2] & 1024, 'Muldrotha canCmd');
  assert.ok(mul[2] & 256 && mul[2] & 1, 'legendaria criatura');
  assert.equal(mul[3], 2 | 4 | 16); // UBG
  assert.equal(mul[4], '01101');
  const thr = row('Thrasios, Triton Hero');
  assert.ok(thr[2] & 2048, 'Thrasios partner');
  assert.equal(thr[8], 2668, 'sin usd: cae a usd_foil');

  const sol = row('Sol Ring');
  assert.deepEqual(sol, ['Sol Ring', 1, 4, 0, '00000', 1, 0, sol[7], 145, 0, '{1}', -1, '', '', 0]);
  assert.equal(mul[12], 'Elemental Avatar', 'tipos de criatura');
  assert.equal(thr[12], 'Merfolk Wizard');
  assert.equal(row('Rhystic Study')[6] & 1, 1, 'game changer');
  assert.equal(row('Swords to Plowshares')[9], 0);
  const tower = row('Command Tower');
  assert.equal(tower[2] & 2, 2);
  assert.equal(tower[9], 31); // produced_mana WUBRG
  const terg = row("Tergrid, God of Fright // Tergrid's Lantern");
  assert.equal(terg[10], '{3}{B}{B}');
  assert.ok(terg[2] & 1024);
  assert.deepEqual(textsJson[cardsJson.cards.indexOf(terg)].slice(2), ['4/5', 'r', 'B']); // datos de la cara frontal

  const ti = cardsJson.cards.indexOf(mul);
  assert.equal(textsJson[ti][0], card('Muldrotha, the Gravetide').type_line);
  assert.equal(textsJson[ti][1], card('Muldrotha, the Gravetide').oracle_text);
  assert.equal(textsJson[ti][2], '6/6');
  assert.equal(textsJson[ti][3], 'm');
  assert.equal(textsJson[ti][4], 'BGU');

  const idx = n => cardsJson.cards.findIndex(c => c[0] === n);
  assert.deepEqual(combosJson.features, ['Infinite ETB', 'Infinite mana']);
  assert.deepEqual(combosJson.combos, [
    ['1-2', [idx('Muldrotha, the Gravetide'), idx('Animate Dead')], 'R', 100, 0, [0, 1], 1, []],
    ['3-4', [idx('Thrasios, Triton Hero'), idx('Sol Ring')], 'R', 100, 0, [1], 0, [0]]
  ]);
});

test('buildData: Tagger sustituye roles y Card Kingdom aporta precio', async () => {
  const tags = [
    { id: 't1', slug: 'ramp', child_ids: ['t2'], taggings: [{ oracle_id: oid('Sol Ring') }] },
    { id: 't2', slug: 'mana-rock', child_ids: [], taggings: [] },
    { id: 't3', slug: 'sweeper', child_ids: [], taggings: [{ oracle_id: oid('Toxic Deluge') }] },
    { id: 't4', slug: 'removal', child_ids: ['t3'], taggings: [{ oracle_id: oid('Toxic Deluge') }] },
    { id: 't5', slug: 'tutor', child_ids: ['t6'], taggings: [{ oracle_id: oid('Demonic Tutor') }] },
    { id: 't6', slug: 'tutor-land-battlefield', child_ids: [], taggings: [{ oracle_id: oid('Cultivate') }] }
  ];
  const ck = {
    meta: { created_at: '2026-11-28T05:00:00Z' },
    data: [
      { name: 'Sol Ring', is_foil: 'false', price_retail: '1.99', qty_retail: 0 },
      { name: 'Sol Ring', is_foil: 'false', price_retail: '2.49', qty_retail: 5 },
      { name: 'Sol Ring', is_foil: 'false', price_retail: '2.29', qty_retail: 3 },
      { name: 'Sol Ring', is_foil: 'true', price_retail: '0.50', qty_retail: 9 },
      { name: 'Counterspell', is_foil: 'false', price_retail: 'n/a', qty_retail: 1 },
      { name: 'Tergrid, God of Fright', is_foil: 'false', price_retail: '19.99', qty_retail: 1 }
    ]
  };
  const s = setup({ tags, ck });
  const { cardsJson } = await buildData({ ...s, scryfall: '' });
  const row = n => cardsJson.cards.find(c => c[0] === n);
  assert.equal(cardsJson.tagger, true);
  assert.equal(cardsJson.cardkingdom, '2026-11-28');
  assert.equal(row('Sol Ring')[11], 229);
  assert.equal(row('Counterspell')[11], -1);
  assert.equal(row("Tergrid, God of Fright // Tergrid's Lantern")[11], 1999);
  assert.equal(row('Sol Ring')[7], R.ramp);
  assert.equal(row('Toxic Deluge')[7], R.wipe); // barrido no cuenta doble como remoción
  assert.equal(row('Demonic Tutor')[7], R.tutor);
  assert.equal(row('Cultivate')[7], R.ramp); // búsqueda de tierras = rampa
  assert.equal(row('Armageddon')[7], roles('Armageddon')); // sin etiquetas: regex intacto
});

test('buildData: precio usd no numérico => -1', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'forja-build-'));
  const lines = oracleCards.map(c => JSON.stringify(c.name === 'Sol Ring' ? { ...c, prices: { usd: 'n/a' } } : c)).join('\n');
  const { cardsJson } = await buildData({
    oraclePath: gz(dir, 'oracle.jsonl.gz', lines),
    spellbookPath: gz(dir, 'spellbook.json.gz', JSON.stringify({ timestamp: 'T', variants: [] }))
  });
  assert.equal(cardsJson.cards.find(c => c[0] === 'Sol Ring')[8], -1);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('readTimestamp: primer valor, sin timestamp y gzip roto rechazan', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'forja-build-'));
  const big = JSON.stringify({ timestamp: '2026-11-29T10:00:00Z', variants: Array.from({ length: 50000 }, (_, i) => ({ id: i, pad: 'x'.repeat(40) })) });
  assert.equal(await readTimestamp(gz(dir, 'big.json.gz', big)), '2026-11-29T10:00:00Z');
  await assert.rejects(readTimestamp(gz(dir, 'none.json.gz', '{"variants":[]}')), /sin timestamp/);
  const broken = path.join(dir, 'broken.json.gz');
  fs.writeFileSync(broken, zlib.gzipSync('{"variants":[1,2,3]}').subarray(0, 15));
  await assert.rejects(readTimestamp(broken));
  fs.rmSync(dir, { recursive: true, force: true });
});

test('readTimestamp: estable al cortar la lectura (sin "Premature close" intermitente)', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'forja-ts-'));
  const f = path.join(dir, 's.json.gz');
  fs.writeFileSync(f, zlib.gzipSync(JSON.stringify({ timestamp: '2026-11-29T00:00:00Z', variants: Array.from({ length: 50 }, (_, i) => ({ id: String(i) })) })));
  const errs = [];
  for (let k = 0; k < 500; k++) { try { assert.equal(await readTimestamp(f), '2026-11-29T00:00:00Z'); } catch (e) { errs.push(e.code || e.message); } }
  assert.deepEqual(errs, []);
});

import { shardOf, SHARDS } from '../shared/combo-shard.js';
test('buildData: pasos de combos repartidos en fragmentos por id', async () => {
  const { comboSteps, combosJson } = await buildData({ ...setup(), scryfall: '2026-11-29' });
  assert.equal(comboSteps.length, SHARDS);
  assert.deepEqual(comboSteps[shardOf('1-2')]['1-2'], ['Cast Animate Dead\nLoop it', 'All cards on the battlefield', 'Muldrotha is your commander']);
  assert.deepEqual(comboSteps[shardOf('3-4')]['3-4'], ['', '', '']);
  const ids = comboSteps.flatMap(o => Object.keys(o)).sort();
  assert.deepEqual(ids, combosJson.combos.map(c => c[0]).sort());
});

test('shardOf: estable y dentro del rango', () => {
  assert.equal(shardOf('1164-1329-2575'), shardOf('1164-1329-2575'));
  for (const id of ['1', '1-2', '99999-1-3']) assert.ok(shardOf(id) >= 0 && shardOf(id) < SHARDS);
});
