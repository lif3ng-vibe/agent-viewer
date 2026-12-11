import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'vite';

/**
 * Frontend build: source lives in `web/`, the bundle lands in `public/` — the
 * directory the backend serves statically (src/server/static.ts). Dev server
 * proxies `/api` to the local backend (start it with
 * `node dist/cli.js --no-browser` after `npm run build`).
 */
export default defineConfig({
  root: 'web',
  plugins: [react(), tailwindcss()],
  build: {
    outDir: '../public',
    emptyOutDir: true,
  },
  server: {
    proxy: {
      '/api': 'http://127.0.0.1:7432',
    },
  },
});
