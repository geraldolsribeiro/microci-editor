#!/usr/bin/env node
// Packages the Vite build output into the single-file artifact:
// dist/editor.html and nothing else. Run after `vite build`.

import { existsSync, readFileSync, readdirSync, renameSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

const repoRoot = dirname(dirname(fileURLToPath(import.meta.url)));
const distDir = join(repoRoot, 'dist');
const htmlPath = join(distDir, 'index.html');
const artifactPath = join(distDir, 'editor.html');

if (!existsSync(htmlPath)) {
  console.error('dist/index.html not found — run `npm run build` first.');
  process.exit(1);
}

// dist/editor.html is the canonical name of the artifact.
renameSync(htmlPath, artifactPath);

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