// Refresco diario: descarga los espejos de GitHub, verifica, genera y sustituye current (como tools/refresh.sh).
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { paths } from './config.js';
import { shardName } from '../shared/combo-shard.js';

const DAY = 24 * 3600 * 1000;
const MOR = 'https://github.com/Morador3/mtg-data/releases/latest/download';
const BIS = 'https://github.com/Bishara-LEB/mtg-data/releases/download/latest';
const MIN_CARDS = 30000;

// Nombre en raw/ = nombre en el manifiesto (oracle_cards / oracle_tags) para verificar las sumas
export const SOURCES = {
  manifest: { url: `${MOR}/manifest.json`, file: 'manifest.json', timeout: 60 },
  oracle: { url: `${MOR}/oracle_cards.jsonl.gz`, file: 'oracle_cards.jsonl.gz', timeout: 600 },
  tags: { url: `${MOR}/oracle_tags.jsonl.gz`, file: 'oracle_tags.jsonl.gz', timeout: 600 },
  ck: { url: `${BIS}/cardkingdom_pricelist.json.gz`, file: 'cardkingdom_pricelist.json.gz', timeout: 600 },
  spellbook: { url: `${BIS}/spellbook_variants.json.gz`, file: 'spellbook_variants.json.gz', timeout: 900 }
};

export function needsRefresh(status, now = Date.now()) {
  const built = Date.parse(status?.built ?? '');
  return Number.isNaN(built) || now - built > DAY;
}

export function readStatus(dataDir) {
  try { return JSON.parse(fs.readFileSync(path.join(paths(dataDir).current, 'status.json'), 'utf8')); } catch { return null; }
}

// Descarga cada fuente a raw/ en streaming; devuelve { manifest, oracle, tags, ck, spellbook } con rutas
export async function defaultDownload(rawDir, { fetchFn = fetch, log = () => {} } = {}) {
  const files = {};
  for (const [key, s] of Object.entries(SOURCES)) {
    const file = path.join(rawDir, s.file);
    log('descargando', s.url);
    const res = await fetchFn(s.url, { headers: { 'User-Agent': 'Forja/1.0' }, redirect: 'follow', signal: AbortSignal.timeout(s.timeout * 1000) });
    if (!res.ok) throw new Error(`HTTP ${res.status} al descargar ${s.url}`);
    await pipeline(Readable.fromWeb(res.body), fs.createWriteStream(file));
    files[key] = file;
  }
  return files;
}

async function sha256Gunzip(file) {
  const h = crypto.createHash('sha256');
  await pipeline(fs.createReadStream(file), zlib.createGunzip(), async function (source) {
    for await (const chunk of source) h.update(chunk);
  });
  return h.digest('hex');
}

// Verifica sha256 de lo descomprimido (oracle_cards, oracle_tags) y devuelve la fecha de Scryfall
async function verifyManifest(manifestPath, rawDir) {
  const m = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  let scryfall;
  for (const b of m.bulk) {
    if (b.type !== 'oracle_cards' && b.type !== 'oracle_tags') continue;
    if (await sha256Gunzip(path.join(rawDir, b.file)) !== b.sha256_uncompressed) throw new Error('checksum mismatch ' + b.file);
    if (b.type === 'oracle_cards') scryfall = b.scryfall_updated_at.slice(0, 10);
  }
  if (!scryfall) throw new Error('manifiesto sin oracle_cards');
  return scryfall;
}

function statusOf(cardsJson) {
  const cards = cardsJson.cards;
  return {
    scryfall: cardsJson.scryfall,
    built: cardsJson.built,
    spellbook: cardsJson.spellbook.slice(0, 10),
    cardkingdom: cardsJson.cardkingdom ?? '',
    game_changers: cards.filter(c => c[6] & 1).map(c => c[0]).sort(),
    banned: cards.filter(c => c[6] & 2).map(c => c[0]).sort()
  };
}

const RETRY_CODES = new Set(['EPERM', 'EBUSY', 'EACCES']);
async function renameRetry(rename, from, to, { tries = 5, delay = 200 } = {}) {
  for (let i = 1; ; i++) {
    try { return await rename(from, to); } catch (e) {
      if (i >= tries || !RETRY_CODES.has(e.code)) throw e;
      await new Promise(r => setTimeout(r, delay));
    }
  }
}

// current -> prev, out -> current. Si el segundo paso falla, prev vuelve a current: nunca queda la app sin datos.
async function swap(dataDir, outDir, { rename, retryDelay }) {
  const { current } = paths(dataDir);
  const prev = path.join(dataDir, 'prev');
  const opts = { delay: retryDelay };
  fs.rmSync(prev, { recursive: true, force: true });
  const hadCurrent = fs.existsSync(current);
  if (hadCurrent) await renameRetry(rename, current, prev, opts);
  try {
    await renameRetry(rename, outDir, current, opts);
  } catch (e) {
    if (hadCurrent) await renameRetry(rename, prev, current, opts);
    throw e;
  }
}

export async function refresh({ dataDir, download = defaultDownload, build, rename = fs.promises.rename, retryDelay = 200, log = () => {} }) {
  const p = paths(dataDir);
  const outDir = path.join(p.tmp, 'out');
  const clean = () => {
    for (const d of [p.raw, p.tmp]) {
      fs.rmSync(d, { recursive: true, force: true });
      fs.mkdirSync(d, { recursive: true });
    }
  };
  try {
    clean();
    build ??= (await import('./build/build.js')).buildData;
    const files = await download(p.raw, { log });
    const scryfall = await verifyManifest(files.manifest, p.raw);
    log('sumas OK, scryfall', scryfall);
    const { cardsJson, textsJson, combosJson, comboSteps = [] } = await build({
      oraclePath: files.oracle, spellbookPath: files.spellbook, tagsPath: files.tags, ckPath: files.ck, scryfall, log
    });
    const st = statusOf(cardsJson);
    if (cardsJson.cards.length <= MIN_CARDS) throw new Error(`solo ${cardsJson.cards.length} cartas (se esperan más de ${MIN_CARDS})`);
    if (!st.game_changers.length) throw new Error('sin Game Changers');
    fs.mkdirSync(outDir, { recursive: true });
    fs.writeFileSync(path.join(outDir, 'cards.json'), JSON.stringify(cardsJson));
    fs.writeFileSync(path.join(outDir, 'texts.json'), JSON.stringify(textsJson));
    fs.writeFileSync(path.join(outDir, 'combos.json'), JSON.stringify(combosJson));
    fs.writeFileSync(path.join(outDir, 'status.json'), JSON.stringify(st, null, 1));
    fs.mkdirSync(path.join(outDir, 'combo-steps'), { recursive: true });
    comboSteps.forEach((o, n) => fs.writeFileSync(path.join(outDir, 'combo-steps', shardName(n) + '.json'), JSON.stringify(o)));
    await swap(dataDir, outDir, { rename, retryDelay });
    log('refresco OK:', cardsJson.cards.length, 'cartas,', st.game_changers.length, 'GC,', combosJson.combos.length, 'combos');
    return { ok: true, status: st };
  } catch (e) {
    log('refresco fallido:', e.message);
    return { ok: false, error: e.message };
  } finally {
    try { clean(); } catch (e) { log('no se pudo limpiar raw/tmp:', e.message); }
  }
}

// Al arrancar (tras `delay`) refresca si los datos tienen > 24 h; después, cada 24 h.
export function scheduleRefresh(dataDir, {
  refreshFn, log = () => {}, now = Date.now,
  setTimeout: setT = setTimeout, setInterval: setI = setInterval, delay = 2000, every = DAY
} = {}) {
  refreshFn ??= () => refresh({ dataDir, log });
  const st = { refreshing: false, lastError: null, lastRun: null };
  let running = Promise.resolve();
  const run = () => {
    if (st.refreshing) return false;
    st.refreshing = true;
    running = (async () => {
      let r;
      try { r = await refreshFn(); } catch (e) { r = { ok: false, error: e.message }; }
      st.lastError = r.ok ? null : r.error;
      st.lastRun = new Date(now()).toISOString();
      st.refreshing = false;
      return r;
    })();
    return true;
  };
  setT(() => { if (needsRefresh(readStatus(dataDir), now())) run(); }, delay).unref?.();
  setI(run, every).unref?.();
  return { state: () => ({ ...st }), run, done: () => running };
}
