// Base de cartas sintética para probar el motor sin datos reales.
// Columnas: [N, MV, TB, CI, PIPS, RANK, FLAGS, ROLES, PRICE, PROD, COST, CK, SUB, REF, MECH]
const T = { creature: 1, land: 2, artifact: 4, sorcery: 32, legendary: 256, basic: 512, canCmd: 1024 };
const R = { ramp: 1, draw: 2, removal: 4, wipe: 8, protection: 32, recursion: 64, reducer: 1024 };
const G = 16, U = 2;

export function makeDb() {
  const cards = [];
  const add = (name, mv, tb, roles, { rank = 5000, price = 100, ci = G, flags = 0, prod = 0, sub = '', ref = '', mech = 0 } = {}) => {
    cards.push([name, mv, tb, ci, '00001', rank, flags, roles, price, prod, '', -1, sub, ref, mech]);
    return cards.length - 1;
  };
  add('Verde Comandante', 4, T.creature | T.legendary | T.canCmd, 0, { rank: 100 });
  add('Forest', 0, T.land | T.basic, 0, { rank: 1, price: 0, prod: G });
  let r = 1000;
  // En el mazo (rangos altos: cortables)
  for (let k = 0; k < 10; k++) add('Rampa Mazo ' + k, 3, T.artifact, R.ramp, { rank: 6000 + k });
  for (let k = 0; k < 10; k++) add('Robo Mazo ' + k, 3, T.sorcery, R.draw, { rank: 6100 + k });
  for (let k = 0; k < 8; k++) add('Remocion Mazo ' + k, 2, T.sorcery, R.removal, { rank: 6200 + k });
  for (let k = 0; k < 3; k++) add('Barrido Mazo ' + k, 4, T.sorcery, R.wipe, { rank: 6300 + k });
  for (let k = 0; k < 5; k++) add('Proteccion Mazo ' + k, 2, T.sorcery, R.protection, { rank: 6400 + k });
  for (let k = 0; k < 3; k++) add('Recursion Mazo ' + k, 3, T.sorcery, R.recursion, { rank: 6500 + k });
  for (let k = 0; k < 24; k++) add('Relleno Mazo ' + k, 2 + (k % 3), T.creature, 0, { rank: 9000 + k });
  // Fuera del mazo: rampa cara en VM (mejor rango) y barata (peor rango)
  for (let k = 0; k < 10; k++) add('Rampa Pesada ' + k, 3 + (k % 2), T.artifact, R.ramp, { rank: r++ });
  for (let k = 0; k < 10; k++) add('Rampa Ligera ' + k, 1 + (k % 2), T.artifact, R.ramp, { rank: 2000 + k });
  for (let k = 0; k < 10; k++) add('Robo Fuera ' + k, 2, T.sorcery, R.draw, { rank: 3000 + k });
  for (let k = 0; k < 8; k++) add('Remocion Fuera ' + k, 2, T.sorcery, R.removal, { rank: 3100 + k });
  for (let k = 0; k < 4; k++) add('Barrido Fuera ' + k, 4, T.sorcery, R.wipe, { rank: 3200 + k });
  for (let k = 0; k < 8; k++) add('Proteccion Fuera ' + k, 1, T.sorcery, R.protection, { rank: 3300 + k });
  for (let k = 0; k < 6; k++) add('Tema Fuera ' + k, 3, T.creature, 0, { rank: 4000 + k, price: 300 });
  // Tierras no básicas: en el mazo (poco jugadas) y fuera (dan verde)
  for (let k = 0; k < 6; k++) add('Tierra Mazo ' + k, 0, T.land, 0, { rank: 7000 + k, price: 20, prod: G });
  for (let k = 0; k < 8; k++) add('Tierra Fuera ' + k, 0, T.land, 0, { rank: 1500 + k, price: 40 + k, prod: G });
  add('Tierra Azul', 0, T.land, 0, { rank: 1400, price: 10, prod: U, ci: U });
  add('Tema Cara', 3, T.creature, 0, { rank: 4100, price: 5000 });
  add('Tema Azul', 3, T.creature, 0, { rank: 4101, ci: U });
  add('Tema Prohibida', 3, T.creature, 0, { rank: 4102, flags: 2 });
  add('Tema GC', 3, T.creature, 0, { rank: 4103, flags: 1 });
  // Mazo tribal de dragones (deckDragon): el comandante nombra a los dragones
  add('Dragon Comandante', 5, T.creature | T.legendary | T.canCmd, 0, { rank: 90, sub: 'Dragon', ref: 'Dragon' });
  for (let k = 0; k < 14; k++) add('Dragon Mazo ' + k, 6, T.creature, 0, { rank: 13000 + k, sub: 'Dragon' });
  add('Reductor Dragon', 2, T.creature, R.reducer, { rank: 12500, sub: 'Human', ref: 'Dragon' });
  add('Reductor General', 3, T.artifact, R.reducer, { rank: 12600, ref: '@creature' });
  add('Reductor Elegido', 3, T.artifact, R.reducer, { rank: 12660, ref: '@chosen' });
  add('Reductor Incoloro', 2, T.artifact, R.reducer, { rank: 12650, ref: '@colorless' });
  add('Apoyo Dragon', 3, 8, 0, { rank: 12700, ref: 'Dragon' });
  add('Robo Dragon', 2, T.creature, R.draw, { rank: 3500, sub: 'Dragon' });
  // Mecánicas (columna MECH): comandante de copias, cartas de copias sin rol, fichas, MLD y contadores
  const M = { copy: 1, tokens: 2, counters: 4 };
  add('Copia Comandante', 6, T.creature | T.legendary | T.canCmd, 0, { rank: 95, mech: M.copy | M.tokens });
  for (let k = 0; k < 6; k++) add('Copia Mazo ' + k, 4, T.creature, 0, { rank: 14000 + k, mech: M.copy });
  for (let k = 0; k < 3; k++) add('Ficha Mazo ' + k, 3, T.sorcery, 0, { rank: 14100 + k, mech: M.tokens });
  add('MLD Mazo', 4, T.sorcery, 256, { rank: 14200 });
  for (let k = 0; k < 12; k++) add('Contador Mazo ' + k, 3, T.creature, 0, { rank: 14300 + k, mech: M.counters });
  for (let k = 0; k < 12; k++) add('Ficha Extra ' + k, 3, T.sorcery, 0, { rank: 14400 + k, mech: M.tokens });
  return { cards: { cards, scryfall: 'test', spellbook: 'test' }, combos: { combos: [], features: [] } };
}

export function deckText() {
  const names = ['Rampa Mazo', 'Robo Mazo', 'Remocion Mazo', 'Barrido Mazo', 'Proteccion Mazo', 'Recursion Mazo', 'Relleno Mazo'];
  const n = [10, 10, 8, 3, 5, 3, 24];
  const lines = ['Commander', '1 Verde Comandante', '', 'Deck', '36 Forest'];
  names.forEach((b, j) => { for (let k = 0; k < n[j]; k++) lines.push('1 ' + b + ' ' + k); });
  return lines.join('\n');
}

// 100 cartas: comandante dragón, 14 dragones, reductores, apoyo y relleno genérico
export function deckDragon() {
  const lines = ['Commander', '1 Dragon Comandante', '', 'Deck', '36 Forest'];
  for (let k = 0; k < 14; k++) lines.push('1 Dragon Mazo ' + k);
  ['Reductor Dragon', 'Reductor General', 'Apoyo Dragon'].forEach(n => lines.push('1 ' + n));
  const fill = [['Rampa Mazo', 10], ['Robo Mazo', 10], ['Remocion Mazo', 8], ['Barrido Mazo', 3], ['Proteccion Mazo', 5], ['Recursion Mazo', 3], ['Relleno Mazo', 7]];
  fill.forEach(([b, n]) => { for (let k = 0; k < n; k++) lines.push('1 ' + b + ' ' + k); });
  return lines.join(String.fromCharCode(10));
}

// 100 cartas: comandante + 36 Forest + extras [nombre base, n] + relleno de soporte hasta 100
export function deckWith(cmd, extras) {
  const lines = ['Commander', '1 ' + cmd, '', 'Deck', '36 Forest'];
  let n = 37;
  extras.forEach(([b, c]) => { for (let k = 0; k < c; k++) { lines.push('1 ' + (c === 1 && !/ d+$/.test(b) && b === 'MLD Mazo' ? b : b + ' ' + k)); n++; } });
  const fill = [['Rampa Mazo', 10], ['Robo Mazo', 10], ['Remocion Mazo', 8], ['Barrido Mazo', 3], ['Proteccion Mazo', 5], ['Recursion Mazo', 3], ['Relleno Mazo', 24]];
  for (const [b, c] of fill) for (let k = 0; k < c && n < 100; k++, n++) lines.push('1 ' + b + ' ' + k);
  return lines.join(String.fromCharCode(10));
}
export const deckCopy = () => deckWith('Copia Comandante', [['Copia Mazo', 6], ['Ficha Mazo', 3], ['MLD Mazo', 1]]);
