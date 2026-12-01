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

// ---- Tarea 3: temas ----
const id = n => E.find(n);
const themeDoc = entries => ({ decks: 1000, cards: entries.map(([n, incl, syn]) => [n, Math.round(incl * 1000), 1000, syn]) });
const themePlan = (entries, name = 'Clones') => ({ kind: 'theme', id: 'clones', name, score: E.themeScore(themeDoc(entries)) });
const TEMA = [...Array(6)].map((_, k) => ['Tema Fuera ' + k, 0.6 - k * 0.05, 0.4]).concat([['Tema Cara', 0.9, 0.5], ['Tema Azul', 0.9, 0.5], ['Tema Prohibida', 0.9, 0.5], ['Tema GC', 0.9, 0.5]]);

test('themeScore descarta desconocidas y va de 0 a 1', () => {
  const m = E.themeScore(themeDoc([['No Existe', 0.5, 0.5], ['Tema Fuera 0', 0.5, 0.5]]));
  assert.equal(m.size, 1);
  const v = m.get(id('Tema Fuera 0'));
  assert.ok(v > 0 && v <= 1);
  assert.ok(Math.abs(v - (0.6 * 0.5 + 0.4 * 0.5)) < 1e-9);
  assert.equal(m.incl.get(id('Tema Fuera 0')), 0.5);
});

test('tema protege del corte y marca lo de fuera del tema', () => {
  const worst = E.cutCandidates(rep(), 5)[0].i;
  const r = rep(themePlan([[E.cards[worst][C.N], 1, 1]]));
  const c = E.cutCandidates(r, 5);
  assert.ok(!c.some(x => x.i === worst));
  assert.ok(c.some(x => x.why.includes('fuera del tema Clones')));
});

test('themeSuggest respeta identidad, prohibidas, presupuesto y Game Changers', () => {
  const r3 = E.analyze(parsed, { bracket: 3, plan: themePlan(TEMA) });
  const names = l => l.map(x => E.cards[x.i][C.N]);
  const all = names(E.themeSuggest(r3, 20, {}));
  assert.ok(!all.includes('Tema Azul') && !all.includes('Tema Prohibida'));
  assert.ok(all.includes('Tema GC') && all.includes('Tema Cara'));
  assert.equal(all[0], 'Tema Cara');
  assert.ok(!names(E.themeSuggest(r3, 20, { budget: 10 })).includes('Tema Cara'));
  const r2 = E.analyze(parsed, { bracket: 2, plan: themePlan(TEMA) });
  assert.ok(!names(E.themeSuggest(r2, 20, {})).includes('Tema GC'));
  assert.deepEqual(E.themeSuggest(rep(), 5, {}), []);
  assert.ok(E.themeSuggest(r3, 20, {}).every(x => x.incl > 0 && x.score > 0));
});

test('autoPlan con tema: hasta 4 pasos, dentro de presupuesto y de maxSwaps', () => {
  const r = rep(themePlan(TEMA));
  const p = E.autoPlan(r, {});
  const th = p.steps.filter(s => s.kind === 'theme');
  assert.ok(th.length >= 1 && th.length <= 4);
  assert.match(th[0].why, /^tema Clones: en el \d+ % de esos mazos$/);
  const tight = E.autoPlan(r, { total: 3 });
  assert.ok(tight.spent <= 300);
  assert.ok(E.autoPlan(r, { maxSwaps: 2 }).steps.length <= 2);
});

test('ramp: autoPlan no corta rampa y añade rampa', () => {
  const p = E.autoPlan(rep(ramp), {});
  assert.ok(p.steps.length > 0);
  assert.ok(p.steps.every(s => s.cut < 0 || !(E.cards[s.cut][C.ROLES] & E.R.ramp)));
  assert.ok(p.steps.some(s => s.add >= 0 && (E.cards[s.add][C.ROLES] & E.R.ramp)));
  assert.ok(!E.cutCandidates(rep(ramp), 60).some(x => E.cards[x.i][C.ROLES] & E.R.ramp));
});
