import { expect, test } from '@playwright/test';

/** The pipeline navigation pane on the left of the app. */
function nav(page: import('@playwright/test').Page) {
  return page.getByRole('navigation', { name: 'Pipeline navigation' });
}

/** The structured inspector pane in the middle of the app. */
function inspector(page: import('@playwright/test').Page) {
  return page.getByRole('region', { name: 'Pipeline inspector' });
}

test('app boots with the default pipeline', async ({ page }) => {
  await page.goto('/');

  await expect(
    page.getByRole('heading', { name: 'microCI Editor' }),
  ).toBeVisible();
  await expect(page.getByText('No errors')).toBeVisible();

  // Default document ships two steps; they render in the navigation pane.
  await expect(nav(page).getByRole('button', { name: /build/ })).toBeVisible();
  await expect(nav(page).getByRole('button', { name: /test/ })).toBeVisible();
});

test('adding a step updates the pipeline', async ({ page }) => {
  await page.goto('/');

  await nav(page).getByRole('button', { name: 'Add step' }).click();

  // The new step appears in the navigation and the document stays valid.
  await expect(nav(page).getByRole('button', { name: /new-step/ })).toBeVisible();
  await expect(page.getByText('No errors')).toBeVisible();
});

test('selecting a step in the nav shows it in the inspector', async ({ page }) => {
  await page.goto('/');

  const stepButton = nav(page).getByRole('button', { name: /build/ });
  await stepButton.click();
  await expect(stepButton).toHaveAttribute('aria-current', 'true');

  // The structured editor now shows the selected step's fields.
  await expect(inspector(page).getByLabel('Name')).toHaveValue('build');
});

test('parse errors surface in the diagnostics panel', async ({ page }) => {
  await page.goto('/');

  // Break the YAML through the CodeMirror content: an undefined alias
  // is a hard parse error (`*missing` refers to no anchor).
  const editor = page.locator('.cm-content');
  await editor.click();
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.type('steps:\n- name: broken\n- check: *missing');

  const diagnostics = inspector(page).getByRole('region', { name: 'Diagnostics' });
  await expect(diagnostics.getByText(/Parse error/)).toBeVisible();
  await expect(diagnostics.getByRole('heading', { name: /1 error/ })).toBeVisible();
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