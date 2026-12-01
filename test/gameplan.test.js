import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { makeDb, deckText } from './helpers/mini-cards.js';

const mem = new Map();
globalThis.localStorage = { getItem: k => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)), removeItem: k => mem.delete(k) };
const E = (await import('../web/src/engine.js')).default;
const { restorePlan, loadThemes, setPlan } = await import('../web/src/gameplan.js');

const db = makeDb();
E.init(db.cards, db.combos);
const SLUG = 'verde-comandante';
const KEY = 'forja:gameplan:' + SLUG;
const themesDoc = { decks: 10, cards: [], themes: [...Array(10)].map((_, k) => ({ name: 'T' + k, slug: 't' + k, count: k * 10 })) };
const themePage = { decks: 1000, cards: [['Tema Fuera 0', 500, 1000, 0.3]] };
let calls, routes;
const mkState = () => {
  const parsed = E.parse(deckText());
  return { bracket: 3, budget: 0, gameplan: null, gameplanSlug: '', themes: null, plan: { old: true }, rep: E.analyze(parsed, { bracket: 3 }) };
};
beforeEach(() => {
  mem.clear(); calls = [];
  routes = { [`/api/edhrec/${SLUG}/3`]: [200, themesDoc], [`/api/edhrec-theme/${SLUG}/t9`]: [200, themePage] };
  globalThis.fetch = async url => {
    calls.push(String(url));
    const r = routes[String(url)];
    if (r instanceof Error) throw r;
    const [status, body] = r || [404, { missing: true }];
    return { ok: status === 200, status, json: async () => body };
  };
});
const cmds = () => [E.find('Verde Comandante')];

test('restorePlan: objetivo guardado', () => {
  mem.set(KEY, JSON.stringify({ kind: 'goal', id: 'ramp' }));
  const s = mkState();
  restorePlan(s, E, cmds());
  assert.deepEqual(s.gameplan, { kind: 'goal', id: 'ramp' });
  assert.equal(s.gameplanSlug, SLUG);
});

test('restorePlan: tema guardado vuelve sin score', () => {
  mem.set(KEY, JSON.stringify({ kind: 'theme', id: 't9', name: 'T9' }));
  const s = mkState();
  restorePlan(s, E, cmds());
  assert.deepEqual(s.gameplan, { kind: 'theme', id: 't9', name: 'T9', score: null });
});

test('restorePlan: JSON roto, id desconocido o sin comandante → null', () => {
  const s = mkState();
  mem.set(KEY, '{rota'); restorePlan(s, E, cmds()); assert.equal(s.gameplan, null);
  mem.set(KEY, JSON.stringify({ kind: 'goal', id: 'nada' })); restorePlan(s, E, cmds()); assert.equal(s.gameplan, null);
  mem.set(KEY, JSON.stringify({ kind: 'goal', id: 'ramp' })); restorePlan(s, E, []); assert.equal(s.gameplan, null);
});

test('loadThemes: top 8 por count', async () => {
  const s = mkState(); let changed = 0;
  await loadThemes(s, E, { onChange: () => changed++ });
  assert.equal(s.themes.status, 'ok');
  assert.equal(s.themes.slug, SLUG);
  assert.deepEqual(s.themes.list.map(t => t.slug), ['t9', 't8', 't7', 't6', 't5', 't4', 't3', 't2']);
  assert.ok(changed >= 1);
});

test('loadThemes: fetch falla → error; 404 o sin temas → none', async () => {
  const s = mkState();
  routes[`/api/edhrec/${SLUG}/3`] = new Error('red caída');
  await loadThemes(s, E, {}); assert.equal(s.themes.status, 'error');
  routes[`/api/edhrec/${SLUG}/3`] = [404, { missing: true }];
  await loadThemes(s, E, {}); assert.equal(s.themes.status, 'none');
  routes[`/api/edhrec/${SLUG}/3`] = [200, { decks: 1, cards: [], themes: [] }];
  await loadThemes(s, E, {}); assert.equal(s.themes.status, 'none');
});

test('loadThemes: tema guardado que ya no existe → gameplan null y clave borrada', async () => {
  mem.set(KEY, JSON.stringify({ kind: 'theme', id: 'viejo', name: 'Viejo' }));
  const s = mkState(); restorePlan(s, E, cmds());
  await loadThemes(s, E, {});
  assert.equal(s.gameplan, null);
  assert.equal(mem.has(KEY), false);
});

test('loadThemes: tema guardado existente carga su score', async () => {
  mem.set(KEY, JSON.stringify({ kind: 'theme', id: 't9', name: 'T9' }));
  const s = mkState(); restorePlan(s, E, cmds());
  await loadThemes(s, E, {});
  assert.ok(s.gameplan.score instanceof Map);
  assert.ok(s.gameplan.score.get(E.find('Tema Fuera 0')) > 0);
});

test('setPlan: objetivo se guarda y anula el plan automático', async () => {
  const s = mkState();
  await setPlan(s, E, { kind: 'goal', id: 'control' }, {});
  assert.deepEqual(s.gameplan, { kind: 'goal', id: 'control' });
  assert.equal(s.plan, null);
  assert.deepEqual(JSON.parse(mem.get(KEY)), { kind: 'goal', id: 'control' });
  await setPlan(s, E, null, {});
  assert.equal(s.gameplan, null);
  assert.equal(mem.has(KEY), false);
});

test('setPlan tema: score llega y onChange se llama una vez', async () => {
  const s = mkState(); let changed = 0;
  await setPlan(s, E, { kind: 'theme', id: 't9', name: 'T9' }, { onChange: () => changed++ });
  assert.equal(changed, 1);
  assert.ok(s.gameplan.score instanceof Map);
  assert.deepEqual(JSON.parse(mem.get(KEY)), { kind: 'theme', id: 't9', name: 'T9' });
});

test('setPlan tema y luego objetivo antes de la respuesta → manda el objetivo', async () => {
  const s = mkState(); let changed = 0;
  const p = setPlan(s, E, { kind: 'theme', id: 't9', name: 'T9' }, { onChange: () => changed++ });
  await setPlan(s, E, { kind: 'goal', id: 'ramp' }, {});
  await p;
  assert.deepEqual(s.gameplan, { kind: 'goal', id: 'ramp' });
  assert.equal(changed, 0);
});

test('setPlan tema: fallo de red deja el tema sin score y marca error', async () => {
  routes[`/api/edhrec-theme/${SLUG}/t9`] = new Error('red caída');
  const s = mkState(); let changed = 0;
  await setPlan(s, E, { kind: 'theme', id: 't9', name: 'T9' }, { onChange: () => changed++ });
  assert.equal(s.gameplan.score, null);
  assert.equal(s.gameplan.error, true);
  assert.equal(changed, 1);
});

// ---- Revisión final ----
const { planStale } = await import('../web/src/gameplan.js');

test('sin conexión con tema guardado: queda marcado como error, no cargando', async () => {
  mem.set(KEY, JSON.stringify({ kind: 'theme', id: 't9', name: 'T9' }));
  routes[`/api/edhrec/${SLUG}/3`] = new Error('red caída');
  const s = mkState(); restorePlan(s, E, cmds());
  await loadThemes(s, E, {});
  assert.equal(s.themes.status, 'error');
  assert.equal(s.gameplan.error, true);
  assert.equal(mem.has(KEY), true);
});

test('tema guardado fuera del top 8 pero existente: se conserva y se añade su chip', async () => {
  mem.set(KEY, JSON.stringify({ kind: 'theme', id: 't0', name: 'T0' }));
  routes[`/api/edhrec-theme/${SLUG}/t0`] = [200, themePage];
  const s = mkState(); restorePlan(s, E, cmds());
  await loadThemes(s, E, {});
  assert.equal(s.gameplan.id, 't0');
  assert.ok(s.gameplan.score instanceof Map);
  assert.ok(s.themes.list.some(t => t.slug === 't0'));
  assert.equal(mem.has(KEY), true);
});

test('planStale: el análisis no lleva el plan actual', () => {
  const s = mkState();
  assert.equal(planStale(s), false);
  s.gameplan = { kind: 'goal', id: 'ramp' };
  assert.equal(planStale(s), true);
  s.rep = E.analyze(E.parse(deckText()), { bracket: 3, plan: s.gameplan });
  assert.equal(planStale(s), false);
});

// ---- Sinergia con el comandante (EDHREC) sin elegir tema ----
test('loadThemes guarda la sinergia del comandante; planStale si el análisis no la lleva', async () => {
  const s = mkState();
  routes[`/api/edhrec/${SLUG}/3`] = [200, { ...themesDoc, cards: [['Relleno Mazo 0', 8, 10, 0.4]] }];
  await loadThemes(s, E, {});
  assert.equal(s.cmdSyn.slug, SLUG);
  assert.ok(s.cmdSyn.score.get(E.find('Relleno Mazo 0')) > 0);
  assert.equal(planStale(s), true);
  s.rep = E.analyze(E.parse(deckText()), { bracket: 3, synergy: s.cmdSyn.score });
  assert.equal(planStale(s), false);
});

test('loadThemes con error o sin páginas: sin sinergia, y planStale no se queda en true', async () => {
  const s = mkState();
  routes[`/api/edhrec/${SLUG}/3`] = new Error('red caída');
  await loadThemes(s, E, {});
  assert.equal(s.cmdSyn, null);
  assert.equal(planStale(s), false);
});
