import { beforeEach, describe, expect, it } from 'vitest';

import { clearAllDrafts, saveDraft, type DraftStorage } from '../src/storage/draft-store.js';
import {
  DEFAULT_SETTINGS,
  SETTINGS_KEY,
  gateDraftWrites,
  loadSettings,
  saveSettings,
} from '../src/storage/settings.js';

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
  allKeys(): readonly string[] {
    return [...this.map.keys()];
  }
}

describe('editor settings', () => {
  let storage: FakeStorage;

  beforeEach(() => {
    storage = new FakeStorage();
  });

  it('defaults to persistence enabled', () => {
    expect(loadSettings(storage)).toEqual(DEFAULT_SETTINGS);
  });

  it('round-trips a disabled-persistence setting', () => {
    saveSettings(storage, { persistenceEnabled: false });
    expect(loadSettings(storage)).toEqual({ persistenceEnabled: false });
  });

  it('falls back to defaults on corrupt JSON', () => {
    storage.setItem(SETTINGS_KEY, '{not json');
    expect(loadSettings(storage)).toEqual(DEFAULT_SETTINGS);
  });

  it('falls back to defaults on a wrong shape', () => {
    storage.setItem(SETTINGS_KEY, JSON.stringify({ persistenceEnabled: 'yes' }));
    expect(loadSettings(storage)).toEqual(DEFAULT_SETTINGS);
  });
});

describe('gateDraftWrites', () => {
  let storage: FakeStorage;

  beforeEach(() => {
    storage = new FakeStorage();
  });

  it('passes writes through while enabled', () => {
    const gated = gateDraftWrites(storage, () => true);
    gated.setItem('k', 'v');
    expect(storage.getItem('k')).toBe('v');
  });

  it('drops writes while disabled but keeps reads and removals', () => {
    storage.setItem('k', 'original');
    let enabled = false;
    const gated = gateDraftWrites(storage, () => enabled);

    gated.setItem('k', 'blocked');
    expect(storage.getItem('k')).toBe('original');

    gated.removeItem('k');
    expect(storage.getItem('k')).toBeNull();

    enabled = true;
    gated.setItem('k2', 'now-on');
    expect(storage.getItem('k2')).toBe('now-on');
  });

  it('re-evaluates the predicate per call', () => {
    let enabled = true;
    const gated = gateDraftWrites(storage, () => enabled);
    gated.setItem('a', '1');
    enabled = false;
    gated.setItem('b', '2');
    expect(storage.getItem('a')).toBe('1');
    expect(storage.getItem('b')).toBeNull();
  });
});

describe('clearAllDrafts', () => {
  let storage: FakeStorage;

  beforeEach(() => {
    storage = new FakeStorage();
  });

  it('removes drafts of every mode/identity and the legacy slot', () => {
    saveDraft(storage, { mode: 'standalone', identity: 'a', filename: 'a.yml', source: 'x', modified: true });
    saveDraft(storage, { mode: 'embedded', identity: 'b', filename: 'b.yml', source: 'y', modified: false });
    storage.setItem('microci-editor:draft', 'legacy-v1');
    storage.setItem('microci-editor:settings', JSON.stringify({ persistenceEnabled: false }));

    const removed = clearAllDrafts(storage);

    expect(removed).toBe(3);
    expect(storage.getItem('microci-editor:draft:standalone:a')).toBeNull();
    expect(storage.getItem('microci-editor:draft:embedded:b')).toBeNull();
    expect(storage.getItem('microci-editor:draft')).toBeNull();
    // Settings survive a draft clear.
    expect(storage.getItem('microci-editor:settings')).not.toBeNull();
  });

  it('returns 0 when the storage cannot enumerate', () => {
    const nonEnumerating: DraftStorage = {
      getItem: () => null,
      setItem: () => {},
      removeItem: () => {},
    };
    expect(clearAllDrafts(nonEnumerating)).toBe(0);
  });
});