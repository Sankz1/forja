// Mecánicas por carta (plan de juego): qué hace la carta más allá de su rol de soporte.
// Sirven para que Mejoras no corte las cartas que comparten mecánica con el comandante
// (p. ej. las de copias en un mazo de Miirym). Máscara de bits en la columna 14 de cards.json.
export const MECH = { copy: 1, tokens: 2, counters: 4, sacrifice: 8, graveyard: 16, blink: 32, spells: 64, lands: 128, voltron: 256, artifacts: 512 };

const A = "['’]";
const rx = {
  // copias de permanentes (no de hechizos) y anular la regla de leyendas
  copy: [new RegExp(`\\benters? as a copy of|\\btokens? that${A}s a copy of|\\btokens? that are copies of|\\bcopy of (?:target|equipped|enchanted|another|each|it|that|a|any) [^.]*?(?:creature|permanent|artifact|enchantment)|legend rule["”]? doesn${A}t apply`)],
  // el rival recibe la ficha (Beast Within, Pongify…): no es plan de fichas
  tokens: [/(?<!(?:its controller|that player|its owner|target opponent|each opponent) )\bcreates? [^.]*?\btokens?\b/],
  // contadores para el mazo (no el +1/+1 que se pone a sí misma): sobre otras, por cada contador, proliferar
  counters: [/\+1\/\+1 counters? on (?:each|target|another|up to|all|other|that creature|those creatures|a creature)/, /for each \+1\/\+1 counter/, /with (?:a|one or more) \+1\/\+1 counters? on (?:it|them)/, /\bproliferate\b/, /\+1\/\+1 counters? would be put/, /\+1\/\+1 counters? (?:on|onto) creatures you control/],
  sacrifice: [/\bsacrifice (?:a|an|another|one|two|three|x|any number of) (?:\w+ )?(?:creature|permanent|artifact)/, /whenever (?:a|another|one or more) (?:other )?(?:nontoken )?creatures? you control (?:dies|die)/],
  // surveil y flashback sueltos no hacen un plan de cementerio
  graveyard: [/\b(?:from|in) (?:your|a|any) graveyard/, /\bmills?\b/, /\bdredge/, /\bunearth/],
  blink: [/\bexile [^.]*?you (?:control|own)[^]{0,120}?return (?:it|that card|them|those cards|the exiled cards?) to the battlefield/, /\bflicker/],
  spells: [/whenever you cast (?:an? |your )?(?:instant|sorcery|noncreature)/, /\bcopy target (?:instant|sorcery)/, /instant (?:and|or) sorcery spells you cast/, /\bmagecraft\b/, /\bprowess\b/],
  lands: [/\blandfall\b/, /whenever a land (?:you control )?enters/, /play an additional land/, /\bplay lands from/, /lands? cards? from your graveyard/],
  // equipo y auras que hacen crecer (no botas de protección)
  voltron: [/\bequipped creature gets \+/, /\benchanted creature gets \+/, /for each (?:aura|equipment)/, /(?:auras|equipment) you control/, /\bequipped creatures? you control\b/, /whenever you cast an? (?:aura|equipment)/],
  artifacts: [/whenever (?:an|another|one or more) (?:nontoken )?artifacts? (?:you control )?(?:enters?|is put)/, /artifacts? you control (?:get|have)/, /for each artifact you control/, /\baffinity for artifacts\b/, /\bimprovise\b/]
};
// fichas que no son de plan (rampa, robo, comida…) no cuentan como "fichas"
const UTIL_TOKEN = /\bcreates? (?:a|an|one|two|three|x|that many|\d+) (?:tapped )?(?:treasure|food|clue|blood|map|powerstone|gold|incubator) tokens?\b/;

export function mechanicsOf(text, name) {
  if (!text) return 0;
  let t = text.toLowerCase();
  if (name && name.length > 2) t = t.replaceAll(name.toLowerCase(), '~');   // el propio nombre no cuenta como texto
  let b = 0;
  for (const [k, ps] of Object.entries(rx)) if (ps.some(p => p.test(t))) b |= MECH[k];
  if ((b & MECH.tokens) && UTIL_TOKEN.test(t) && !t.replace(new RegExp(UTIL_TOKEN.source, 'g'), '').match(rx.tokens[0])) b &= ~MECH.tokens;
  return b;
}
