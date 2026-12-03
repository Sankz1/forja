import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const read = f => fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8');
const Q = '@media (hover: hover) and (pointer: fine)';

test('móvil: ningún :hover suelto (se queda pegado tras tocar), salvo la pila de cartas', () => {
  for (const f of ['web/src/styles/app.css', 'web/src/styles/views.css']) {
    const loose = read(f).split('\n').filter(l => l.includes(':hover') && !l.includes(Q) && !l.startsWith('.stack') && !l.includes(':disabled:hover'));
    assert.deepEqual(loose, [], f);
  }
});

test('móvil: zona segura, campos de 16px, sin destello al tocar y sin zoom bloqueado', () => {
  const html = read('web/index.html'), css = read('web/src/styles/app.css');
  assert.match(html, /viewport-fit=cover/);
  assert.doesNotMatch(html, /user-scalable=no|maximum-scale/);
  assert.match(css, /@media \(pointer: coarse\) \{ input, textarea, select \{ font-size: 16px; \} \}/);
  assert.match(css, /-webkit-tap-highlight-color: transparent/);
  assert.match(css, /\.dock \{[^}]*env\(safe-area-inset-bottom/);
  assert.match(css, /\.toast \{[^}]*env\(safe-area-inset-bottom/);
  assert.doesNotMatch(css, /cubic-bezier\([^)]*1\.[1-9]\)/, 'easing sin rebote');
});

test('móvil fase 2: barra inferior, cifras solo en Resumen, Analizar fijo y temas en una fila', () => {
  const css = read('web/src/styles/app.css') + read('web/src/styles/views.css');
  assert.match(css, /\.tabbar \{[^}]*position: fixed[^}]*env\(safe-area-inset-bottom/);
  assert.match(css, /body:not\(\[data-view=resumen\]\) \.kpis \{ display: none; \}/);
  assert.match(css, /\.listgrid \.actions \{[^}]*position: sticky/);
  assert.match(css, /\.gameplan \.filt \{[^}]*overflow-x: auto/);
  assert.match(css, /\.scrim/);
});

test('fuente Inter sin salto de diseño al cargar (display=optional)', () => {
  assert.match(read('web/index.html'), /family=Inter[^"]*display=optional/);
});

test('nombre del comandante largo sin espacios parte línea en la cabecera', () => {
  assert.match(read('web/src/styles/app.css'), /\.mhead h1 \{[^}]*overflow-wrap: anywhere/);
});
