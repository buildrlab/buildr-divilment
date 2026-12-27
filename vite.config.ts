import { readFileSync, writeFileSync } from 'node:fs';
import { defineConfig } from 'vite';
// Relative addresses, so the same build works on GitHub Pages and anywhere else.
export default defineConfig({
  base: './',
  build: { target: 'es2022', chunkSizeWarningLimit: 1500 },
  // The offline copy is named after the build, so a new version never mixes with an old one.
  plugins: [{ name: 'stamp', apply: 'build', closeBundle() { const f = 'dist/sw.js'; writeFileSync(f, readFileSync(f, 'utf8').replace('__BUILD__', Date.now().toString(36))); } }],
});
