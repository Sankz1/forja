import { test } from 'node:test';
import assert from 'node:assert/strict';
import E from '../web/src/engine.js';
import { makeDb, deckText, deckDragon } from './helpers/mini-cards.js';

E.init(makeDb().cards, { combos: [], features: [] });
const id = n => E.find(n);
const dragons = () => E.analyze(E.parse(deckDragon()), { bracket: 3 });

test('tribu: el tipo que nombra el comandante y lleva el mazo', () => {
  const r = dragons();
  assert.equal(r.total, 100);
  assert.deepEqual(r.tribe.types, ['Dragon']);
  assert.ok(r.tribe.n >= 14);
  assert.deepEqual(E.analyze(E.parse(deckText()), { bracket: 3 }).tribe.types, []);
});

test('sinergia: miembros, apoyos y reductores puntúan; relleno genérico no', () => {
  const r = dragons();
  const s = n => (r.syn.get(id(n)) || { s: 0 }).s;
  assert.ok(s('Dragon Mazo 0') >= 0.6);
  assert.ok(s('Apoyo Dragon') > s('Dragon Mazo 0'));
  assert.ok(s('Reductor Dragon') > s('Apoyo Dragon'));
  assert.ok(s('Reductor General') >= 0.5);
  assert.equal(s('Relleno Mazo 0'), 0);
  assert.match(r.syn.get(id('Reductor Dragon')).why, /reductor de coste \(Dragon\)/);
});

test('cortes: ni dragones ni reductores ni apoyos; motivo nunca "sin rol" para reductores', () => {
  const r = dragons();
  const cut = E.cutCandidates(r, 15).map(x => E.cards[x.i][0]);
  assert.ok(!cut.some(n => /^Dragon Mazo|Reductor|Apoyo Dragon/.test(n)), cut.join(', '));
  const p = E.autoPlan(r, {});
  assert.ok(!p.steps.some(st => st.cut >= 0 && /^Dragon Mazo|Reductor|Apoyo/.test(E.cards[st.cut][0])));
});

test('reductores cuentan como rampa', () => {
  const r = dragons();
  assert.ok(r.roles.ramp.list.includes(id('Reductor Dragon')) && r.roles.ramp.list.includes(id('Reductor General')));
  assert.equal(r.roles.ramp.n, 12);
});

test('adiciones: a igual rol, gana la de la tribu', () => {
  const r = dragons();
  assert.equal(E.suggest(r, 'draw', 1)[0], id('Robo Dragon'));
  assert.notEqual(E.suggest(E.analyze(E.parse(deckText()), { bracket: 3 }), 'draw', 1)[0], id('Robo Dragon'));
});

test('EDHREC del comandante: carta muy jugada se protege del corte aunque no sea de la tribu', () => {
  const doc = { decks: 1000, cards: [['Relleno Mazo 0', 800, 1000, 0.5]] };
  const r = E.analyze(E.parse(deckDragon()), { bracket: 3, synergy: E.themeScore(doc) });
  assert.ok(r.syn.get(id('Relleno Mazo 0')).s >= 0.6);
  assert.match(r.syn.get(id('Relleno Mazo 0')).why, /80% de los mazos/);
  assert.ok(!E.cutCandidates(r, 15).some(x => x.i === id('Relleno Mazo 0')));
});

test('los reductores no bajan la recomendación de tierras (no producen maná)', () => {
  const swap = deckDragon().replace('1 Reductor Dragon', '1 Relleno Mazo 9').replace('1 Reductor General', '1 Relleno Mazo 10');
  assert.equal(dragons().landRec, E.analyze(E.parse(swap), { bracket: 3 }).landRec);
});

test('reductor según su alcance: el de criaturas vale en un mazo de criaturas; el de incoloros no (sin incoloros)', () => {
  const r = dragons();
  assert.match(r.syn.get(id('Reductor General')).why, /reductor de coste \(criaturas\)/);
  assert.ok(E.synergyOf(r, id('Reductor Incoloro')).s < 0.6);
});

test('reductor del tipo elegido vale como tribal si el mazo tiene tribu', () => {
  const r = dragons();
  const x = E.synergyOf(r, id('Reductor Elegido'));
  assert.ok(x.s >= 0.9); assert.match(x.why, /tipo elegido/);
  assert.ok(E.synergyOf(E.analyze(E.parse(deckText()), { bracket: 3 }), id('Reductor Elegido')).s < 0.6);
});

// ---------- mecánicas del comandante y del mazo; cartas protegidas ----------
const { deckWith, deckCopy } = await import('./helpers/mini-cards.js');
const copyDeck = (o = {}) => E.analyze(E.parse(deckCopy()), Object.assign({ bracket: 3 }, o));

test('mecánica del comandante: las cartas de copias puntúan 0,75 con motivo', () => {
  const r = copyDeck();
  assert.equal(r.total, 100);
  assert.ok(r.mech.cmd & E.M.copy);
  const x = r.syn.get(id('Copia Mazo 0'));
  assert.ok(x.s >= 0.75, JSON.stringify(x));
  assert.match(x.why, /copias, como Copia Comandante/);
  assert.ok(r.syn.get(id('Ficha Mazo 0')).s >= 0.75);
});

test('mecánica del comandante: ni cortes ni plan tocan las cartas de copias', () => {
  const r = copyDeck();
  assert.ok(!E.cutCandidates(r, 20).some(x => /^Copia Mazo/.test(E.cards[x.i][0])));
  assert.ok(!E.autoPlan(r, {}).steps.some(st => st.cut >= 0 && /^Copia Mazo/.test(E.cards[st.cut][0])));
});

test('mecánica del mazo: 12+ cartas valen 0,6; fichas solo si las tiene el comandante', () => {
  const rc = E.analyze(E.parse(deckWith('Verde Comandante', [['Contador Mazo', 12]])), { bracket: 3 });
  assert.equal(rc.total, 100);
  assert.ok(rc.mech.deck & E.M.counters);
  assert.ok(rc.syn.get(id('Contador Mazo 0')).s >= 0.6);
  const rt = E.analyze(E.parse(deckWith('Verde Comandante', [['Ficha Extra', 12]])), { bracket: 3 });
  assert.equal(rt.mech.deck & E.M.tokens, 0);
  assert.equal((rt.syn.get(id('Ficha Extra 0')) || { s: 0 }).s, 0);
});

test('mecánicas: sin comandante o sin columna MECH no rompe', () => {
  const r = E.analyze(E.parse(deckText().replace('Commander\n1 Verde Comandante\n\n', '')), { bracket: 3, commanders: [] });
  assert.equal(r.mech.cmd, 0);
  const row = E.cards[id('Copia Mazo 5')], keep = row[14];
  row.length = 14;
  try { assert.doesNotThrow(() => copyDeck()); } finally { row[14] = keep; }
});

test('protegidas: no se proponen para cortar salvo corte obligatorio de Bracket', () => {
  const pin = id('Relleno Mazo 0'), mld = id('MLD Mazo');
  assert.ok(E.cutCandidates(copyDeck(), 40).some(x => x.i === pin), 'sin proteger sí es candidata');
  const r = copyDeck({ pins: new Set([pin, mld, id('Tema Fuera 0')]) });
  assert.ok(!E.cutCandidates(r, 40).some(x => x.i === pin));
  assert.ok(!E.autoPlan(r, {}).steps.some(st => st.cut === pin));
  assert.ok(!r.pins.has(id('Tema Fuera 0')), 'solo cartas del mazo');
  const m = E.cutCandidates(r, 40).find(x => x.i === mld);
  assert.ok(m); assert.match(m.why.join(', '), /protegida/);
});

test('protegidas: entre Game Changers de sobra sale primero uno no protegido', () => {
  const a = id('Relleno Mazo 0'), b = id('Relleno Mazo 1');
  const base = copyDeck(); base.gcs = [a, b]; base.gcMax = 1;
  const top = E.gcAdvice(base, {}).list[0];
  const r = copyDeck({ pins: new Set([top]) }); r.gcs = [a, b]; r.gcMax = 1;
  assert.notEqual(E.gcAdvice(r, {}).list[0], top);
});

test('protegidas: en un combo temprano se corta la pieza no protegida', () => {
  const a = id('Relleno Mazo 0'), b = id('Relleno Mazo 1');
  const fake = r => { r.included = [{ cards: [a, b], b3: { st: 'bad' } }]; return r; };
  const cutOf = r => E.autoPlan(r, {}).steps.find(st => /combo temprano/.test(st.why)).cut;
  const first = cutOf(fake(copyDeck()));
  const other = first === a ? b : a;
  assert.equal(cutOf(fake(copyDeck({ pins: new Set([first]) }))), other);
});

test('motivo de corte corto: "poco jugada con <comandante>"', () => {
  const doc = { decks: 1000, cards: [['Relleno Mazo 3', 100, 1000, 0.1]] };
  const r = E.analyze(E.parse(deckDragon()), { bracket: 3, synergy: E.themeScore(doc) });
  const x = E.cutCandidates(r, 40).find(c => c.i === id('Relleno Mazo 3'));
  assert.ok(x, 'es candidata');
  assert.ok(x.why.includes('poco jugada con Dragon Comandante'), x.why.join(' | '));
});
