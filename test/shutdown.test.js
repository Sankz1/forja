import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import http from 'node:http';
import path from 'node:path';
import { createApp } from '../server/app.js';

function post(port, host) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, path: '/api/shutdown', method: 'POST', headers: host ? { Host: host } : {} }, res => {
      let body = '';
      res.on('data', d => (body += d));
      res.on('end', () => resolve({ status: res.statusCode, body }));
    });
    req.on('error', reject);
    req.end();
  });
}

async function start(onShutdown) {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'forja-shut-'));
  const app = createApp({ dataDir, onShutdown });
  const server = await new Promise(r => { const s = app.listen(0, '127.0.0.1', () => r(s)); });
  return { server, port: server.address().port };
}

test('POST /api/shutdown desde loopback con Host valido: 200 y cierra el servidor', async () => {
  let called = 0;
  const { server, port } = await start(() => { called++; });
  const closed = new Promise(r => server.on('close', r));
  const r = await post(port, `127.0.0.1:${port}`);
  assert.equal(r.status, 200);
  assert.deepEqual(JSON.parse(r.body), { ok: true });
  await closed;
  assert.equal(server.listening, false);
  assert.equal(called, 1);
});

test('POST /api/shutdown acepta localhost:<puerto>', async () => {
  const { server, port } = await start(() => {});
  const closed = new Promise(r => server.on('close', r));
  assert.equal((await post(port, `localhost:${port}`)).status, 200);
  await closed;
});

test('POST /api/shutdown con Host distinto: 403 y el servidor sigue vivo', async () => {
  let called = 0;
  const { server, port } = await start(() => { called++; });
  try {
    assert.equal((await post(port, 'evil.example:5180')).status, 403);
    assert.equal((await post(port, `127.0.0.1:${port + 1}`)).status, 403);
    assert.equal(server.listening, true);
    assert.equal(called, 0);
    const ping = await fetch(`http://127.0.0.1:${port}/api/ping`);
    assert.equal(ping.status, 200);
  } finally {
    server.closeAllConnections();
    server.close();
  }
});
