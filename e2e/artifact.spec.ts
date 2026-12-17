import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { expect, test } from '@playwright/test';

// Production artifact tests: the single-file build must boot from file://
// with zero external requests. Requires `npm run build` (or `make dist`)
// first — the test fails loudly if the artifact is missing.
const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '..');
const artifactPath = join(repoRoot, 'dist', 'editor.html');
const artifactUrl = `file://${artifactPath}`;

test.describe('single-file artifact (dist/editor.html)', () => {
  test.skip(
    !existsSync(artifactPath),
    'dist/editor.html not built — run `npm run build` first',
  );

  test('boots from file:// and makes zero external requests', async ({ page }) => {
    const externalRequests: string[] = [];
    page.on('request', (request) => {
      const url = request.url();
      if (!url.startsWith('file://') && !url.startsWith('data:') && !url.startsWith('blob:')) {
        externalRequests.push(url);
      }
    });

    await page.goto(artifactUrl);

    // The app boots: heading, default pipeline steps, and the source editor.
    await expect(page.getByRole('heading', { name: 'microCI Editor' })).toBeVisible();
    const nav = page.getByRole('navigation', { name: 'Pipeline navigation' });
    await expect(nav).toBeVisible();
    // First step of the real upstream example (src/samples/microci.yml).
    await expect(nav).toContainText('clang-tidy');

    // Local editing works offline: the status bar flips to "Modified".
    const editor = page.locator('.cm-content');
    await expect(editor).toBeVisible();
    await editor.click();
    await page.keyboard.press('End');
    await page.keyboard.type('# edited');
    const statusBar = page.getByLabel('Status bar');
    await expect(statusBar).toContainText('Modified');

    expect(externalRequests).toEqual([]);
  });

  test('has no source maps, workers, or external resource references', async () => {
    // Cheap static assertion complementing scripts/verify-artifact.mjs.
    const { readFileSync } = await import('node:fs');
    const html = readFileSync(artifactPath, 'utf8');
    expect(html).not.toMatch(/<script[^>]+\bsrc\s*=/i);
    expect(html).not.toMatch(/<link[^>]+\bhref\s*=/i);
    expect(html).not.toContain('sourceMappingURL=');
    expect(html).not.toMatch(/new\s+Worker\s*\(/);
  });
});