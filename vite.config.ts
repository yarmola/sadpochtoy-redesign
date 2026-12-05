import { defineConfig } from 'vite';
import { resolve } from 'node:path';
import { viteSingleFile } from 'vite-plugin-singlefile';
import { adminApi } from './scripts/vite-admin-api.ts';

// `npm run build` — сборка в preview-site/: публичный сайт (index.html) и админка (admin/index.html) — два отдельных входа,
// код админки в публичный бандл не попадает.
// `npm run build:file` — один HTML-файл публичного сайта с вшитыми JS/CSS/шрифтами (preview-file/index.html), без админки.
// `npm run dev` — сайт на http://localhost:5173/, админка на http://localhost:5173/admin/ с локальным хранилищем (пишет на диск).
export default defineConfig(({ mode }) => ({
  base: './',
  plugins: mode === 'file' ? [viteSingleFile()] : [adminApi(import.meta.dirname)],
  build: {
    outDir: mode === 'file' ? 'preview-file' : 'preview-site', emptyOutDir: true,
    assetsInlineLimit: mode === 'file' ? 100_000_000 : 4096,
    rollupOptions: { input: mode === 'file' ? resolve(import.meta.dirname, 'index.html') : {
      main: resolve(import.meta.dirname, 'index.html'),
      admin: resolve(import.meta.dirname, 'admin/index.html'),
    } },
  },
  server: { host: true, port: 5173 },
  preview: { host: true, port: 4173 },
}));
