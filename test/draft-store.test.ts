import { beforeEach, describe, expect, it } from 'vitest';

import {
  DRAFT_KEY,
  clearDraft,
  loadDraft,
  saveDraft,
  type DraftStorage,
} from '../src/ui/draft-store.js';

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

describe('draft store', () => {
  let storage: FakeStorage;

  beforeEach(() => {
    storage = new FakeStorage();
  });

  it('round-trips a draft', () => {
    const savedAt = new Date('2026-12-14T12:00:00.000Z');
    saveDraft(storage, 'steps:\n  - name: build\n', savedAt);

    const draft = loadDraft(storage);
    expect(draft).toEqual({
      version: 1,
      source: 'steps:\n  - name: build\n',
      savedAt: '2026-12-14T12:00:00.000Z',
    });
  });

  it('overwrites a previous draft', () => {
    saveDraft(storage, 'a: 1\n');
    saveDraft(storage, 'a: 2\n');
    expect(loadDraft(storage)?.source).toBe('a: 2\n');
  });

  it('returns null when there is no draft', () => {
    expect(loadDraft(storage)).toBeNull();
  });

  it('returns null for corrupt JSON', () => {
    storage.setItem(DRAFT_KEY, '{not json');
    expect(loadDraft(storage)).toBeNull();
  });

  it('returns null for a payload of an unknown shape', () => {
    storage.setItem(DRAFT_KEY, JSON.stringify({ version: 2, source: 'x' }));
    expect(loadDraft(storage)).toBeNull();
    storage.setItem(DRAFT_KEY, JSON.stringify({ version: 1, source: 42 }));
    expect(loadDraft(storage)).toBeNull();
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
    expect(loadDraft(hostile)).toBeNull();
    expect(() => clearDraft(hostile)).not.toThrow();
  });

  it('clears the draft', () => {
    saveDraft(storage, 'a: 1\n');
    clearDraft(storage);
    expect(loadDraft(storage)).toBeNull();
    expect(storage.map.has(DRAFT_KEY)).toBe(false);
  });
});