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

// ---- Coherencia de tierras: un solo criterio por mazo ----
// rampa: mazo con mucha rampa barata (recomendación baja, < 35)
const withLands = (n, rampa) => {
  let t = deckText().replace('36 Forest', n + ' Forest');
  if (rampa) for (let k = 0; k < 10; k++) t = t.replace('1 Relleno Mazo ' + k + '\n', '1 Rampa Ligera ' + k + '\n');
  return E.parse(t);
};
test('tierras: el mazo de rampa barata recomienda menos de 35 (caso real que se contradecía)', () => {
  assert.ok(E.analyze(withLands(33, true), { bracket: 3 }).landRec < 35);
});
test('tierras: el rango del medidor sale de la recomendación del mazo', () => {
  for (const n of [30, 33, 35, 36, 38, 41]) for (const plan of [null, ramp]) for (const rampa of [false, true]) {
    const r = E.analyze(withLands(n, rampa), { bracket: 3, plan });
    const L = r.roles.land;
    assert.ok(L.min <= r.landRec && r.landRec <= L.max, `n=${n} rec=${r.landRec} rango=${L.min}-${L.max}`);
    assert.equal(L.st, L.n < L.min ? 'low' : L.n > L.max ? 'high' : 'ok');
  }
});

test('tierras: pros/contras no se contradicen', () => {
  for (const n of [30, 33, 35, 36, 38, 41]) for (const rampa of [false, true]) {
    const r = E.analyze(withLands(n, rampa), { bracket: 3 });
    const lines = [...E.prosCons(r).pros, ...E.prosCons(r).cons].filter(s => /tierra/i.test(s));
    const ok = lines.some(s => /^Tierras en rango/.test(s));
    const off = lines.some(s => /sugerimos|Faltan tierras|Exceso de tierras/.test(s));
    assert.ok(!(ok && off), lines.join(' | '));
    assert.ok(lines.every(s => !/\d+–\d+/.test(s) || s.includes(String(r.landRec - 1)) ), lines.join(' | '));
  }
});

// ---- El plan automático ajusta las tierras al rango del mazo ----
const landsN = (r, p) => {
  const isL = i => E.isLand(i);
  let n = r.roles.land.n;
  p.steps.forEach(s => { if (s.add >= 0 && isL(s.add)) n++; if (s.cut >= 0 && isL(s.cut)) n -= r.qty.get(s.cut) || 1; });
  return n;
};
test('autoPlan: faltan tierras → añade no básicas de tus colores hasta el mínimo, sin cortar tierras', () => {
  const r = E.analyze(withLands(30), { bracket: 3 });
  assert.equal(r.roles.land.st, 'low');
  const p = E.autoPlan(r, {});
  const ls = p.steps.filter(s => s.kind === 'land');
  assert.ok(ls.length > 0);
  assert.ok(ls.every(s => E.isLand(s.add) && !(E.cards[s.add][C.TB] & E.T.basic) && (E.cards[s.add][C.PROD] & r.ci)));
  assert.ok(ls.every(s => s.cut < 0 || !E.isLand(s.cut)));
  assert.match(ls[0].why, /^faltan tierras \(\d+ de \d+–\d+\)$/);
  assert.ok(landsN(r, p) >= r.roles.land.min, 'tierras finales ' + landsN(r, p));
  assert.ok(!p.steps.some(s => s.add === E.find('Tierra Azul')));
});

test('autoPlan: tierras dentro del presupuesto por carta', () => {
  const r = E.analyze(withLands(30), { bracket: 3 });
  const p = E.autoPlan(r, { perCard: 0.45 });   // 45 centavos: solo Tierra Fuera 0..5
  const ls = p.steps.filter(s => s.kind === 'land');
  assert.ok(ls.length > 0);
  assert.ok(ls.every(s => E.priceOf(s.add) <= 45));
});

test('autoPlan: sobran tierras → corta no básicas poco jugadas y nunca básicas', () => {
  let t = deckText();
  for (let k = 0; k < 6; k++) t = t.replace('1 Relleno Mazo ' + k + '\n', '1 Tierra Mazo ' + k + '\n');   // 42 tierras
  const r = E.analyze(E.parse(t), { bracket: 3 });
  assert.equal(r.roles.land.st, 'high');
  const p = E.autoPlan(r, {});
  const ls = p.steps.filter(s => s.kind === 'land');
  assert.ok(ls.length > 0);
  assert.ok(ls.every(s => E.isLand(s.cut) && !(E.cards[s.cut][C.TB] & E.T.basic)));
  assert.ok(ls.every(s => s.add < 0 || !E.isLand(s.add)));
  assert.match(ls[0].why, /^sobran tierras \(\d+ de \d+–\d+\)$/);
  assert.ok(landsN(r, p) <= r.roles.land.max, 'tierras finales ' + landsN(r, p));
});

test('autoPlan: tierras en rango → sin pasos de tierras', () => {
  const r = E.analyze(withLands(37), { bracket: 3 });
  assert.equal(r.roles.land.st, 'ok');
  assert.ok(!E.autoPlan(r, {}).steps.some(s => s.kind === 'land'));
});
