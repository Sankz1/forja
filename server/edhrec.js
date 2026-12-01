import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const PAGES = ['exhibition', 'core', 'upgraded', 'optimized', 'cedh'];
const BASE = 'https://json.edhrec.com/pages/commanders';
const TTL = 3 * 24 * 3600 * 1000;

export function bracketPage(n) {
  if (!Number.isInteger(n) || n < 1 || n > 5) throw new Error(`bracket invalido: ${n}`);
  return PAGES[n - 1];
}

export const validSlug = s => typeof s === 'string' && /^[a-z0-9-]+$/.test(s);

export function normalize(json, { bracketFallback = false } = {}) {
  const seen = new Map();
  for (const list of json.container?.json_dict?.cardlists ?? []) {
    for (const c of list.cardviews ?? []) {
      if (!seen.has(c.name)) seen.set(c.name, [c.name, c.num_decks, c.potential_decks, c.synergy]);
    }
  }
  return {
    decks: json.container?.json_dict?.card?.num_decks ?? 0,
    cards: [...seen.values()],
    fetched: null,
    partial: false,
    bracketFallback,
    stale: false,
    themes: (json.panels?.taglinks ?? []).map(t => ({ name: t.value, count: t.count })),
    curve: json.panels?.mana_curve ?? {},
  };
}

function readCache(file) {
  try {
    const d = JSON.parse(fs.readFileSync(file, 'utf8'));
    return d && Array.isArray(d.cards) && d.fetched ? d : null;
  } catch { return null; }
}

function writeCache(file, doc) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${crypto.randomUUID()}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(doc));
  fs.renameSync(tmp, file);
}

async function get(fetchFn, url) {
  const r = await fetchFn(url, { headers: { 'User-Agent': 'Forja/1.0' }, signal: AbortSignal.timeout(15000) });
  if (r.status === 404) return null;
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.json();
}

export async function getEdhrec(slug, bracket, { cacheDir, fetchFn = fetch, now = Date.now } = {}) {
  const page = bracketPage(bracket);
  const file = path.join(cacheDir, `${slug}~b${bracket}.json`);
  const cached = readCache(file);
  if (cached && now() - Date.parse(cached.fetched) < TTL) return { ...cached, stale: false };
  try {
    let fallback = false;
    let json = await get(fetchFn, `${BASE}/${slug}/${page}.json`);
    if (!json) { json = await get(fetchFn, `${BASE}/${slug}.json`); fallback = true; }
    if (!json) return { missing: true };
    const doc = { ...normalize(json, { bracketFallback: fallback }), fetched: new Date(now()).toISOString() };
    try { writeCache(file, doc); } catch {}
    return doc;
  } catch (e) {
    if (cached) return { ...cached, stale: true };
    throw new Error(`EDHREC no responde: ${e.message}`);
  }
}
