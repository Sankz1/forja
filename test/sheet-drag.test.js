import { test } from 'node:test';
import assert from 'node:assert/strict';
import { shouldDismiss, rubber } from '../web/src/ui/sheet-drag.js';

test('hoja de carta: se cierra por distancia o por un gesto rápido', () => {
  assert.equal(shouldDismiss(300, 0.1, 800), true, '≥ 30% de la altura');
  assert.equal(shouldDismiss(60, 0.9, 800), true, 'flick rápido corto');
  assert.equal(shouldDismiss(60, 0.2, 800), false, 'poco y lento: vuelve');
  assert.equal(shouldDismiss(-40, 2, 800), false, 'hacia arriba nunca cierra');
});

test('hoja de carta: hacia arriba ofrece resistencia (rubber band)', () => {
  assert.equal(rubber(120), 120);
  assert.ok(rubber(-100) > -30 && rubber(-100) < 0);
});
