# Forja como aplicación local — diseño de la base

Fecha: 2026-11-30 · Estado: borrador para aprobación

## Intención

Forja (optimizador de mazos Commander para Bracket 3) vive hoy como artifact de claude.ai
(https://claude.ai/artifact/QZTZoT1nbFc9h7KwKhBJvh). Pasa a ser una aplicación web local, de un solo
usuario (el dueño), para poder mejorar después su funcionamiento y su aspecto sin las limitaciones
del artifact.

El dolor principal: la pestaña EDHREC depende de una cola manual (`requests/` → alguien sincroniza
→ `edhrec/`). Los datos tardan, llegan parciales o no llegan.

Este documento cubre la base (migrar, EDHREC en vivo, datos que se actualizan solos), un
**rediseño visual con Vite centrado en las cartas reales** y un **arranque instantáneo**. Las
funciones nuevas del motor van después, una a una.

## Objetivos

1. La app corre en el PC con `npm start` (y un acceso directo en el Escritorio) y abre el navegador.
2. Pestaña EDHREC: datos del comandante (y partner) **para el bracket elegido** en segundos, sin
   botón de "pedir", con caché en disco.
3. Cartas, combos, precios y Game Changers se reconstruyen solos una vez al día.
4. Imágenes reales de cartas disponibles para cualquier mazo, con caché en disco.
5. Todo lo que hace hoy el artifact sigue funcionando igual (análisis, combos, mejoras, maná,
   manos, mazo visual, plan con presupuesto).
6. Interfaz rediseñada con Vite: agradable a la vista, con las imágenes reales de las cartas como
   protagonistas en todas las vistas donde aparece una carta. Dirección visual: pendiente de
   elegir con maquetas (ver "Diseño visual").
7. Arranque instantáneo: doble clic en un ejecutable y la página aparece en menos de 1 s; con
   datos en caché, el análisis está listo en menos de 2 s.

## No objetivos (por ahora)

- Nuevas pestañas o funciones nuevas del motor.
- Guardar varios mazos o historial (sigue `localStorage` como hoy).
- Uso por otras personas, hosting público, cuentas.

## Anti-objetivos

- Que la app deje de funcionar sin internet si ya hay datos en caché.
- Golpear EDHREC o Scryfall en exceso (una petición por comandante y bracket cada pocos días;
  imágenes una sola vez).
- Perder alguna función del artifact en la migración.

## Restricciones

- Windows 11, Node 26 y git instalados. **Sin Python**: `build.py` se porta a JavaScript.
- Código en `C:\Users\edevi\forja` (fuera de OneDrive). Datos en `G:\Forja\data` (configurable con
  la variable `FORJA_DATA`).
- EDHREC no tiene API oficial; se usa su JSON público (`json.edhrec.com`), que bloquea CORS desde
  el navegador → tiene que pasar por el servidor local.

## Enfoques considerados

1. **App local en Node (elegido).** Servidor Express que hace de proxy y caché de EDHREC y
   Scryfall, y reconstruye los datos a diario. Interfaz actual migrada casi tal cual. Usa solo lo
   instalado.
2. Servidor en Python reutilizando `build.py`. Descartado: exige instalar Python y mantener dos
   lenguajes.
3. App de escritorio (Electron). Descartado: más pesada y sin ventaja para un solo usuario.

Elegido por el dueño: opción 1.

## Diseño

### Estructura

```
C:\Users\edevi\forja\
  package.json          npm start → node server/index.js
  server/
    index.js            Express: estáticos de web/ + /api/* ; abre el navegador
    config.js           rutas (FORJA_DATA, por defecto G:\Forja\data), puerto 5180
    edhrec.js           descarga + normaliza + caché de EDHREC
    images.js           proxy + caché de imágenes de Scryfall
    build/
      refresh.js        descarga fuentes, verifica sumas, llama a build.js, escribe status.json
      build.js          port 1:1 de build.py (mismos campos y bits)
  web/                  index.html, app.js, engine.js (del artifact) + adaptaciones
  test/                 node:test
  docs/superpowers/specs/
  Forja.cmd             acceso directo: npm start
G:\Forja\data\
  current\cards.json combos.json texts.json status.json
  edhrec\<slug>~b<n>.json
  img\<slug>.jpg
  raw\                  descargas del refresco (temporales)
```

### Datos diarios (refresco)

- Mismas fuentes que `refresh.sh`: releases de `Morador3/mtg-data` (oracle_cards, oracle_tags,
  manifest con sha256) y `Bishara-LEB/mtg-data` (Card Kingdom, variantes de Commander Spellbook).
- `build.js` reproduce `build.py`: mismo formato de `cards.json` (v2), `texts.json`, `combos.json`.
  El JSON de Spellbook es grande: se lee en streaming (paquete `stream-json`).
- Se escribe en una carpeta temporal y se cambia a `current\` solo si pasa las comprobaciones
  (más de 30 000 cartas, Game Changers > 0). Si falla, se mantienen los datos anteriores.
- Cuándo: al arrancar si `status.json` tiene más de 24 h (en segundo plano; la app sirve los datos
  viejos mientras tanto) y cada 24 h mientras el servidor esté abierto. Botón "Actualizar datos"
  en la interfaz (`POST /api/refresh`).
- Primer arranque sin datos: se copian los JSON actuales del artifact como semilla para que la app
  funcione de inmediato, y el refresco corre en segundo plano.

### EDHREC en vivo

- `GET /api/edhrec/:slug/:bracket` → bracket 1–5 = `exhibition|core|upgraded|optimized|cedh`;
  URL `https://json.edhrec.com/pages/commanders/<slug>/<pagina>.json`. Si la página de bracket da
  404, se usa la general `<slug>.json` y se marca `bracketFallback: true`.
- Normaliza a la forma que ya consume `engine.edhrecCompare`:
  `{ decks, cards: [[name, num_decks, potential_decks, synergy]], fetched, partial: false }`
  uniendo todas las `cardlists` sin duplicados. Se añaden temas (`taglinks`) y curva para usos
  futuros sin mostrarlos aún.
- Caché en disco 3 días. Si EDHREC falla y hay caché vieja, se sirve la vieja con `stale: true`.
- Slug: el de `engine.edhrecSlug` (ya ordena partners). Se valida en servidor contra
  `^[a-z0-9-]+$`.
- Interfaz: la pestaña EDHREC hace `fetch` y muestra "Cargando…" → datos; desaparecen el botón
  "Pedir datos", la cola `requests/` y todo `window.claude`.

### Imágenes

- `GET /api/img/:slug.jpg`: si existe en `G:\Forja\data\img`, se sirve; si no, se pide a Scryfall
  (`/cards/named?exact=` → `image_uris.normal`, o la primera cara), se guarda y se sirve. Cola
  con 100 ms entre peticiones a Scryfall.
- La interfaz deja de depender de `img/index.json`: "Reales" está siempre disponible; si una imagen
  falla, cae a la carta dibujada (el mecanismo `data-fallback` ya existe).

### Interfaz (Vite)

- Proyecto Vite en `web/` (JavaScript sin framework de componentes, salvo que las maquetas pidan
  otra cosa). `engine.js` pasa a módulo ES sin cambios de lógica. `app.js` se divide en módulos por
  vista y se reescribe su HTML/CSS según la dirección visual elegida.
- Desarrollo: `npm run dev` (Vite con recarga en caliente, proxy de `/api` y `/data` a Express).
- Uso diario: `npm run build` genera `web/dist`, que Express sirve con compresión y caché.

### Diseño visual

- Las cartas reales mandan: imágenes de Scryfall (`normal` para detalle, `small` para listas y
  rejillas), con vista ampliada al pasar el ratón y la carta dibujada como respaldo sin imagen.
- **Dirección elegida: C · Grimorio moderno** (maqueta en
  `.superpowers/brainstorm/*/content/direccion-visual.html`):
  - Tema oscuro neutro (fondo ~`#12131a`, paneles ~`#191b25`/`#1b1d29`, bordes ~`#2a2d3b`),
    acento violeta (~`#8b7cff`) para navegación y selección; verde/ámbar/rojo solo para estados
    (apto, aviso, infracción). Colores de maná solo en símbolos. Tipografía sans moderna, pesos
    fuertes en títulos.
  - Barra lateral fija a la izquierda: logo, imagen real del comandante (y partner), veredicto del
    bracket con Game Changers, selector de bracket, navegación entre vistas, fecha de datos y botón
    de actualizar.
  - Zona principal: fila de indicadores (cartas, VM medio, combos, precio) y, debajo, la vista
    activa. El mazo visual agrupa cartas reales por función (Robo, Rampa, Remoción…) en rejillas.
  - La lista pegada (textarea), presupuesto y fuente de precio pasan a un panel "Lista" (vista
    propia o cajón desplegable), no ocupan la pantalla principal.
  - En pantallas estrechas la barra lateral se pliega en una barra superior.
  - Interacciones de carta que ya existen (detalle, cortar/añadir, sellos, barra de cambios) se
    mantienen con el nuevo estilo.
  - Solo tema oscuro en esta fase.

### Arranque instantáneo

- `Forja.exe` en el Escritorio (lanzador pequeño compilado, sin ventana de consola):
  1. Si el servidor ya responde en `127.0.0.1:5180`, abre la ventana al momento.
  2. Si no, arranca el servidor oculto en segundo plano y abre la ventana en cuanto responde
     (objetivo < 1 s; el servidor no hace trabajo pesado al arrancar).
- La ventana se abre con Edge en modo aplicación (`msedge --app=...`): sin barra de direcciones,
  parece una app propia. Si Edge no está, navegador por defecto.
- `Forja-detener.exe` (o opción equivalente) para apagar el servidor.
- Velocidad de la página:
  - Frontend compilado y comprimido (brotli/gzip), con caché larga para JS/CSS con hash.
  - `cards.json` y `combos.json` se sirven comprimidos y se guardan en IndexedDB con su versión;
    si la versión no cambió, se cargan desde el navegador sin descargar.
  - `texts.json` (6,7 MB) solo se carga cuando hace falta (detalle de carta, mazo visual dibujado).
  - El análisis pesado corre en un Web Worker para no congelar la página.

## Pruebas

- `node:test`: el normalizador de EDHREC con un JSON real guardado como fixture
  (Muldrotha, `upgraded`); el mapeo bracket → página; validación de slug.
- `build.js`: comparar su salida con los JSON actuales del artifact (mismo número de cartas ±1 %,
  mismos 53 Game Changers, mismos bits de rol para una muestra de cartas conocidas).
- Prueba manual: arrancar, pegar la lista de ejemplo, ver cada pestaña, EDHREC en B2/B3/B4 y
  cartas reales.

## Decisiones tomadas por mí (corrígelas si no encajan)

- Vite con JavaScript sin framework de componentes (el código actual ya es así).
- Lanzador compilado (`Forja.exe`) + Edge en modo aplicación.
- Servidor en puerto 5180 (Vite dev en 5173), solo en `127.0.0.1` (no accesible desde la red).
- Caché EDHREC de 3 días; refresco de datos cada 24 h.
- Semilla inicial con los datos del artifact.

## Queda para quien construya

Nombres internos, manejo de errores de red, mensajes de carga, detalles del streaming de Spellbook.
