import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  build: {
    // Single-page static app; no server-side anything.
    target: 'es2022',
  },
});