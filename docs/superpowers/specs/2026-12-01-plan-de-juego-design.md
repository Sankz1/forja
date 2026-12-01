# Plan de juego en Mejoras — diseño

Fecha: 2026-12-01 · Rama: `feat/plan-de-juego`

## Intención

Hoy la vista **Mejoras** recomienda igual para todos los mazos: rellena funciones genéricas (tierras, rampa, robo, remoción, barridos, protección, recursión) con mínimos fijos (`ROLE_INFO` en `web/src/engine.js`), arregla reglas de bracket y añade combos a una carta. No sabe *cómo quiere jugar* el usuario.

El usuario quiere decirle a Forja su plan de juego para el mazo y que las mejoras se adapten a él. Dos ejemplos suyos:

- **Tema:** jugar Miirym "a copiar" → recomendar cartas que empujen ese tema.
- **Objetivo:** "rampear más rápido para jugar cómodo" → las mejoras priorizan rampa rápida.

Las restricciones actuales siguen mandando siempre: presupuesto total y por carta, fuente de precios, bracket (MLD, turnos extra, combos tempranos), límite de Game Changers, identidad de color, cartas prohibidas.

## Objetivos

- El usuario elige **un** plan de juego por mazo desde la vista Mejoras.
- El plan cambia las tres partes de Mejoras: plan automático, huecos por función y candidatas a salir, más una sección nueva de cartas del tema.
- El plan elegido se recuerda para ese comandante.
- Sin plan elegido, Mejoras se comporta exactamente como hoy.

## No objetivos

- Dos planes a la vez (tema + objetivo). Decisión del usuario: primero pulir uno; combinar se estudia después.
- Detectores propios de temas sobre el texto de las cartas (copiar, tokens…). Los temas salen de EDHREC.
- Cambiar las vistas EDHREC, Resumen, Maná o Manos.
- Guardar mazos completos.

## Anti-objetivos (sería un fracaso aunque funcione)

- Que un plan recomiende algo que rompe el presupuesto, el bracket o el límite de Game Changers.
- Que con el plan "Rampa rápida" Mejoras sugiera cortar rampa.
- Que sin conexión Mejoras deje de funcionar: los objetivos funcionan siempre; solo los temas necesitan EDHREC.
- Que elegir un plan sin cambios visibles deje al usuario sin saber qué hizo (cada sugerencia ligada al plan lo dice en su "por qué").

## Enfoques considerados

| | Enfoque | A favor | En contra |
|---|---|---|---|
| A | Solo temas de EDHREC | Muy específico del comandante, sin reglas propias | Necesita red; comandantes raros sin temas; "Ramp" de EDHREC no es "rampa barata y rápida" |
| B | Catálogo propio con detectores nuevos | Sin conexión, cualquier comandante | Detectores de temas caros e imprecisos; reconstruir datos |
| **C** | **Mixto: objetivos propios + temas de EDHREC** | Rampa rápida sale casi gratis de las funciones existentes; los temas, de quien mejor los conoce | Dos fuentes que mantener |

**Elegido: C** (decisión del usuario).

## Diseño

### 1. Catálogo de planes

Un solo selector, dos grupos. Se elige uno o ninguno.

**Objetivos** (fijos, sin conexión; definidos en el motor). Cada uno ajusta los rangos de funciones y la puntuación. *Valores iniciales: decisión mía, a afinar con uso.*

| id | Nombre | Rangos que cambian (min–max) | Además |
|---|---|---|---|
| `ramp` | Rampa rápida | rampa 14–18; tierras −1 en la recomendación | Entre candidatas de rampa, VM ≤ 2 primero; al cortar, penaliza más VM ≥ 5 |
| `draw` | Más robo | robo 13–18 | — |
| `control` | Control | remoción 10–14, barridos 3–5, protección/counters 5–9 | — |
| `protect` | Proteger al comandante | protección/counters 6–10 | — |

Todas las demás funciones conservan su rango de `ROLE_INFO`.

**Temas** (del comandante, vía EDHREC). La lista sale de los `taglinks` que ya devuelve la página del comandante (Miirym: Dragons, Clones, Tokens, Flying, Ramp, Aggro, Combo, Blink). Se muestran los 8 con más mazos.

### 2. Datos de temas (servidor)

- `normalize()` en `server/edhrec.js` guarda también el `slug` de cada tema (`themes: [{ name, slug, count }]`). La caché antigua sin `slug` se trata como caducada al leerla (o se rellena el slug derivándolo del nombre; decide el constructor).
- Ruta nueva `GET /api/edhrec-theme/:slug/:theme` → descarga `https://json.edhrec.com/pages/commanders/<slug>/<theme>.json`, normaliza con el mismo `normalize()` (cartas con `num_decks`, `potential_decks`, `synergy`) y cachea 3 días en `edhrec/<slug>~t~<theme>.json`. Mismo trato de errores que la ruta existente: 404 si no existe, caché vieja con `stale` si EDHREC falla, 502 si no hay nada.
- EDHREC no cruza tema con bracket (`<theme>/core` da 403). El filtro de bracket lo hace Forja.

### 3. Motor (`web/src/engine.js`)

Nuevo parámetro opcional `plan` que viaja con `opts`:

```
plan = null
     | { kind: 'goal',  id: 'ramp' | 'draw' | 'control' | 'protect' }
     | { kind: 'theme', id: 'clones', name: 'Clones', score: Map<cardIdx, number> }
```

`score` (tema) = puntuación 0–1 por carta a partir de inclusión y sinergia en la página del tema (fórmula: decisión del constructor; sugerencia `0.6·inclusión + 0.4·max(0, sinergia)`).

Cambios:

- **`analyze`**: con objetivo, los rangos de `roles` usan los del objetivo, así que `st` (`low`/`ok`/`high`) y todo lo que depende de él se adapta solo. `landRec` aplica el −1 de `ramp`.
- **`suggest`**: con objetivo `ramp`, ordena rampa con VM ≤ 2 antes; con tema, a igualdad de función, primero las cartas con más `score`.
- **`cutScore` / `cutCandidates`**: con tema, restar puntuación a cartas con `score` alto (no cortar lo que hace el tema) y sumar un poco a no-tierras sin presencia en el tema y sin función; añadir el motivo "fuera del tema X" en `why`. Con objetivo, no proponer cortar cartas de las funciones que el objetivo sube mientras estén en su mínimo o por debajo (ya lo garantiza `hurts` en `autoPlan` al usar los rangos nuevos; `cutCandidates` lo debe respetar igual).
- **`autoPlan`**: igual que hoy (reglas → huecos → combos). Con tema, un paso nuevo tras los huecos: añadir hasta 4 cartas del tema con `score` alto, cortando con `nextCut()`, dentro del presupuesto restante y del máximo de cambios. Cada paso lleva `why` con el plan ("tema Clones: en el 62 % de esos mazos").
- **Nueva `themeSuggest(rep, plan, n, opts)`**: cartas del tema que no están en el mazo, filtradas igual que `edhrecCompare` (identidad, prohibidas, MLD/turnos extra en B ≤ 3, Game Changers si no queda cupo, `affordable` con presupuesto) y ordenadas por `score`.
- Sin `plan`, todas las funciones devuelven exactamente lo mismo que hoy.

### 4. Interfaz (vista Mejoras)

Encima del plan automático, un bloque "Plan de juego":

```
Plan de juego
 [Ninguno] [Rampa rápida] [Más robo] [Control] [Proteger al comandante]
 Temas de Miirym: [Dragons] [Clones] [Tokens] [Flying] …
```

- Grupo de botones (`aria-pressed`), un solo elegido. Los temas se piden a `/api/edhrec/:slug/:bracket` (ya cacheado) al entrar en Mejoras; mientras cargan, los chips de tema aparecen deshabilitados con un aviso corto. Sin conexión o comandante sin datos: "Temas no disponibles sin EDHREC", los objetivos siguen activos.
- Al elegir un tema se descarga su página; mientras llega, Mejoras muestra el plan sin tema y un indicador de carga, y se vuelve a pintar al llegar.
- Con tema elegido, sección nueva **"Cartas del tema X"** (6–12 cartas de `themeSuggest`, con % de inclusión), entre combos y huecos por función.
- El título del plan automático dice "ajustado a: <plan>".
- Cambiar el plan pone `state.plan = null` para recalcular, igual que hoy al cambiar el presupuesto.

### 5. Persistencia

`store.set('gameplan:' + edhrecSlug(cmds), JSON.stringify({ kind, id }))`. Al analizar un mazo con ese comandante se restaura. Sin comandante: no hay temas y el objetivo no se guarda.

### 6. Pruebas

- Motor: con `plan` nulo, `autoPlan`/`suggest`/`cutCandidates` dan el mismo resultado que hoy sobre el mazo de prueba (regresión).
- Objetivo `ramp`: el mazo con 10 rampas pasa a "faltan rampa"; el plan automático añade rampa y nunca corta rampa.
- Tema: con un `score` de prueba, las cartas del tema no salen como candidatas a cortar y `themeSuggest` respeta presupuesto, identidad, bracket y Game Changers.
- Servidor: ruta de tema con `fetchFn` simulado (ok, 404, fallo con caché, slug inválido → 400), como `test/edhrec.test.js`.
- Verificación en navegador con el flujo CDP existente (`scripts/cdp-shot.mjs`): elegir tema y objetivo con un mazo de Miirym.

## Lo que queda al constructor

- Fórmula exacta de `score` de tema y pesos en `cutScore`.
- Cómo invalidar la caché vieja de EDHREC sin `slug` de tema.
- Texto exacto de avisos y "por qué".
- Estructura interna de la vista (nuevo módulo de UI o dentro de `mejoras.js`).

## Decisiones que tomé yo (revisables)

1. Lista de 4 objetivos y sus rangos.
2. Mostrar hasta 8 temas del comandante.
3. Hasta 4 cartas del tema en el plan automático.
4. El plan se recuerda por comandante, no por lista.
5. El selector vive en Mejoras, no en la barra lateral.
