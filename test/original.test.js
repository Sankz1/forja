import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

const mem = new Map();
globalThis.localStorage = { getItem: k => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)), removeItem: k => mem.delete(k) };
const { setOriginal, getOriginal, ensureOriginal, isModified, revertToOriginal } = await import('../web/src/original.js');

beforeEach(() => mem.clear());
const st = text => ({ deckText: text, undo: [], adds: new Set([1]), cuts: new Set([2]), cmdOverride: [5], plan: { x: 1 } });

test('setOriginal / getOriginal persisten en localStorage', () => {
  assert.equal(getOriginal(), null);
  setOriginal('1 Sol Ring');
  assert.equal(getOriginal(), '1 Sol Ring');
  assert.equal(mem.get('forja:original'), '1 Sol Ring');
});

test('ensureOriginal solo fija si no hay uno guardado', () => {
  ensureOriginal('A'); ensureOriginal('B');
  assert.equal(getOriginal(), 'A');
});

test('isModified ignora espacios y saltos de línea de Windows', () => {
  assert.equal(isModified('x'), false);   // sin original
  setOriginal('1 Sol Ring\r\n1 Arcane Signet\n');
  assert.equal(isModified('1 Sol Ring\n1 Arcane Signet'), false);
  assert.equal(isModified('  1 Sol Ring  \n\n1 Arcane Signet  '), false);
  assert.equal(isModified('1 Sol Ring\n1 Mind Stone'), true);
});

test('revertToOriginal: restaura, guarda la mejorada para deshacer y limpia cambios pendientes', () => {
  setOriginal('ORIGINAL');
  const s = st('MEJORADA');
  const prev = revertToOriginal(s);
  assert.equal(prev, 'MEJORADA');
  assert.equal(s.deckText, 'ORIGINAL');
  assert.deepEqual(s.undo, ['MEJORADA']);
  assert.equal(s.adds.size + s.cuts.size, 0);
  assert.equal(s.cmdOverride, null);
  assert.equal(mem.get('forja:deck'), 'ORIGINAL');
  assert.equal(getOriginal(), 'ORIGINAL');
});

test('revertToOriginal sin original no hace nada', () => {
  const s = st('MEJORADA');
  assert.equal(revertToOriginal(s), null);
  assert.equal(s.deckText, 'MEJORADA');
  assert.equal(s.adds.size, 1);
});
