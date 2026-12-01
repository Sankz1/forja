# Forja

Optimizador local de mazos de Commander (MTG). Servidor Express en `127.0.0.1:5180` que sirve la interfaz (Vite) y los datos de cartas; todo funciona en tu equipo.

## Uso diario

- Doble clic en **Forja** en el Escritorio: arranca el servidor si hace falta y abre la ventana.
- **Detener Forja** (también en el Escritorio) apaga el servidor.

## Primera instalación

```
npm install
launcher\install.cmd
```

`install.cmd` compila la interfaz (`npm run build`) y crea los accesos directos "Forja" y "Detener Forja" en el Escritorio.

### Primer arranque con la carpeta de datos vacía

Si la carpeta de datos (ver [Datos](#datos)) aún no tiene `current/cards.json`, el primer arranque descarga y construye los datos (Scryfall, Commander Spellbook, Card Kingdom) en segundo plano. Tarda unos minutos y necesita internet; mientras tanto la ventana muestra "No se pudieron cargar los datos de cartas. Recarga la página." Espera y recarga (F5). El avance y los errores quedan en el [registro](#registro) y en `/api/status`.

Para no esperar, se pueden copiar unos datos ya construidos (una carpeta con `cards.json`, `combos.json`, `texts.json` y `status.json`) antes de abrir Forja:

```
node scripts/seed.js <carpeta>
```

`seed.js` no sobrescribe datos existentes. Si los datos copiados tienen más de 24 h, Forja los actualiza sola al arrancar.

## Web

Versión en línea: https://sankz1.github.io/forja/

La publica GitHub Actions (`.github/workflows/pages.yml`) en cada push a `master` y cada día: reconstruye los datos con `node scripts/build-pages.js <carpeta>` (incluye `img.json`, el mapa de imágenes del CDN de Scryfall), compila con `npm run build:pages` (modo web: datos en `./data/`, EDHREC directo desde el navegador, sin botón "Actualizar datos") y despliega. Para lanzarla a mano: pestaña Actions → "Publicar Forja en GitHub Pages" → Run workflow.

Ojo: `npm run build:pages` sobrescribe `web/dist`; antes de usar la app de Escritorio vuelve a ejecutar `npm run build`.

## Desarrollo

```
node server/index.js     # API en http://127.0.0.1:5180
npm run dev              # interfaz en http://localhost:5173 (proxy de /api y /data al 5180)
npm test                 # pruebas (node:test)
npm run build            # genera web/dist
```

## Datos

Viven en `G:\Forja\data`. Se puede cambiar con la variable `FORJA_DATA`; si `G:` no existe se usa `%LOCALAPPDATA%\Forja\data`.

- `current/`: datos activos (cartas, textos, combos, `status.json`)
- `prev/`: copia de los datos anteriores
- `edhrec/`: caché de EDHREC (3 días)
- `img/`: imágenes de Scryfall

Los datos se actualizan solos al arrancar si tienen más de 24 h, y luego cada 24 h. Para forzar una actualización: botón **Actualizar datos** en la app, o

```
curl -X POST http://127.0.0.1:5180/api/refresh
```

`/api/status` muestra el estado (fechas, carpeta de datos, último error).

## Registro

`%LOCALAPPDATA%\Forja\forja.log`. Al abrir Forja, si pasa de 1 MB se renombra a `forja.log.1` (sustituye al anterior) y se empieza uno nuevo.
