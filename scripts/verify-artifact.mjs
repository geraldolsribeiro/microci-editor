#!/usr/bin/env node
// Verifies the production artifact in dist/:
//   - dist/ contains exactly one file: editor.html
//   - the artifact makes no external requests (all scripts/styles/fonts inlined)
//   - reports raw and gzip sizes
//
// Run after `npm run build`.

import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

const repoRoot = dirname(dirname(fileURLToPath(import.meta.url)));
const distDir = join(repoRoot, 'dist');
const artifactPath = join(distDir, 'editor.html');

function fail(message) {
  console.error(`verify:artifact FAILED — ${message}`);
  process.exit(1);
}

if (!existsSync(distDir)) fail('dist/ does not exist; run `npm run build` first.');

const entries = readdirSync(distDir);
if (entries.length !== 1 || entries[0] !== 'editor.html') {
  fail(`dist/ must contain exactly editor.html, found: ${entries.join(', ') || '(empty)'}`);
}

const raw = readFileSync(artifactPath, 'utf8');

// The artifact must be fully self-contained: no external script/style/font
// references, no workers, no source maps.
const forbidden = [
  [/<script[^>]+\bsrc\s*=/i, 'external <script src=...>'],
  [/<link[^>]+\bhref\s*=\s*["']?(?!data:)/i, '<link href=...> (non-inline stylesheet or font)'],
  [/url\(\s*["']?(https?:)?\/\//i, 'external url(...) in CSS'],
  [/url\(\s*["']?\/(?!\/)/, 'root-relative url(...) in CSS'],
  [/new\s+Worker\s*\(/, 'web worker'],
  [/sourceMappingURL=/, 'source map reference'],
];
for (const [pattern, label] of forbidden) {
  if (pattern.test(raw)) fail(`artifact contains ${label}`);
}

if (!/<script[^>]*>[\s\S]+<\/script>/.test(raw)) fail('artifact has no inline script');
if (!/\.microCI|microCI/.test(raw)) fail('artifact does not look like the microCI editor build');

const gz = gzipSync(raw);
const size = (n) => `${(n / 1024).toFixed(1)} KiB`;
console.log(`verify:artifact OK — dist/editor.html (${size(raw.length)} raw, ${size(gz.length)} gzip)`);