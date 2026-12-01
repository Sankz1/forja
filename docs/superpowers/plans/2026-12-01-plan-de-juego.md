# Plan de juego en Mejoras — plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Que el usuario elija un plan de juego (objetivo propio o tema de EDHREC) por comandante y que Mejoras adapte plan automático, huecos, cortes y una sección de cartas del tema, respetando presupuesto, bracket y Game Changers.

**Architecture:** El servidor añade una ruta cacheada para páginas de tema de EDHREC. El motor (`web/src/engine.js`) acepta un `plan` opcional en `analyze`/`suggest`/`cutCandidates`/`autoPlan` y una función nueva `themeSuggest`. Un módulo de web nuevo (`web/src/gameplan.js`) descarga temas, construye el `plan` y lo guarda por comandante; la vista Mejoras pinta el selector.

**Tech Stack:** Node ≥ 20 (ESM), Express 5, Vite, `node:test`, sin dependencias nuevas.

**Spec:** `docs/superpowers/specs/2026-12-01-plan-de-juego-design.md`

## Global Constraints

- Sin `plan` (o `plan === null`), toda función del motor devuelve exactamente lo mismo que hoy.
- Presupuesto (`affordable`), identidad de color, prohibidas, MLD/turnos extra en B ≤ 3 y límite de Game Changers filtran **todas** las sugerencias, también las de tema.
- Un solo plan por mazo. Objetivos: `ramp` (rampa 14–18, tierras recomendadas −1), `draw` (robo 13–18), `control` (remoción 10–14, barridos 3–5, protección 5–9), `protect` (protección 6–10). Resto de rangos: `ROLE_INFO`.
- Temas: hasta 8 del comandante; hasta 4 cartas de tema en el plan automático; caché 3 días en `edhrec/<slug>~t~<theme>.json`.
- `state.plan` ya existe (resultado de `autoPlan`): el plan de juego se llama **`state.gameplan`**.
- Persistencia: `store` clave `gameplan:<edhrecSlug(cmds)>`, valor `JSON.stringify({ kind, id, name? })`.
- Textos de interfaz en español. Sin dependencias nuevas.

## Review Focus

1. Tema elegido cuyo `score` aún no ha llegado (o falló la descarga): el motor debe tratarlo como sin tema, no romper. → Test en Tarea 2 y 3.
2. Plan guardado de un tema que ya no existe en EDHREC o de un comandante distinto: se ignora y se muestra "Ninguno". → Test en Tarea 4.
3. Sin conexión: chips de tema deshabilitados con aviso, objetivos operativos. → Test en Tarea 4 (fetch falla) y verificación en Tarea 5.
4. Cartas del tema que no existen en `cards.json` (nombres de EDHREC sin match): se descartan sin error. → Test en Tarea 3.
5. Presupuesto 0 / sin límite y presupuesto muy bajo: el paso de tema no excede `left` ni `maxSwaps`. → Test en Tarea 3.

---

## Mapa de archivos

- Modificar `server/edhrec.js`: `normalize` guarda `slug` de tema; nueva `getEdhrecTheme`.
- Modificar `server/app.js`: ruta `GET /api/edhrec-theme/:slug/:theme`.
- Modificar `web/src/engine.js`: `GOALS`, `rangesFor`, uso de `plan` en `analyze`, `suggest`, `cutScore`/`cutCandidates`, `autoPlan`; nuevas `themeScore`, `themeSuggest`.
- Crear `web/src/gameplan.js`: catálogo para la UI, carga de temas, persistencia.
- Modificar `web/src/state.js`: `gameplan: null`, `themes: null`.
- Modificar `web/src/ui/shell.js:71`: pasar `plan: state.gameplan` a `analyze`.
- Modificar `web/src/views/mejoras.js` y `web/src/styles/views.css`: selector, sección de tema, título.
- Crear `test/helpers/mini-cards.js`, `test/engine-plan.test.js`, `test/gameplan.test.js`; ampliar `test/edhrec.test.js`.

---

### Task 1: Servidor — temas con slug y ruta de página de tema

**Files:**
- Modify: `server/edhrec.js`, `server/app.js`
- Test: `test/edhrec.test.js`

**Interfaces:**
- Produces: `normalize(json).themes: Array<{ name: string, slug: string, count: number }>`; `getEdhrecTheme(slug, theme, { cacheDir, fetchFn, now }) -> Promise<doc | { missing: true }>` con la misma forma de `doc` que `getEdhrec`; ruta `GET /api/edhrec-theme/:slug/:theme` → 200 doc, 404 `{ missing: true }`, 400 slug/tema inválido, 502 `{ error }`.

- [ ] **Step 1: Tests que fallan** en `test/edhrec.test.js`:
  - `normalize: temas con slug` → con `json.panels.taglinks = [{ value: 'Clones', slug: 'clones', count: 1241 }]`, `themes` es `[{ name: 'Clones', slug: 'clones', count: 1241 }]`.
  - `getEdhrecTheme: descarga y cachea` → `fakeFetch` responde a `.../muldrotha-the-gravetide/reanimator.json`; el primer resultado tiene `cards.length > 0` y `fetched`; la segunda llamada no hace fetch (1 llamada total); existe el archivo `muldrotha-the-gravetide~t~reanimator.json`.
  - `getEdhrecTheme: 404 → missing`, `getEdhrecTheme: fallo con caché vieja → stale: true`, `fallo sin caché → throws /EDHREC no responde/`.
  - `ruta tema: slug inválido → 400` (`/api/edhrec-theme/..%2Fx/clones` y tema `Clones!`).
  (Reutiliza la fixture existente como cuerpo de página de tema: misma forma.)

- [ ] **Step 2:** `npm test` → fallan los nuevos.

- [ ] **Step 3: Implementar.** `themes` mapea `t.slug` (si falta, derivarlo de `t.value` con minúsculas y `-`). `getEdhrecTheme` reutiliza `readCache`/`writeCache`/`get`/`TTL`, URL `${BASE}/${slug}/${theme}.json`, sin fallback de bracket. Ruta con `validSlug` para ambos parámetros, igual que la de bracket. Caché vieja de comandante sin `slug` en temas: rellenar el `slug` al leer (derivado del nombre), sin invalidar.

- [ ] **Step 4:** `npm test` → todo PASS.

- [ ] **Step 5: Commit** `feat: ruta de temas de EDHREC con caché`.

---

### Task 2: Motor — objetivos en `analyze` y `suggest`

**Files:**
- Modify: `web/src/engine.js`
- Create: `test/helpers/mini-cards.js`, `test/engine-plan.test.js`

**Interfaces:**
- Produces:
  - `E.GOALS: Array<{ id, label, ranges: { [roleKey]: [min, max] }, landDelta?: number }>` con los valores de Global Constraints y etiquetas `Rampa rápida`, `Más robo`, `Control`, `Proteger al comandante`.
  - `analyze(parsed, { ..., plan })`: `rep.plan = plan || null`; `rep.roles[k].min/max/st` según el objetivo; `rep.landRec` aplica `landDelta` (−1 en `ramp`) dentro del clamp 33–40.
  - `suggest(rep, roleKey, n, opts)`: si `rep.plan?.kind === 'goal' && rep.plan.id === 'ramp' && roleKey === 'ramp'`, ordena primero VM ≤ 2 y luego por rango; si `rep.plan?.kind === 'theme' && rep.plan.score`, ordena por `score` descendente y luego rango.
- `test/helpers/mini-cards.js` exporta `makeDb()` → `{ cards, combos }` aptos para `E.init`, con columnas `[N, MV, TB, CI, PIPS, RANK, FLAGS, ROLES, PRICE, PROD, COST, CK]`: un comandante legendario G (TB `creature|legendary|canCmd`), 36 bosques básicos, 30 rampas (mitad VM 1–2, mitad VM 3–4), 20 de robo, 15 de remoción, 10 de protección, 30 sin función, varios precios (algunas a 5000 centavos), y `deckText(opts)` que arma una lista de 100 con 10 rampas.

- [ ] **Step 1: Tests que fallan** en `test/engine-plan.test.js` (importa `E` de `../web/src/engine.js`, `E.init(makeDb()...)`):
  - `sin plan = igual que antes`: `analyze(p, {bracket:3})` y `analyze(p, {bracket:3, plan:null})` dan `roles`, `landRec` iguales; `autoPlan` y `cutCandidates(rep, 10)` devuelven los mismos índices.
  - `ramp: rampa pasa a low`: con 10 rampas, `rep.roles.ramp.min === 14`, `st === 'low'`; `landRec` es 1 menos que sin plan (salvo clamp).
  - `ramp: suggest prefiere VM ≤ 2`: los primeros resultados de `suggest(rep,'ramp',6)` tienen MV ≤ 2.
  - `control: rangos`: `removal` 10–14, `wipe` 3–5, `protection` 5–9.
  - `tema sin score no rompe`: `plan = { kind:'theme', id:'x', name:'X', score:null }` → mismo resultado que sin plan.

- [ ] **Step 2:** `node --test test/engine-plan.test.js` → FAIL.

- [ ] **Step 3: Implementar** `GOALS` y `rangesFor(plan)` (devuelve `ROLE_INFO` con rangos sustituidos); `analyze` usa `rangesFor(opts.plan)`; exportar `GOALS` en `api`.

- [ ] **Step 4:** `npm test` → PASS.

- [ ] **Step 5: Commit** `feat: objetivos de plan de juego en el motor`.

---

### Task 3: Motor — temas en cortes, `themeSuggest` y `autoPlan`

**Files:**
- Modify: `web/src/engine.js`
- Test: `test/engine-plan.test.js`

**Interfaces:**
- Consumes: `rep.plan` de la Tarea 2; doc de tema de la Tarea 1 (`cards: [name, num_decks, potential_decks, synergy][]`, `decks`).
- Produces:
  - `themeScore(doc) -> Map<cardIdx, number>` en 0–1: `0.6 * inclusión + 0.4 * max(0, sinergia)` (inclusión = `n / (pot || doc.decks)`), descartando nombres que `find` no reconoce.
  - `themeSuggest(rep, n, opts) -> Array<{ i, incl, score }>`; `[]` si no hay tema con `score`. Mismos filtros que `edhrecCompare` + Game Changers sin cupo + `affordable(i, opts.budget, opts.left)`; orden por `score`.
  - `cutCandidates`: con tema, `cutScore` resta `score * 60` y suma 10 a no-tierras sin función con `score` 0; `why` incluye `fuera del tema <name>` cuando `score` es 0.
  - `autoPlan(rep, o)`: tras los huecos de rol y antes de los combos, hasta 4 pasos `kind: 'theme'` con `why: 'tema <name>: en el <pct> % de esos mazos'`, usando `themeSuggest` con `left` actual y `nextCut()`; respeta `maxSwaps`.
  - Objetivos: `cutCandidates` no lista cartas de funciones del objetivo cuya cuenta está en su mínimo o por debajo.

- [ ] **Step 1: Tests que fallan:**
  - `themeScore descarta desconocidas`: doc con `['No Existe', 10, 100, 0.5]` y una carta real → el `Map` solo tiene la real, valor en (0, 1].
  - `tema protege del corte`: dar `score` 1 a la peor candidata actual → ya no aparece en `cutCandidates(rep, 5)`; una sin función con `score` 0 lleva `fuera del tema X` en `why`.
  - `themeSuggest respeta filtros`: carta de tema fuera de identidad, prohibida, sobre presupuesto por carta (`budget: 10` con precio 5000) o Game Changer con cupo lleno → no aparece.
  - `autoPlan con tema`: con `total: 0` hay ≤ 4 pasos `kind: 'theme'`; con `total` = precio de una sola carta de tema, `spent ≤ total*100`; nunca más de `maxSwaps` pasos.
  - `ramp: autoPlan no corta rampa`: ningún `step.cut` tiene bit de rampa.

- [ ] **Step 2:** `node --test test/engine-plan.test.js` → FAIL.

- [ ] **Step 3: Implementar** según Interfaces; exportar `themeScore`, `themeSuggest`.

- [ ] **Step 4:** `npm test` → PASS (incluida la regresión sin plan).

- [ ] **Step 5: Commit** `feat: temas de EDHREC en cortes, sugerencias y plan automático`.

---

### Task 4: Web — módulo `gameplan.js` (temas, plan y persistencia)

**Files:**
- Create: `web/src/gameplan.js`, `test/gameplan.test.js`
- Modify: `web/src/state.js`, `web/src/ui/shell.js:55-75`

**Interfaces:**
- Consumes: `E.GOALS`, `E.themeScore`, `E.edhrecSlug`, `store`, rutas de la Tarea 1.
- Produces (todas sobre `state`):
  - `state.gameplan: null | { kind:'goal', id } | { kind:'theme', id, name, score: Map|null }`.
  - `state.themes: null | { slug, status: 'loading'|'ok'|'none'|'error', list: Array<{name, slug, count}> }`.
  - `restorePlan(state, E)`: lee `gameplan:<slug>`; objetivo válido → lo pone; tema → lo pone con `score: null`; inválido/JSON roto → `null`.
  - `loadThemes(state, E, { onChange }) -> Promise<void>`: pide `/api/edhrec/<slug>/<bracket>`, toma los 8 temas con más `count`; error de red → `status: 'error'`; 404 o sin temas → `'none'`. Si el plan restaurado es un tema que no está en la lista, `state.gameplan = null` y borra la clave.
  - `setPlan(state, E, sel, { onChange }) -> Promise<void>`: `sel` es `null`, `{kind:'goal', id}` o `{kind:'theme', id, name}`; guarda en `store`; para tema pide `/api/edhrec-theme/<slug>/<id>`, calcula `score` con `E.themeScore` y llama `onChange()` al llegar (si el usuario ya cambió de plan, descarta la respuesta).
  - En `shell.run`: si el slug del comandante cambió, `restorePlan`; `analyze` recibe `plan: state.gameplan`.

- [ ] **Step 1: Tests que fallan** (`fetch` y `localStorage` simulados como en `test/web-data.test.js`; `E.init` con `makeDb()`):
  - `restorePlan: objetivo guardado` → `{ kind:'goal', id:'ramp' }`.
  - `restorePlan: JSON roto o id desconocido` → `null`.
  - `loadThemes: top 8 por count`, `loadThemes: fetch falla → error`, `404 → none`.
  - `loadThemes: tema guardado que ya no existe → gameplan null y clave borrada`.
  - `setPlan tema: score llega y onChange se llama una vez`; `setPlan tema y luego objetivo antes de la respuesta → gameplan sigue siendo el objetivo`.

- [ ] **Step 2:** `node --test test/gameplan.test.js` → FAIL.

- [ ] **Step 3: Implementar** según Interfaces; `state.js` añade `gameplan: null, themes: null`.

- [ ] **Step 4:** `npm test` → PASS.

- [ ] **Step 5: Commit** `feat: plan de juego por comandante con temas de EDHREC`.

---

### Task 5: Vista Mejoras — selector, sección de tema y verificación en navegador

**Files:**
- Modify: `web/src/views/mejoras.js`, `web/src/styles/views.css`

**Interfaces:**
- Consumes: `state.gameplan`, `state.themes`, `loadThemes`, `setPlan`, `E.GOALS`, `E.themeSuggest`, `run`/`renderView` del shell.

- [ ] **Step 1: Selector "Plan de juego"** al inicio de la vista: grupo `role="group"` de botones `chip` con `aria-pressed`: `Ninguno`, los 4 objetivos, y "Temas de <comandante>:" con los temas. Estados de temas: `loading` → chips deshabilitados + "Cargando temas…"; `error` → "Temas no disponibles sin EDHREC"; `none` → "EDHREC no tiene temas para este comandante". Tema elegido con `score === null` → indicador "Cargando cartas del tema…". Al montar la vista, si `state.themes?.slug` no coincide, llamar `loadThemes`.
- [ ] **Step 2: Al pulsar un chip:** `setPlan(...)`, luego `run()` (recalcula `rep` con el plan y anula `state.plan`) y `renderView()`; `onChange` hace lo mismo.
- [ ] **Step 3: Plan automático** pasa `plan` ya incluido en `rep`; título `Plan automático` + ` · ajustado a: <nombre>` cuando hay plan.
- [ ] **Step 4: Sección "Cartas del tema <name>"** entre combos y huecos, con `themeSuggest(rep, 12, { budget: state.budget })`, cada fila con `meta: 'en el <pct> % de esos mazos'`; vacío → "Sin cartas del tema con este presupuesto y bracket."
- [ ] **Step 5: Verificación:** `npm test` (todo PASS) y `npm run build`. Luego con el servidor (`node server/index.js`) y `scripts/cdp-shot.mjs` sobre `http://127.0.0.1:5180/#mejoras` con una lista de Miirym guardada en `localStorage` (`forja:deck`):
  - elegir `Rampa rápida` → el hueco de rampa muestra `/14` y ningún paso del plan corta rampa;
  - elegir el tema `Clones` → aparece "Cartas del tema Clones" y pasos con "tema Clones";
  - recargar → el plan sigue elegido;
  - sin errores de consola. Guardar capturas en el scratchpad.
- [ ] **Step 6: Commit** `feat: selector de plan de juego en Mejoras`.
