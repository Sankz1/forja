import { test } from 'node:test';
import assert from 'node:assert/strict';
import E from '../web/src/engine.js';
import { state } from '../web/src/state.js';
import { makeDb, deckCopy } from './helpers/mini-cards.js';
import { cardRow } from '../web/src/ui/common.js';
import { synLineHtml, pinsPanelHtml } from '../web/src/views/mejoras-syn.js';

E.init(makeDb().cards, { combos: [], features: [] });
const id = n => E.find(n);
const rep = pins => E.analyze(E.parse(deckCopy()), { bracket: 3, pins: new Set(pins || []) });

test('cardRow con pin: botón candado con estado y etiqueta', () => {
  state.rep = rep([id('Relleno Mazo 0')]);
  const on = cardRow(id('Relleno Mazo 0'), { pin: true }), off = cardRow(id('Relleno Mazo 1'), { pin: true });
  assert.match(on, /data-pin="\d+"[^>]*aria-pressed="true"/);
  assert.match(on, /aria-label="Desproteger Relleno Mazo 0"/);
  assert.match(off, /aria-pressed="false"[^>]*aria-label="Proteger Relleno Mazo 1"/);
  assert.doesNotMatch(cardRow(id('Relleno Mazo 1')), /data-pin/);
});

test('línea de sinergia: nombra las mecánicas del comandante', () => {
  const h = synLineHtml(rep(), E);
  assert.match(h, /Sinergia detectada/);
  assert.match(h, /copias/);
  assert.match(h, /fichas/);
});

test('panel Protegidas: lista las protegidas con botón para quitar; vacío si no hay', () => {
  const row = (i, o) => cardRow(i, o);
  state.rep = rep([id('Relleno Mazo 0')]);
  const h = pinsPanelHtml(state.rep, E, row);
  assert.match(h, /Protegidas/);
  assert.match(h, /Relleno Mazo 0/);
  assert.match(h, /data-pin/);
  state.rep = rep();
  assert.equal(pinsPanelHtml(state.rep, E, row), '');
});

test('candado: solo con comandante y no en pasos forzados (reglas o tierras)', async () => {
  const { planPin } = await import('../web/src/views/mejoras-syn.js');
  assert.equal(planPin({ cut: 3, kind: 'cut' }, 'miirym'), true);
  assert.equal(planPin({ cut: 3, kind: 'rule' }, 'miirym'), false);
  assert.equal(planPin({ cut: 3, kind: 'land' }, 'miirym'), false);
  assert.equal(planPin({ cut: 3, kind: 'cut' }, ''), false);
});

test('panel Protegidas: las que ya no están en el mazo se pueden quitar', () => {
  state.rep = rep();
  const h = pinsPanelHtml(state.rep, E, (i, o) => cardRow(i, o), ['Carta Vieja']);
  assert.match(h, /Carta Vieja/);
  assert.match(h, /ya no está en el mazo/);
  assert.match(h, /data-pinname="Carta Vieja"/);
});

test('rol counter en español', async () => {
  const { ROLE_ES } = await import('../web/src/ui/common.js');
  assert.equal(ROLE_ES.counter, 'contrahechizo');
});

test('money: separador de miles y céntimos solo bajo $100', async () => {
  const { money } = await import('../web/src/ui/common.js');
  assert.equal(money(236800), '$2,368');
  assert.equal(money(123456789), '$1,234,568');
  assert.equal(money(3100), '$31.00');
  assert.equal(money(0), '$0.00');
});
