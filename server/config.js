import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const PORT = 5180;
export const HOST = '127.0.0.1';

export function resolveDataDir(env = process.env, exists = fs.existsSync) {
  if (env.FORJA_DATA) return env.FORJA_DATA;
  if (exists('G:\\')) return 'G:\\Forja\\data';
  return path.win32.join(env.LOCALAPPDATA || path.win32.join(os.homedir(), 'AppData', 'Local'), 'Forja', 'data');
}

export function paths(dataDir) {
  return {
    current: path.join(dataDir, 'current'),
    edhrec: path.join(dataDir, 'edhrec'),
    img: path.join(dataDir, 'img'),
    raw: path.join(dataDir, 'raw'),
    tmp: path.join(dataDir, 'tmp'),
  };
}

export function ensureDirs(dataDir) {
  for (const d of Object.values(paths(dataDir))) fs.mkdirSync(d, { recursive: true });
}

// Arranque: si un refresco se interrumpió entre "current -> prev" y "out -> current"
// (corte de luz, proceso matado), current/cards.json falta pero prev lo tiene: se restaura.
export function recoverCurrent(dataDir, log = () => {}) {
  const current = path.join(dataDir, 'current');
  const prev = path.join(dataDir, 'prev');
  if (fs.existsSync(path.join(current, 'cards.json')) || !fs.existsSync(path.join(prev, 'cards.json'))) return false;
  fs.rmSync(current, { recursive: true, force: true });
  fs.renameSync(prev, current);
  log(`Datos restaurados: ${prev} -> ${current} (refresco interrumpido)`);
  return true;
}
