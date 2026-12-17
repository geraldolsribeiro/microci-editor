import { describe, expect, it } from 'vitest';

import {
  createStandaloneStorage,
  DEFAULT_SOURCE,
  NEW_CONFIG_SOURCE,
  STANDALONE_FILENAME,
} from '../src/storage/standalone.js';
import { PipelineDocumentImpl } from '../src/engine/document.js';
import { validate } from '../src/generated/pipeline-validator.js';
import { LEGACY_DRAFT_KEY, loadDraft, type DraftStorage } from '../src/storage/draft-store.js';

class FakeStorage implements DraftStorage {
  readonly map = new Map<string, string>();
  getItem(key: string): string | null {
    return this.map.get(key) ?? null;
  }
  setItem(key: string, value: string): void {
    this.map.set(key, value);
  }
  removeItem(key: string): void {
    this.map.delete(key);
  }
}

describe('standalone configuration storage', () => {
  it('falls back to the default source and persists it as a draft', async () => {
    const drafts = new FakeStorage();
    const storage = createStandaloneStorage(drafts);
    const config = await storage.load();
    expect(config.filename).toBe(STANDALONE_FILENAME);
    expect(config.source).toBe(DEFAULT_SOURCE);
    expect(config.writable).toBe(true);
    const draft = loadDraft(drafts, 'standalone', config.identity);
    expect(draft?.source).toBe(DEFAULT_SOURCE);
  });

  it('starts fresh configurations with the real microCI example', () => {
    expect(STANDALONE_FILENAME).toBe('.microCI.yml');
    expect(NEW_CONFIG_SOURCE).toBe(DEFAULT_SOURCE);

    const result = PipelineDocumentImpl.parse(DEFAULT_SOURCE);
    expect(result.ok, result.ok ? '' : result.error.message).toBe(true);
    if (!result.ok) return;
    expect(result.document.getSteps().length).toBeGreaterThan(0);

    const ok = validate(result.document.toPlain());
    expect(
      ok ? [] : (validate.errors ?? []).map((error) => `${error.instancePath} ${error.message}`),
    ).toEqual([]);
  });

  it('restores a previously saved draft', async () => {
    const drafts = new FakeStorage();
    const first = createStandaloneStorage(drafts);
    const loaded = await first.load();
    await first.save({ ...loaded, source: 'steps:\n  - name: saved\n' });

    const second = createStandaloneStorage(drafts);
    const config = await second.load();
    expect(config.source).toBe('steps:\n  - name: saved\n');
  });

  it('migrates the legacy draft on first load', async () => {
    const drafts = new FakeStorage();
    drafts.setItem(
      LEGACY_DRAFT_KEY,
      JSON.stringify({ version: 1, source: 'legacy: content\n', savedAt: '2026-01-01T00:00:00.000Z' }),
    );
    const storage = createStandaloneStorage(drafts);
    const config = await storage.load();
    expect(config.source).toBe('legacy: content\n');
    expect(drafts.map.has(LEGACY_DRAFT_KEY)).toBe(false);
  });
});