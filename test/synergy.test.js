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
