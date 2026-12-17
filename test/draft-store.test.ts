import { beforeEach, describe, expect, it } from 'vitest';

import {
  LEGACY_DRAFT_KEY,
  clearDraft,
  clearLegacyDraft,
  draftKey,
  loadDraft,
  migrateLegacyDraft,
  saveDraft,
  type DraftStorage,
} from '../src/storage/draft-store.js';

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

describe('draft store (v2)', () => {
  let storage: FakeStorage;

  beforeEach(() => {
    storage = new FakeStorage();
  });

  it('round-trips a draft with full metadata', () => {
    saveDraft(storage, {
      mode: 'standalone',
      identity: 'abc',
      filename: 'pipeline.yml',
      baseRevision: 'rev-1',
      source: 'steps:\n  - name: build\n',
      modified: true,
    });

    const draft = loadDraft(storage, 'standalone', 'abc');
    expect(draft).toMatchObject({
      formatVersion: 2,
      mode: 'standalone',
      identity: 'abc',
      filename: 'pipeline.yml',
      baseRevision: 'rev-1',
      source: 'steps:\n  - name: build\n',
      modified: true,
    });
    expect(typeof draft?.updatedAt).toBe('number');
  });

  it('namespaces drafts by mode and identity', () => {
    saveDraft(storage, {
      mode: 'standalone',
      identity: 'one',
      filename: 'a.yml',
      source: 'a: 1\n',
      modified: false,
    });
    saveDraft(storage, {
      mode: 'embedded',
      identity: 'two',
      filename: 'b.yml',
      source: 'b: 2\n',
      modified: false,
    });

    expect(loadDraft(storage, 'standalone', 'one')?.source).toBe('a: 1\n');
    expect(loadDraft(storage, 'embedded', 'two')?.source).toBe('b: 2\n');
    expect(loadDraft(storage, 'embedded', 'one')).toBeNull();
    expect(loadDraft(storage, 'standalone', 'two')).toBeNull();
    expect(storage.map.has(draftKey('standalone', 'one'))).toBe(true);
  });

  it('overwrites a previous draft for the same identity', () => {
    const base = {
      mode: 'standalone' as const,
      identity: 'same',
      filename: 'a.yml',
      modified: false,
    };
    saveDraft(storage, { ...base, source: 'a: 1\n' });
    saveDraft(storage, { ...base, source: 'a: 2\n' });
    expect(loadDraft(storage, 'standalone', 'same')?.source).toBe('a: 2\n');
  });

  it('returns null when there is no draft', () => {
    expect(loadDraft(storage, 'standalone', 'missing')).toBeNull();
  });

  it('returns null for corrupt JSON', () => {
    storage.setItem(draftKey('standalone', 'abc'), '{not json');
    expect(loadDraft(storage, 'standalone', 'abc')).toBeNull();
  });

  it('returns null for a payload of an unknown shape', () => {
    storage.setItem(draftKey('standalone', 'abc'), JSON.stringify({ version: 2, source: 'x' }));
    expect(loadDraft(storage, 'standalone', 'abc')).toBeNull();
    storage.setItem(
      draftKey('standalone', 'abc'),
      JSON.stringify({ formatVersion: 2, mode: 'standalone', identity: 'abc', filename: 'a', source: 42, modified: false, updatedAt: 1 }),
    );
    expect(loadDraft(storage, 'standalone', 'abc')).toBeNull();
  });

  it('returns null when storage access throws (private mode)', () => {
    const hostile: DraftStorage = {
      getItem() {
        throw new Error('denied');
      },
      setItem() {
        throw new Error('denied');
      },
      removeItem() {
        throw new Error('denied');
      },
    };
    expect(loadDraft(hostile, 'standalone', 'abc')).toBeNull();
    expect(() => clearDraft(hostile, 'standalone', 'abc')).not.toThrow();
  });

  it('clears the draft for one identity only', () => {
    const base = { mode: 'standalone' as const, filename: 'a.yml', modified: false };
    saveDraft(storage, { ...base, identity: 'keep', source: 'k: 1\n' });
    saveDraft(storage, { ...base, identity: 'drop', source: 'd: 1\n' });
    clearDraft(storage, 'standalone', 'drop');
    expect(loadDraft(storage, 'standalone', 'drop')).toBeNull();
    expect(loadDraft(storage, 'standalone', 'keep')?.source).toBe('k: 1\n');
  });
});

describe('legacy draft migration', () => {
  let storage: FakeStorage;

  beforeEach(() => {
    storage = new FakeStorage();
  });

  const writeLegacy = (value: unknown): void => {
    storage.setItem(LEGACY_DRAFT_KEY, JSON.stringify(value));
  };

  it('migrates a legacy v1 draft into the identity namespace', () => {
    writeLegacy({ version: 1, source: 'steps:\n  - name: legacy\n', savedAt: '2026-01-01T00:00:00.000Z' });

    const draft = migrateLegacyDraft(storage, 'standalone', 'legacy-id', 'pipeline.yml');
    expect(draft).toMatchObject({
      mode: 'standalone',
      identity: 'legacy-id',
      filename: 'pipeline.yml',
      source: 'steps:\n  - name: legacy\n',
      modified: false,
    });
    expect(loadDraft(storage, 'standalone', 'legacy-id')?.source).toBe('steps:\n  - name: legacy\n');
    expect(storage.map.has(LEGACY_DRAFT_KEY)).toBe(false);
  });

  it('does not overwrite an existing namespaced draft', () => {
    saveDraft(storage, {
      mode: 'standalone',
      identity: 'id',
      filename: 'a.yml',
      source: 'newer: true\n',
      modified: false,
    });
    writeLegacy({ version: 1, source: 'older: true\n', savedAt: '2026-01-01T00:00:00.000Z' });

    const draft = migrateLegacyDraft(storage, 'standalone', 'id', 'a.yml');
    expect(draft).toBeNull();
    expect(loadDraft(storage, 'standalone', 'id')?.source).toBe('newer: true\n');
  });

  it('ignores corrupt or unknown legacy payloads', () => {
    writeLegacy('{not json');
    expect(migrateLegacyDraft(storage, 'standalone', 'id', 'a.yml')).toBeNull();
    writeLegacy({ version: 99, source: 'x' });
    expect(migrateLegacyDraft(storage, 'standalone', 'id', 'a.yml')).toBeNull();
    writeLegacy({ version: 1, source: 42 });
    expect(migrateLegacyDraft(storage, 'standalone', 'id', 'a.yml')).toBeNull();
  });

  it('returns null when there is no legacy draft', () => {
    expect(migrateLegacyDraft(storage, 'standalone', 'id', 'a.yml')).toBeNull();
  });

  it('clearLegacyDraft removes the legacy slot safely', () => {
    writeLegacy({ version: 1, source: 'x\n', savedAt: '2026-01-01T00:00:00.000Z' });
    clearLegacyDraft(storage);
    expect(storage.map.has(LEGACY_DRAFT_KEY)).toBe(false);
    expect(() => clearLegacyDraft({ removeItem() { throw new Error('denied'); }, getItem: () => null, setItem: () => {} })).not.toThrow();
  });
});