import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mechanicsOf, MECH } from '../server/build/mechanics.js';

const has = (text, k, name = 'X') => (mechanicsOf(text, name) & MECH[k]) !== 0;

test('mechanicsOf: el comandante Miirym es de copias y fichas', () => {
  const t = "Flying, ward {2}\nWhenever another nontoken Dragon you control enters, create a token that's a copy of it, except the token isn't legendary.";
  assert.ok(has(t, 'copy', 'Miirym, Sentinel Wyrm'));
  assert.ok(has(t, 'tokens', 'Miirym, Sentinel Wyrm'));
});

test('mechanicsOf: clones y copiadores de permanentes son copias', () => {
  const copies = {
    'Spark Double': "You may have this creature enter as a copy of a creature or planeswalker you control, except it enters with an additional +1/+1 counter on it if it's a creature, it enters with an additional loyalty counter on it if it's a planeswalker, and it isn't legendary.",
    'Helm of the Host': "At the beginning of combat on your turn, create a token that's a copy of equipped creature, except the token isn't legendary. That token gains haste.\nEquip {5}",
    'Kiki-Jiki, Mirror Breaker': "Haste\n{T}: Create a token that's a copy of target nonlegendary creature you control, except it has haste. Sacrifice it at the beginning of the next end step.",
    Twinflame: 'Strive — This spell costs {2}{R} more to cast for each target beyond the first.\nChoose any number of target creatures you control. For each of them, create a token that\'s a copy of that creature, except it has haste. Exile those tokens at the beginning of the next end step.',
    'Rite of Replication': "Kicker {5}\nCreate a token that's a copy of target creature. If this spell was kicked, create five of those tokens instead.",
    Clone: 'You may have this creature enter as a copy of any creature on the battlefield.',
    'Sakashima of a Thousand Faces': "You may have Sakashima enter as a copy of another creature you control, except it has Sakashima's other abilities.\nThe \"legend rule\" doesn't apply to permanents you control.\nPartner",
    'Mirror Box': "The \"legend rule\" doesn't apply to permanents you control.\nEach legendary creature you control gets +1/+1.\nEach nontoken creature you control gets +1/+1 for each other creature you control with the same name as that creature."
  };
  for (const [n, t] of Object.entries(copies)) assert.ok(has(t, 'copy', n), n);
});

test('mechanicsOf: copiar hechizos no es copiar permanentes', () => {
  const t = 'Copy target instant or sorcery spell. You may choose new targets for the copy.';
  assert.ok(!has(t, 'copy'));
  assert.ok(has(t, 'spells'));
});

test('mechanicsOf: resto de mecánicas', () => {
  assert.ok(has('Put a +1/+1 counter on target creature.', 'counters'));
  assert.ok(has('Sacrifice a creature: Scry 1.', 'sacrifice'));
  assert.ok(has('Return target creature card from your graveyard to the battlefield.', 'graveyard'));
  assert.ok(has('Exile target creature you control, then return it to the battlefield under its owner\'s control.', 'blink'));
  assert.ok(has('Landfall — Whenever a land you control enters, you gain 1 life.', 'lands'));
  assert.ok(has('Equipped creature gets +2/+2.\nEquip {2}', 'voltron'));
  assert.ok(has('Whenever you cast an instant or sorcery spell, draw a card.', 'spells'));
  assert.ok(has('Whenever an artifact you control enters, create a 1/1 Thopter.', 'artifacts'));
  assert.ok(has('Create two 1/1 white Soldier creature tokens.', 'tokens'));
  assert.equal(mechanicsOf('Draw a card.', 'X'), 0);
  assert.equal(mechanicsOf('', 'X'), 0);
});

test('mechanicsOf: removal que da una ficha al rival no es de fichas', () => {
  assert.ok(!has('Destroy target permanent. Its controller creates a 3/3 green Beast creature token.', 'tokens'));
  assert.ok(!has("Counter target noncreature spell. Its controller creates a 2/2 Bird creature token with flying.", 'tokens'));
  assert.ok(!has('Exile target creature. That player creates a 3/3 Ape token.', 'tokens'));
});

test('mechanicsOf: sin falsos positivos amplios (botas, surveil, flashback, +1/+1 propio)', () => {
  assert.ok(!has('Equipped creature has shroud and haste.\nEquip {0}', 'voltron'), 'Lightning Greaves');
  assert.ok(!has('Surveil 1.\nDraw a card.', 'graveyard'), 'Consider');
  assert.ok(!has('As an additional cost to cast this spell, discard a card.\nDraw two cards.\nFlashback {2}{R}', 'graveyard'), 'Faithless Looting');
  assert.ok(!has('Flying\nWhenever you sacrifice a permanent, put a +1/+1 counter on ~ and draw a card.', 'counters', 'Korvold, Fae-Cursed King'));
  assert.ok(!has("You may have this creature enter as a copy of a creature you control, except it enters with an additional +1/+1 counter on it.", 'counters'), 'Spark Double');
  assert.ok(has('Equipped creature gets +2/+2.\nEquip {2}', 'voltron'));
  assert.ok(has('Put a +1/+1 counter on each creature you control.', 'counters'));
  assert.ok(has('At the beginning of combat on your turn, proliferate.', 'counters'), 'Atraxa');
  assert.ok(has('Return target creature card from your graveyard to the battlefield.', 'graveyard'));
});

test('mechanicsOf: Hardened Scales es de contadores; Sram de equipo y auras', () => {
  assert.ok(has('If one or more +1/+1 counters would be put on a creature you control, that many plus one +1/+1 counters are put on it instead.', 'counters'));
  assert.ok(has('Whenever you cast an Aura, Equipment, or Vehicle spell, draw a card.', 'voltron', 'Sram, Senior Edificer'));
});
