import { fileURLToPath } from 'node:url';

import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

import { microciMockApiPlugin } from './mock/vite-plugin-mock-api';

export default defineConfig({
  // The mock microCI API v1 serves the embedded mode in dev only
  // (`apply: 'serve'`); production builds never include it.
  plugins: [react(), tailwindcss(), microciMockApiPlugin(), viteSingleFile()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  build: {
    // Single-page static app; no server-side anything.
    target: 'es2022',
    // One self-contained HTML document (dist/editor.html after packaging).
    // Everything — JS, CSS, fonts — is inlined; no workers, no source maps,
    // no external requests at runtime.
    assetsInlineLimit: 100_000_000,
    cssCodeSplit: false,
    sourcemap: false,
    modulePreload: { polyfill: false },
    rollupOptions: {
      output: {
        inlineDynamicImports: true,
      },
    },
  },
});