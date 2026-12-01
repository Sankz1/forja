// Modo de ejecución: local (servidor de Forja en 127.0.0.1) o web estática (GitHub Pages).
// Se fija al compilar (VITE_FORJA_STATIC=1 en web/.env.pages); es un objeto mutable para las pruebas.
const env = (import.meta && import.meta.env) || {};
export const mode = { static: env.VITE_FORJA_STATIC === '1', base: env.BASE_URL || '/' };
// En web, ?v=<built> separa en la caché HTTP de Pages (max-age=600) los archivos de cada despliegue
export const dataUrl = (name, v) => (mode.static ? mode.base : '/') + 'data/' + name + '.json' + (mode.static && v ? '?v=' + encodeURIComponent(v) : '');
export const statusOpts = () => (mode.static ? { cache: 'no-cache' } : undefined);
export const statusUrl = () => (mode.static ? mode.base + 'data/status.json' : '/api/status');
