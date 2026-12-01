import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { imgSlug, getImage } from '../server/images.js';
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
  await assert.rejects(getImage('Nada', 'small', { imgDir, fetchFn: fakeFetch(500), delayMs: 0 }), /HTTP 500/);
  await assert.rejects(getImage('Nada', 'small', { imgDir, fetchFn: fakeFetch(new Error('red')), delayMs: 0 }), /red/);
  assert.equal(fs.existsSync(path.join(imgDir, 'small', 'nada.jpg')), false);
  // tras fallo, un reintento con exito funciona
  assert.ok(await getImage('Nada', 'small', { imgDir, fetchFn: fakeFetch(), delayMs: 0 }));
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
    assert.equal((await fetch(`${base}?name=Missing&size=normal`)).status, 404);
    assert.equal((await fetch(`${base}?name=Boom&size=normal`)).status, 502);
    assert.equal((await fetch(`${base}?name=Sol%20Ring&size=large`)).status, 400);
    assert.equal((await fetch(`${base}?name=Sol%20Ring`)).status, 400);
    assert.equal((await fetch(`${base}?name=&size=small`)).status, 400);
  } finally { server.close(); }
});
