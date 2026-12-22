// Reglas de Commander Brackets (beta) tras la actualización oficial del 14-12-2026:
// B1 Exhibition, B2 Battlecruiser, B3 Clash, B4 High-Power, B5 Unlimited.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import E from '../web/src/engine.js';
import { makeDb, deckText } from './helpers/mini-cards.js';

const db = makeDb();
const cards = db.cards.cards;
const add = (name, { mv = 2, tb = 4, roles = 0, flags = 0 } = {}) => { cards.push([name, mv, tb, 16, '00001', 500, flags, roles, 100, 0, '', -1, '', '', 0]); return cards.length - 1; };
// Maná rápido Game Changer (categoría oficial) y Game Changers normales
const FAST = ['Mana Vault', 'Chrome Mox', 'Mox Diamond', 'Ancient Tomb'];
FAST.forEach(n => add(n, { mv: 1, flags: 1, roles: 1 }));
for (let k = 0; k < 7; k++) add('GC Normal ' + k, { flags: 1, roles: 2 });
add('Turno Extra A', { tb: 32, roles: 512 });
add('Turno Extra B', { tb: 32, roles: 512 });
add('Pieza Combo A', { mv: 4, tb: 1 });
add('Pieza Combo B', { mv: 4, tb: 1 });
add('Pieza Tres A', { mv: 2, tb: 1 });
add('Pieza Tres B', { mv: 2, tb: 1 });
add('Pieza Tres C', { mv: 2, tb: 1 });
const idx = n => cards.findIndex(c => c[0] === n);
db.combos.features = ['Infinite damage', 'Win the game'];
db.combos.combos = [
  ['c2', [idx('Pieza Combo A'), idx('Pieza Combo B')], 'P', 1000, 8, [0], 0, []],
  ['c3', [idx('Pieza Tres A'), idx('Pieza Tres B'), idx('Pieza Tres C')], 'P', 900, 6, [1], 0, []]
];
E.init(db.cards, db.combos);

// Mazo base de 100 con las últimas cartas de relleno cambiadas por las indicadas
function deck(extra) {
  const lines = deckText().split('\n');
  let k = 23;
  extra.forEach(n => { const at = lines.indexOf('1 Relleno Mazo ' + k--); lines[at] = '1 ' + n; });
  return E.parse(lines.join('\n'));
}
const check = (r, k) => r.checks.find(c => c.k === k);
const an = (extra, bracket) => E.analyze(deck(extra), { bracket });

test('límite de Game Changers por bracket: 0 / 0 / 3 / 6 / sin límite', () => {
  assert.equal(an([], 1).gcMax, 0);
  assert.equal(an([], 2).gcMax, 0);
  assert.equal(an([], 3).gcMax, 3);
  assert.equal(an([], 4).gcMax, 6);
  assert.equal(an([], 5).gcMax, Infinity);
  const six = ['GC Normal 0', 'GC Normal 1', 'GC Normal 2', 'GC Normal 3', 'GC Normal 4', 'GC Normal 5'];
  assert.equal(check(an(six, 4), 'gc').st, 'ok');
  assert.equal(check(an([...six, 'GC Normal 6'], 4), 'gc').st, 'bad');
  assert.equal(check(an(six.slice(0, 4), 3), 'gc').st, 'bad');
});

test('B3 Clash: ningún Game Changer de maná rápido', () => {
  const r = an(['Mana Vault', 'GC Normal 0'], 3);
  assert.deepEqual(r.fast, [idx('Mana Vault')]);
  assert.equal(r.fastMax, 0);
  assert.equal(check(r, 'fast').st, 'bad');
  assert.equal(check(an(['GC Normal 0', 'GC Normal 1', 'GC Normal 2'], 3), 'fast').st, 'ok');
});

test('B4 High-Power: hasta 3 de los 6 Game Changers pueden ser maná rápido', () => {
  assert.equal(check(an(FAST.slice(0, 3), 4), 'fast').st, 'ok');
  assert.equal(check(an(FAST, 4), 'fast').st, 'bad');
  assert.equal(an([], 4).fastMax, 3);
});

test('gcAdvice y plan automático recortan el maná rápido sobrante', () => {
  const r = an(['Mana Vault', 'GC Normal 0'], 3);
  const g = E.gcAdvice(r, {});
  assert.equal(g.mode, 'cut');
  assert.equal(g.over, 1);
  assert.equal(g.list[0], idx('Mana Vault'));
  const p = E.autoPlan(r, {});
  assert.ok(p.steps.some(s => s.cut === idx('Mana Vault') && s.kind === 'rule'));
  // con cupo de GC pero sin cupo de maná rápido no se sugiere maná rápido
  assert.ok(!g.list.includes(idx('Chrome Mox')));
  const add = E.gcAdvice(an(['GC Normal 0'], 3), {});
  assert.equal(add.mode, 'add');
  assert.ok(!add.list.some(i => FAST.includes(cards[i][0])));
});

test('combos de 2 cartas: prohibidos en B1-B3 aunque sean tardíos, libres en B4', () => {
  const two = ['Pieza Combo A', 'Pieza Combo B'];
  const r3 = an(two, 3);
  assert.equal(r3.included[0].b3.st, 'bad');
  assert.equal(check(r3, 'combo').st, 'bad');
  assert.equal(check(an(two, 2), 'combo').st, 'bad');
  const r4 = an(two, 4);
  assert.equal(r4.included[0].b3.st, 'ok');
  assert.equal(check(r4, 'combo').st, 'ok');
  assert.ok(!E.autoPlan(r4, {}).steps.some(s => s.kind === 'rule'), 'B4 no fuerza cortes de combo');
  assert.equal(an(['Pieza Tres A', 'Pieza Tres B', 'Pieza Tres C'], 3).included[0].b3.st, 'ok');
});

test('turnos extra: uno vale en B1-B3, dos no; en B4 sin límite', () => {
  // el mazo base lleva conjuros de recursión: un solo turno extra queda en aviso, nunca roto
  assert.notEqual(check(an(['Turno Extra A'], 3), 'extra').st, 'bad');
  assert.notEqual(check(an(['Turno Extra A'], 1), 'extra').st, 'bad');
  assert.equal(check(an(['Turno Extra A', 'Turno Extra B'], 3), 'extra').st, 'bad');
  assert.equal(check(an(['Turno Extra A', 'Turno Extra B'], 4), 'extra').st, 'ok');
});

test('destrucción masiva de tierras: prohibida hasta B4, libre en B5', () => {
  assert.equal(check(an(['MLD Mazo'], 4), 'mld').st, 'bad');
  assert.equal(check(an(['MLD Mazo'], 5), 'mld').st, 'ok');
});

test('estimación del bracket real con las reglas nuevas', () => {
  assert.equal(an([], 3).est, 2);
  assert.equal(an(['GC Normal 0'], 3).est, 3);
  assert.equal(an(['Mana Vault'], 3).est, 4);
  assert.equal(an(['Pieza Combo A', 'Pieza Combo B'], 3).est, 4);
  assert.equal(an(['Turno Extra A', 'Turno Extra B'], 3).est, 4);
  assert.equal(an(['MLD Mazo'], 3).est, 5);
  assert.equal(an(FAST, 3).est, 5);
});

test('nombres oficiales de los brackets', () => {
  assert.deepEqual([1, 2, 3, 4, 5].map(b => E.BRACKETS[b].name), ['Exhibition', 'Battlecruiser', 'Clash', 'High-Power', 'Unlimited']);
});
