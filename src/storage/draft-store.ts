/**
 * Draft persistence, namespaced by deployment mode and configuration
 * identity (spec §12). A draft records where the user was editing so an
 * interrupted session can be recovered. Storage is injected so the logic
 * is testable without a DOM.
 */

import type { EditorMode } from './configuration.js';

export interface DraftStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
  /** Keys currently stored (for "clear all drafts"); empty when unsupported. */
  allKeys?(): readonly string[];
}

export interface Draft {
  /** Payload format version. */
  formatVersion: 2;
  /** The deployment mode the draft was written in. */
  mode: EditorMode;
  /** Configuration identity the draft belongs to. */
  identity: string;
  /** Display file name of the configuration. */
  filename: string;
  /** Base revision of the configuration when it was loaded. */
  baseRevision?: string;
  /** The YAML source as last edited. */
  source: string;
  /** Whether the source differs from the last saved revision. */
  modified: boolean;
  /** Epoch milliseconds of the last write. */
  updatedAt: number;
}

/** Legacy single-slot key used before identity namespacing. */
export const LEGACY_DRAFT_KEY = 'microci-editor:draft';

export function draftKey(mode: EditorMode, identity: string): string {
  return `microci-editor:draft:${mode}:${identity}`;
}

export function saveDraft(
  storage: DraftStorage,
  draft: Omit<Draft, 'formatVersion' | 'updatedAt'> & { updatedAt?: number },
): Draft {
  const payload: Draft = {
    ...draft,
    formatVersion: 2,
    updatedAt: draft.updatedAt ?? Date.now(),
  };
  storage.setItem(draftKey(payload.mode, payload.identity), JSON.stringify(payload));
  return payload;
}

/** Load the draft for one identity. Returns null when absent or corrupt. */
export function loadDraft(storage: DraftStorage, mode: EditorMode, identity: string): Draft | null {
  let raw: string | null;
  try {
    raw = storage.getItem(draftKey(mode, identity));
  } catch {
    return null;
  }
  return raw === null ? null : parseDraft(raw);
}

export function clearDraft(storage: DraftStorage, mode: EditorMode, identity: string): void {
  try {
    storage.removeItem(draftKey(mode, identity));
  } catch {
    // Best effort; nothing else to do.
  }
}

/**
 * Migrate the legacy v1 single-slot draft (pre-identity). Moves its
 * content under the given identity once; never overwrites an existing
 * namespaced draft. Returns the migrated payload when one was found.
 */
export function migrateLegacyDraft(
  storage: DraftStorage,
  mode: EditorMode,
  identity: string,
  filename: string,
): Draft | null {
  let raw: string | null;
  try {
    raw = storage.getItem(LEGACY_DRAFT_KEY);
  } catch {
    return null;
  }
  if (raw === null) return null;

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  const candidate = parsed as Record<string, unknown> | null;
  if (
    candidate === null ||
    typeof candidate !== 'object' ||
    candidate.version !== 1 ||
    typeof candidate.source !== 'string'
  ) {
    return null;
  }
  if (loadDraft(storage, mode, identity) !== null) {
    // An identity-scoped draft already exists; leave the legacy slot alone.
    return null;
  }
  const draft = saveDraft(storage, {
    mode,
    identity,
    filename,
    source: candidate.source,
    modified: false,
  });
  clearLegacyDraft(storage);
  return draft;
}

export function clearLegacyDraft(storage: DraftStorage): void {
  try {
    storage.removeItem(LEGACY_DRAFT_KEY);
  } catch {
    // Best effort.
  }
}

const DRAFT_KEY_PREFIX = 'microci-editor:draft:';

/**
 * Remove every draft (all modes/identities) plus the legacy slot.
 * Returns how many keys were removed. Requires `allKeys` support; returns 0
 * for storages that cannot enumerate.
 */
export function clearAllDrafts(storage: DraftStorage): number {
  const keys = storage.allKeys?.();
  if (keys === undefined) return 0;
  let removed = 0;
  for (const key of keys) {
    if (key === LEGACY_DRAFT_KEY || key.startsWith(DRAFT_KEY_PREFIX)) {
      try {
        storage.removeItem(key);
        removed += 1;
      } catch {
        // Best effort per key.
      }
    }
  }
  return removed;
}

function parseDraft(raw: string): Draft | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!isDraft(parsed)) return null;
  return parsed;
}

function isDraft(value: unknown): value is Draft {
  if (typeof value !== 'object' || value === null) return false;
  const candidate = value as Record<string, unknown>;
  return (
    candidate.formatVersion === 2 &&
    (candidate.mode === 'standalone' || candidate.mode === 'embedded') &&
    typeof candidate.identity === 'string' &&
    typeof candidate.filename === 'string' &&
    typeof candidate.source === 'string' &&
    typeof candidate.modified === 'boolean' &&
    typeof candidate.updatedAt === 'number'
  );
}

/** Wrap `localStorage`, tolerating access errors (private mode, disabled storage). */
export function createBrowserStorage(): DraftStorage {
  return {
    getItem(key) {
      try {
        return window.localStorage.getItem(key);
      } catch {
        return null;
      }
    },
    setItem(key, value) {
      try {
        window.localStorage.setItem(key, value);
      } catch {
        // Draft saving is best effort.
      }
    },
    removeItem(key) {
      try {
        window.localStorage.removeItem(key);
      } catch {
        // Best effort.
      }
    },
    allKeys() {
      try {
        const keys: string[] = [];
        for (let i = 0; i < window.localStorage.length; i += 1) {
          const key = window.localStorage.key(i);
          if (key !== null) keys.push(key);
        }
        return keys;
      } catch {
        return [];
      }
    },
  };
}