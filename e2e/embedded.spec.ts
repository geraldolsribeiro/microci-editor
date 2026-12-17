import { expect, test, type Page } from '@playwright/test';

import { createMockApi, type MockApi, type MockApiResponse } from '../mock/api-v1.js';

/**
 * Embedded-mode e2e (Phase E / spec §17): the app is booted with
 * `#mode=embedded&token=…` and the microCI API v1 is served by an
 * in-memory mock through Playwright route interception, so each test
 * controls the server-side scenario (conflicts, read-only, outages).
 */

const TOKEN = 'e2e-embedded-token';
const STORAGE_KEY = 'microci-editor:embedded-token';

const SERVER_SOURCE = [
  '# Managed by the server.',
  'microciVersion: "1"',
  'steps:',
  '  - name: build',
  '    run: make build',
  '  - name: test',
  '    run: make test',
  '',
].join('\n');

interface PutRecord {
  ifMatch: string | undefined;
  body: string | undefined;
}

interface MockHarness {
  api: MockApi;
  puts: PutRecord[];
}

/** Boot the app in embedded mode with the mock API v1 intercepting requests. */
async function bootEmbedded(page: Page): Promise<MockHarness> {
  const api = createMockApi({ token: TOKEN, source: SERVER_SOURCE });
  const puts: PutRecord[] = [];

  await page.route('**/api/v1/**', async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname.replace(/^\/api\/v1/, '');
    const postData = request.postData();
    const response: MockApiResponse = await api.handle({
      method: request.method(),
      path,
      headers: request.headers(),
      ...(postData !== null ? { body: postData } : {}),
    });
    if (request.method() === 'PUT') {
      puts.push({
        ifMatch: request.headers()['if-match'],
        body: request.postData() ?? undefined,
      });
    }
    await route.fulfill({
      status: response.status,
      headers: response.headers,
      contentType: 'application/json',
      body: response.body,
    });
  });

  await page.goto(`/#mode=embedded&token=${TOKEN}`);
  return { api, puts };
}

/** Wait until the initial server load has completed. */
async function waitForLoaded(page: Page) {
  await expect(
    page.getByRole('navigation', { name: 'Pipeline navigation' }).getByRole('button', { name: /build/ }),
  ).toBeVisible();
}

/** The status-bar dirty/saved indicator. */
function saveState(page: Page) {
  return page.getByLabel('Status bar').getByText(/^(Saved|Modified|Loading…|Saving…)$/);
}

/** Open the plugin picker and insert the bash template (makes the doc dirty). */
async function addStepViaPicker(page: Page) {
  await page
    .getByRole('navigation', { name: 'Pipeline navigation' })
    .getByRole('button', { name: 'Add step' })
    .click();
  const dialog = page.getByRole('dialog', { name: 'Choose a plugin' });
  await dialog.getByLabel('Search plugins').fill('bash');
  await dialog.getByRole('button', { name: 'bash', exact: true }).click();
  await expect(dialog).toBeHidden();
}

test('bootstrap moves the token to sessionStorage and scrubs the URL', async ({ page }) => {
  await bootEmbedded(page);

  // The fragment is gone and the token lives only in sessionStorage.
  await expect.poll(() => page.evaluate(() => window.location.hash)).toBe('');
  const stored = await page.evaluate((key) => window.sessionStorage.getItem(key), STORAGE_KEY);
  expect(stored).toBe(TOKEN);

  // The status bar reports embedded mode.
  await expect(page.getByText('embedded', { exact: false }).first()).toBeVisible();
});

test('loads the configuration from the server', async ({ page }) => {
  await bootEmbedded(page);

  await waitForLoaded(page);
  await expect(page.getByRole('toolbar').getByText('.microCI.yml')).toBeVisible();
  await expect(saveState(page)).toHaveText('Saved');
});

test('local replace (New/Open) is disabled in embedded mode', async ({ page }) => {
  await bootEmbedded(page);

  await expect(
    page.getByRole('button', { name: 'New configuration' }),
  ).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Open configuration' })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Import YAML file' })).toBeDisabled();
});

test('saving sends the config with If-Match and reports success', async ({ page }) => {
  const { puts } = await bootEmbedded(page);
  await waitForLoaded(page);

  await addStepViaPicker(page);
  await page.getByRole('button', { name: 'Save', exact: true }).click();

  await expect(saveState(page)).toHaveText('Saved');
  expect(puts).toHaveLength(1);
  expect(puts[0]?.ifMatch).toBe('W/"r1"');
  expect(puts[0]?.body).toContain('Build static version of microCI');
});

test('a 412 conflict offers discard, keep and download', async ({ page }) => {
  const { api } = await bootEmbedded(page);
  await waitForLoaded(page);

  // Another editor saves while we are editing.
  api.applyExternalChange('name: server\nsteps: []\n');
  await addStepViaPicker(page);
  await page.getByRole('button', { name: 'Save', exact: true }).click();

  await expect(
    page.getByRole('heading', { name: 'The server version of .microCI.yml changed' }),
  ).toBeVisible();

  // Discard mine: the server version replaces the local document.
  await page.getByRole('button', { name: 'Discard mine, use server version' }).click();

  await expect(
    page.locator('.cm-content'),
  ).toContainText('name: server');
  await expect(saveState(page)).toHaveText('Saved');
});

test('a 412 conflict can be resolved by keeping the local version', async ({ page }) => {
  const { api } = await bootEmbedded(page);
  await waitForLoaded(page);

  api.applyExternalChange('name: server\nsteps: []\n');
  await addStepViaPicker(page);
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(
    page.getByRole('heading', { name: 'The server version of .microCI.yml changed' }),
  ).toBeVisible();

  await page.getByRole('button', { name: 'Keep mine (overwrite on next save)' }).click();

  // The dialog closes, the local edits survive, and the state is dirty
  // again (the next save will intentionally overwrite the server).
  await expect(
    page.getByRole('heading', { name: 'The server version of .microCI.yml changed' }),
  ).toBeHidden();
  await expect(saveState(page)).toHaveText('Modified');
});

test('a read-only server rejects saves with 403', async ({ page }) => {
  const { api } = await bootEmbedded(page);
  await waitForLoaded(page);
  api.setReadOnly(true);
  await addStepViaPicker(page);
  await page.getByRole('button', { name: 'Save', exact: true }).click();

  await expect(page.getByRole('alert')).toContainText('read-only');
  await expect(saveState(page)).toHaveText('Modified');
});

test('a 503 outage surfaces a server error without losing edits', async ({ page }) => {
  const { api } = await bootEmbedded(page);
  await waitForLoaded(page);
  api.failNext(1);
  await addStepViaPicker(page);
  await page.getByRole('button', { name: 'Save', exact: true }).click();

  await expect(page.getByRole('alert')).toContainText('temporarily locked');
  // The edits are still there and the state remains dirty for a retry.
  await expect(saveState(page)).toHaveText('Modified');
});