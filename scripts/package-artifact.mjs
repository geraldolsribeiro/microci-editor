#!/usr/bin/env node
// Packages the Vite build output into the single-file artifact:
// dist/editor.html and nothing else. Run after `vite build`; Vite writes
// the artifact directly because the entry file is editor.html.

import { existsSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

const repoRoot = dirname(dirname(fileURLToPath(import.meta.url)));
const distDir = join(repoRoot, 'dist');
const artifactPath = join(distDir, 'editor.html');

if (!existsSync(artifactPath)) {
  console.error('dist/editor.html not found — run `npm run build` first.');
  process.exit(1);
}

// The artifact directory must contain exactly editor.html.
for (const entry of readdirSync(distDir)) {
  if (entry !== 'editor.html') {
    rmSync(join(distDir, entry), { recursive: true, force: true });
  }
}

const raw = readFileSync(artifactPath);
const gz = gzipSync(raw);
console.log(
  `Packaged dist/editor.html (${(raw.length / 1024).toFixed(1)} KiB raw, ${(gz.length / 1024).toFixed(1)} KiB gzip)`,
);