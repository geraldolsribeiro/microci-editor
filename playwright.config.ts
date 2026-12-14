import { defineConfig } from '@playwright/test';

const PORT = 5273;

/**
 * E2E config: boots the Vite dev server and runs the smoke spec
 * against it. Browsers run headless by default.
 */
export default defineConfig({
  testDir: './e2e',
  use: {
    baseURL: `http://localhost:${PORT}`,
  },
  webServer: {
    command: `npm run dev -- --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: !process.env.CI,
    stdout: 'pipe',
    stderr: 'pipe',
  },
});