# Volver al mazo original — diseño corto

- **Intención:** poder volver en cualquier momento, también desde el teléfono, a la lista original después de aplicar cambios de Forja.
- **Original:** lo último que el usuario escribió o pegó en Lista (escritura, "Analizar", Ctrl+Enter). Aplicar cambios, Ctrl+Z y "Volver al original" no la cambian. Se guarda en `localStorage` (`forja:original`); la primera vez, la lista guardada pasa a ser la original.
- **Interfaz:** aviso fijo sobre la vista, "Esta lista tiene cambios respecto a tu original" + botón **Volver al original**, visible solo cuando la lista difiere (sin contar espacios ni saltos de línea). Al volver: toast con **Deshacer** (12 s) y la versión mejorada queda en la pila de Ctrl+Z.
- **Enfoques:** (1) solo volver al original — elegido (aprobado); (2) versiones con selector para ir y volver — descartado por ahora.
- **No objetivos:** historial de versiones, sincronizar entre dispositivos.
- **Código:** `web/src/original.js` (pruebas en `test/original.test.js`), enganches en `web/src/ui/shell.js` y `web/src/ui/list-panel.js`.
