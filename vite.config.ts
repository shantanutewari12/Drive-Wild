import { readFileSync, writeFileSync } from 'node:fs';
import { defineConfig } from 'vite';

export default defineConfig(({ mode }) => ({
  base: mode === 'production' ? '/Drive-Wild/' : '/',
  server: {
    host: true,
    port: 5173,
  },
  preview: {
    host: true,
    port: 4173,
  },
  build: {
    target: 'es2022',
    assetsInlineLimit: 0,
    chunkSizeWarningLimit: 2000,
  },
  plugins: [
    {
      name: 'drive-wild-cache-version',
      closeBundle() {
        if (mode !== 'production') return;
        const file = 'dist/sw.js';
        const stamp = Date.now().toString(36);
        writeFileSync(file, readFileSync(file, 'utf8').replaceAll('__BUILD__', stamp));
      },
    },
  ],
}));
