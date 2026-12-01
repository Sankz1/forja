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
