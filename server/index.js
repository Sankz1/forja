import { createApp } from './app.js';
import { resolveDataDir, ensureDirs, HOST, PORT } from './config.js';

const dataDir = resolveDataDir();
const app = createApp({ dataDir, onShutdown: () => { app.locals.ctx.refresher?.stop?.(); process.exit(0); } });
const server = app.listen(PORT, HOST);

server.on('error', err => {
  if (err.code === 'EADDRINUSE') {
    console.log('Forja ya está abierta');
    process.exit(0);
  }
  throw err;
});
server.on('listening', async () => {
  try {
    ensureDirs(dataDir);
  } catch (e) {
    console.error(`No se pudieron crear las carpetas de datos en ${dataDir}: ${e.message}`);
  }
  console.log(`Forja escuchando en http://${HOST}:${PORT} (datos: ${dataDir})`);
  // Trabajo pesado solo después de escuchar: a los 2 s si los datos tienen > 24 h, y luego cada 24 h
  const { scheduleRefresh } = await import('./refresh.js');
  app.locals.ctx.refresher = scheduleRefresh(dataDir, { log: console.log });
});
