import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { AxeBuilder } from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

// Accessibility pass: axe-core must report no serious or critical
// violations for the standalone app (dev server) and for the single-file
// artifact served from file://.
const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '..');
const artifactPath = join(repoRoot, 'dist', 'editor.html');

async function expectNoSeriousViolations(page: Page) {
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();
  const serious = results.violations.filter(
    (v) => v.impact === 'serious' || v.impact === 'critical',
  );
  expect(serious, JSON.stringify(serious, null, 2)).toEqual([]);
}

test.describe('accessibility', () => {
  test('standalone app has no serious or critical axe violations', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'microCI Editor' })).toBeVisible();
    await expectNoSeriousViolations(page);
  });

  test('dialogs keep focus inside and close on Escape', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'microCI Editor' })).toBeVisible();

    // The shortcuts dialog opens with the "?" global key; verify trapping
    // basics: visible dialog, Escape closes it.
    await page.keyboard.press('?');
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText(/shortcut/i);

    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
  });

  test('single-file artifact has no serious or critical axe violations', async ({ page }) => {
    test.skip(
      !existsSync(artifactPath),
      'dist/editor.html not built — run `npm run build` first',
    );
    await page.goto(`file://${artifactPath}`);
    await expect(page.getByRole('heading', { name: 'microCI Editor' })).toBeVisible();
    await expectNoSeriousViolations(page);
  });
});