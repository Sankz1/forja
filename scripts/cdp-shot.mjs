#!/usr/bin/env node
// Conduce Edge sin interfaz por CDP (sin Playwright) y ejecuta pasos en el orden de los argumentos:
//   --viewport 1440x900[@2][m]   tamaño (opcional @escala y "m" = emulación móvil)
//   --url http://...             navega y espera a load
//   --wait "<expr JS>"           espera hasta que la expresión sea verdadera (máx. --timeout ms, 60000 por defecto)
//   --eval "<expr JS>"           evalúa (await incluido) e imprime el resultado como JSON
//   --sleep 500                  pausa en ms
//   --shot out.png               captura de la ventana visible
//   --fullshot out.png           captura de la página entera
// Al final imprime los errores de consola/excepciones vistos. Código de salida 1 si hubo alguno o falló un paso.
// Ejemplo:
//   node scripts/cdp-shot.mjs --viewport 1440x900 --url http://localhost:5173/#lista \
//     --wait "document.querySelector('#verdict b')" --shot shots/a.png
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const EDGE = process.env.EDGE_PATH || 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const args = process.argv.slice(2);
const steps = [];
let timeout = 60000, port = 9333 + Math.floor(Math.random() * 500);
for (let k = 0; k < args.length; k++) {
  const a = args[k];
  if (a === '--timeout') timeout = +args[++k];
  else if (a === '--port') port = +args[++k];
  else if (a.startsWith('--')) steps.push([a.slice(2), args[++k]]);
}
if (!steps.length) { console.error('Uso: node scripts/cdp-shot.mjs --viewport 1440x900 --url <url> [--wait expr] [--eval expr] [--shot out.png]'); process.exit(2); }

const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'forja-cdp-'));
const edge = spawn(EDGE, ['--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--hide-scrollbars', 'about:blank'], { stdio: 'ignore' });
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function json(url, init) {
  for (let k = 0; k < 100; k++) {
    try { const r = await fetch(url, init); if (r.ok) return r.json(); } catch { /* aún arrancando */ }
    await sleep(100);
  }
  throw new Error('Edge no responde en ' + url);
}

let ws, seq = 0;
const pending = new Map(), problems = [];
function send(method, params = {}) {
  const id = ++seq;
  ws.send(JSON.stringify({ id, method, params }));
  return new Promise((resolve, reject) => pending.set(id, { resolve, reject, method }));
}
let loadWaiter = null;

async function evaluate(expr) {
  const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true, userGesture: true, replMode: true });
  if (r.exceptionDetails) throw new Error('eval: ' + (r.exceptionDetails.exception?.description || r.exceptionDetails.text));
  return r.result.value;
}

async function main() {
  await json(`http://127.0.0.1:${port}/json/version`);
  const target = await json(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' });
  ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  ws.onmessage = ev => {
    const m = JSON.parse(ev.data);
    if (m.id && pending.has(m.id)) {
      const p = pending.get(m.id); pending.delete(m.id);
      m.error ? p.reject(new Error(p.method + ': ' + m.error.message)) : p.resolve(m.result);
    } else if (m.method === 'Page.loadEventFired' && loadWaiter) { loadWaiter(); loadWaiter = null; }
    else if (m.method === 'Runtime.exceptionThrown') problems.push('excepción: ' + (m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text));
    else if (m.method === 'Runtime.consoleAPICalled' && (m.params.type === 'error' || m.params.type === 'warning')) problems.push('console.' + m.params.type + ': ' + m.params.args.map(a => a.value ?? a.description).join(' '));
    else if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error') problems.push('log: ' + m.params.entry.text + (m.params.entry.url ? ' (' + m.params.entry.url + ')' : ''));
  };
  await send('Page.enable'); await send('Runtime.enable'); await send('Log.enable');

  for (const [cmd, val] of steps) {
    if (cmd === 'viewport') {
      const m = /^(\d+)x(\d+)(?:@([\d.]+))?(m)?$/.exec(val);
      if (!m) throw new Error('viewport inválido: ' + val);
      await send('Emulation.setDeviceMetricsOverride', { width: +m[1], height: +m[2], deviceScaleFactor: +(m[3] || 1), mobile: !!m[4] });
      if (m[4]) await send('Emulation.setTouchEmulationEnabled', { enabled: true });
    } else if (cmd === 'url') {
      const loaded = new Promise(r => { loadWaiter = r; });
      await send('Page.navigate', { url: val });
      await loaded;
    } else if (cmd === 'wait') {
      const t0 = Date.now();
      while (!(await evaluate('!!(' + val + ')').catch(() => false))) {
        if (Date.now() - t0 > timeout) throw new Error('tiempo agotado esperando: ' + val);
        await sleep(200);
      }
    } else if (cmd === 'eval') {
      console.log(JSON.stringify(await evaluate(val)));
    } else if (cmd === 'sleep') {
      await sleep(+val);
    } else if (cmd === 'shot' || cmd === 'fullshot') {
      const params = { format: 'png' };
      if (cmd === 'fullshot') {
        const { cssContentSize: s } = await send('Page.getLayoutMetrics');
        params.captureBeyondViewport = true;
        params.clip = { x: 0, y: 0, width: s.width, height: s.height, scale: 1 };
      }
      const { data } = await send('Page.captureScreenshot', params);
      fs.mkdirSync(path.dirname(path.resolve(val)), { recursive: true });
      fs.writeFileSync(val, Buffer.from(data, 'base64'));
      console.log('captura: ' + val);
    } else throw new Error('paso desconocido: --' + cmd);
  }
}

let code = 0;
try { await main(); } catch (e) { console.error('ERROR: ' + e.message); code = 1; }
if (problems.length) { console.error('Problemas en la página:\n  ' + problems.join('\n  ')); code = 1; }
else console.log('consola limpia');
try { ws?.close(); } catch { /* nada */ }
edge.kill();
await sleep(300);
try { fs.rmSync(profile, { recursive: true, force: true }); } catch { /* Edge aún suelta ficheros */ }
process.exit(code);
