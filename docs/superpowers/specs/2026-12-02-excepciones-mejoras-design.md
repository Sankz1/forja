# Excepciones en Mejoras: mecánica del comandante + cartas protegidas

## Por qué

Mejoras debe seguir el plan de juego de cada mazo. Hoy, en un mazo de Miirym, Sentinel Wyrm propone cortar
las cartas de copias (Spark Double, Helm of the Host, Kiki-Jiki, Twinflame…), que son el motor del mazo:
tienen rol 0 y no nombran "Dragon", así que `cutScore` las trata como "sin rol de soporte".

## Objetivos

- Las cartas que comparten mecánica con el comandante (o con el plan dominante del mazo) no se proponen para cortar
  y suben en las adiciones.
- El usuario puede marcar cualquier carta como protegida; ni "Candidatas a salir" ni el plan automático la cortan.

## No objetivos

- Detectar todas las mecánicas posibles de Magic. Se empieza por un conjunto pequeño y se amplía.
- Cambiar los rangos de roles o el criterio de tierras.

## Anti-objetivos

- Que una mecánica demasiado amplia (p. ej. fichas) proteja medio mazo y deje Mejoras sin propuestas.
- Que proteger una carta oculte problemas de Bracket (MLD, Game Changers de sobra, prohibidas).

## Enfoques

1. Automático por mecánica (regex sobre el texto Oracle en el build).
2. Manual: candado por carta, guardado por comandante.
3. **Ambos (elegido por el usuario).** El automático acierta la mayoría; el candado corrige lo que se escape.

## Diseño

**Build (`server/build/`)**: nuevo `mechanics.js` con `mechanicsOf(text)` → máscara de bits. Conjunto inicial:
copias/clones, fichas, contadores +1/+1, sacrificio, cementerio/reanimar, parpadeo/ETB, hechizos (lanzar instantáneos y
conjuros), aterrizaje/tierras, equipo/auras, artefactos. Se guarda como columna 14 (`MECH`) de cada carta.
Test-first con textos reales (Miirym, Spark Double, Helm of the Host, Mirror Box, Kiki-Jiki, Twinflame, Rite of Replication).

**Motor (`web/src/engine.js`)**:
- Mecánicas del mazo = las del comandante + las que tengan 12+ cartas no tierra en el mazo (mismo patrón que `tribeOf`).
  Fichas solo cuenta si viene del comandante.
- `synOf`: carta que comparte mecánica del comandante → 0,75 ("copias, como Miirym"); del mazo → 0,6.
  Con eso, `cutCandidates` (umbral 0,6) y `suggest` (tramos de sinergia) ya la respetan sin más cambios.
- `analyze` acepta `opts.pins` (Set de índices). `cutCandidates` excluye protegidas salvo cortes obligatorios
  de Bracket (`hard`); `autoPlan` hereda el filtro porque usa `cutCandidates`.

**Interfaz (`web/src/views/mejoras.js`, `web/src/gameplan.js`)**:
- Botón candado en cada fila de "Candidatas a salir" y del plan; al pulsarlo la carta se protege y se reanaliza.
- Panel "Protegidas" con la lista y botón para quitar cada una.
- La línea "Sinergia detectada" nombra las mecánicas usadas.
- Guardado en localStorage por comandante: `forja:pins:<slug EDHREC>`, lista de nombres de carta
  (nombres, no índices: sobreviven a reconstrucciones de datos).

## Decisiones mías (revisables)

- Pesos 0,75 / 0,6 y umbral 12 cartas para mecánica del mazo.
- Las protegidas siguen saliendo si incumplen reglas de Bracket, con aviso.
- Protección por comandante, no por lista exacta: cambiar unas cartas del mazo no la borra.

## Para el implementador

- Regex concretas de cada mecánica, guiadas por los tests.
- Estilo exacto del candado y del panel, siguiendo los componentes de `cardRow`.
