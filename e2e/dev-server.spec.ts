import { spawn, type ChildProcess } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { expect, test, type Page } from '@playwright/test';

// End-to-end proof against the real dev reference server (dev/server):
// the minimal C++ implementation of docs/editor-api-v1.md. This is the
// contract that `microCI --editor` must implement, so these tests are the
// acceptance criteria for the microCI-side integration.
//
// Requires `make dev-server-build` and `make dist` first — the tests skip
// otherwise (CI does not build the C++ server).

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '..');
const binaryPath = join(repoRoot, 'dev', 'server', 'build', 'microci-editor-dev-server');
const artifactPath = join(repoRoot, 'dist', 'editor.html');

const PORT = 18410;
const TOKEN = 'e2e-dev-server-token';
const BASE = `http://127.0.0.1:${PORT}`;

const INITIAL_SOURCE = [
  'steps:',
  '  - name: alpha',
  '    run: echo one',
  '',
].join('\n');

const STEP_NAME = 'Build static version of microCI';

/** The pipeline navigation pane on the left of the app. */
function nav(page: Page) {
  return page.getByRole('navigation', { name: 'Pipeline navigation' });
}

/** The status-bar dirty/saved indicator. */
function saveState(page: Page) {
  return page.getByLabel('Status bar').getByText(/^(Saved|Modified|Loading…|Saving…)$/);
}

/** Open the plugin picker and insert the bash template step. */
async function addBashStep(page: Page) {
  await nav(page).getByRole('button', { name: 'Add step' }).click();
  const dialog = page.getByRole('dialog', { name: 'Choose a plugin' });
  await expect(dialog).toBeVisible();
  await dialog.getByLabel('Search plugins').fill('bash');
  await dialog.getByRole('button', { name: 'bash', exact: true }).click();
  await expect(dialog).toBeHidden();
}

async function waitForLoaded(page: Page) {
  await expect(saveState(page)).toHaveText('Saved');
}

test.skip(
  !existsSync(binaryPath) || !existsSync(artifactPath),
  'dev server or artifact missing — run `make dev-server-build` and `make dist`',
);

let server: ChildProcess | null = null;
let workDir: string;
let configPath: string;

test.beforeAll(async () => {
  workDir = mkdtempSync(join(tmpdir(), 'microci-devserver-'));
  configPath = join(workDir, '.microCI.yml');
  writeFileSync(configPath, INITIAL_SOURCE);
  server = spawn(
    binaryPath,
    [
      '--port',
      String(PORT),
      '--config',
      configPath,
      '--html',
      artifactPath,
      '--token',
      TOKEN,
    ],
    { stdio: 'ignore' },
  );
  // Wait until the server answers.
  const deadline = Date.now() + 10_000;
  for (;;) {
    try {
      const response = await fetch(`${BASE}/api/v1/session`, {
        headers: { 'X-microCI-Token': TOKEN },
      });
      if (response.ok) break;
    } catch {
      // Not up yet.
    }
    if (Date.now() > deadline) {
      throw new Error(`dev reference server did not start on port ${PORT}`);
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
});

test.afterAll(() => {
  server?.kill();
  rmSync(workDir, { recursive: true, force: true });
});

test('API rejects requests without the session token', async () => {
  const response = await fetch(`${BASE}/api/v1/config`);
  expect(response.status).toBe(401);
  const body = (await response.json()) as { error: { code: string } };
  expect(body.error.code).toBe('unauthorized');
});

test('plain visits boot in embedded mode via the injected bootstrap', async ({ page }) => {
  // No fragment in the URL: the served HTML injects `#mode=embedded&token=…`
  // and the app scrubs it during bootstrap.
  await page.goto(BASE);

  await expect(page.getByRole('heading', { name: 'microCI Editor' })).toBeVisible();
  await expect
    .poll(() => page.evaluate(() => window.location.hash))
    .toBe('');
  expect(page.url()).not.toContain(TOKEN);

  // The configuration comes from the server, not the default sample.
  await waitForLoaded(page);
  await expect(nav(page).getByRole('button', { name: /alpha/ })).toBeVisible();
  await expect(nav(page)).not.toContainText('clang-tidy');
});

test('saving updates the file on disk and advances the revision', async ({ page }) => {
  await page.goto(BASE);
  await waitForLoaded(page);

  const before = await (
    await fetch(`${BASE}/api/v1/config`, { headers: { 'X-microCI-Token': TOKEN } })
  ).json() as { revision: string; source: string };

  await addBashStep(page);
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(saveState(page)).toHaveText('Saved');

  // The file on disk got the edit, with a backup of the previous content.
  const onDisk = readFileSync(configPath, 'utf8');
  expect(onDisk).toContain(STEP_NAME);
  expect(readFileSync(`${configPath}.bak`, 'utf8')).toBe(before.source);

  // The server revision advanced.
  const after = (await (
    await fetch(`${BASE}/api/v1/config`, { headers: { 'X-microCI-Token': TOKEN } })
  ).json()) as { revision: string };
  expect(after.revision).not.toBe(before.revision);
});

test('repeated saves go through without a false conflict', async ({ page }) => {
  await page.goto(BASE);
  await waitForLoaded(page);

  const countStep = () => readFileSync(configPath, 'utf8').split(STEP_NAME).length - 1;
  const before = countStep();

  // First edit + save, then a second edit + save: the server must accept
  // both (the client has to send the revision returned by the first save).
  await addBashStep(page);
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(saveState(page)).toHaveText('Saved');

  await addBashStep(page);
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(saveState(page)).toHaveText('Saved');

  await expect(
    page.getByRole('heading', { name: /changed/ }),
  ).toBeHidden();
  expect(countStep()).toBe(before + 2);
});

test('an external edit to the file surfaces as a 412 conflict', async ({ page }) => {
  await page.goto(BASE);
  await waitForLoaded(page);

  // Someone edits the file outside the editor.
  writeFileSync(configPath, INITIAL_SOURCE + '# changed outside the editor\n');

  await addBashStep(page);
  await page.getByRole('button', { name: 'Save', exact: true }).click();

  await expect(
    page.getByRole('heading', { name: 'The server version of .microCI.yml changed' }),
  ).toBeVisible();
});