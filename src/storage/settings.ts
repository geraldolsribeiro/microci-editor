/**
 * Editor settings persisted alongside drafts (spec §12: the user can disable
 * persistence or clear drafts). Framework-agnostic; storage is injected.
 */

import type { DraftStorage } from './draft-store.js';

export const SETTINGS_KEY = 'microci-editor:settings';

export interface EditorSettings {
  /** When false, drafts are never written (persistence disabled). */
  persistenceEnabled: boolean;
}

export const DEFAULT_SETTINGS: EditorSettings = {
  persistenceEnabled: true,
};

export function loadSettings(storage: DraftStorage): EditorSettings {
  let raw: string | null;
  try {
    raw = storage.getItem(SETTINGS_KEY);
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
  if (raw === null) return { ...DEFAULT_SETTINGS };
  try {
    const parsed: unknown = JSON.parse(raw);
    if (
      typeof parsed === 'object' &&
      parsed !== null &&
      typeof (parsed as EditorSettings).persistenceEnabled === 'boolean'
    ) {
      return { persistenceEnabled: (parsed as EditorSettings).persistenceEnabled };
    }
  } catch {
    // Corrupt settings fall back to defaults.
  }
  return { ...DEFAULT_SETTINGS };
}

export function saveSettings(storage: DraftStorage, settings: EditorSettings): void {
  try {
    storage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // Best effort.
  }
}

/**
 * Wrap a draft storage so writes are dropped while persistence is disabled.
 * Reads and removals always pass through (clearing drafts must work even
 * when persistence is off). The predicate is evaluated per call so toggling
 * the setting takes effect immediately.
 */
export function gateDraftWrites(
  storage: DraftStorage,
  isEnabled: () => boolean,
): DraftStorage {
  return {
    getItem: (key) => storage.getItem(key),
    setItem: (key, value) => {
      if (!isEnabled()) return;
      storage.setItem(key, value);
    },
    removeItem: (key) => storage.removeItem(key),
    ...(storage.allKeys !== undefined ? { allKeys: () => storage.allKeys?.() ?? [] } : {}),
  };
}