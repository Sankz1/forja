import { createApp } from './app.js';
import { resolveDataDir, ensureDirs, HOST, PORT } from './config.js';

const dataDir = resolveDataDir();
const app = createApp({ dataDir });
const server = app.listen(PORT, HOST);

server.on('error', err => {
  if (err.code === 'EADDRINUSE') {
    console.log('Forja ya está abierta');
    process.exit(0);
  }
  throw err;
});
server.on('listening', () => {
  ensureDirs(dataDir);
  console.log(`Forja escuchando en http://${HOST}:${PORT} (datos: ${dataDir})`);
});
