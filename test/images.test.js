import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { imgSlug, getImage, prefetchImages } from '../server/images.js';
import { createApp } from '../server/app.js';

const tmpDir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'forja-img-'));
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);
const imgRes = status => ({ ok: status >= 200 && status < 300, status, arrayBuffer: async () => JPEG.buffer.slice(JPEG.byteOffset, JPEG.byteOffset + JPEG.length) });
function fakeFetch(status = 200) {
  const fn = async (url, opts) => {
    fn.calls.push({ url, opts, t: performance.now() });
    if (status instanceof Error) throw status;
    return imgRes(status);
  };
  fn.calls = [];
  return fn;
}

test('imgSlug', () => {
  assert.equal(imgSlug("Kodama's Reach"), 'kodama-s-reach');
  assert.equal(imgSlug("Tergrid, God of Fright // Tergrid's Lantern"), 'tergrid-god-of-fright');
  assert.equal(imgSlug('Lim-Dûl’s Vault'), 'lim-duls-vault');
});

test('getImage: pide a Scryfall, guarda y reutiliza', async () => {
  const imgDir = tmpDir();
  const fetchFn = fakeFetch();
  const name = "Tergrid, God of Fright // Tergrid's Lantern";
  const f = await getImage(name, 'normal', { imgDir, fetchFn });
  assert.equal(f, path.join(imgDir, 'normal', 'tergrid-god-of-fright.jpg'));
  assert.deepEqual(fs.readFileSync(f), JPEG);
  assert.equal(fetchFn.calls.length, 1);
  assert.equal(fetchFn.calls[0].url, 'https://api.scryfall.com/cards/named?exact=Tergrid%2C%20God%20of%20Fright&format=image&version=normal');
  assert.equal(fetchFn.calls[0].opts.headers['User-Agent'], 'Forja/1.0');
  assert.equal(await getImage(name, 'normal', { imgDir, fetchFn }), f);
  assert.equal(fetchFn.calls.length, 1);
  assert.deepEqual(fs.readdirSync(path.dirname(f)), ['tergrid-god-of-fright.jpg']);
});

test('getImage: concurrentes del mismo slug+size comparten peticion', async () => {
  const imgDir = tmpDir();
  const fetchFn = fakeFetch();
  const rs = await Promise.all([1, 2, 3].map(() => getImage('Sol Ring', 'small', { imgDir, fetchFn })));
  assert.equal(fetchFn.calls.length, 1);
  assert.equal(new Set(rs).size, 1);
});

test('getImage: 10 nombres distintos separados >= 100 ms', async () => {
  const imgDir = tmpDir();
  const fetchFn = fakeFetch();
  await Promise.all(Array.from({ length: 10 }, (_, i) => getImage(`Carta ${i}`, 'small', { imgDir, fetchFn })));
  const ts = fetchFn.calls.map(c => c.t).sort((a, b) => a - b);
  assert.equal(ts.length, 10);
  for (let i = 1; i < ts.length; i++) assert.ok(ts[i] - ts[i - 1] >= 95, `hueco ${i}: ${ts[i] - ts[i - 1]}`);
});

test('getImage: 404 -> null sin cachear; error -> rechaza', async () => {
  const imgDir = tmpDir();
  assert.equal(await getImage('Nada', 'small', { imgDir, fetchFn: fakeFetch(404), delayMs: 0 }), null);
  assert.equal(fs.existsSync(path.join(imgDir, 'small', 'nada.jpg')), false);
  await assert.rejects(getImage('Otra', 'small', { imgDir, fetchFn: fakeFetch(500), delayMs: 0 }), /HTTP 500/);
  await assert.rejects(getImage('Otra', 'small', { imgDir, fetchFn: fakeFetch(new Error('red')), delayMs: 0 }), /red/);
  assert.equal(fs.existsSync(path.join(imgDir, 'small', 'otra.jpg')), false);
  // tras fallo (no 404), un reintento con exito funciona
  assert.ok(await getImage('Otra', 'small', { imgDir, fetchFn: fakeFetch(), delayMs: 0 }));
});

test('ruta /api/img', async () => {
  const dataDir = tmpDir();
  const fetchFn = async url => (url.includes('Missing') ? imgRes(404) : url.includes('Boom') ? imgRes(503) : imgRes(200));
  const app = createApp({ dataDir, fetchFn });
  const server = await new Promise(r => { const s = app.listen(0, '127.0.0.1', () => r(s)); });
  const base = `http://127.0.0.1:${server.address().port}/api/img`;
  try {
    const ok = await fetch(`${base}?name=Sol%20Ring&size=small`);
    assert.equal(ok.status, 200);
    assert.equal(ok.headers.get('content-type'), 'image/jpeg');
    assert.equal(ok.headers.get('cache-control'), 'max-age=31536000, immutable');
    assert.deepEqual(Buffer.from(await ok.arrayBuffer()), JPEG);
    const miss = await fetch(`${base}?name=Missing&size=normal`);
    assert.equal(miss.status, 404);
    assert.equal(miss.headers.get('cache-control'), 'max-age=86400');
    assert.equal((await fetch(`${base}?name=Boom&size=normal`)).status, 502);
    assert.equal((await fetch(`${base}?name=Sol%20Ring&size=large`)).status, 400);
    assert.equal((await fetch(`${base}?name=Sol%20Ring`)).status, 400);
    assert.equal((await fetch(`${base}?name=&size=small`)).status, 400);
  } finally { server.close(); }
});

// ---------- prefetchImages (lote vía /cards/collection + CDN) ----------
const COLLECTION = 'https://api.scryfall.com/cards/collection';
// Scryfall falso: /cards/collection responde con image_uris (o card_faces para "A // B");
// los nombres con "Missing" van a not_found. Las URL de cards.scryfall.io devuelven el JPEG.
function scryfallFake({ imgDelay = 0, gate = null } = {}) {
  const fn = async (url, opts = {}) => {
    fn.calls.push({ url, opts, t: performance.now() });
    if (url === COLLECTION) {
      const ids = JSON.parse(opts.body).identifiers;
      fn.batches.push(ids.map(x => x.name));
      const data = [], not_found = [];
      for (const id of ids) {
        if (id.name.includes('Missing')) { not_found.push(id); continue; }
        const s = imgSlug(id.name);
        const uris = { small: `https://cards.scryfall.io/small/${s}.jpg`, normal: `https://cards.scryfall.io/normal/${s}.jpg` };
        if (id.name.startsWith('Dfc')) data.push({ name: `${id.name} // Back`, card_faces: [{ image_uris: uris }, { image_uris: {} }] });
        else data.push({ name: id.name, image_uris: uris });
      }
      return { ok: true, status: 200, json: async () => ({ data, not_found }) };
    }
    if (url.startsWith('https://cards.scryfall.io/')) {
      fn.active++; fn.maxActive = Math.max(fn.maxActive, fn.active);
      try {
        if (gate) await gate;
        if (imgDelay) await new Promise(r => setTimeout(r, imgDelay));
        return imgRes(200);
      } finally { fn.active--; }
    }
    return imgRes(404);
  };
  Object.assign(fn, { calls: [], batches: [], active: 0, maxActive: 0 });
  return fn;
}

test('prefetchImages: lotes de 75 por /cards/collection y descarga del CDN', async () => {
  const imgDir = tmpDir();
  const fetchFn = scryfallFake();
  const names = Array.from({ length: 80 }, (_, i) => `Carta ${i}`);
  const res = await prefetchImages(names, 'small', { imgDir, fetchFn, delayMs: 0 });
  assert.deepEqual(fetchFn.batches.map(b => b.length), [75, 5]);
  const post = fetchFn.calls.find(c => c.url === COLLECTION);
  assert.equal(post.opts.method, 'POST');
  assert.equal(post.opts.headers['User-Agent'], 'Forja/1.0');
  assert.equal(post.opts.headers['Content-Type'], 'application/json');
  assert.equal(res.fetched, 80);
  for (const n of names) assert.deepEqual(fs.readFileSync(path.join(imgDir, 'small', `${imgSlug(n)}.jpg`)), JPEG);
  assert.deepEqual(fs.readdirSync(path.join(imgDir, 'small')).filter(f => f.endsWith('.tmp')), []);
});

test('prefetchImages: los lotes respetan >= 100 ms entre peticiones a la API', async () => {
  const imgDir = tmpDir();
  const fetchFn = scryfallFake();
  await prefetchImages(Array.from({ length: 160 }, (_, i) => `Lote ${i}`), 'small', { imgDir, fetchFn });
  const ts = fetchFn.calls.filter(c => c.url === COLLECTION).map(c => c.t);
  assert.equal(ts.length, 3);
  for (let i = 1; i < ts.length; i++) assert.ok(ts[i] - ts[i - 1] >= 95, `hueco ${i}: ${ts[i] - ts[i - 1]}`);
});

test('prefetchImages: salta las ya cacheadas, ignora not_found y usa la cara frontal', async () => {
  const imgDir = tmpDir();
  fs.mkdirSync(path.join(imgDir, 'normal'), { recursive: true });
  fs.writeFileSync(path.join(imgDir, 'normal', 'sol-ring.jpg'), 'ya');
  const fetchFn = scryfallFake();
  const res = await prefetchImages(['Sol Ring', 'Missing Card', 'Dfc Front // Back', 'Arcane Signet', 'Arcane Signet'], 'normal', { imgDir, fetchFn, delayMs: 0 });
  assert.deepEqual(fetchFn.batches, [['Missing Card', 'Dfc Front', 'Arcane Signet']]);
  assert.equal(fs.readFileSync(path.join(imgDir, 'normal', 'sol-ring.jpg'), 'utf8'), 'ya');
  assert.ok(fs.existsSync(path.join(imgDir, 'normal', 'dfc-front.jpg')));
  assert.ok(fs.existsSync(path.join(imgDir, 'normal', 'arcane-signet.jpg')));
  assert.equal(fs.existsSync(path.join(imgDir, 'normal', 'missing-card.jpg')), false);
  assert.deepEqual(res, { requested: 4, cached: 1, fetched: 2, notFound: 1, failed: 0 });
  // todo cacheado: ninguna petición
  const again = scryfallFake();
  await prefetchImages(['Sol Ring', 'Arcane Signet'], 'normal', { imgDir, fetchFn: again, delayMs: 0 });
  assert.equal(again.calls.length, 0);
});

test('prefetchImages: como mucho 8 descargas a la vez', async () => {
  const imgDir = tmpDir();
  const fetchFn = scryfallFake({ imgDelay: 15 });
  await prefetchImages(Array.from({ length: 30 }, (_, i) => `Pieza ${i}`), 'small', { imgDir, fetchFn, delayMs: 0 });
  assert.equal(fetchFn.maxActive, 8);
});

test('prefetchImages: getImage concurrente reutiliza la descarga en curso', async () => {
  const imgDir = tmpDir();
  let open; const gate = new Promise(r => { open = r; });
  const fetchFn = scryfallFake({ gate });
  const pre = prefetchImages(['Sol Ring', 'Missing Thing'], 'small', { imgDir, fetchFn, delayMs: 0 });
  const viaGet = getImage('Sol Ring', 'small', { imgDir, fetchFn, delayMs: 0 });
  const missing = getImage('Missing Thing', 'small', { imgDir, fetchFn, delayMs: 0 });
  open();
  const [f, nf] = await Promise.all([viaGet, missing, pre]);
  assert.equal(f, path.join(imgDir, 'small', 'sol-ring.jpg'));
  assert.equal(nf, null);
  assert.equal(fetchFn.calls.filter(c => c.url.includes('/cards/named')).length, 0);
  assert.equal(fetchFn.calls.filter(c => c.url.startsWith('https://cards.scryfall.io/')).length, 1);
  // y al revés: prefetch no repite lo que getImage ya está bajando
  const imgDir2 = tmpDir();
  const f2 = scryfallFake();
  const g = getImage('Arcane Signet', 'small', { imgDir: imgDir2, fetchFn: f2, delayMs: 0 });
  await prefetchImages(['Arcane Signet'], 'small', { imgDir: imgDir2, fetchFn: f2, delayMs: 0 });
  await g;
  assert.equal(f2.calls.filter(c => c.url === COLLECTION).length, 0);
});

test('prefetchImages: fallo del lote rechaza a quien espera y no deja inflight colgado', async () => {
  const imgDir = tmpDir();
  const fetchFn = async url => { if (url === COLLECTION) throw new Error('red'); return imgRes(200); };
  const pre = prefetchImages(['Sol Ring'], 'small', { imgDir, fetchFn, delayMs: 0 });
  const viaGet = getImage('Sol Ring', 'small', { imgDir, fetchFn, delayMs: 0 });
  const res = await pre;
  assert.equal(res.failed, 1);
  await assert.rejects(viaGet, /red/);
  // reintento posterior por getImage funciona
  assert.ok(await getImage('Sol Ring', 'small', { imgDir, fetchFn: fakeFetch(), delayMs: 0 }));
});

test('ruta POST /api/img/prefetch', async () => {
  const dataDir = tmpDir();
  const fetchFn = scryfallFake();
  const app = createApp({ dataDir, fetchFn });
  const server = await new Promise(r => { const s = app.listen(0, '127.0.0.1', () => r(s)); });
  const url = `http://127.0.0.1:${server.address().port}/api/img/prefetch`;
  const post = body => fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  try {
    assert.equal((await post({ names: ['Sol Ring', 'Arcane Signet'], size: 'small' })).status, 202);
    assert.equal((await post({ names: Array.from({ length: 251 }, (_, i) => `C${i}`), size: 'small' })).status, 400);
    assert.equal((await post({ names: ['Sol Ring'], size: 'large' })).status, 400);
    assert.equal((await post({ names: 'Sol Ring', size: 'small' })).status, 400);
    assert.equal((await post({ names: [3], size: 'small' })).status, 400);
    // el trabajo sigue en segundo plano y deja las imágenes donde las busca getImage
    const file = path.join(dataDir, 'img', 'small', 'arcane-signet.jpg');
    for (let k = 0; k < 100 && !fs.existsSync(file); k++) await new Promise(res => setTimeout(res, 20));
    assert.ok(fs.existsSync(file));
  } finally { server.close(); }
});

test('getImage: un 404 se recuerda (por tamaño+slug) hasta que caduca', async () => {
  const imgDir = tmpDir();
  let t = 1000;
  const now = () => t;
  const fetchFn = fakeFetch(404);
  assert.equal(await getImage('Sin Imagen', 'small', { imgDir, fetchFn, delayMs: 0, now }), null);
  assert.equal(await getImage('Sin Imagen', 'small', { imgDir, fetchFn, delayMs: 0, now }), null);
  assert.equal(fetchFn.calls.length, 1);                       // no vuelve a preguntar
  assert.equal(await getImage('Sin Imagen', 'normal', { imgDir, fetchFn, delayMs: 0, now }), null);
  assert.equal(fetchFn.calls.length, 2);                       // otro tamaño, otra entrada
  t += 24 * 3600 * 1000 + 1;
  const ok = fakeFetch();
  assert.ok(await getImage('Sin Imagen', 'small', { imgDir, fetchFn: ok, delayMs: 0, now }));
  assert.equal(ok.calls.length, 1);                            // caducado: se vuelve a pedir
});

test('prefetchImages: los not_found se recuerdan y getImage tampoco los pide', async () => {
  const imgDir = tmpDir();
  const fetchFn = scryfallFake();
  const r1 = await prefetchImages(['Missing Uno', 'Sol Ring'], 'small', { imgDir, fetchFn, delayMs: 0 });
  assert.equal(r1.notFound, 1);
  const n = fetchFn.calls.length;
  const r2 = await prefetchImages(['Missing Uno', 'Sol Ring'], 'small', { imgDir, fetchFn, delayMs: 0 });
  assert.deepEqual([r2.notFound, r2.cached], [1, 1]);
  assert.equal(await getImage('Missing Uno', 'small', { imgDir, fetchFn, delayMs: 0 }), null);
  assert.equal(fetchFn.calls.length, n);                       // ni lote ni /cards/named
});
