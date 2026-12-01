// Datos de EDHREC para la interfaz. Local: vía el servidor (/api/edhrec…, con caché en disco).
// Web: directo a json.edhrec.com (permite CORS) con la misma normalización y caché en memoria.
// Devuelve el documento normalizado o { missing: true }; cualquier otro fallo lanza.
import { mode } from './mode.js';
import { normalize } from '../../shared/edhrec-normalize.js';

const PAGES = ['exhibition', 'core', 'upgraded', 'optimized', 'cedh'];
const BASE = 'https://json.edhrec.com/pages/commanders';
const cache = new Map();   // url -> doc | { missing: true } (solo modo web)
export const clearEdhCache = () => cache.clear();

async function get(url, timeout, missingCodes) {
  const r = await fetch(url, { signal: AbortSignal.timeout(timeout) });
  if (missingCodes.includes(r.status)) return null;
  if (!r.ok) throw new Error('HTTP ' + r.status);
  return r.json();
}

async function local(url, timeout) {
  const d = await get(url, timeout, [404]);
  return d || { missing: true };
}

// EDHREC responde 403 (S3) a las páginas que no existen
async function web(key, urls, timeout) {
  if (cache.has(key)) return cache.get(key);
  let doc = { missing: true };
  for (let k = 0; k < urls.length; k++) {
    const json = await get(urls[k], timeout, [403, 404]);
    if (json) { doc = { ...normalize(json, { bracketFallback: k > 0 }), fetched: new Date().toISOString() }; break; }
  }
  cache.set(key, doc);
  return doc;
}

export function getCommander(slug, bracket, { timeout = 15000 } = {}) {
  if (!mode.static) return local('/api/edhrec/' + encodeURIComponent(slug) + '/' + bracket, timeout);
  return web(slug + '~b' + bracket, [`${BASE}/${slug}/${PAGES[bracket - 1]}.json`, `${BASE}/${slug}.json`], timeout);
}

export function getTheme(slug, theme, { timeout = 15000 } = {}) {
  if (!mode.static) return local('/api/edhrec-theme/' + encodeURIComponent(slug) + '/' + encodeURIComponent(theme), timeout);
  return web(slug + '~t~' + theme, [`${BASE}/${slug}/${theme}.json`], timeout);
}
