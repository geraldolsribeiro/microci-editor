import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, type Connect, type Plugin } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

import { microciMockApiPlugin } from './mock/vite-plugin-mock-api';

// The Vite entry file is editor.html, so the dev/preview server serves the
// app at /editor.html. Redirect / (and any legacy /index.html) there so
// site-root links and tests keep working.
function redirectRootToEntry(): Plugin {
  const redirect: Connect.NextHandleFunction = (req, res, next) => {
    if (req.url === '/' || req.url === '/index.html') {
      res.writeHead(301, { Location: '/editor.html' });
      res.end();
      return;
    }
    next();
  };
  return {
    name: 'redirect-root-to-entry',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use(redirect);
    },
    configurePreviewServer(server) {
      server.middlewares.use(redirect);
    },
  };
}

// The version shown in the UI banner; package.json is the single source
// of truth (see AGENTS.md → Versioning).
const pkg = JSON.parse(
  readFileSync(fileURLToPath(new URL('./package.json', import.meta.url)), 'utf8'),
) as { version: string };

export default defineConfig({
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
  },
  // The mock microCI API v1 serves the embedded mode in dev only
  // (`apply: 'serve'`); production builds never include it.
  plugins: [
    react(),
    tailwindcss(),
    microciMockApiPlugin(),
    viteSingleFile(),
    redirectRootToEntry(),
  ],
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
      // The repo entry is editor.html; index.html exists only as the
      // generated artifact deployed to GitHub Pages.
      input: 'editor.html',
      output: {
        inlineDynamicImports: true,
      },
    },
  },
});