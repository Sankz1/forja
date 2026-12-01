import { test } from 'node:test';
import assert from 'node:assert/strict';
import { subtypesOf, typeRefs } from '../server/build/typal.js';
import { classify, BITS } from '../server/build/classify.js';

test('subtypesOf: tipos de criatura de la cara frontal; cambiaformas = *', () => {
  assert.equal(subtypesOf('Legendary Creature — Dragon Spirit', ''), 'Dragon Spirit');
  assert.equal(subtypesOf('Creature — Elemental // Sorcery — Adventure', ''), 'Elemental');
  assert.equal(subtypesOf('Kindred Instant — Elf', ''), 'Elf');
  assert.equal(subtypesOf('Artifact — Equipment', ''), '');
  assert.equal(subtypesOf('Creature — Shapeshifter', 'Changeling (This card is every creature type.)'), '*');
});

test('typeRefs: tipos que nombra el texto (plurales incluidos), sin el nombre de la carta', () => {
  const all = new Set(['Dragon', 'Elf', 'Elemental', 'Human', 'Wolf', 'Dwarf']);
  assert.equal(typeRefs('Dragon spells you cast cost {1} less to cast.', "Dragonlord's Servant", all), 'Dragon');
  assert.equal(typeRefs('Other Elves and Elementals you control get +1/+1.', 'X', all), 'Elf Elemental');
  assert.equal(typeRefs('Create a 2/2 green Wolf creature token. Wolves you control have trample.', 'X', all), 'Wolf');
  assert.equal(typeRefs('Flying. Dragonlord Atarka deals 5 damage.', 'Dragonlord Atarka', all), '');
  assert.equal(typeRefs('Draw a card.', 'X', all), '');
});

const card = (name, text, tl = 'Creature — Human') => [{ name }, tl, text];
test('classify: reductores de coste para otros hechizos, no autorreducción', () => {
  const red = (n, t, tl) => !!(classify(...card(n, t, tl)) & BITS.reducer);
  assert.ok(red("Dragonlord's Servant", 'Dragon spells you cast cost {1} less to cast.'));
  assert.ok(red('Herald of Kozilek', 'Colorless spells you cast cost {1} less to cast.'));
  assert.ok(red('Goreclaw', 'Creature spells you cast with power 4 or greater cost {2} less to cast.'));
  assert.ok(red('Reductor X', 'The first creature spell you cast each turn costs {2} less to cast.'));
  assert.ok(!red('Ghalta', 'This spell costs {X} less to cast, where X is the total power of creatures you control.'));
  assert.ok(!red('Treasure Cruise', 'Delve. Draw three cards.', 'Sorcery'));
});

import { reducerScope } from '../server/build/typal.js';
test('reducerScope: a qué hechizos aplica el reductor', () => {
  assert.equal(reducerScope('Creature spells you cast cost {2} less to cast.'), '@creature');
  assert.equal(reducerScope('Creature spells you cast with power 4 or greater cost {2} less to cast.'), '@creature');
  assert.equal(reducerScope('Colorless spells you cast cost {1} less to cast.'), '@colorless');
  assert.equal(reducerScope('Artifact spells you cast cost {1} less to cast.'), '@artifact');
  assert.equal(reducerScope('Instant and sorcery spells you cast cost {1} less to cast.'), '@instant');
  assert.equal(reducerScope('Noncreature spells you cast cost {1} less to cast.'), '@noncreature');
  assert.equal(reducerScope('Spells you cast cost {1} less to cast.'), '@any');
  assert.equal(reducerScope('Dragon spells you cast cost {1} less to cast.'), '');
  assert.equal(reducerScope('Whenever this creature attacks, instant and sorcery spells you cast this turn cost {1} less to cast.'), '@instant');
  assert.equal(reducerScope('Creature spells of the chosen type cost {2} less to cast.'), '@chosen');
  assert.equal(reducerScope('Creature spells you cast of the chosen type cost {1} less to cast.'), '@chosen');
  assert.equal(reducerScope('Draw a card.'), '');
});
