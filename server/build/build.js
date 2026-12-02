// Port 1:1 de tools/build.py: genera cards.json (v2), texts.json y combos.json en memoria.
import fs from 'node:fs';
import zlib from 'node:zlib';
import readline from 'node:readline';
import { pipeline } from 'node:stream/promises';
import { parser } from 'stream-json';
import { pick } from 'stream-json/filters/pick.js';
import { streamArray } from 'stream-json/streamers/stream-array.js';
import { streamValues } from 'stream-json/streamers/stream-values.js';
import { classify, CI, TYPEB, MLD_FP, py } from './classify.js';
import { subtypesOf, typeRefs, reducerScope } from './typal.js';
import { mechanicsOf } from './mechanics.js';
import { SHARDS, shardOf } from '../../shared/combo-shard.js';

const SKIP_LAYOUT = new Set(['token', 'double_faced_token', 'emblem', 'art_series', 'planar', 'scheme', 'vanguard', 'augment', 'host', 'reversible_card']);
const TAG_BITS = { ramp: 1, draw: 2, removal: 4, wipe: 8, counter: 16, protection: 32, recursion: 64, tutor: 128, mld: 256, extra: 512, reducer: 1024 };
const PARTNER_RX = py(String.raw`\bPartner\b|Friends forever|Choose a Background|Doctor.s companion`);
const PIP_RX = Object.fromEntries([...'WUBRG'].map(col => [col, new RegExp(`\\{[^}]*${col}[^}]*\\}`, 'g')]));

// Listas/cadenas vacías son falsas en Python
const nonEmpty = a => Array.isArray(a) && a.length > 0;
// round() de Python: mitad al par
export function pyRound(x) {
  const f = Math.floor(x), d = x - f;
  if (d > 0.5) return f + 1;
  if (d < 0.5) return f;
  return f % 2 === 0 ? f : f + 1;
}
// float() de Python: falla con cadenas no numéricas o vacías y con None
function pyFloat(v) {
  if (typeof v === 'number') return v;
  if (typeof v !== 'string' || v.trim() === '') return NaN;
  return Number(v);
}

async function* jsonLines(gzPath) {
  const rl = readline.createInterface({ input: fs.createReadStream(gzPath).pipe(zlib.createGunzip()), crlfDelay: Infinity });
  for await (const line of rl) if (line.trim()) yield JSON.parse(line);
}

async function loadTagger(tagsPath, log) {
  const tags = [];
  for await (const t of jsonLines(tagsPath)) tags.push(t);
  const byId = new Map(tags.map(t => [t.id, t]));
  const bySlug = new Map(tags.map(t => [t.slug, t]));
  const desc = slug => {
    const out = new Set();
    const st = bySlug.has(slug) ? [bySlug.get(slug).id] : [];
    while (st.length) {
      const i = st.pop();
      if (out.has(i)) continue;
      out.add(i);
      if (byId.has(i)) st.push(...byId.get(i).child_ids);
    }
    return out;
  };
  const oracles = (ids, skip = []) => {
    const o = new Set();
    for (const i of ids) {
      if (skip.includes(byId.get(i).slug)) continue;
      for (const tg of byId.get(i).taggings) o.add(tg.oracle_id);
    }
    return o;
  };
  const union = (...sets) => new Set(sets.flatMap(s => [...s]));
  const minus = (a, b) => new Set([...a].filter(x => !b.has(x)));
  const sweep = desc('sweeper');
  const landtut = new Set([...desc('tutor')].filter(i => byId.get(i).slug.startsWith('tutor-land')));
  const protself = new Set([...desc('protection')].filter(i => byId.get(i).slug === 'protects-self'));
  const ROLESETS = {
    ramp: oracles(union(desc('ramp'), desc('mana-rock'), desc('mana-dork'), new Set([...landtut].filter(i => byId.get(i).slug.includes('battlefield'))))),
    draw: oracles(union(desc('draw'), desc('impulse')), ['cantrip']),
    removal: oracles(minus(desc('removal'), sweep), ['removal-land']),
    wipe: oracles(sweep),
    counter: oracles(desc('counterspell')),
    protection: oracles(union(minus(desc('protection'), protself), desc('phasing'))),
    recursion: oracles(desc('recursion')),
    tutor: oracles(minus(desc('tutor'), landtut)),
    mld: oracles(desc('mass-land-denial')),
    extra: oracles(desc('extra-turn')),
    reducer: oracles(desc('cost-reducer'))
  };
  const tagged = union(...tags.map(t => oracles([t.id])));
  const tagRole = new Map();
  for (const [k, v] of Object.entries(ROLESETS)) for (const o of v) tagRole.set(o, (tagRole.get(o) ?? 0) | TAG_BITS[k]);
  log('tagger roles', Object.fromEntries(Object.entries(ROLESETS).map(([k, v]) => [k, v.size])));
  return { tagged, tagRole };
}

async function loadCardKingdom(ckPath) {
  const ck = JSON.parse(zlib.gunzipSync(fs.readFileSync(ckPath)).toString('utf8'));
  const prices = new Map();
  for (const r of ck.data) {
    if (r.is_foil !== 'false') continue;
    const p = pyFloat(r.price_retail);
    if (Number.isNaN(p)) continue;
    if (p <= 0) continue;
    const k = r.name.toLowerCase(), instock = (r.qty_retail ?? 0) > 0;
    const cur = prices.get(k);
    if (cur === undefined || (instock && !cur[1]) || (instock === cur[1] && p < cur[0])) prices.set(k, [p, instock]);
  }
  return { date: ck.meta.created_at.slice(0, 10), prices };
}

const textOf = c => (nonEmpty(c.card_faces) && !c.oracle_text) ? c.card_faces.map(f => f.oracle_text ?? '').join('\n') : (c.oracle_text || '');
function costOf(c) {
  if (c.mana_cost) return c.mana_cost;
  if (nonEmpty(c.card_faces)) return c.card_faces[0].mana_cost ?? '';
  return '';
}

async function readCards(oraclePath, tagger, ck) {
  const cards = [], texts = [], byOracle = new Map();
  for await (const c of jsonLines(oraclePath)) {
    const lg = c.legalities?.commander;
    if (SKIP_LAYOUT.has(c.layout) || (['token', 'memorabilia', 'funny'].includes(c.set_type) && lg !== 'legal')) continue;
    if (lg !== 'legal' && lg !== 'banned') continue;
    const tl = c.type_line || (nonEmpty(c.card_faces) ? c.card_faces[0].type_line : '');
    const frontTl = tl.split(' // ')[0];
    const txt = textOf(c);
    let tb = 0;
    for (const [k, v] of Object.entries(TYPEB)) if (frontTl.includes(k)) tb |= v;
    if (frontTl.includes('Legendary')) tb |= 256;
    if (frontTl.includes('Basic')) tb |= 512;
    const canCmd = (frontTl.includes('Legendary') && (frontTl.includes('Creature') || frontTl.includes('Vehicle') || frontTl.includes('Spacecraft'))) || txt.includes('can be your commander');
    if (canCmd) tb |= 1024;
    if (PARTNER_RX.test(txt)) tb |= 2048;
    // Python: `tb|=4096|1024 if 'Legendary' in front_tl else 0` => tb |= (4096|1024) si es legendario
    if (frontTl.includes('Background')) tb |= frontTl.includes('Legendary') ? (4096 | 1024) : 0;
    let ci = 0;
    for (const x of c.color_identity ?? []) ci += CI[x];
    const cost = costOf(c);
    const pips = [...'WUBRG'].map(col => String((cost.match(PIP_RX[col]) ?? []).length)).join('');
    const produced = nonEmpty(c.produced_mana) ? c.produced_mana : [];
    let prod = 0;
    for (const x of produced) prod += CI[x] ?? 0;
    if (frontTl.includes('Land') && produced.length && produced.includes('C') && prod === 0) prod = 32;
    let roles = classify(c, frontTl, txt);
    const oid = c.oracle_id;
    if (tagger.tagged.has(oid)) {
      const keep = roles & (256 | 512 | 1024); // MLD, turnos extra y reductores: unión regex+tagger
      const rxRoles = roles;
      roles = (tagger.tagRole.get(oid) ?? 0) | keep | (rxRoles & 2);
      if (frontTl.includes('Land')) roles &= ~1;
      if (roles & 8 && !(rxRoles & 4)) roles &= ~4; // barrido no cuenta doble como remoción
      if (roles & 256) roles &= ~(4 | 8); // MLD no es remoción
      if (roles & 1 && roles & 128 && !(rxRoles & 128)) roles &= ~128; // búsqueda de tierras = rampa, no tutor
    }
    if (MLD_FP.has(c.name)) roles &= ~256;
    const flags = (c.game_changer ? 1 : 0) | (lg === 'banned' ? 2 : 0);
    const pr = c.prices || {};
    const usd = pr.usd || pr.usd_foil || pr.usd_etched;
    const usdNum = usd ? pyFloat(usd) : NaN;
    const price = Number.isFinite(usdNum) ? pyRound(usdNum * 100) : -1;
    const mv = c.cmc ?? 0;
    const rank = c.edhrec_rank || 999999;
    const ckp = ck.prices.get(c.name.split(' // ')[0].toLowerCase());
    const ckc = ckp ? pyRound(ckp[0] * 100) : -1;
    byOracle.set(c.oracle_id, cards.length);
    cards.push([c.name, Math.trunc(mv), tb, ci, pips, rank, flags, roles, price, prod, cost, ckc, subtypesOf(tl, txt), '', mechanicsOf(txt, c.name)]);
    const f0 = nonEmpty(c.card_faces) ? c.card_faces[0] : {};
    const src = c.power != null || c.loyalty != null ? c : f0;
    let pt = '';
    if (src.power != null) pt = `${src.power}/${src.toughness}`;
    else if (src.loyalty != null) pt = 'L' + src.loyalty;
    else if (src.defense != null) pt = 'D' + src.defense;
    const colors = nonEmpty(c.colors) ? c.colors : nonEmpty(f0.colors) ? f0.colors : [];
    texts.push([tl, txt, pt, (c.rarity || 'c')[0], colors.join('')]);
  }
  // Segunda pasada: tipos de criatura que nombra cada texto (necesita conocer todos los tipos)
  const allTypes = new Set();
  for (const c of cards) if (c[12] && c[12] !== '*') for (const ty of c[12].split(' ')) allTypes.add(ty);
  // + alcance del reductor de coste ('@creature', '@colorless'…) si lo es
  cards.forEach((c, k) => { c[13] = [typeRefs(texts[k][1], c[0], allTypes), c[7] & 1024 ? reducerScope(texts[k][1]) : ''].filter(Boolean).join(' '); });
  return { cards, texts, byOracle };
}

async function readCombos(spellbookPath, byOracle) {
  const feat = new Map(), feats = [], combos = [];
  const steps = Array.from({ length: SHARDS }, () => ({}));
  let skipped = 0;
  await pipeline(
    fs.createReadStream(spellbookPath), zlib.createGunzip(),
    parser.asStream(), pick.asStream({ filter: 'variants' }), streamArray.asStream(),
    async function (source) {
      for await (const { value: v } of source) {
        if (v.status !== 'OK' || !v.legalities?.commander) continue;
        const n = v.uses.length, pop = v.popularity || 0;
        if (n > 4) continue;
        if (!(n <= 2 || pop >= 8)) continue;
        const ids = [];
        let ok = true;
        for (const u of v.uses) {
          const j = byOracle.get(u.card.oracleId);
          if (j === undefined) { ok = false; break; }
          ids.push(j);
        }
        if (!ok) { skipped++; continue; }
        const fl = [];
        for (const p of v.produces.slice(0, 4)) {
          const nm = p.feature.name;
          if (!feat.has(nm)) { feat.set(nm, feats.length); feats.push(nm); }
          fl.push(feat.get(nm));
        }
        const cmdr = [];
        v.uses.forEach((u, k) => { if (u.mustBeCommander) cmdr.push(k); });
        combos.push([v.id, ids, v.bracketTag, pop, v.manaValueNeeded || 0, fl, v.requires.length, cmdr]);
        steps[shardOf(v.id)][v.id] = [v.description || '', v.easyPrerequisites || '', v.notablePrerequisites || ''];
      }
    }
  );
  return { feats, combos, skipped, steps };
}

// Segunda pasada como en Python: el primer valor de la clave raíz "timestamp".
// pipeline propaga errores de cualquier etapa; al tener el valor se aborta y se destruyen todas.
export async function readTimestamp(spellbookPath) {
  const ac = new AbortController();
  let found = false, value;
  try {
    await pipeline(
      fs.createReadStream(spellbookPath), zlib.createGunzip(),
      parser.asStream(), pick.asStream({ filter: 'timestamp' }), streamValues.asStream(),
      async function (source) {
        for await (const v of source) { value = v.value; found = true; ac.abort(); return; }
      },
      { signal: ac.signal }
    );
  } catch (e) {
    // Con el valor ya leído, cortar la lectura puede acabar en AbortError o, según quién cierre
    // antes, en ERR_STREAM_PREMATURE_CLOSE: ambos son el corte esperado, no un fallo.
    if (!(found && (e.name === 'AbortError' || e.code === 'ERR_STREAM_PREMATURE_CLOSE'))) throw e;
  }
  if (!found) throw new Error('spellbook sin timestamp');
  return value;
}

export async function buildData({ oraclePath, spellbookPath, tagsPath, ckPath, scryfall = '', log = () => {} }) {
  const tagger = tagsPath ? await loadTagger(tagsPath, log) : { tagged: new Set(), tagRole: new Map() };
  const ck = ckPath ? await loadCardKingdom(ckPath) : { date: '', prices: new Map() };
  const { cards, texts, byOracle } = await readCards(oraclePath, tagger, ck);
  log('cards', cards.length);
  const { feats, combos, skipped, steps } = await readCombos(spellbookPath, byOracle);
  log('combos', combos.length, 'skipped', skipped, 'feats', feats.length);
  const timestamp = await readTimestamp(spellbookPath);
  const built = new Date().toISOString().slice(0, 16) + 'Z';
  return {
    cardsJson: { v: 2, scryfall, spellbook: timestamp, cardkingdom: ck.date, tagger: Boolean(tagsPath), built, cards },
    textsJson: texts,
    combosJson: { features: feats, combos },
    comboSteps: steps
  };
}
