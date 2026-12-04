import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

// `npm run build` — обычная сборка в preview-site/ (для `npm run preview` или любого статического сервера).
// `npm run build:file` — один HTML-файл с вшитыми JS/CSS/шрифтами: preview-file/index.html открывается двойным щелчком.
export default defineConfig(({ mode }) => ({
  base: './',
  plugins: mode === 'file' ? [viteSingleFile()] : [],
  build: { outDir: mode === 'file' ? 'preview-file' : 'preview-site', emptyOutDir: true, assetsInlineLimit: mode === 'file' ? 100_000_000 : 4096 },
  server: { host: true, port: 5173 },
  preview: { host: true, port: 4173 },
}));
