import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// `npm run dev` serves the API on 3000 and `npm run dev:web` serves this with hot reload.
const api = process.env.API_ORIGIN ?? 'http://127.0.0.1:3000';
export default defineConfig({
  root: import.meta.dirname,
  plugins: [react()],
  build: { outDir: '../dist/web', emptyOutDir: true, assetsInlineLimit: 0 },
  server: { proxy: { '/api': api, '/mcp': api } }
});
