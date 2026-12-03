import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startDeck, routeFor } from '../web/src/first-run.js';

test('startDeck: sin lista guardada empieza vacía (no la de ejemplo)', () => {
  assert.equal(startDeck(null), '');
  assert.equal(startDeck('   \n'), '');
  assert.equal(startDeck('1 Sol Ring'), '1 Sol Ring');
});

test('routeFor: sin cartas siempre va a Lista; con cartas respeta la vista', () => {
  for (const h of ['', 'mazo', 'mejoras', 'resumen', 'xyz']) assert.equal(routeFor(h, false), 'lista');
  assert.equal(routeFor('mejoras', true), 'mejoras');
  assert.equal(routeFor('', true), 'mazo');
  assert.equal(routeFor('xyz', true), 'mazo');
});

test('lista vacía: sin aviso de comandante hasta que haya cartas', async () => {
  const { needsCmdNote } = await import('../web/src/first-run.js');
  assert.equal(needsCmdNote(0, 0), false);
  assert.equal(needsCmdNote(5, 0), true);
  assert.equal(needsCmdNote(5, 1), false);
});

test('contador en vivo: suma cantidades y salta cabeceras, vacías y comentarios', async () => {
  const { quickCount } = await import('../web/src/first-run.js');
  assert.equal(quickCount(''), 0);
  assert.equal(quickCount('Commander\n1 Miirym, Sentinel Wyrm\n\nDeck\n1 Sol Ring\n36 Forest\n// tierras\n2x Island\nSideboard:\nLightning Bolt'), 41);
  assert.equal(quickCount('Sol Ring\nArcane Signet'), 2);
});
