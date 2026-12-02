# Excepciones en Mejoras Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Mejoras no corta cartas que comparten mecánica con el comandante (o el plan dominante del mazo) y respeta cartas protegidas a mano.

**Architecture:** El build etiqueta mecánicas por regex sobre el texto Oracle (columna 14, máscara de bits). El motor calcula las mecánicas del mazo y las suma a `synOf`; `analyze` recibe `pins` y `cutCandidates` las excluye. La vista Mejoras añade candado por fila y panel "Protegidas", guardado en localStorage por comandante.

**Tech Stack:** Node 26, `node --test`, Vite, JS sin framework.

**Spec:** `docs/superpowers/specs/2026-12-02-excepciones-mejoras-design.md`

## Global Constraints

- Peso sinergia: mecánica del comandante 0,75; mecánica del mazo 0,6; mecánica del mazo exige 12+ cartas no tierra.
- Fichas (`tokens`) solo cuenta si la tiene el comandante.
- Protegidas: guardadas como nombres en `forja:pins:<slug EDHREC>`; siguen saliendo si son corte obligatorio de Bracket (MLD en B≤3, Game Changer de sobra).
- Textos de interfaz en español. Comentarios en español, como el resto del código.
- `npm test` debe quedar en verde en cada commit.

## Review Focus

- Mazo sin comandante: `mechOf` devuelve vacío, nada se rompe (test en Task 3).
- Carta protegida que ya no está en el mazo: se ignora al analizar y sigue guardada (test en Task 4).
- localStorage con JSON corrupto en `pins:`: se trata como lista vacía (test en Task 4).
- Copia de hechizos ("copy target instant or sorcery spell") no cuenta como copia de permanentes (test en Task 1).
- Datos viejos de 14 columnas (caché del navegador): `MECH` ausente se lee como 0 (test en Task 3).

---

### Task 1: `mechanicsOf` en el build

**Files:**
- Create: `server/build/mechanics.js`
- Test: `test/mechanics.test.js`

**Interfaces:**
- Produces: `export const MECH = { copy: 1, tokens: 2, counters: 4, sacrifice: 8, graveyard: 16, blink: 32, spells: 64, lands: 128, voltron: 256, artifacts: 512 }` y `export function mechanicsOf(text: string, name: string): number`.

- [ ] **Step 1: Write the failing test** — `test/mechanics.test.js`, con textos reales:
  - Miirym ("Whenever another nontoken Dragon you control enters, create a token that's a copy of it…") → tiene `copy` y `tokens`.
  - Spark Double, Helm of the Host, Kiki-Jiki, Twinflame, Rite of Replication, Clone, Sakashima → tiene `copy`.
  - Mirror Box ("The \"legend rule\" doesn't apply…") → tiene `copy`.
  - "Copy target instant or sorcery spell. You may choose new targets for the copy." → no `copy`, sí `spells`.
  - "Put a +1/+1 counter on target creature." → `counters`; "Sacrifice a creature: …" → `sacrifice`; "Return target creature card from your graveyard to the battlefield." → `graveyard`; "Exile target creature you control, then return it to the battlefield…" → `blink`; "Landfall — Whenever a land you control enters…" → `lands`; "Equipped creature gets +2/+2." → `voltron`; "Draw a card." → `0`.
- [ ] **Step 2:** `npm test -- test/mechanics.test.js` → FAIL (módulo no existe).
- [ ] **Step 3:** Implementar `mechanicsOf` con `py()` de `classify.js`; texto en minúsculas con el nombre sustituido por `~`. Una lista de regex por bit; regex concretas guiadas por el test.
- [ ] **Step 4:** `npm test -- test/mechanics.test.js` → PASS.
- [ ] **Step 5:** `git commit -m "feat(build): mecánicas por carta (copias, fichas, contadores…)"`

### Task 2: columna `MECH` (14) en `cards.json`

**Files:**
- Modify: `server/build/build.js:159` (`cards.push([...])`)
- Modify: `test/helpers/mini-cards.js` (fila de 15 columnas, opción `mech`)
- Test: `test/build.test.js`

**Interfaces:**
- Consumes: `mechanicsOf(text, name)` (Task 1).
- Produces: cada fila de carta tiene `c[14]: number` (máscara `MECH`). `mini-cards` `add(..., { mech })`.

- [ ] **Step 1:** Test en `build.test.js`: tras construir con `oracle-sample.jsonl`, toda fila tiene 15 columnas y `typeof c[14] === 'number'`.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Añadir `mechanicsOf(txt, c.name)` como elemento 15 en `cards.push`. `mini-cards.js`: columna `mech` (por defecto 0) y comentario de columnas actualizado.
- [ ] **Step 4:** `npm test` → todo PASS.
- [ ] **Step 5:** `git commit -m "feat(build): columna de mecánicas en cards.json"`

### Task 3: mecánicas del mazo y protegidas en el motor

**Files:**
- Modify: `web/src/engine.js` (constantes de columnas, `synOf`, `analyze`, `cutCandidates`, export)
- Modify: `test/helpers/mini-cards.js` (comandante de copias y cartas de copia)
- Test: `test/synergy.test.js`

**Interfaces:**
- Consumes: columna 14 (Task 2).
- Produces:
  - `E.col.MECH = 14`, `E.M` (mismas claves y bits que `MECH` de Task 1), `E.MECH_ES` (nombres en español: copias, fichas, contadores +1/+1, sacrificio, cementerio, parpadeo, hechizos, tierras, equipo y auras, artefactos).
  - `rep.mech = { cmd: number, deck: number }`.
  - `E.analyze(parsed, { ..., pins: Set<number> })`, `rep.pins: Set<number>` (solo índices del mazo).
  - `E.cutCandidates(rep, n)` excluye `rep.pins` salvo `hard(i)`; motivo añadido `'protegida, pero …'` en ese caso.
- Fixture: `deckCopy()` en `mini-cards.js` = 100 cartas; comandante `Copia Comandante` con `mech: copy|tokens`, 6 `Copia Mazo k` (rol 0, `mech: copy`, rango alto 14000+), 3 `Ficha Mazo k` (`mech: tokens`), resto relleno y tierras como `deckText`.

- [ ] **Step 1: Write the failing tests** en `synergy.test.js`:
  - `rep.mech.cmd` de `deckCopy()` incluye `E.M.copy`; `syn` de `Copia Mazo 0` ≥ 0.75 y `why` casa `/copias, como Copia Comandante/`.
  - `cutCandidates(rep, 20)` y `autoPlan(rep, {})` no cortan ninguna `Copia Mazo`.
  - `Ficha Mazo 0` puntúa 0.75 (mecánica del comandante); en `deckText()` con 12+ cartas `mech: tokens` las fichas no cuentan como mecánica del mazo (`rep.mech.deck & E.M.tokens` = 0).
  - Mecánica del mazo: 12 `Relleno Mazo` con `mech: counters` en un mazo nuevo → `syn` 0.6 y `rep.mech.deck & E.M.counters`.
  - Sin comandante: `rep.mech.cmd === 0`.
  - Fila sin columna 14 (`undefined`) → `mech` 0, sin error.
  - `pins`: `analyze(..., { pins: new Set([id('Relleno Mazo 0')]) })` → no aparece en `cutCandidates(rep, 40)`; una carta MLD protegida en B3 sí aparece, con motivo que contiene `protegida`.
- [ ] **Step 2:** `npm test -- test/synergy.test.js` → FAIL.
- [ ] **Step 3:** Implementar. `mechOf(cmds, main, qty)` sigue el patrón de `tribeOf`. En `synOf`: `up(0.75, MECH_ES[k] + ', como ' + cmdName)` si comparte bit con `cmd`; `up(0.6, MECH_ES[k])` si con `deck`. `pins` se filtra a `inDeck`.
- [ ] **Step 4:** `npm test` → todo PASS.
- [ ] **Step 5:** `git commit -m "feat(motor): sinergia por mecánica del comandante y cartas protegidas"`

### Task 4: guardado de protegidas

**Files:**
- Create: `web/src/pins.js`
- Modify: `web/src/ui/shell.js:83` (pasar `pins` a `analyze`)
- Modify: `web/src/gameplan.js` (`planStale` también si cambian las protegidas)
- Test: `test/pins.test.js`

**Interfaces:**
- Produces:
  - `getPins(slug: string): string[]` — lee `forja:pins:<slug>`; JSON inválido o slug vacío → `[]`.
  - `togglePin(slug: string, name: string): boolean` — añade o quita; devuelve si queda protegida.
  - `pinSet(E, slug): Set<number>` — nombres a índices con `E.find`, ignora los no encontrados.
  - `state.pinsKey: string` (nombres ordenados unidos por `|`) para que `planStale` detecte cambios; `rep.pinsKey` lo guarda `analyze` desde `opts.pinsKey`.

- [ ] **Step 1:** Tests con `localStorage` simulado (como en `gameplan.test.js`): guardar y quitar; JSON corrupto → `[]`; nombre que no existe en `E` se ignora en `pinSet` pero sigue en `getPins`; `planStale` es true si `state.pinsKey !== rep.pinsKey`.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implementar; `shell.js` calcula `pins` y `pinsKey` para el slug de los comandantes y los pasa a `analyze`.
- [ ] **Step 4:** `npm test` → PASS.
- [ ] **Step 5:** `git commit -m "feat: protegidas guardadas por comandante"`

### Task 5: candado y panel en Mejoras

**Files:**
- Modify: `web/src/ui/common.js:82` (`cardRow`: opción `pin`)
- Modify: `web/src/views/mejoras.js` (filas de cortes y del plan, panel "Protegidas", línea de sinergia, `bind`)
- Modify: `web/src/styles/` (estilo del botón candado, el que ya use `.tg`)
- Test: `test/web-static.test.js` o el test de vistas existente que renderiza Mejoras

**Interfaces:**
- Consumes: `togglePin`, `getPins` (Task 4); `rep.mech`, `E.MECH_ES`, `rep.pins` (Task 3).
- Produces: `cardRow(i, { pin: true })` añade `<button class="tg pin" data-pin="<i>" aria-pressed="<protegida>" aria-label="Proteger <nombre>">` con icono de candado.

- [ ] **Step 1:** Test: el HTML de Mejoras con `deckCopy()` contiene `data-pin` en "Candidatas a salir"; la línea "Sinergia detectada" contiene `copias`; con una protegida aparece la sección `Protegidas` con su botón para quitarla.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implementar. Clic en `[data-pin]`: `togglePin`, `toast('Protegida: no se propondrá cortarla')` o `toast('Ya no está protegida')`, y `refresh()`.
- [ ] **Step 4:** `npm test` → PASS; `npm run build` sin errores.
- [ ] **Step 5:** `git commit -m "feat(mejoras): candado para proteger cartas y panel de protegidas"`

### Task 6: verificar con datos reales y publicar

- [ ] **Step 1:** Reconstruir datos (`node scripts/build-pages.js "$LOCALAPPDATA/Forja/pages-out"`) y comprobar con un script de Node que Spark Double, Helm of the Host, Kiki-Jiki y Mirror Box tienen `copy`.
- [ ] **Step 2:** Abrir la app local con un mazo de Miirym: "Candidatas a salir" y el plan no proponen cartas de copias; la línea de sinergia nombra "copias". Probar candado y panel. Capturas.
- [ ] **Step 3:** Merge a `master` y push (publica GitHub Pages como en los cambios anteriores); verificar en la web publicada.
