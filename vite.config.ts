import { defineConfig } from 'vite';
import { resolve } from 'node:path';
import { adminApi } from './scripts/vite-admin-api.ts';

// `npm run build` — сборка в preview-site/: публичный сайт (index.html) и админка (admin/index.html) — два отдельных входа,
// код админки в публичный бандл не попадает.
// `npm run dev` — сайт на http://localhost:5173/, админка на http://localhost:5173/admin/ с локальным хранилищем (пишет на диск).
export default defineConfig({
  base: './',
  plugins: [adminApi(import.meta.dirname)],
  build: {
    outDir: 'preview-site', emptyOutDir: true,
    rollupOptions: { input: {
      main: resolve(import.meta.dirname, 'index.html'),
      admin: resolve(import.meta.dirname, 'admin/index.html'),
    } },
  },
  server: { host: true, port: 5173 },
  preview: { host: true, port: 4173 },
});
