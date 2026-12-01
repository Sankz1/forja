// Tipos de criatura por carta (sinergia tribal): los que tiene y los que nombra su texto.
// subtypesOf: subtipos de la cara frontal si es criatura o Kindred; "*" si es cambiaformas.
export function subtypesOf(typeLine, text) {
  if (/\bchangeling\b/i.test(text || '')) return '*';
  const front = String(typeLine || '').split(' // ')[0];
  const [types, subs] = front.split(' — ');
  if (!subs || !/\b(?:Creature|Kindred|Tribal)\b/.test(types)) return '';
  return subs.trim();
}

const PLURAL = { Elf: 'Elves', Dwarf: 'Dwarves', Wolf: 'Wolves', Werewolf: 'Werewolves', Thief: 'Thieves', Mouse: 'Mice', Ox: 'Oxen', Fungus: 'Fungi', Octopus: 'Octopuses' };
const plural = t => PLURAL[t] || (/(?:s|x|ch|sh)$/.test(t) ? t + 'es' : t + 's');

// typeRefs: tipos de criatura (de allTypes) que nombra el texto, en singular, en orden de aparición.
// El nombre de la carta no cuenta ("Dragonlord Atarka" no nombra a los dragones).
export function typeRefs(text, name, allTypes) {
  let t = String(text || '');
  for (const part of [name, ...String(name || '').split(/, | \/\/ /)]) if (part) t = t.split(part).join('~');
  const found = [];
  const words = t.match(/\b[A-Z][a-z'-]+\b/g) || [];
  const index = typeRefs.cache && typeRefs.cache.src === allTypes ? typeRefs.cache.map : null;
  const map = index || new Map();
  if (!index) { for (const ty of allTypes) { map.set(ty, ty); map.set(plural(ty), ty); } typeRefs.cache = { src: allTypes, map }; }
  for (const w of words) { const ty = map.get(w); if (ty && !found.includes(ty)) found.push(ty); }
  return found.join(' ');
}

// reducerScope: alcance de un reductor de coste ('@creature', '@colorless', '@artifact', '@instant',
// '@noncreature', '@any'); '' si no reduce o si reduce un tipo de criatura (eso ya va en typeRefs).
export function reducerScope(text) {
  const m = String(text || '').match(/(?:^|[.\n]\s*)([^.\n]*?)\bspells?\b[^.\n]*?\bcosts? \{\d+\} less/i);
  if (!m) return '';
  if (/chosen type/i.test(m[0])) return '@chosen';   // Urza's Incubator, Herald's Horn…
  const q = m[1].split(',').pop().toLowerCase();   // solo la cláusula que califica a «spells»
  if (/noncreature/.test(q)) return '@noncreature';
  if (/creature/.test(q)) return '@creature';
  if (/colorless/.test(q)) return '@colorless';
  if (/artifact/.test(q)) return '@artifact';
  if (/instant|sorcery/.test(q)) return '@instant';
  if (/^\s*$/.test(q) || /^(?:the first )?$/.test(q.trim())) return '@any';
  return '';
}
