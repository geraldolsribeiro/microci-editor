import { expect, test, type Page } from '@playwright/test';

/** The inspector panel on the right of the app. */
function inspector(page: Page) {
  return page.getByRole('region', { name: 'Pipeline inspector' });
}

test('app boots with the default pipeline', async ({ page }) => {
  await page.goto('/');

  await expect(
    page.getByRole('heading', { name: 'microCI Editor' }),
  ).toBeVisible();
  await expect(page.getByText('Document OK')).toBeVisible();

  // Default document ships two steps; their cards render in the inspector.
  await expect(inspector(page).getByText('build', { exact: true })).toBeVisible();
  await expect(inspector(page).getByText('test', { exact: true })).toBeVisible();
});

test('adding a step updates the pipeline', async ({ page }) => {
  await page.goto('/');

  await page.getByRole('button', { name: 'Add step' }).click();

  // The new step card appears and the document stays valid.
  await expect(
    inspector(page).locator('[data-slot="card-title"]', { hasText: 'new-step' }),
  ).toBeVisible();
  await expect(page.getByText('Document OK')).toBeVisible();
});

test('parse errors surface in the inspector', async ({ page }) => {
  await page.goto('/');

  // Break the YAML through the CodeMirror content: an undefined alias
  // is a hard parse error (`*missing` refers to no anchor).
  const editor = page.locator('.cm-content');
  await editor.click();
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.type('steps:\n- name: broken\n- check: *missing');

  await expect(inspector(page).getByRole('alert')).toBeVisible();
});

test('draft persists across reloads', async ({ page }) => {
  await page.goto('/');

  const editor = page.locator('.cm-content');
  await editor.click();
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.type('microciVersion: "1"\n');

  await page.reload();

  await expect(editor).toContainText('microciVersion');
});