import 'fake-indexeddb/auto';
import { test } from 'node:test';
import assert from 'node:assert/strict';

const { dataIsOld, pollStep } = await import('../web/src/ui/sidebar.js');

const NOW = Date.parse('2026-11-30T12:00Z');
const watch = (o = {}) => ({ builtAtLoad: 'B1', lastRun: null, auto: true, seen: false, until: NOW + 120000, ...o });

test('dataIsOld: misma regla que needsRefresh (> 24 h o sin fecha)', () => {
  assert.equal(dataIsOld({ built: '2026-11-29T11:00Z' }, NOW), true);
  assert.equal(dataIsOld({ built: '2026-11-30T00:19Z' }, NOW), false);
  assert.equal(dataIsOld({}, NOW), true);
});

test('auto: datos viejos sin refresco aún → espera; el refresco empieza → sigue; termina con built nuevo → recargar', () => {
  const w = watch();
  assert.equal(pollStep({ built: 'B1', refreshing: false }, w, NOW + 5000), 'wait');
  assert.equal(pollStep({ built: 'B1', refreshing: true }, w, NOW + 10000), 'wait');
  assert.equal(pollStep({ built: 'B2', refreshing: false }, w, NOW + 60000), 'reload');
});

test('auto: el refresco empieza y acaba entre dos sondeos (lastRun cambia) → no espera más', () => {
  assert.equal(pollStep({ built: 'B2', refreshing: false, lastRun: 'x' }, watch(), NOW + 5000), 'reload');
  assert.equal(pollStep({ built: 'B1', refreshing: false, lastRun: 'x', lastError: 'sin red' }, watch(), NOW + 5000), 'error');
  assert.equal(pollStep({ built: 'B1', refreshing: false, lastRun: 'x' }, watch(), NOW + 5000), 'quiet');
});

test('auto: ~2 min sin que empiece ningún refresco → para en silencio', () => {
  assert.equal(pollStep({ built: 'B1', refreshing: false }, watch(), NOW + 121000), 'quiet');
});

test('manual: al terminar sin cambios avisa "ya al día"', () => {
  assert.equal(pollStep({ built: 'B1', refreshing: false }, watch({ auto: false, seen: true }), NOW + 5000), 'same');
});

test('índice: Lista encabeza el menú, luego Mazo', async () => {
  const { NAV } = await import('../web/src/ui/sidebar.js');
  assert.deepEqual(NAV.slice(0, 2).map(x => x[0]), ['lista', 'mazo']);
});

test('logo: lleva a Lista', async () => {
  const src = (await import('node:fs')).readFileSync(new URL('../web/src/ui/sidebar.js', import.meta.url), 'utf8');
  assert.match(src, /class="logo" href="#lista"/);
});

test('barra inferior (móvil): Lista, Mazo, Mejoras, Resumen y Más', async () => {
  const { tabbarHtml } = await import('../web/src/ui/sidebar.js');
  const h = tabbarHtml();
  assert.deepEqual([...h.matchAll(/data-tab="(\w+)"/g)].map(m => m[1]), ['lista', 'mazo', 'mejoras', 'resumen']);
  assert.match(h, /id="moreBtn"[^>]*aria-controls="sideBody"/);
  assert.match(h, /aria-label="Secciones principales"/);
});
