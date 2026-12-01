import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import compression from 'compression';
import { paths } from './config.js';
import { validSlug, getEdhrec } from './edhrec.js';
import { imgSlug, getImage, SIZES } from './images.js';

const WEB_DIST = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'web', 'dist');

// opts: { dataDir, webDist?, fetchFn?, setup?(app, ctx) } - tareas posteriores montan rutas via setup o sobre la app devuelta.
export function createApp({ dataDir, webDist = WEB_DIST, setup, fetchFn = fetch } = {}) {
  const app = express();
  const p = paths(dataDir);
  const ctx = { dataDir, paths: p, state: { refreshing: false } };
  app.locals.ctx = ctx;

  app.get('/api/ping', (req, res) => res.json({ ok: true }));
  app.get('/api/status', (req, res) => {
    let status = {};
    try { status = JSON.parse(fs.readFileSync(path.join(p.current, 'status.json'), 'utf8')); } catch {}
    res.json({ ...status, dataDir, refreshing: ctx.state.refreshing });
  });

  app.get('/api/edhrec/:slug/:bracket', async (req, res) => {
    const bracket = Number(req.params.bracket);
    if (!validSlug(req.params.slug) || !Number.isInteger(bracket) || bracket < 1 || bracket > 5) {
      return res.status(400).json({ error: 'slug o bracket invalido' });
    }
    try {
      const doc = await getEdhrec(req.params.slug, bracket, { cacheDir: p.edhrec, fetchFn });
      res.status(doc.missing ? 404 : 200).json(doc);
    } catch (e) {
      res.status(502).json({ error: e.message });
    }
  });

  app.get('/api/img', async (req, res) => {
    const { name, size } = req.query;
    if (typeof name !== 'string' || !imgSlug(name) || !SIZES.includes(size)) {
      return res.status(400).json({ error: 'name o size invalido' });
    }
    try {
      const file = await getImage(name, size, { imgDir: p.img, fetchFn });
      if (!file) return res.status(404).json({ error: 'sin imagen' });
      res.set('Cache-Control', 'max-age=31536000, immutable');
      res.type('image/jpeg').sendFile(path.resolve(file));
    } catch (e) {
      res.status(502).json({ error: e.message });
    }
  });

  if (setup) setup(app, ctx);

  app.use('/data', compression(), express.static(p.current));
  if (fs.existsSync(webDist)) app.use(compression(), express.static(webDist));
  return app;
}
