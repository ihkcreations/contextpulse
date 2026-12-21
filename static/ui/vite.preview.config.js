import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// LOCAL PREVIEW ONLY. Builds the exact same UI source against a mock Forge
// bridge into .preview-dist so the design can be reviewed in a plain browser.
// Production builds use vite.config.js (no alias, real @forge/bridge).
const dirname = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  root: dirname,
  plugins: [react()],
  base: './',
  resolve: {
    alias: {
      '@forge/bridge': path.resolve(dirname, 'preview/mockBridge.js'),
    },
  },
  build: {
    outDir: '.preview-dist',
    emptyOutDir: true,
    sourcemap: false,
    target: 'es2019',
  },
});
