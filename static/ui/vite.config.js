import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Custom UI apps are served from a Forge-hosted iframe URL, so every asset
// reference must be relative. `base: './'` makes Vite emit relative asset
// paths (./assets/index-xxxx.js) that resolve correctly inside Jira.
export default defineConfig({
  plugins: [react()],
  base: './',
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    sourcemap: false,
    target: 'es2019',
    assetsInlineLimit: 4096,
  },
  server: {
    port: 5173,
    strictPort: true,
  },
});
