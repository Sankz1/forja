// Port 1:1 de la clasificación por regex de tools/build.py.
// Las regex de Python (str) usan \w, \d y \b Unicode; py() las traduce a clases Unicode de JS.
const W = '[\\p{L}\\p{N}_]';
const BOUNDARY = `(?:(?<=${W})(?!${W})|(?<!${W})(?=${W}))`;
export function py(pattern, dotAll = false) {
  const src = pattern.replace(/\\([wdb])/g, (_, k) => (k === 'w' ? W : k === 'd' ? '\\p{Nd}' : BOUNDARY));
  return new RegExp(src, dotAll ? 'su' : 'u');
}

export const CI = { W: 1, U: 2, B: 4, R: 8, G: 16 };
export const BITS = { ramp: 1, draw: 2, removal: 4, wipe: 8, counter: 16, protection: 32, recursion: 64, tutor: 128, mld: 256, extra: 512, reducer: 1024 };
export const TYPEB = { Creature: 1, Land: 2, Artifact: 4, Enchantment: 8, Instant: 16, Sorcery: 32, Planeswalker: 64, Battle: 128 };

const MLD_ALL = ['Armageddon', 'Ravages of War', 'Catastrophe', 'Jokulhaups', 'Obliterate', 'Decree of Annihilation', 'Winter Orb', 'Static Orb', 'Blood Moon', 'Magus of the Moon', 'Back to Basics', 'Sunder', 'Keldon Firebombers', 'Ruination', 'Wildfire', 'Destructive Flow', 'Epicenter', 'Rising Waters', 'Hokori, Dust Drinker', 'Contamination', 'Ritual of Subdual', 'Global Ruin', 'Impending Disaster', 'Devastation', 'Desolation Angel', 'Myojin of Infinite Rage', 'Boom // Bust', 'Bust', 'Tectonic Break', 'Thoughts of Ruin', 'Burning of Xinye', 'Death Cloud', 'Upheaval', 'Hall of Gemstone', 'Infernal Darkness', 'Strip Mine', 'Armageddon Clock', 'Mana Vortex', 'Worldfire', 'Apocalypse', 'Acid Rain', 'Flashfires', 'Boil', 'Choke', 'Tsunami', 'Gilt-Leaf Archdruid', 'Pox', 'Smallpox', 'Balance', 'Cataclysm', 'Embargo', 'Rolling Earthquake', 'Sundering Titan', 'Wake of Destruction', 'Price of Glory', 'Mana Breach', 'Overburden', 'Stasis', 'Root Maze', 'Kismet', 'Hokori', "Urza's Sylex", 'Fall of the Thran', 'Zuran Orb', 'Limited Resources', 'Living Death', 'Avalanche Riders', 'Dimensional Breach', 'Stone-Seeder Hierophant', 'Nether Void', 'Warp World', 'Possessed Portal', 'Tangle Wire', 'Sire of Insanity', 'Ensnaring Bridge', 'Trinisphere'];
// keep MLD list conservative: remove non-MLD stax noise
export const MLD_FP = new Set(['Overlaid Terrain', 'Tomb of Urami', 'Scourglass', 'Mungha Wurm']);
const MLD_REMOVED = new Set(['Stone-Seeder Hierophant', 'Living Death', 'Avalanche Riders', 'Strip Mine', 'Sundering Titan', 'Gilt-Leaf Archdruid', 'Possessed Portal', 'Tangle Wire', 'Sire of Insanity', 'Ensnaring Bridge', 'Trinisphere', 'Kismet', 'Root Maze', 'Nether Void', 'Warp World', 'Pox', 'Smallpox', 'Zuran Orb', 'Dimensional Breach', "Urza's Sylex", 'Stasis', 'Upheaval', 'Death Cloud']);
export const MLD_LIST = new Set(MLD_ALL.filter(n => !MLD_REMOVED.has(n)));

const NUM = String.raw`(?:a|an|one|two|three|four|five|six|seven|x|that many|\d+)`;
const R = p => py(p, true);
const r = String.raw;
// El orden de las claves coincide con el dict rx de Python
const rx = {
  ramp: [R(r`\badd \{`), R(r`\badd (?:one|two|three|x|that much) mana`), R(r`\badd (?:an amount of|mana of any)`), R(r`search your library for (?:a|an|up to \w+|two) (?:basic )?(?:land|forest|plains|island|swamp|mountain|snow)[^.]*?onto the battlefield`), R(r`create (?:a|an|two|three|x|that many) (?:tapped )?treasure`), R(r`put (?:a|up to \w+) land cards? from your hand onto the battlefield`), R(r`play an additional land`), R(r`additional lands?`)],
  draw: [R(r`\bdraws? ` + NUM + r` (?:additional )?cards?`), R(r`\bdraw cards? equal`), R(r`\binvestigate`), R(r`exile the top [^.]*?\. (?:until [^.]*?, )?you may (?:play|cast)`), R(r`draws? (?:a|an additional) card`), R(r`connives?`), R(r`(?:look at|reveal) the top [^.]*?\..*?into your hand`), R(r`exile the top [^.]*?\.[^.]*?into your hand`)],
  removal: [R(r`(?:destroy|exile) (?:another |up to one )?target (?:creature|artifact|enchantment|planeswalker|permanent|nonland permanent|nonland|noncreature|attacking|blocking|tapped|nontoken|nonartifact|nonblack|card)(?! you control)(?!s? card)`), R(r`deals? (?:\d+|x|damage equal to [^.]*?) damage to (?:any target|target creature|target planeswalker|another target|target attacking|up to one target)`), R(r`deals? damage equal to [^.]*? to (?:any target|target creature)`), R(r`target (?:player|opponent) sacrifices`), R(r`each opponent sacrifices (?:a|an) (?:creature|nonland|attacking)`), R(r`return target (?:nonland |noncreature )?(?:creature|permanent|nonland permanent|artifact|enchantment)[^.]*? to (?:its|their) owner.s hand`), R(r`target creature (?:an opponent controls )?gets -(?:\d+|x)/-(?:\d+|x)`), R(r`\bfights? (?:target|another target|up to one target)`), R(r`gain control of target`), R(r`owner of target [^.]*?shuffles it`), R(r`put target [^.]*?on (?:the bottom|top) of (?:its|their) owner`), R(r`each (?:other player|opponent) sacrifices`)],
  wipe: [R(r`(?:destroy|exile) all (?:other )?(?:creatures|nonland permanents|artifacts|enchantments|permanents|nontoken|non-|colored|creatures and|attacking)`), R(r`(?:all|each) (?:other )?creatures? gets? -`), R(r`deals? (?:\d+|x) damage to each (?:other )?creature`), R(r`return all (?:other )?(?:nonland|creatures|permanents)`), R(r`each player sacrifices (?:all|that many|x|\w+ creatures|a creature)`), R(r`(?:destroy|exile) each (?:other )?(?:creature|nonland|artifact|permanent)`), R(r`sacrifices? the rest`)],
  counter: [R(r`counter target [^.]*?spell`), R(r`counter (?:that|it|all) spells?`)],
  protection: [R(r`(?:creatures|permanents|other creatures|artifacts) you control (?:gain|have|get [^.]*? and gain) [^.]*?(?:hexproof|indestructible|protection|shroud)`), R(r`target (?:creature|permanent|artifact)[^.]*? you control (?:gains?|has) [^.]*?(?:hexproof|indestructible|protection|shroud)`), R(r`\bphases? out`), R(r`equipped creature (?:has|gets [^.]*? and has) [^.]*?(?:hexproof|indestructible|shroud|protection)`), R(r`enchanted creature (?:has|gets [^.]*? and has) [^.]*?(?:hexproof|indestructible|shroud)`), R(r`you (?:and permanents you control )?(?:have|gain) hexproof`), R(r`(?:commander|creature) gains? [^.]*?(?:hexproof|indestructible)`)],
  recursion: [R(r`from (?:your|a) graveyard (?:to|onto) (?:your hand|the battlefield)`), R(r`return (?:target|up to \w+ target|all|each|a|another target)[^.]*? cards? from your graveyard`), R(r`cast [^.]*? from your graveyard`), R(r`creature card in a graveyard`), R(r`return [^.]*? from your graveyard to the battlefield`)]
};
// Sin re.S en Python: '.' no cruza saltos de línea
const searchRx = py(r`search your (?:library|library and(?:/or)? graveyard) for ([^.]*?)(?:card|cards)\b`);
const landw = py(r`\b(?:land|forest|plains|island|swamp|mountain|basic)\b`);
const mldRx = py(r`destroy all (?:artifacts, creatures, and )?lands|nonbasic lands are|lands don.t untap|nonbasic lands don.t untap|can.t untap more than (?:one|two) (?:land|permanent)|sacrifices? all lands|each player sacrifices (?:\w+ )?lands|exile all lands|destroy all [^.]*?and lands`);
// Reductor de coste para otros hechizos (no "This spell costs {X} less"): Dragonlord's Servant, Herald of Kozilek…
const reducerRx = py(r`spells\b[^.]*?\bcost \{\d+\} less|spell you cast each turn costs \{\d+\} less`);
const extraRx = py(r`take (?:an|two|x) extra turns?|takes? an extra turn`);

export function classify(card, frontTypeLine, text) {
  const name = card.name;
  const t = text.toLowerCase().replaceAll(name.toLowerCase(), '~');
  const isLand = frontTypeLine.includes('Land');
  let b = 0;
  for (const [k, ps] of Object.entries(rx)) {
    if (k === 'ramp' && isLand) continue;
    if (ps.some(p => p.test(t))) b |= BITS[k];
  }
  for (const m of t.matchAll(new RegExp(searchRx.source, 'gu'))) {
    if (landw.test(m[1])) {
      if (!isLand && t.includes('onto the battlefield')) b |= BITS.ramp;
    } else b |= BITS.tutor;
  }
  if (MLD_LIST.has(name) || mldRx.test(t)) b |= MLD_FP.has(name) ? 0 : BITS.mld;
  // Python: `'extra turns' not in t.split('skip')[0][:0]+''` siempre es True (cadena vacía)
  if (t.includes('extra turn') && extraRx.test(t)) b |= BITS.extra;
  if (reducerRx.test(t)) b |= BITS.reducer;
  return b;
}
