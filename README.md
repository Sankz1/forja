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

`%LOCALAPPDATA%\Forja\forja.log`
