import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { expect, test, type Page } from '@playwright/test';

const { version } = JSON.parse(
  readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'package.json'), 'utf8'),
) as { version: string };

/** The pipeline navigation pane on the left of the app. */
function nav(page: Page) {
  return page.getByRole('navigation', { name: 'Pipeline navigation' });
}

/** The guide pane in the middle of the app. */
function guide(page: Page) {
  return page.getByRole('region', { name: 'Pipeline guide' });
}

/** Open the plugin picker and insert the template of the given plugin. */
async function addStepViaPicker(page: Page, plugin: string) {
  await nav(page).getByRole('button', { name: 'Add step' }).click();
  const dialog = page.getByRole('dialog', { name: 'Choose a plugin' });
  await expect(dialog).toBeVisible();
  await dialog.getByLabel('Search plugins').fill(plugin);
  await dialog.getByRole('button', { name: plugin, exact: true }).click();
  await expect(dialog).toBeHidden();
}

test('app boots with the default pipeline', async ({ page }) => {
  await page.goto('/');

  await expect(
    page.getByRole('heading', { name: 'microCI Editor' }),
  ).toBeVisible();
  // The banner shows the release version (package.json is the source).
  await expect(page.getByText(`v${version}`, { exact: true })).toBeVisible();
  // The top bar links to the project's GitHub repository.
  await expect(
    page.getByRole('link', { name: 'microCI Editor on GitHub' }),
  ).toHaveAttribute('href', 'https://github.com/geraldolsribeiro/microci-editor');
  await expect(page.getByText('No errors')).toBeVisible();

  // The default document is the real upstream example; its first steps
  // render in the navigation pane.
  await expect(nav(page).getByRole('button', { name: /clang-tidy/ })).toBeVisible();
  await expect(nav(page).getByRole('button', { name: /cppcheck/ })).toBeVisible();
});

test('adding a step asks for a plugin and inserts its template', async ({ page }) => {
  await page.goto('/');

  await addStepViaPicker(page, 'bash');

  // The template step is appended to the navigation and selected.
  const newStep = nav(page).getByRole('button', { name: /Build static version of microCI/ });
  await expect(newStep).toBeVisible();
  await expect(newStep).toHaveAttribute('aria-current', 'true');

  // The editor shows the inserted template and the document stays valid.
  await expect(page.locator('.cm-content')).toContainText('Build static version of microCI');
  await expect(page.getByText('No errors')).toBeVisible();
});

test('duplicate step names raise a warning', async ({ page }) => {
  await page.goto('/');

  await addStepViaPicker(page, 'bash');
  await addStepViaPicker(page, 'bash');

  const diagnostics = guide(page).getByRole('region', { name: 'Diagnostics' });
  await expect(
    diagnostics.getByText(
      /Duplicate step name "Build static version of microCI" used in steps \d+, \d+\./,
    ),
  ).toBeVisible();
});

test('selecting a step in the nav shows its plugin guide', async ({ page }) => {
  await page.goto('/');

  // With no selection the guide shows the hand-editing overview.
  await expect(
    guide(page).getByRole('heading', { name: 'Editing your pipeline' }),
  ).toBeVisible();

  const stepButton = nav(page).getByRole('button', { name: /clang-tidy/ });
  await stepButton.click();
  await expect(stepButton).toHaveAttribute('aria-current', 'true');

  // The guide now shows the selected step and its plugin documentation.
  await expect(
    guide(page).getByRole('heading', { name: /Step 1: C\+\+ check with clang-tidy/ }),
  ).toBeVisible();
  await expect(
    guide(page).getByRole('heading', { name: 'Plugin: clang-tidy' }),
  ).toBeVisible();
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

  const diagnostics = guide(page).getByRole('region', { name: 'Diagnostics' });
  await expect(diagnostics.getByText(/Parse error/)).toBeVisible();
  await expect(diagnostics.getByRole('heading', { name: /1 error/ })).toBeVisible();
});

test('draft persists across reloads', async ({ page }) => {
  await page.goto('/');

  const editor = page.locator('.cm-content');
  await editor.click();
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.type('microciVersion: "1"\n');

  // Autosave is debounced, and a bootstrap draft (holding the default
  // source) already exists from the first load: wait until the draft
  // actually contains the edit before reloading, or the reload races the
  // save. (The old default sample happened to contain `microciVersion`,
  // which masked this race.)
  await page.waitForFunction(() => {
    const stored = Object.keys(localStorage)
      .filter((key) => key.startsWith('microci-editor:draft:'))
      .map((key) => localStorage.getItem(key) ?? '');
    return stored.some((value) => value.includes('microciVersion'));
  });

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

  // Edit the pipeline by adding a step through the navigation pane.
  await addStepViaPicker(page, 'bash');
  const newStep = nav(page).getByRole('button', { name: /Build static version of microCI/ });
  await expect(newStep).toBeVisible();

  // Undo removes the addition; redo applies it again.
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(newStep).toHaveCount(0);
  await page.getByRole('button', { name: 'Redo' }).click();
  await expect(newStep).toBeVisible();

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
  expect(content).toContain('Build static version of microCI');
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
  const atStep40 = await scroller.evaluate((el) => el.scrollTop);

  // The revealed step carries the highlight decoration.
  await expect(page.locator('.cm-step-target')).toHaveCount(1);
  await expect(page.locator('.cm-step-name')).toContainText('step-40');

  // Selecting an earlier step scrolls back up.
  await nav(page).getByRole('button', { name: /step-05/ }).click();
  await expect
    .poll(async () => scroller.evaluate((el) => el.scrollTop))
    .toBeLessThan(atStep40);

  // A mid-document step becomes the second visible line: exactly one line of
  // context above it — or, when the folded document ends before that, it is
  // clamped to the bottom of the pane.
  await nav(page).getByRole('button', { name: /step-20/ }).click();
  const placement = await page.evaluate(() => {
    const scroller = document.querySelector('.cm-scroller') as HTMLElement | null;
    const target = scroller?.querySelector('.cm-step-target') as HTMLElement | null | undefined;
    if (!scroller || !target) return null;
    const viewportTop = scroller.getBoundingClientRect().top;
    return {
      scrollTop: scroller.scrollTop,
      offset: target.getBoundingClientRect().top - viewportTop,
      atBottom:
        scroller.scrollTop >= scroller.scrollHeight - scroller.clientHeight - 1,
    };
  });
  expect(placement).not.toBeNull();
  expect(placement!.offset).toBeGreaterThan(0);
  expect(placement!.offset < 40 || placement!.atBottom).toBe(true);
});

test('pipeline steps start folded in the YAML source pane', async ({ page }) => {
  await page.goto('/');

  const scroller = page.locator('.cm-scroller');
  const gutter = page.locator('.cm-foldGutter');
  // The gutter's first element is a hidden width spacer; real chevrons are
  // the visible spans inside it.
  const unfoldChevrons = gutter.locator('span[title="Unfold line"]:visible');

  // Every step of the default sample collapses to its header line: the fold
  // gutter offers unfold chevrons and folded bodies show a placeholder.
  await expect(unfoldChevrons.first()).toBeVisible();
  await expect(page.locator('.cm-foldPlaceholder').first()).toBeVisible();

  // The first step's plugin block is hidden while the step is folded.
  await expect(scroller).toContainText('- name: "C++ check with clang-tidy"');
  await expect(scroller).not.toContainText('name: "clang-tidy"');

  // Clicking a chevron unfolds that step again.
  await unfoldChevrons.first().click();
  await expect(scroller).toContainText('name: "clang-tidy"');
});

test('selecting a step in the navigation expands it in the editor', async ({ page }) => {
  await page.goto('/');

  const scroller = page.locator('.cm-scroller');
  await expect(scroller).toContainText('- name: "C++ check with clang-tidy"');
  // Steps start folded: the first step's plugin block is hidden.
  await expect(scroller).not.toContainText('name: "clang-tidy"');

  // Selecting the first step from the navigation expands it in place.
  await nav(page).getByRole('button', { name: /clang-tidy/ }).click();
  await expect(scroller).toContainText('name: "clang-tidy"');

  // Only the selected step expands: the next step's header stays visible
  // while its body remains hidden behind its fold placeholder.
  await expect(scroller).toContainText('- name: "C++ check with cppcheck"');
  await expect(scroller).not.toContainText('name: "cppcheck"');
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
