import { test } from 'node:test';
import assert from 'node:assert/strict';
import E from '../web/src/engine.js';
import { makeDb, deckText } from './helpers/mini-cards.js';

const db = makeDb();
E.init(db.cards, db.combos);
const C = E.col;
const parsed = E.parse(deckText());
const rep = plan => E.analyze(parsed, plan === undefined ? { bracket: 3 } : { bracket: 3, plan });
const ramp = { kind: 'goal', id: 'ramp' };
const steps = p => p.steps.map(s => [s.cut, s.add]);

test('sin plan = igual que antes', () => {
  const a = rep(), b = rep(null);
  assert.deepEqual(Object.values(b.roles).map(x => [x.k, x.min, x.max, x.st]), Object.values(a.roles).map(x => [x.k, x.min, x.max, x.st]));
  assert.equal(b.landRec, a.landRec);
  assert.deepEqual(steps(E.autoPlan(b, {})), steps(E.autoPlan(a, {})));
  assert.deepEqual(E.cutCandidates(b, 10).map(x => x.i), E.cutCandidates(a, 10).map(x => x.i));
});

test('GOALS: los cuatro objetivos', () => {
  assert.deepEqual(E.GOALS.map(g => [g.id, g.label]), [['ramp', 'Rampa rápida'], ['draw', 'Más robo'], ['control', 'Control'], ['protect', 'Proteger al comandante']]);
});

test('ramp: rampa pasa a low y una tierra menos', () => {
  const base = rep(), r = rep(ramp);
  assert.equal(r.roles.ramp.min, 14);
  assert.equal(r.roles.ramp.max, 18);
  assert.equal(r.roles.ramp.st, 'low');
  assert.ok(base.landRec > 33 && base.landRec <= 40);
  assert.equal(r.landRec, base.landRec - 1);
});

test('ramp: suggest prefiere VM ≤ 2', () => {
  const s = E.suggest(rep(ramp), 'ramp', 6, {});
  assert.equal(s.length, 6);
  assert.ok(s.every(i => E.cards[i][C.MV] <= 2), s.map(i => E.cards[i][C.N]).join(', '));
  // sin plan manda el rango: la rampa pesada sale primero
  assert.ok(E.cards[E.suggest(rep(), 'ramp', 1, {})[0]][C.MV] >= 3);
});

test('control y protect: rangos', () => {
  const c = rep({ kind: 'goal', id: 'control' }).roles;
  assert.deepEqual([c.removal.min, c.removal.max, c.wipe.min, c.wipe.max, c.protection.min, c.protection.max], [10, 14, 3, 5, 5, 9]);
  const p = rep({ kind: 'goal', id: 'protect' }).roles;
  assert.deepEqual([p.protection.min, p.protection.max], [6, 10]);
  const d = rep({ kind: 'goal', id: 'draw' }).roles;
  assert.deepEqual([d.draw.min, d.draw.max], [13, 18]);
});

test('tema sin score no rompe y equivale a sin plan', () => {
  const a = rep(), b = rep({ kind: 'theme', id: 'x', name: 'X', score: null });
  assert.equal(b.landRec, a.landRec);
  assert.deepEqual(steps(E.autoPlan(b, {})), steps(E.autoPlan(a, {})));
  assert.deepEqual(E.cutCandidates(b, 10).map(x => x.i), E.cutCandidates(a, 10).map(x => x.i));
});
