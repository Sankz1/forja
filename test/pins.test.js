import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import E from '../web/src/engine.js';
import { makeDb, deckText } from './helpers/mini-cards.js';

const mem = new Map();
globalThis.localStorage = { getItem: k => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)), removeItem: k => mem.delete(k) };
const { getPins, togglePin, pinSet, pinsKeyOf } = await import('../web/src/pins.js');
const { planStale } = await import('../web/src/gameplan.js');

E.init(makeDb().cards, { combos: [], features: [] });
beforeEach(() => mem.clear());

test('togglePin: protege y desprotege por comandante', () => {
  assert.deepEqual(getPins('miirym'), []);
  assert.equal(togglePin('miirym', 'Spark Double'), true);
  assert.deepEqual(getPins('miirym'), ['Spark Double']);
  assert.deepEqual(getPins('otro'), []);
  assert.equal(togglePin('miirym', 'Spark Double'), false);
  assert.deepEqual(getPins('miirym'), []);
  assert.equal(mem.has('forja:pins:miirym'), false);
});

test('getPins: JSON corrupto o slug vacío = lista vacía', () => {
  mem.set('forja:pins:x', '{no es json');
  assert.deepEqual(getPins('x'), []);
  mem.set('forja:pins:y', '{"a":1}');
  assert.deepEqual(getPins('y'), []);
  assert.deepEqual(getPins(''), []);
  assert.equal(togglePin('', 'Sol Ring'), false);
});

test('pinSet: nombres a índices; los que no existen se ignoran pero siguen guardados', () => {
  togglePin('s', 'Relleno Mazo 0'); togglePin('s', 'Carta Que No Existe');
  const set = pinSet(E, 's');
  assert.deepEqual([...set], [E.find('Relleno Mazo 0')]);
  assert.equal(getPins('s').length, 2);
  assert.equal(pinsKeyOf('s'), 'Carta Que No Existe|Relleno Mazo 0');
});

test('planStale: cambia si cambian las protegidas', () => {
  const s = { gameplan: null, cmdSyn: null, pinsKey: '' };
  s.rep = E.analyze(E.parse(deckText()), { bracket: 3, pinsKey: '' });
  assert.equal(planStale(s), false);
  s.pinsKey = 'Relleno Mazo 0';
  assert.equal(planStale(s), true);
  s.rep = E.analyze(E.parse(deckText()), { bracket: 3, pinsKey: s.pinsKey });
  assert.equal(planStale(s), false);
});
