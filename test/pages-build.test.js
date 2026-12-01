import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { readImages } from '../server/build/images.js';
import { normalize, themeSlug } from '../shared/edhrec-normalize.js';
import * as serverEdh from '../server/edhrec.js';

const fixture = new URL('./fixtures/oracle-sample.jsonl', import.meta.url);

test('readImages: nombre → ruta del CDN, cara frontal en cartas dobles', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'forja-img-'));
  const gz = path.join(dir, 'oracle_cards.jsonl.gz');
  fs.writeFileSync(gz, zlib.gzipSync(fs.readFileSync(fixture)));
  const m = await readImages(gz);
  const lines = fs.readFileSync(fixture, 'utf8').trim().split('\n').map(l => JSON.parse(l));
  assert.equal(Object.keys(m).length, lines.length);
  for (const v of Object.values(m)) assert.match(v, /^[0-9a-f]\/[0-9a-f]\/[0-9a-f-]{36}\.jpg\?\d+$/);
  const dfc = lines.find(c => !c.image_uris);
  assert.equal('https://cards.scryfall.io/small/front/' + m[dfc.name], dfc.card_faces[0].image_uris.small);
});

test('normalize compartido: el servidor usa el mismo', () => {
  assert.equal(serverEdh.normalize, normalize);
  assert.equal(themeSlug('Big Mana'), 'big-mana');
});
