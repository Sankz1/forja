/* Motor del optimizador: parseo, análisis Bracket, combos y sugerencias.
   Datos: cards.json (Scryfall oracle cards) y combos.json (Commander Spellbook). */
  // Índices de columnas de cards.json
  const N = 0, MV = 1, TB = 2, CI = 3, PIPS = 4, RANK = 5, FLAGS = 6, ROLES = 7, PRICE = 8, PROD = 9, COST = 10, CK = 11, SUB = 12, REF = 13, MECH = 14;
  let priceSrc = 'min';
  // Precio en centavos según la fuente elegida; -1 si no hay dato
  function priceOf(i) {
    const c = cards[i], t = c[PRICE], k = c[CK] === undefined ? -1 : c[CK];
    if (priceSrc === 'tcg') return t >= 0 ? t : k;
    if (priceSrc === 'ck') return k >= 0 ? k : t;
    if (t < 0) return k; if (k < 0) return t; return Math.min(t, k);
  }
  const affordable = (i, perCard, left) => { const p = priceOf(i); if (!perCard && left === undefined) return true; if (p < 0) return false; if (perCard && p > perCard * 100) return false; if (left !== undefined && left !== Infinity && p > left) return false; return true; };
  const T = { creature: 1, land: 2, artifact: 4, enchantment: 8, instant: 16, sorcery: 32, planeswalker: 64, battle: 128, legendary: 256, basic: 512, canCmd: 1024, partner: 2048, background: 4096 };
  const R = { ramp: 1, draw: 2, removal: 4, wipe: 8, counter: 16, protection: 32, recursion: 64, tutor: 128, mld: 256, extra: 512, reducer: 1024 };
  const COLORS = ['W', 'U', 'B', 'R', 'G'];
  const ROLE_INFO = [
    { k: 'land', label: 'Tierras', min: 35, max: 38 },
    { k: 'ramp', label: 'Rampa', min: 10, max: 14 },
    { k: 'draw', label: 'Robo / ventaja', min: 10, max: 15 },
    { k: 'removal', label: 'Remoción puntual', min: 8, max: 12 },
    { k: 'wipe', label: 'Barridos', min: 2, max: 4 },
    { k: 'protection', label: 'Protección / counters', min: 3, max: 7 },
    { k: 'recursion', label: 'Recursión', min: 2, max: 6 }
  ];
  // Objetivos del plan de juego: sustituyen rangos de ROLE_INFO
  const GOALS = [
    { id: 'ramp', label: 'Rampa rápida', ranges: { ramp: [14, 18] }, landDelta: -1 },
    { id: 'draw', label: 'Más robo', ranges: { draw: [13, 18] } },
    { id: 'control', label: 'Control', ranges: { removal: [10, 14], wipe: [3, 5], protection: [5, 9] } },
    { id: 'protect', label: 'Proteger al comandante', ranges: { protection: [6, 10] } }
  ];
  const goalOf = plan => (plan && plan.kind === 'goal' ? GOALS.find(g => g.id === plan.id) : null) || null;
  const themeOf = plan => (plan && plan.kind === 'theme' && plan.score ? plan : null);
  function rangesFor(plan) {
    const g = goalOf(plan);
    return g ? ROLE_INFO.map(r => (g.ranges[r.k] ? { ...r, min: g.ranges[r.k][0], max: g.ranges[r.k][1] } : r)) : ROLE_INFO;
  }
  const TAGS = {
    R: { label: 'Ruthless', es: 'Despiadado', level: 4 },
    S: { label: 'Spicy', es: 'Picante', level: 3 },
    P: { label: 'Powerful', es: 'Poderoso', level: 3 },
    O: { label: 'Oddball', es: 'Raro', level: 2 },
    C: { label: 'Core', es: 'Core', level: 2 },
    E: { label: 'Exhibition', es: 'Exhibición', level: 1 },
    B: { label: 'Banned', es: 'Prohibido', level: 5 }
  };
  // Commander Brackets (beta), actualización oficial del 14-12-2026. gc/fast: máximo de Game Changers y de
  // los de la categoría "Permanent Fast Mana"; twoCard: combos de 2 cartas; extraMax: cartas de turno extra
  // (más de una = intención de encadenar); mld: destrucción masiva de tierras.
  const BRACKETS = {
    1: { name: 'Exhibition', gc: 0, fast: 0, twoCard: false, extraMax: 1, mld: false },
    2: { name: 'Battlecruiser', gc: 0, fast: 0, twoCard: false, extraMax: 1, mld: false },
    3: { name: 'Clash', gc: 3, fast: 0, twoCard: false, extraMax: 1, mld: false },
    4: { name: 'High-Power', gc: 6, fast: 3, twoCard: true, extraMax: Infinity, mld: false },
    5: { name: 'Unlimited', gc: Infinity, fast: Infinity, twoCard: true, extraMax: Infinity, mld: true }
  };
  const ruleOf = b => BRACKETS[b] || BRACKETS[3];
  // Categoría oficial "Permanent Fast Mana" de la lista de Game Changers (Scryfall no da las categorías)
  const FAST_MANA = ['Ancient Tomb', 'Chrome Mox', "Gaea's Cradle", 'Gemstone Caverns', 'Grim Monolith', "Lion's Eye Diamond", 'Mana Vault', "Mishra's Workshop", 'Mox Amber', 'Mox Diamond', 'Mox Opal', "Serra's Sanctum"];

  let cards = [], combos = [], features = [], byName = new Map(), byLoose = new Map(), comboByCard = new Map(), meta = {}, fastSet = new Set();

  const norm = s => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[’‘`]/g, "'").replace(/\s+/g, ' ').trim();

  function init(cd, co) {
    cards = cd.cards; meta = { scryfall: cd.scryfall, spellbook: cd.spellbook };
    combos = co.combos; features = co.features;
    byName = new Map(); byLoose = new Map(); comboByCard = new Map();
    cards.forEach((c, i) => { const n = norm(c[N]); if (!byName.has(n)) byName.set(n, i); });
    cards.forEach((c, i) => {
      if (c[N].includes(' // ')) {
        const parts = c[N].split(' // ');
        parts.forEach(p => { const k = norm(p); if (!byName.has(k)) byName.set(k, i); });
        const k2 = norm(parts.join(' / ')); if (!byName.has(k2)) byName.set(k2, i);
      }
    });
    byName.forEach((i, k) => { const l = loose(k); if (!byLoose.has(l)) byLoose.set(l, i); });
    combos.forEach((co, j) => co[1].forEach(ci => {
      let a = comboByCard.get(ci); if (!a) comboByCard.set(ci, a = []); a.push(j);
    }));
    fastSet = new Set(FAST_MANA.map(n => byName.get(norm(n))).filter(i => i !== undefined));
    return { cards: cards.length, combos: combos.length, meta };
  }

  const loose = s => s.replace(/[^a-z0-9]/g, '');
  function find(name) {
    let k = norm(name);
    if (byName.has(k)) return byName.get(k);
    const l = loose(k); if (l && byLoose.has(l)) return byLoose.get(l);
    k = k.replace(/\s*\/\/?\s*.*/, '');
    if (byName.has(k)) return byName.get(k);
    const l2 = loose(k); return l2 && byLoose.has(l2) ? byLoose.get(l2) : -1;
  }
  // "¿Quisiste decir…?": distancia de edición sobre nombres sin signos
  function suggestName(name, onlyCmd) {
    const q = loose(norm(name)); if (q.length < 3) return -1;
    let best = -1, bd = Math.max(2, Math.floor(q.length / 4)) + 1;
    const dist = (a, b) => {
      if (Math.abs(a.length - b.length) >= bd) return 99;
      let pp = null, prev = Array.from({ length: b.length + 1 }, (_, j) => j);
      for (let i = 1; i <= a.length; i++) {
        const cur = [i];
        for (let j = 1; j <= b.length; j++) {
          cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
          if (pp && i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) cur[j] = Math.min(cur[j], pp[j - 2] + 1);
        }
        pp = prev; prev = cur;
      }
      return prev[b.length];
    };
    byLoose.forEach((i, k) => {
      if (onlyCmd && !(cards[i][TB] & T.canCmd)) return;
      const cand = onlyCmd && k.length > q.length + 6 && k.startsWith(q) ? 0 : dist(q, k.length > q.length + 2 && onlyCmd ? k.slice(0, q.length) : k);
      if (cand < bd) { bd = cand; best = i; }
    });
    return best;
  }

  // Acepta formatos de Moxfield, Archidekt, MTGO, Arena y texto simple
  function parse(text) {
    const entries = new Map(), unknown = [], cmdIdx = [];
    let section = 'main';
    const lines = text.split(/\r?\n/);
    const blocks = []; let cur = [];
    for (const raw of lines) {
      let line = raw.trim();
      if (!line) { if (cur.length) { blocks.push(cur); cur = []; } continue; }
      if (/^(\/\/\s*)?(commander|comandante|commanders|comandantes)\s*:?\s*(\(\d+\))?$/i.test(line)) { section = 'cmd'; continue; }
      if (/^(\/\/\s*)?(deck|mazo|main|mainboard|maindeck|companion|compañero|lands|creatures|instants|sorceries|artifacts|enchantments|planeswalkers|tierras|criaturas|other|otros|ramp|draw|removal)\b.*$/i.test(line) && !/^\d/.test(line)) { section = 'main'; continue; }
      if (/^(\/\/\s*)?(sideboard|maybeboard|maybe|considering|tokens?|banquillo)\b/i.test(line)) { section = 'skip'; continue; }
      if (line.startsWith('//') || line.startsWith('#')) continue;
      if (section === 'skip') continue;
      let isCmd = section === 'cmd';
      if (/\*CMDR\*|\[[^\]]*commander[^\]]*\]|\(commander\)|#commander/i.test(line)) isCmd = true;
      line = line.replace(/\*CMDR\*|\*F\*|\*E\*|\[[^\]]*\]|#\S+|\^[^\^]*\^/gi, ' ').trim();
      let qty = 1;
      const m = line.match(/^(\d+)\s*x?\s+(.*)$/i);
      if (m) { qty = parseInt(m[1], 10); line = m[2]; }
      line = line.replace(/\s+\([A-Z0-9]{2,6}\)(\s+[\w★\-]+)?\s*$/i, '').replace(/\s+[A-Z0-9]{2,5}-\d+\s*$/, '').trim();
      const idx = find(line);
      if (idx < 0) { unknown.push(line); continue; }
      cur.push(idx);
      const e = entries.get(idx) || { idx, qty: 0, cmd: false };
      e.qty += qty; if (isCmd) e.cmd = true;
      entries.set(idx, e);
    }
    if (cur.length) blocks.push(cur);
    let list = [...entries.values()];
    let commanders = list.filter(e => e.cmd).map(e => e.idx);
    // MTGO/Moxfield: el comandante suele ir solo al final tras una línea en blanco
    if (!commanders.length && blocks.length > 1) {
      const last = blocks[blocks.length - 1];
      if (last.length <= 2 && last.every(i => cards[i][TB] & T.canCmd)) commanders = [...last];
    }
    if (!commanders.length && blocks.length > 1) {
      const first = blocks[0];
      if (first.length <= 2 && first.every(i => cards[i][TB] & T.canCmd)) commanders = [...first];
    }
    return { list, commanders, unknown };
  }

  const ciOf = idxs => idxs.reduce((a, i) => a | cards[i][CI], 0);
  const subset = (a, b) => (a & ~b) === 0;
  const has = (i, r) => (cards[i][ROLES] & r) !== 0;
  // Sinergia automática: tipos de criatura (SUB = los suyos, "*" = cambiaformas; REF = los que nombra su texto)
  const words = s => (s ? String(s).split(' ') : []);
  const subOf = i => words(cards[i][SUB]);
  const refOf = i => words(cards[i][REF]).filter(w => w[0] !== '@');          // tipos de criatura que nombra
  const scopeOf = i => (words(cards[i][REF]).find(w => w[0] === '@') || '');   // alcance del reductor
  const SCOPE_ES = { '@creature': 'criaturas', '@colorless': 'incoloros', '@artifact': 'artefactos', '@instant': 'instantáneos y conjuros', '@noncreature': 'no criaturas', '@any': 'todo' };
  // Mecánicas del plan de juego (columna MECH, ver server/build/mechanics.js)
  const M = { copy: 1, tokens: 2, counters: 4, sacrifice: 8, graveyard: 16, blink: 32, spells: 64, lands: 128, voltron: 256, artifacts: 512 };
  const MECH_ES = { copy: 'copias', tokens: 'fichas', counters: 'contadores +1/+1', sacrifice: 'sacrificio', graveyard: 'cementerio', blink: 'parpadeo', spells: 'hechizos', lands: 'tierras', voltron: 'equipo y auras', artifacts: 'artefactos' };
  const mechBits = i => cards[i][MECH] || 0;
  // Mecánicas del comandante y las que llevan 12+ cartas no tierra del mazo (fichas solo si viene del comandante)
  function mechOf(cmds, main, qty) {
    const cmd = cmds.reduce((a, i) => a | mechBits(i), 0);
    let deck = 0;
    for (const k of Object.keys(M)) {
      if (k === 'tokens') continue;
      const n = main.reduce((a, i) => a + (!(cards[i][TB] & T.land) && (mechBits(i) & M[k]) ? qty.get(i) : 0), 0);
      if (n >= 12) deck |= M[k];
    }
    return { cmd, deck: deck & ~cmd };
  }
  const isMember = (i, t) => { const su = subOf(i); return su.includes(t) || (su[0] === '*' && (cards[i][TB] & T.creature) !== 0); };
  // Tribu del mazo: los tipos que nombra el comandante y lleva el mazo (≥ 5), o el tipo de 12+ criaturas
  function tribeOf(cmds, main, qty) {
    const cnt = t => main.reduce((a, i) => a + (isMember(i, t) ? qty.get(i) : 0), 0);
    let types = [...new Set(cmds.flatMap(refOf))].map(t => [t, cnt(t)]).filter(x => x[1] >= 5);
    let src = 'comandante';
    if (!types.length) {
      const all = new Map();
      main.forEach(i => subOf(i).forEach(t => { if (t !== '*') all.set(t, (all.get(t) || 0) + qty.get(i)); }));
      types = [...all.keys()].map(t => [t, cnt(t)]).filter(x => x[1] >= 12);
      src = 'mazo';
    }
    types.sort((a, b) => b[1] - a[1]);
    types = types.slice(0, 2);
    return { types: types.map(x => x[0]), n: types.length ? types[0][1] : 0, src: types.length ? src : '' };
  }
  // Sinergia de una carta con el mazo, 0–1, con el motivo legible
  function synOf(ctx, i) {
    let s = 0, why = '';
    const up = (v, w) => { if (v > s) { s = v; why = w; } };
    const refs = refOf(i);
    for (const t of ctx.tribe.types) {
      if (isMember(i, t)) up(0.6, 'sinergia: ' + t);
      if (refs.includes(t)) up(has(i, R.reducer) ? 0.9 : 0.8, has(i, R.reducer) ? 'reductor de coste (' + t + ')' : 'apoya a ' + t);
    }
    // reductor general: vale si el mazo tiene bastantes hechizos de su alcance (12+)
    if (has(i, R.reducer) && scopeOf(i) === '@chosen' && ctx.tribe.types.length) up(0.9, 'reductor de coste (tipo elegido: ' + ctx.tribe.types[0] + ')');
    if (has(i, R.reducer)) { const sc = scopeOf(i); if (sc && (ctx.scope[sc] || 0) >= 12) up(0.65, 'reductor de coste (' + SCOPE_ES[sc] + ')'); else up(0.4, 'reductor de coste poco útil aquí'); }
    const mb = mechBits(i);
    if (ctx.mech && mb) for (const k of Object.keys(M)) {
      if (mb & ctx.mech.cmd & M[k]) up(0.75, MECH_ES[k] + ', como ' + ctx.cmdName);
      else if (mb & ctx.mech.deck & M[k]) up(0.6, MECH_ES[k] + ' (plan del mazo)');
    }
    if (ctx.synergy) {
      const v = ctx.synergy.get(i) || 0, inc = (ctx.synergy.incl && ctx.synergy.incl.get(i)) || 0;
      up(v, inc >= 0.4 ? 'en ' + Math.round(inc * 100) + '% de los mazos de ' + ctx.cmdName : 'jugada con ' + ctx.cmdName);
    }
    return { s, why };
  }
  const isLand = i => (cards[i][TB] & T.land) !== 0;
  const isGC = i => (cards[i][FLAGS] & 1) !== 0;
  const isBanned = i => (cards[i][FLAGS] & 2) !== 0;
  const isFastGC = i => isGC(i) && fastSet.has(i);
  // Game Changer que sobra: por encima del total o del cupo de maná rápido
  const gcOverflow = (rep, i) => isGC(i) && (rep.gcs.length > rep.gcMax || (isFastGC(i) && rep.fast.length > rep.fastMax));
  // ¿Cabe un Game Changer más (contando gcAdded / fastAdded ya elegidos)?
  const gcRoom = (rep, i, gcAdded = 0, fastAdded = 0) => !isGC(i) || (rep.gcs.length + gcAdded < rep.gcMax && (!fastSet.has(i) || rep.fast.length + fastAdded < rep.fastMax));
  const ciLetters = m => COLORS.filter((c, k) => m & (1 << k)).join('') || 'C';

  function comboInfo(j) {
    const co = combos[j];
    const feats = co[5].map(f => features[f]);
    const txt = feats.join(' · ');
    const infinite = feats.some(f => /^infinite/i.test(f));
    const win = feats.some(f => /win the game|infinite (damage|lifeloss|life loss|mill|combat)|each opponent loses|lose the game/i.test(f));
    const turns = feats.some(f => /infinite turns|extra turn/i.test(f));
    const lock = feats.some(f => /lock/i.test(f));
    const mvSum = co[1].reduce((a, i) => a + cards[i][MV], 0);
    return { j, id: co[0], cards: co[1], tag: co[2], pop: co[3], manaNeeded: co[4], feats, txt, infinite, win, turns, lock, req: co[6], cmdr: co[7], mvSum, size: co[1].length };
  }

  // Clasificación de un combo para el bracket elegido (se guarda en .b3 por compatibilidad).
  // Regla oficial desde el 14-12-2026: B1-B3 "No two-card combos" (sin la antigua excepción de
  // "antes del turno 6"); en B4 y B5 los combos están permitidos.
  function comboB3(ci, B = 3) {
    const two = ci.size + ci.req <= 2;
    if (ci.tag === 'B') return { st: 'bad', why: 'usa una carta prohibida' };
    if (ruleOf(B).twoCard) return { st: 'ok', why: `combos permitidos en B${B}` };
    if (ci.turns && (ci.infinite || ci.lock)) return { st: 'bad', why: 'turnos extra encadenados / bloqueo' };
    if (ci.tag === 'R') return { st: 'bad', why: 'Spellbook lo etiqueta Ruthless (High-Power o más)' };
    if (two && (ci.infinite || ci.win)) return { st: 'bad', why: `combo de 2 cartas: no se permite en B${B}` };
    if (ci.tag === 'S') return { st: 'warn', why: 'Spellbook lo etiqueta Spicy' };
    return { st: 'ok', why: two ? '2 cartas, pero no gana ni es infinito' : 'combo de 3+ piezas o de valor' };
  }

  function analyze(parsed, opts) {
    opts = Object.assign({ bracket: 3, budget: 0, commanders: null, plan: null }, opts || {});
    const cmds = (opts.commanders && opts.commanders.length ? opts.commanders : parsed.commanders).filter(i => i >= 0);
    const deckIdx = [], qty = new Map();
    parsed.list.forEach(e => { qty.set(e.idx, e.qty); deckIdx.push(e.idx); });
    cmds.forEach(i => { if (!qty.has(i)) { qty.set(i, 1); deckIdx.push(i); } });
    const inDeck = new Set(deckIdx);
    const total = [...qty.values()].reduce((a, b) => a + b, 0);
    const ci = cmds.length ? ciOf(cmds) : ciOf(deckIdx);
    const main = deckIdx.filter(i => !cmds.includes(i));
    const count = (pred) => main.reduce((a, i) => a + (pred(i) ? qty.get(i) : 0), 0);

    // Roles
    const roles = {};
    rangesFor(opts.plan).forEach(r => {
      const pred = r.k === 'land' ? isLand : r.k === 'protection' ? (i => has(i, R.protection) || has(i, R.counter)) : r.k === 'ramp' ? (i => !isLand(i) && (has(i, R.ramp) || has(i, R.reducer))) : (i => !isLand(i) && has(i, R[r.k]));
      const list = main.filter(pred);
      const n = count(pred);
      roles[r.k] = { ...r, n, list, st: n < r.min ? 'low' : n > r.max ? 'high' : 'ok' };
    });
    const nonland = main.filter(i => !isLand(i));
    const tribe = tribeOf(cmds, main, qty);
    const nl = main.filter(i => !isLand(i)), cq = pred => nl.reduce((a, i) => a + (pred(cards[i]) ? qty.get(i) : 0), 0);
    const scope = { '@creature': cq(c => c[TB] & T.creature), '@colorless': cq(c => !c[CI]), '@artifact': cq(c => c[TB] & T.artifact), '@instant': cq(c => c[TB] & (T.instant | T.sorcery)), '@noncreature': cq(c => !(c[TB] & T.creature)), '@any': cq(() => true) };
    const mech = mechOf(cmds, main, qty);
    const pins = new Set([...(opts.pins || [])].filter(i => inDeck.has(i)));
    const synCtx = { scope, tribe, mech, synergy: opts.synergy || null, cmdName: cmds.length ? cards[cmds[0]][N].split(',')[0] : 'tu comandante' };
    const syn = new Map();
    main.forEach(i => { const x = synOf(synCtx, i); if (x.s > 0) syn.set(i, x); });
    const nlCount = count(i => !isLand(i));
    const avgMV = nlCount ? nonland.reduce((a, i) => a + cards[i][MV] * qty.get(i), 0) / nlCount : 0;
    const curve = [0, 0, 0, 0, 0, 0, 0, 0];
    nonland.forEach(i => { curve[Math.min(7, cards[i][MV])] += qty.get(i); });

    // Maná: pips vs fuentes
    const pips = [0, 0, 0, 0, 0], sources = [0, 0, 0, 0, 0];
    nonland.forEach(i => { const p = cards[i][PIPS]; for (let k = 0; k < 5; k++) pips[k] += (+p[k] || 0) * qty.get(i); });
    main.filter(isLand).forEach(i => {
      const pr = cards[i][PROD]; const q = qty.get(i);
      const fetchAny = pr === 0 && /search|any color|of any/i.test(cards[i][N]) ? 0 : 0;
      for (let k = 0; k < 5; k++) if ((pr & (1 << k)) && (ci & (1 << k))) sources[k] += q;
      if (fetchAny) { /* reservado */ }
    });
    // Rampa que fija colores (signets, rocks)
    main.filter(i => !isLand(i) && has(i, R.ramp)).forEach(i => { const pr = cards[i][PROD]; for (let k = 0; k < 5; k++) if ((pr & (1 << k)) && (ci & (1 << k))) sources[k] += 0.5 * qty.get(i); });
    const pipTotal = pips.reduce((a, b) => a + b, 0) || 1;
    // Tierras: un solo criterio por mazo. La recomendación sale de la curva y la rampa, y el rango
    // del medidor (Resumen, Mejoras, pros/contras) es esa recomendación ±1, no un 35–38 fijo.
    const landRec = Math.max(33, Math.min(40, Math.round(31 + avgMV * 2.2 - Math.max(0, count(i => !isLand(i) && has(i, R.ramp)) - 10) * 0.5) + ((goalOf(opts.plan) || {}).landDelta || 0)));
    { const L = roles.land; L.min = landRec - 1; L.max = landRec + 1; L.st = L.n < L.min ? 'low' : L.n > L.max ? 'high' : 'ok'; }
    const landsN = roles.land.n;
    const mana = COLORS.map((c, k) => {
      if (!(ci & (1 << k))) return null;
      const share = pips[k] / pipTotal;
      const want = Math.max(10, Math.round(share * landsN * 1.05 + (pips[k] > 0 ? 4 : 0)));
      return { c, k, pips: pips[k], share, sources: Math.round(sources[k] * 10) / 10, want, st: sources[k] + 0.01 < want * 0.85 ? 'low' : 'ok' };
    }).filter(Boolean);

    // Reglas de Bracket
    const gcs = deckIdx.filter(isGC);
    const banned = deckIdx.filter(isBanned);
    const mld = main.filter(i => has(i, R.mld));
    const extra = main.filter(i => has(i, R.extra));
    const offColor = cmds.length ? main.filter(i => !subset(cards[i][CI], ci)) : [];
    const dupes = main.filter(i => qty.get(i) > 1 && !(cards[i][TB] & T.basic) && !/any number of cards named/i.test(cards[i][N]));

    // Combos
    const seen = new Set(), included = [], almost = [];
    deckIdx.forEach(i => (comboByCard.get(i) || []).forEach(j => {
      if (seen.has(j)) return; seen.add(j);
      const co = combos[j];
      const missing = co[1].filter(x => !inDeck.has(x));
      if (missing.length === 0) {
        const info = comboInfo(j);
        if (info.cmdr.length && !info.cmdr.every(k => cmds.includes(co[1][k]))) info.needsCmd = true;
        info.b3 = comboB3(info, opts.bracket); included.push(info);
      } else if (missing.length === 1 && co[1].length >= 2) {
        const m = missing[0];
        if (!subset(cards[m][CI], ci) || isBanned(m)) return;
        const info = comboInfo(j);
        if (info.cmdr.length && !info.cmdr.every(k => cmds.includes(co[1][k]))) return;
        info.missing = m; info.b3 = comboB3(info, opts.bracket); almost.push(info);
      }
    }));
    const byScore = (a, b) => (b.win - a.win) || (b.infinite - a.infinite) || (b.pop - a.pop);
    included.sort(byScore); almost.sort((a, b) => b.pop - a.pop);

    const extraN = extra.reduce((a, i) => a + qty.get(i), 0);
    // Una sola carta de turno extra vale en B1-B3; con recursión de conjuros/instantáneos puede repetirse
    const extraChain = extraN >= 2 || (extraN >= 1 && main.some(i => has(i, R.recursion) && cards[i][TB] & (T.instant | T.sorcery)));
    const twoEarly = included.filter(c => c.b3.st === 'bad');
    const checks = [];
    const B = opts.bracket, rule = ruleOf(B);
    const gcMax = rule.gc, fastMax = rule.fast;
    const fast = gcs.filter(isFastGC);
    const lim = n => (n === Infinity ? 'sin límite' : n);
    checks.push({ k: 'size', label: 'Tamaño del mazo', st: total === 100 ? 'ok' : 'bad', val: `${total} / 100`, cards: [] });
    checks.push({ k: 'ci', label: 'Identidad de color', st: !cmds.length ? 'warn' : offColor.length ? 'bad' : 'ok', val: cmds.length ? (offColor.length ? `${offColor.length} fuera de ${ciLetters(ci)}` : ciLetters(ci)) : 'elige comandante', cards: offColor });
    checks.push({ k: 'banned', label: 'Cartas prohibidas', st: banned.length ? 'bad' : 'ok', val: banned.length ? `${banned.length}` : 'ninguna', cards: banned });
    checks.push({ k: 'dupes', label: 'Singleton', st: dupes.length ? 'bad' : 'ok', val: dupes.length ? `${dupes.length} repetidas` : 'correcto', cards: dupes });
    checks.push({ k: 'gc', label: 'Game Changers', st: gcs.length > gcMax ? 'bad' : 'ok', val: gcMax === Infinity ? `${gcs.length} (sin límite)` : `${gcs.length} / ${gcMax}`, cards: gcs });
    if (gcMax > 0 && fastMax !== Infinity) checks.push({ k: 'fast', label: 'Game Changers de maná rápido', st: fast.length > fastMax ? 'bad' : 'ok', val: `${fast.length} / ${lim(fastMax)}`, cards: fast });
    checks.push({ k: 'mld', label: 'Destrucción masiva de tierras', st: mld.length && !rule.mld ? 'bad' : 'ok', val: mld.length ? `${mld.length}` : 'ninguna', cards: mld });
    checks.push({ k: 'extra', label: 'Turnos extra', st: extraN > rule.extraMax || (rule.extraMax !== Infinity && included.some(c => c.turns)) ? 'bad' : rule.extraMax !== Infinity && extraChain ? 'warn' : 'ok', val: extraN ? `${extraN}${rule.extraMax !== Infinity ? ' / ' + rule.extraMax : ''}${extraChain && rule.extraMax !== Infinity ? ', encadenables' : ''}` : 'ninguno', cards: extra });
    checks.push({ k: 'combo', label: 'Combos de 2 cartas', st: twoEarly.length ? 'bad' : included.some(c => c.b3.st === 'warn') ? 'warn' : 'ok', val: rule.twoCard ? 'permitidos' : twoEarly.length ? `${twoEarly.length}` : 'ninguno', cards: [...new Set(twoEarly.flatMap(c => c.cards))] });
    const fails = checks.filter(c => c.st === 'bad').length, warns = checks.filter(c => c.st === 'warn').length;

    // Estimación de bracket "real": el más bajo cuyas reglas cumple el mazo
    const twoCardWin = included.some(c => comboB3(c, 3).st === 'bad');
    let est = 2;
    if (gcs.length || included.some(c => c.infinite || c.win) || avgMV < 2.6) est = 3;
    if (gcs.length > 3 || fast.length || twoCardWin || extraN > 1) est = 4;
    if (gcs.length > 6 || fast.length > 3 || mld.length) est = 5;

    return { cmds, ci, ciL: ciLetters(ci), total, deckIdx, qty, inDeck, main, roles, avgMV, curve, mana, landRec, gcs, fast, banned, mld, extra, included, almost, checks, fails, warns, est, bracket: B, bracketName: rule.name, gcMax, fastMax, plan: opts.plan || null, tribe, mech, pins, pinsKey: opts.pinsKey || '', syn, synCtx, synergy: opts.synergy || null };
  }

  // Puntuación de corte: alta = mejor candidato a salir
  function cutScore(rep, i) {
    const c = cards[i];
    let s = Math.min(1, Math.log10(c[RANK] + 10) / 5) * 50;
    if (c[MV] >= 6) s += (c[MV] - 5) * 7;
    const roleBits = c[ROLES] & 255;
    let nr = 0; for (let b = roleBits; b; b &= b - 1) nr++;
    s -= nr * 12;
    if (rep.included.some(co => co.cards.includes(i))) s -= 40;
    if (rep.almost.some(co => co.cards.includes(i))) s -= 10;
    if (gcOverflow(rep, i)) s += 30;
    if (has(i, R.mld) && !ruleOf(rep.bracket).mld) s += 60;
    const sy = rep.syn && rep.syn.get(i);
    if (sy) s -= sy.s * 60;
    const th = themeOf(rep.plan);
    if (th) { const ts = th.score.get(i) || 0; s -= ts * 60; if (!ts && !isLand(i) && !roleBits) s += 10; }
    return s;
  }

  // Con objetivo: funciones que sube y que están en su mínimo o por debajo no se proponen para cortar
  function protectedByGoal(rep, i) {
    const g = goalOf(rep.plan); if (!g) return false;
    return Object.keys(g.ranges).some(k => {
      const bit = k === 'protection' ? (R.protection | R.counter) : R[k];
      return has(i, bit) && rep.roles[k] && rep.roles[k].n <= rep.roles[k].min;
    });
  }
  function cutCandidates(rep, n) {
    const th = themeOf(rep.plan);
    const hard = i => (has(i, R.mld) && !ruleOf(rep.bracket).mld) || gcOverflow(rep, i);
    const synS = i => (rep.syn && rep.syn.get(i) ? rep.syn.get(i).s : 0);
    return rep.main.filter(i => !isLand(i) && !(cards[i][TB] & T.basic) && !protectedByGoal(rep, i) && ((synS(i) < 0.6 && !(rep.pins && rep.pins.has(i))) || hard(i)))
      .map(i => {
        const c = cards[i], why = [];
        if (rep.pins && rep.pins.has(i)) why.push('protegida, pero incumple el Bracket');
        if (has(i, R.mld) && !ruleOf(rep.bracket).mld) why.push('MLD: prohibido en B' + rep.bracket);
        if (gcOverflow(rep, i)) why.push(rep.gcs.length > rep.gcMax ? 'Game Changer de sobra' : 'maná rápido de sobra');
        if (c[MV] >= 6) why.push(`VM ${c[MV]}`);
        if (!(c[ROLES] & (255 | R.reducer)) && !synS(i)) why.push('sin rol de soporte');
        if (synS(i)) { const w = rep.syn.get(i).why; why.push(/^jugada con /.test(w) ? 'poco ' + w : /^en \d+% /.test(w) ? 'solo ' + w : 'poca sinergia (' + w + ')'); }
        if (c[RANK] > 12000) why.push('muy poco jugada en EDHREC');
        if (th && !th.score.get(i)) why.push('fuera del tema ' + th.name);
        if (!why.length) why.push(c[RANK] < 999999 ? `rango EDHREC #${c[RANK]}` : 'sin datos de uso');
        return { i, s: cutScore(rep, i), why };
      })
      .sort((a, b) => b.s - a.s).slice(0, n || 10);
  }

  // Sugerencias por rol deficiente, dentro de la identidad y respetando el Bracket
  function suggest(rep, roleKey, n, opts) {
    opts = opts || {};
    const budget = opts.budget || 0;
    const out = [];
    const bit = roleKey === 'protection' ? (R.protection | R.counter) : R[roleKey];
    for (let i = 0; i < cards.length; i++) {
      const c = cards[i];
      if (rep.inDeck.has(i) || (c[FLAGS] & 2) || !subset(c[CI], rep.ci)) continue;
      if (roleKey === 'land') { if (!(c[TB] & T.land) || (c[TB] & T.basic)) continue; if (!c[PROD] || (c[PROD] & 31 & rep.ci) === 0) continue; }
      else {
        if (c[TB] & T.land) continue;
        // reductores como rampa solo si son de la tribu del mazo
        const redOk = roleKey === 'ramp' && (c[ROLES] & R.reducer) && rep.tribe && refOf(i).some(t => rep.tribe.types.includes(t));
        if (!(c[ROLES] & bit) && !redOk) continue;
      }
      if ((c[ROLES] & R.mld) && !ruleOf(rep.bracket).mld) continue;
      if ((c[ROLES] & R.extra) && rep.bracket <= 3) continue;
      if (!gcRoom(rep, i)) continue;
      if (!affordable(i, budget, opts.left)) continue;
      if (c[RANK] >= 999999) continue;
      if (roleKey === 'draw' && (c[ROLES] & (R.ramp | R.counter))) continue;
      if (opts.exclude && opts.exclude.has(i)) continue;
      out.push(i);
    }
    const g = goalOf(rep.plan), th = themeOf(rep.plan);
    const cheap = i => (g && g.id === 'ramp' && roleKey === 'ramp' && cards[i][MV] <= 2 ? 0 : 1);
    const ts = i => (th ? th.score.get(i) || 0 : 0);
    const sbMap = new Map(out.map(i => [i, rep.synCtx ? Math.round(synOf(rep.synCtx, i).s * 2) : 0]));
    const sb = i => sbMap.get(i);   // tramos de sinergia: 0, 1, 2
    out.sort((a, b) => (cheap(a) - cheap(b)) || (ts(b) - ts(a)) || (sb(b) - sb(a)) || (cards[a][RANK] - cards[b][RANK]));
    return out.slice(0, n || 8);
  }

  // Puntuación 0–1 por carta en una página de tema de EDHREC; score.incl guarda la inclusión
  function themeScore(doc) {
    const m = new Map(), incl = new Map(), total = (doc && doc.decks) || 1;
    ((doc && doc.cards) || []).forEach(([name, n, pot, syn]) => {
      const i = find(name); if (i < 0 || m.has(i)) return;
      const inc = Math.min(1, n / (pot || total));
      incl.set(i, inc);
      m.set(i, Math.min(1, 0.6 * inc + 0.4 * Math.max(0, syn || 0)));
    });
    m.incl = incl;
    return m;
  }
  // Cartas del tema que no están en el mazo, con los mismos filtros que edhrecCompare
  function themeSuggest(rep, n, opts) {
    const th = themeOf(rep.plan); if (!th) return [];
    opts = opts || {};
    const out = [];
    th.score.forEach((score, i) => {
      const c = cards[i];
      if (rep.inDeck.has(i) || (c[FLAGS] & 2) || !subset(c[CI], rep.ci) || score <= 0) return;
      if ((c[ROLES] & R.mld) && !ruleOf(rep.bracket).mld) return;
      if ((c[ROLES] & R.extra) && rep.bracket <= 3) return;
      if (!gcRoom(rep, i)) return;
      if (opts.exclude && opts.exclude.has(i)) return;
      if (!affordable(i, opts.budget, opts.left)) return;
      out.push({ i, score, incl: (th.score.incl && th.score.incl.get(i)) || 0 });
    });
    out.sort((a, b) => (b.score - a.score) || (cards[a.i][RANK] - cards[b.i][RANK]));
    return out.slice(0, n || 12);
  }

  function gcAdvice(rep, opts) {
    const left = rep.gcMax - rep.gcs.length;
    const fastOver = Math.max(0, rep.fast.length - rep.fastMax);
    if (left < 0 || fastOver > 0) {
      // primero el maná rápido que sobra; luego el resto, de menos a más imprescindible
      const pinned = i => (rep.pins && rep.pins.has(i) ? 1 : 0);   // las protegidas, las últimas
      const order = list => list.filter(i => !rep.cmds.includes(i)).sort((a, b) => pinned(a) - pinned(b) || cutScore(rep, b) - cutScore(rep, a));
      const fastCut = order(rep.fast).slice(0, fastOver);
      const ranked = [...fastCut, ...order(rep.gcs.filter(i => !fastCut.includes(i)))];
      return { mode: 'cut', over: Math.max(-left, fastOver), list: ranked };
    }
    if (left > 0 && rep.gcMax !== Infinity) {
      const pool = [];
      for (let i = 0; i < cards.length; i++) {
        const c = cards[i];
        if (!(c[FLAGS] & 1) || (c[FLAGS] & 2) || rep.inDeck.has(i) || !subset(c[CI], rep.ci) || !gcRoom(rep, i)) continue;
        if (opts && !affordable(i, opts.budget, opts.left)) continue;
        pool.push(i);
      }
      // prioriza los que cubren roles deficientes
      const low = Object.values(rep.roles).filter(r => r.st === 'low' && r.k !== 'land').map(r => r.k);
      const score = i => cards[i][RANK] - (low.some(k => has(i, R[k] || 0)) ? 4000 : 0);
      pool.sort((a, b) => score(a) - score(b));
      return { mode: 'add', left, list: pool.slice(0, 6) };
    }
    return { mode: 'full', left: 0, list: [] };
  }

  function replacementFor(rep, i, opts) {
    const c = cards[i]; const bits = c[ROLES] & 255;
    let best = -1;
    const tmask = T.creature | T.artifact | T.enchantment | T.instant | T.sorcery | T.planeswalker | T.land;
    for (let j = 0; j < cards.length; j++) {
      const d = cards[j];
      if (rep.inDeck.has(j) || (d[FLAGS] & 3) || !subset(d[CI], rep.ci) || (d[TB] & T.land) !== (c[TB] & T.land)) continue;
      if (bits && !(d[ROLES] & bits)) continue;
      if (!bits && (d[TB] & tmask) !== (c[TB] & tmask)) continue;
      if ((bits & R.draw) && !(bits & R.ramp) && (d[ROLES] & R.ramp)) continue;
      if ((d[ROLES] & (R.mld | R.extra))) continue;
      if (opts && !affordable(j, opts.budget, opts.left)) continue;
      if (opts && opts.exclude && opts.exclude.has(j)) continue;
      if (rep.gcMax !== Infinity && (d[FLAGS] & 1)) continue;
      if (Math.abs(d[MV] - c[MV]) > 2) continue;
      if (best < 0 || d[RANK] < cards[best][RANK]) best = j;
    }
    return best;
  }

  // Plan automático dentro de presupuesto: arregla el bracket y tapa huecos
  function autoPlan(rep, o) {
    o = Object.assign({ total: 0, perCard: 0, maxSwaps: 12 }, o || {});
    let left = o.total > 0 ? o.total * 100 : Infinity;
    const steps = [], cut = new Set(), add = new Set();
    const roleCount = {}; Object.values(rep.roles).forEach(r => { roleCount[r.k] = r.n; });
    const bitsOf = i => cards[i][ROLES];
    const roleKeys = ['ramp', 'draw', 'removal', 'wipe', 'protection', 'recursion'];
    const rolesHit = i => roleKeys.filter(k => k === 'protection' ? bitsOf(i) & (R.protection | R.counter) : bitsOf(i) & R[k]);
    const take = (c, a, why, kind) => {
      if (a >= 0) { const p = Math.max(0, priceOf(a)); left -= p; add.add(a); rolesHit(a).forEach(k => roleCount[k]++); }
      if (c >= 0) { cut.add(c); rolesHit(c).forEach(k => roleCount[k]--); }
      steps.push({ cut: c, add: a, why, kind, cost: a >= 0 ? Math.max(0, priceOf(a)) : 0 });
    };
    const exclude = () => new Set([...add, ...rep.inDeck]);
    const repl = (i) => replacementFor(rep, i, { budget: o.perCard, left, exclude: exclude() });
    // 1) reglas rotas
    const forced = [];
    if (!ruleOf(rep.bracket).mld) rep.mld.forEach(i => forced.push([i, 'MLD no se permite en B' + rep.bracket, 'rule']));
    rep.banned.forEach(i => { if (!rep.cmds.includes(i)) forced.push([i, 'prohibida en Commander', 'rule']); });
    rep.checks.find(c => c.k === 'ci').cards.forEach(i => forced.push([i, 'fuera de la identidad de color', 'rule']));
    if (rep.gcs.length > rep.gcMax || rep.fast.length > rep.fastMax) {
      const g = gcAdvice(rep, { budget: o.perCard });
      g.list.slice(0, g.over).forEach(i => forced.push([i, isFastGC(i) && rep.fast.length > rep.fastMax ? 'maná rápido por encima del límite de B' + rep.bracket : 'Game Changer por encima del límite', 'rule']));
    }
    rep.included.filter(c => c.b3.st === 'bad').forEach(c => {
      const piece = c.cards.filter(i => !rep.cmds.includes(i)).sort((a, b) => ((rep.pins && rep.pins.has(a) ? 1 : 0) - (rep.pins && rep.pins.has(b) ? 1 : 0)) || rolesHit(a).length - rolesHit(b).length || cards[b][RANK] - cards[a][RANK])[0];
      if (piece !== undefined && !forced.some(f => f[0] === piece)) forced.push([piece, 'rompe el combo temprano ' + c.cards.map(x => cards[x][N]).join(' + '), 'rule']);
    });
    forced.forEach(([i, why, kind]) => { if (cut.has(i)) return; const r = repl(i); take(i, r, why, kind); });
    const cutPool = cutCandidates(rep, 40).map(x => x.i).filter(i => !rep.cmds.includes(i));
    const nextCut = () => {
      const gcNow = rep.gcs.filter(g => !cut.has(g)).length;
      for (const i of cutPool) {
        if (cut.has(i)) continue;
        if (isGC(i) && gcNow <= rep.gcMax && !(isFastGC(i) && rep.fast.length > rep.fastMax)) continue;      // no regales un Game Changer válido
        if (cards[i][RANK] < 400) continue;               // staple muy jugado: no se toca
        if (rep.included.some(co => co.cards.includes(i) && co.b3.st !== 'bad')) continue;
        const hurts = rolesHit(i).some(k => roleCount[k] <= rep.roles[k].min);
        if (!hurts) return i;
      }
      return -1;
    };
    // 1b) tierras al rango del mazo (recomendación ±1)
    const notes = [];
    const L = rep.roles.land;
    let landN = L.n;
    const landTxt = () => landN + ' de ' + L.min + '–' + L.max;
    while (landN < L.min && steps.length < o.maxSwaps) {
      const s = suggest(rep, 'land', 1, { budget: o.perCard, left, exclude: exclude() });
      const c = nextCut();
      if (!s.length || c < 0) break;
      take(c, s[0], 'faltan tierras (' + landTxt() + ')', 'land');
      landN++;
    }
    if (landN < L.min) notes.push('Faltan ' + (L.min - landN) + ' tierra' + (L.min - landN > 1 ? 's' : '') + ' y no hay más candidatas con este presupuesto: añade básicas en Lista.');
    if (landN > L.max) {
      // no básicas menos jugadas primero; las básicas no se cortan (los cambios van por carta completa)
      const pool = rep.main.filter(i => isLand(i) && !(cards[i][TB] & T.basic) && !cut.has(i)).sort((a, b) => cards[b][RANK] - cards[a][RANK]);
      for (const i of pool) {
        if (landN <= L.max || steps.length >= o.maxSwaps) break;
        const need = roleKeys.map(k => rep.roles[k]).sort((a, b) => (roleCount[a.k] - a.min) - (roleCount[b.k] - b.min))[0];
        const s = suggest(rep, need.k, 1, { budget: o.perCard, left, exclude: exclude() });
        take(i, s.length ? s[0] : -1, 'sobran tierras (' + landTxt() + ')', 'land');
        landN -= rep.qty.get(i) || 1;
      }
      if (landN > L.max) notes.push('Sobran ' + (landN - L.max) + ' tierra' + (landN - L.max > 1 ? 's' : '') + ' básica' + (landN - L.max > 1 ? 's' : '') + ': quítalas a mano en Lista.');
    }
    // 2) huecos de rol
    let guard = 0;
    while (steps.length < o.maxSwaps && guard++ < 30) {
      const low = roleKeys.map(k => rep.roles[k]).filter(r => roleCount[r.k] < r.min).sort((a, b) => (roleCount[a.k] - a.min) - (roleCount[b.k] - b.min));
      if (!low.length) break;
      const r = low[0];
      const s = suggest(rep, r.k, 1, { budget: o.perCard, left, exclude: exclude() });
      const c = nextCut();
      if (!s.length || c < 0) break;
      take(c, s[0], 'faltan ' + r.label.toLowerCase(), 'role');
    }
    // 2b) cartas del tema elegido
    if (themeOf(rep.plan)) {
      let n = 0;
      while (n < 4 && steps.length < o.maxSwaps) {
        const gcNow = rep.gcs.filter(g => !cut.has(g)).length + [...add].filter(isGC).length;
        const s = themeSuggest(rep, 20, { budget: o.perCard, left, exclude: exclude() }).filter(x => gcRoom(rep, x.i, gcNow - rep.gcs.length, [...add].filter(isFastGC).length - rep.fast.filter(g => cut.has(g)).length))[0];
        if (!s) break;
        const c = nextCut(); if (c < 0) break;
        take(c, s.i, 'tema ' + rep.plan.name + ': en el ' + Math.round(s.incl * 100) + ' % de esos mazos', 'theme');
        n++;
      }
    }
    // 3) combos a una carta, si sobra presupuesto
    groupAlmost(rep).filter(x => (x.win || x.infinite) && x.st === 'ok' && !add.has(x.m) && !(isGC(x.m))).slice(0, 2).forEach(x => {
      if (steps.length >= o.maxSwaps || !affordable(x.m, o.perCard, left)) return;
      const c = nextCut(); if (c < 0) return;
      take(c, x.m, 'completa combo con ' + x.best.cards.filter(i => i !== x.m).map(i => cards[i][N]).join(' + '), 'combo');
    });
    const spent = steps.reduce((a, s) => a + s.cost, 0);
    return { steps, spent, left, cut, add, notes, overBudget: o.total > 0 && spent > o.total * 100 };
  }

  // Slug al estilo EDHREC: "Muldrotha, the Gravetide" -> "muldrotha-the-gravetide"
  function edhrecSlug(idxs) {
    const one = i => cards[i][N].split(' // ')[0].toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9 -]/g, '').trim().replace(/\s+/g, '-');
    return idxs.map(one).sort().join('-');
  }
  // Compara la lista con los datos de EDHREC de su comandante
  function edhrecCompare(rep, doc, o) {
    o = o || {};
    const total = doc.decks || (doc.cards[0] && doc.cards[0][2]) || 1;
    const rows = [];
    doc.cards.forEach(([name, n, pot, syn]) => {
      const i = find(name); if (i < 0) return;
      rows.push({ i, incl: n / (pot || total), syn: syn || 0, n });
    });
    const known = new Map(rows.map(r => [r.i, r]));
    const nonBasic = rep.main.filter(i => !(cards[i][TB] & T.basic));
    const inList = nonBasic.filter(i => known.has(i));
    const missing = rows.filter(r => !rep.inDeck.has(r.i) && subset(cards[r.i][CI], rep.ci) && !(cards[r.i][FLAGS] & 2))
      .filter(r => !((cards[r.i][ROLES] & (R.mld | R.extra)) && rep.bracket <= 3))
      .filter(r => affordable(r.i, o.budget))
      .sort((a, b) => b.incl - a.incl);
    const rare = nonBasic.filter(i => !isLand(i) && (!known.has(i) || known.get(i).incl < 0.05));
    const synAvg = inList.length ? inList.reduce((a, i) => a + known.get(i).syn, 0) / inList.length : 0;
    return { total, rows: rows.length, overlap: inList.length, nonBasic: nonBasic.length, missing, rare, synAvg, partial: !!doc.partial };
  }

  // Agrupa los combos "a una carta" por la carta que falta
  function groupAlmost(rep) {
    const g = new Map();
    rep.almost.forEach(c => {
      let x = g.get(c.missing);
      if (!x) g.set(c.missing, x = { m: c.missing, combos: [], pop: 0, st: 'ok', win: false, infinite: false });
      x.combos.push(c); x.pop = Math.max(x.pop, c.pop);
      x.win = x.win || c.win; x.infinite = x.infinite || c.infinite;
      const order = { ok: 0, warn: 1, bad: 2 };
      if (order[c.b3.st] > order[x.st]) x.st = c.b3.st;
    });
    return [...g.values()].map(x => {
      x.gc = isGC(x.m); x.best = x.combos.slice().sort((a, b) => (b.win - a.win) || (b.infinite - a.infinite) || (b.pop - a.pop))[0];
      if (x.gc && !gcRoom(rep, x.m) && x.st === 'ok') x.st = 'warn';
      return x;
    }).sort((a, b) => (b.pop * (b.win || b.infinite ? 2 : 1)) - (a.pop * (a.win || a.infinite ? 2 : 1)));
  }

  function prosCons(rep) {
    const pros = [], cons = [];
    const r = rep.roles;
    Object.values(r).forEach(x => {
      if (x.st === 'ok') pros.push(`${x.label} en rango (${x.n}, objetivo ${x.min}–${x.max}).`);
      else if (x.st === 'low') cons.push(`Faltan ${x.label.toLowerCase()}: ${x.n} de ${x.min}–${x.max} recomendadas.`);
      else cons.push(`Exceso de ${x.label.toLowerCase()}: ${x.n} (máx. ${x.max}); hay espacio para otras piezas.`);
    });
    if (rep.avgMV <= 3.0) pros.push(`Curva ágil: valor de maná medio ${rep.avgMV.toFixed(2)}.`);
    else if (rep.avgMV >= 3.6) cons.push(`Curva pesada: valor de maná medio ${rep.avgMV.toFixed(2)}; arrancarás lento.`);
    const winC = rep.included.filter(c => (c.win || c.infinite) && c.b3.st !== 'bad');
    if (winC.length) pros.push(`${winC.length} combo${winC.length > 1 ? 's' : ''} ganador${winC.length > 1 ? 'es' : ''} compatible${winC.length > 1 ? 's' : ''} con B${rep.bracket}: cierras partidas en un gran turno.`);
    else cons.push('Sin combos ganadores detectados: depende de daño de combate o valor acumulado para cerrar.');
    if (rep.almost.length) pros.push(`${rep.almost.length} combos a una carta de distancia: buen margen para mejorar.`);
    if (rep.gcMax !== Infinity && rep.gcs.length < rep.gcMax) cons.push(`Usas ${rep.gcs.length} de ${rep.gcMax} Game Changers: tienes cupo de potencia sin usar.`);
    if (rep.gcs.length > rep.gcMax) cons.push(`Te pasas de Game Changers (${rep.gcs.length}/${rep.gcMax}): el mazo es Bracket ${rep.est} tal como está.`);
    if (rep.fast.length > rep.fastMax) cons.push(`Llevas ${rep.fast.length} Game Changer${rep.fast.length > 1 ? 's' : ''} de maná rápido y B${rep.bracket} admite ${rep.fastMax}.`);
    const lowC = rep.mana.filter(m => m.st === 'low');
    if (lowC.length) cons.push(`Fuentes cortas de ${lowC.map(m => m.c).join(', ')} para tu demanda de símbolos.`);
    else if (rep.mana.length > 1) pros.push('Base de maná equilibrada con tu demanda de colores.');
    return { pros, cons };
  }

  // Simulación de manos
  function deckArray(rep) {
    const a = [];
    rep.main.forEach(i => { for (let q = 0; q < rep.qty.get(i); q++) a.push(i); });
    return a;
  }
  function shuffle(a, rnd) { for (let k = a.length - 1; k > 0; k--) { const j = Math.floor(rnd() * (k + 1)); [a[k], a[j]] = [a[j], a[k]]; } return a; }
  function simulate(rep, n) {
    const base = deckArray(rep); let keep = 0, ramp2 = 0, land4 = 0, draw4 = 0, screw = 0, flood = 0;
    const rnd = Math.random;
    for (let t = 0; t < n; t++) {
      const d = shuffle(base.slice(), rnd);
      const hand = d.slice(0, 7);
      const l = hand.filter(isLand).length;
      if (l >= 2 && l <= 4) keep++;
      if (l <= 1) screw++; if (l >= 6) flood++;
      const byT2 = d.slice(0, 8), byT4 = d.slice(0, 10);
      if (byT2.some(i => !isLand(i) && has(i, R.ramp) && cards[i][MV] <= 2)) ramp2++;
      if (byT4.filter(isLand).length >= 4) land4++;
      if (byT4.some(i => !isLand(i) && has(i, R.draw))) draw4++;
    }
    const p = x => x / n;
    return { keep: p(keep), ramp2: p(ramp2), land4: p(land4), draw4: p(draw4), screw: p(screw), flood: p(flood) };
  }

  function exportList(rep, adds, cuts) {
    const out = [];
    rep.cmds.forEach(i => out.push(`1 ${cards[i][N]} *CMDR*`));
    rep.main.forEach(i => { if (!cuts.has(i)) out.push(`${rep.qty.get(i)} ${cards[i][N]}`); });
    adds.forEach(i => out.push(`1 ${cards[i][N]}`));
    return out.join('\n');
  }

  const api = { init, parse, analyze, suggestName, groupAlmost, autoPlan, edhrecSlug, edhrecCompare, priceOf, setPriceSource: s => { priceSrc = s; }, affordable, cutCandidates, suggest, gcAdvice, replacementFor, prosCons, simulate, exportList, find, comboInfo,
    get cards() { return cards; }, get meta() { return meta; }, T, R, TAGS, BRACKETS, isFastGC, ROLE_INFO, COLORS, col: { N, MV, TB, CI, PIPS, RANK, FLAGS, ROLES, PRICE, PROD, COST, CK, MECH }, M, MECH_ES, isLand, isGC, ciLetters, deckArray, shuffle, GOALS, themeScore, themeSuggest, synergyOf: (rep, i) => synOf(rep.synCtx, i) };
export default api;
export const DeckEngine = api;
