import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import compression from 'compression';
import { paths } from './config.js';
import { validSlug, getEdhrec, getEdhrecTheme } from './edhrec.js';
import { imgSlug, getImage, prefetchImages, PREFETCH_MAX, SIZES } from './images.js';

const WEB_DIST = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'web', 'dist');

// opts: { dataDir, webDist?, fetchFn?, refresher?, setup?(app, ctx) } - tareas posteriores montan rutas via setup o sobre la app devuelta.
export function createApp({ dataDir, webDist = WEB_DIST, setup, fetchFn = fetch, refresher, onShutdown } = {}) {
  const app = express();
  const p = paths(dataDir);
  // refresher (scheduleRefresh) puede asignarse después en ctx.refresher
  const ctx = { dataDir, paths: p, refresher };
  app.locals.ctx = ctx;

  // Protección CSRF: si la petición trae Origin, debe ser esta misma app o el dev server de Vite.
  // Sin Origin (lanzador VBS, curl) pasa.
  const sameOrigin = (req, res, next) => {
    const origin = req.headers.origin;
    if (origin === undefined) return next();
    const port = req.socket.localPort;
    const ok = [`http://127.0.0.1:${port}`, `http://localhost:${port}`, 'http://localhost:5173', 'http://127.0.0.1:5173'];
    if (ok.includes(origin)) return next();
    res.status(403).json({ error: 'origen no permitido' });
  };

  app.get('/api/ping', (req, res) => res.json({ ok: true }));
  app.get('/api/status', (req, res) => {
    let status = {};
    try { status = JSON.parse(fs.readFileSync(path.join(p.current, 'status.json'), 'utf8')); } catch {}
    const rs = ctx.refresher?.state() ?? { refreshing: false, lastError: null, lastRun: null };
    res.json({ ...status, dataDir, refreshing: rs.refreshing, lastError: rs.lastError, lastRun: rs.lastRun });
  });
  app.post('/api/refresh', sameOrigin, (req, res) => {
    if (!ctx.refresher) return res.status(503).json({ error: 'refresco no disponible' });
    if (!ctx.refresher.run()) return res.status(409).json({ error: 'ya hay un refresco en curso' });
    res.status(202).json({ started: true });
  });

  // Apagado local: solo loopback y Host exacto (evita DNS rebinding / peticiones de otras webs)
  app.post('/api/shutdown', sameOrigin, (req, res) => {
    const addr = req.socket.remoteAddress;
    const port = req.socket.localPort;
    const loopback = addr === '127.0.0.1' || addr === '::1' || addr === '::ffff:127.0.0.1';
    const hostOk = req.headers.host === `127.0.0.1:${port}` || req.headers.host === `localhost:${port}`;
    if (!loopback || !hostOk) return res.status(403).json({ error: 'prohibido' });
    res.on('finish', () => {
      const server = req.socket.server;
      server.close(() => {});
      server.closeAllConnections?.();
      if (onShutdown) onShutdown();
    });
    res.set('Connection', 'close').json({ ok: true });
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

  app.get('/api/edhrec-theme/:slug/:theme', async (req, res) => {
    if (!validSlug(req.params.slug) || !validSlug(req.params.theme)) return res.status(400).json({ error: 'slug o tema invalido' });
    try {
      const doc = await getEdhrecTheme(req.params.slug, req.params.theme, { cacheDir: p.edhrec, fetchFn });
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
      // Sin imagen en Scryfall: el navegador tampoco debe volver a pedirla en un día
      if (!file) return res.set('Cache-Control', 'max-age=86400').status(404).json({ error: 'sin imagen' });
      res.set('Cache-Control', 'max-age=31536000, immutable');
      res.type('image/jpeg').sendFile(path.resolve(file));
    } catch (e) {
      res.status(502).json({ error: e.message });
    }
  });

  // Precarga en lote de las imágenes de un mazo: responde 202 y sigue en segundo plano.
  app.post('/api/img/prefetch', sameOrigin, express.json({ limit: '64kb' }), (req, res) => {
    const { names, size } = req.body || {};
    if (!Array.isArray(names) || names.length > PREFETCH_MAX || !names.every(n => typeof n === 'string' && imgSlug(n)) || !SIZES.includes(size)) {
      return res.status(400).json({ error: 'names (max ' + PREFETCH_MAX + ') o size invalido' });
    }
    prefetchImages(names, size, { imgDir: p.img, fetchFn })
      .catch(e => console.error('prefetch:', e.message));
    res.status(202).json({ accepted: names.length });
  });

  if (setup) setup(app, ctx);

  app.use('/data', compression(), express.static(p.current));
  if (fs.existsSync(webDist)) {
    // assets/ lleva hash en el nombre (Vite): inmutables. index.html y el resto, sin caché.
    app.use('/assets', compression(), express.static(path.join(webDist, 'assets'), {
      fallthrough: false,
      setHeaders: res => res.set('Cache-Control', 'public, max-age=31536000, immutable'),
    }));
    app.use(compression(), express.static(webDist, { setHeaders: res => res.set('Cache-Control', 'no-cache') }));
  }
  return app;
}
