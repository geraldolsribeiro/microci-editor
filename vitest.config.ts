import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

export default defineConfig({
  // Mirrors vite.config.ts: the app reads this build-time constant.
  define: {
    __APP_VERSION__: JSON.stringify(
      (JSON.parse(
        readFileSync(
          fileURLToPath(new URL('./package.json', import.meta.url)),
          'utf8',
        ),
      ) as { version: string }).version,
    ),
  },
  plugins: [react()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  test: {
    globals: true,
    include: ['test/**/*.test.ts', 'test/**/*.test.tsx'],
    setupFiles: ['test/ui/setup.ts'],
  },
});