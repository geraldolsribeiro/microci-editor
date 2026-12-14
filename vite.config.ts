import { fileURLToPath } from 'node:url';

import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

import { microciMockApiPlugin } from './mock/vite-plugin-mock-api';

export default defineConfig({
  // The mock microCI API v1 serves the embedded mode in dev only
  // (`apply: 'serve'`); production builds never include it.
  plugins: [react(), tailwindcss(), microciMockApiPlugin()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  build: {
    // Single-page static app; no server-side anything.
    target: 'es2022',
  },
});