import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';

const target = 'http://127.0.0.1:5180';

export default defineConfig({
  root: fileURLToPath(new URL('.', import.meta.url)),
  build: { outDir: 'dist', emptyOutDir: true },
  server: {
    port: 5173,
    strictPort: true,
    proxy: { '/api': target, '/data': target },
  },
});
