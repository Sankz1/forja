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
