import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import http from 'node:http';
import path from 'node:path';
import { createApp } from '../server/app.js';

function post(port, route, origin, body = '{"names":[],"size":"small"}') {
  const headers = { 'Content-Type': 'application/json' };
  if (origin) headers.Origin = origin;
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, path: route, method: 'POST', headers }, res => {
      res.resume();
      res.on('end', () => resolve(res.statusCode));
    });
    req.on('error', reject);
    req.end(body);
  });
}

async function start() {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'forja-origin-'));
  const refresher = { run: () => true, state: () => ({ refreshing: false }) };
  const app = createApp({ dataDir, refresher, onShutdown: () => {}, fetchFn: async () => ({ ok: false, status: 404 }) });
  const server = await new Promise(r => { const s = app.listen(0, '127.0.0.1', () => r(s)); });
  return { server, port: server.address().port };
}

const ROUTES = ['/api/refresh', '/api/img/prefetch', '/api/shutdown'];

test('Origin ajeno: 403 en refresh, prefetch y shutdown', async () => {
  const { server, port } = await start();
  try {
    for (const route of ROUTES) {
      assert.equal(await post(port, route, 'http://evil.example'), 403, route);
      assert.equal(await post(port, route, 'null'), 403, route);
    }
  } finally { server.close(); server.closeAllConnections?.(); }
});

test('Origin propio o Vite dev: pasa', async () => {
  const { server, port } = await start();
  try {
    for (const origin of [`http://127.0.0.1:${port}`, `http://localhost:${port}`, 'http://localhost:5173', 'http://127.0.0.1:5173']) {
      assert.equal(await post(port, '/api/refresh', origin), 202, origin);
      assert.equal(await post(port, '/api/img/prefetch', origin), 202, origin);
    }
  } finally { server.close(); server.closeAllConnections?.(); }
});

test('Sin Origin (launcher, curl): pasa', async () => {
  const { server, port } = await start();
  try {
    assert.equal(await post(port, '/api/refresh'), 202);
    assert.equal(await post(port, '/api/img/prefetch'), 202);
    assert.equal(await post(port, '/api/shutdown'), 200);
  } finally { server.close(); server.closeAllConnections?.(); }
});
