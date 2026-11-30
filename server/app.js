import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import compression from 'compression';
import { paths } from './config.js';

const WEB_DIST = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'web', 'dist');

// opts: { dataDir, webDist?, setup?(app, ctx) } - tareas posteriores montan rutas via setup o sobre la app devuelta.
export function createApp({ dataDir, webDist = WEB_DIST, setup } = {}) {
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

  if (setup) setup(app, ctx);

  app.use('/data', compression(), express.static(p.current));
  if (fs.existsSync(webDist)) app.use(compression(), express.static(webDist));
  return app;
}
