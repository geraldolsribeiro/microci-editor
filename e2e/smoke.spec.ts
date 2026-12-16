import { expect, test, type Page } from '@playwright/test';

/** The pipeline navigation pane on the left of the app. */
function nav(page: Page) {
  return page.getByRole('navigation', { name: 'Pipeline navigation' });
}

/** The structured inspector pane in the middle of the app. */
function inspector(page: Page) {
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

test('selecting a plugin exposes its fields and updates the YAML', async ({ page }) => {
  await page.goto('/');

  await nav(page).getByRole('button', { name: /build/ }).click();
  const pluginSelect = inspector(page).getByLabel('Plugin');
  // The default pipeline ships a bash-plugin build step.
  await expect(pluginSelect).toHaveValue('bash');

  await pluginSelect.selectOption('git_publish');

  // The git_publish catalog fields become editable… (git_url is required by
  // the schema and absent, so it starts with the "Set" affordance).
  const gitUrlControl = inspector(page).getByText('Git Url').locator('..');
  await gitUrlControl.getByRole('button', { name: 'Set' }).click();
  const gitUrl = inspector(page).getByLabel('Git Url');
  await expect(gitUrl).toBeEnabled();
  await gitUrl.fill('https://example.com/site.git');
  await gitUrl.press('Tab');

  // …the YAML source reflects the plugin…
  await expect(page.locator('.cm-content')).toContainText('git_publish');
  // …and the document stays schema-valid.
  await expect(page.getByText('No errors')).toBeVisible();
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
test('import, edit, undo/redo and download preserve comments', async ({ page }) => {
  await page.goto('/');

  // Import the commented fixture through the hidden file input.
  await page
    .locator('input[aria-label="Import YAML file"]')
    .setInputFiles('e2e/fixtures/commented-pipeline.yml');

  // The imported document replaces the default pipeline.
  await expect(nav(page).getByRole('button', { name: /build/ })).toBeVisible();
  await expect(page.getByText('No errors')).toBeVisible();

  // Edit the first step's name through the structured inspector.
  await nav(page).getByRole('button', { name: /build/ }).click();
  const nameField = inspector(page).getByLabel('Name');
  await nameField.fill('build-renamed');
  await nameField.press('Tab');
  await expect(nameField).toHaveValue('build-renamed');

  // Undo restores the original name; redo applies the edit again.
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(nameField).toHaveValue('build');
  await page.getByRole('button', { name: 'Redo' }).click();
  await expect(nameField).toHaveValue('build-renamed');

  // Download the YAML and assert the comments survived the round trip.
  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download YAML' }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe('commented-pipeline.yml');

  const stream = await download.createReadStream();
  let content = '';
  for await (const chunk of stream ?? []) content += chunk.toString();
  expect(content).toContain('# Global note kept at the top');
  expect(content).toContain('# note for build');
  expect(content).toContain('# note for test');
  expect(content).toContain('name: build-renamed');
});

test('selecting a step scrolls the YAML source pane to it', async ({ page }) => {
  await page.goto('/');
  await page
    .locator('input[aria-label="Import YAML file"]')
    .setInputFiles('e2e/fixtures/many-steps.yml');

  const scroller = page.locator('.cm-scroller');
  await expect(scroller).toBeVisible();

  // The 40-step fixture (one step carries a nested list) overflows the pane.
  const before = await scroller.evaluate((el) => ({
    scrollTop: el.scrollTop,
    overflow: el.scrollHeight - el.clientHeight,
  }));
  expect(before.overflow).toBeGreaterThan(0);

  await nav(page).getByRole('button', { name: /step-40/ }).click();
  await expect
    .poll(async () =>
      scroller.evaluate((el) => el.scrollHeight - el.clientHeight - el.scrollTop),
    )
    .toBeLessThan(120);

  // The revealed step carries the highlight decoration.
  await expect(page.locator('.cm-step-target')).toHaveCount(1);
  await expect(page.locator('.cm-step-name')).toContainText('step-40');

  // Selecting an earlier step scrolls back up.
  await nav(page).getByRole('button', { name: /step-05/ }).click();
  await expect
    .poll(async () => scroller.evaluate((el) => el.scrollTop))
    .toBeLessThan(before.overflow / 2);

  // A mid-document step becomes the second visible line: exactly one line of
  // context above it (the step near the document edges gets clamped).
  await nav(page).getByRole('button', { name: /step-20/ }).click();
  const placement = await page.evaluate(() => {
    const scroller = document.querySelector('.cm-scroller') as HTMLElement | null;
    const target = scroller?.querySelector('.cm-step-target') as HTMLElement | null | undefined;
    if (!scroller || !target) return null;
    const viewportTop = scroller.getBoundingClientRect().top;
    return {
      scrollTop: scroller.scrollTop,
      offset: target.getBoundingClientRect().top - viewportTop,
    };
  });
  expect(placement).not.toBeNull();
  expect(placement!.offset).toBeGreaterThan(0);
  expect(placement!.offset).toBeLessThan(40);
});

test('typing ? in the YAML editor inserts it instead of opening shortcuts', async ({ page }) => {
  await page.goto('/');

  const editor = page.locator('.cm-content');
  await editor.click();
  await page.keyboard.type('?');

  // The keystroke reaches the editor; the global shortcut stays out of the way.
  await expect(editor).toContainText('?');
  await expect(page.getByRole('dialog', { name: 'Keyboard shortcuts' })).toHaveCount(0);
});
