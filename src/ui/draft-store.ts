/**
 * Draft persistence. The UI saves the YAML source being edited so a refresh
 * or an accidental tab close never loses work. Storage is injected so the
 * logic is testable without a DOM; the browser wrapper isolates the
 * privacy-mode quirks of `localStorage`.
 */

export interface DraftStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface DraftPayload {
  /** Payload format version; bump when the shape changes. */
  version: 1;
  /** The YAML source as last edited. */
  source: string;
  /** ISO timestamp of the save. */
  savedAt: string;
}

export const DRAFT_KEY = 'microci-editor:draft';
const CURRENT_VERSION = 1;

export function saveDraft(
  storage: DraftStorage,
  source: string,
  savedAt: Date = new Date(),
): void {
  const payload: DraftPayload = {
    version: CURRENT_VERSION,
    source,
    savedAt: savedAt.toISOString(),
  };
  storage.setItem(DRAFT_KEY, JSON.stringify(payload));
}

/** Load the draft. Returns null when absent, corrupt, or from a future version. */
export function loadDraft(storage: DraftStorage): DraftPayload | null {
  let raw: string | null;
  try {
    raw = storage.getItem(DRAFT_KEY);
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
  if (!isDraftPayload(parsed)) return null;
  return parsed;
}

export function clearDraft(storage: DraftStorage): void {
  try {
    storage.removeItem(DRAFT_KEY);
  } catch {
    // Best effort; nothing else to do.
  }
}

function isDraftPayload(value: unknown): value is DraftPayload {
  if (typeof value !== 'object' || value === null) return false;
  const candidate = value as Record<string, unknown>;
  return (
    candidate.version === CURRENT_VERSION &&
    typeof candidate.source === 'string' &&
    typeof candidate.savedAt === 'string'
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
  };
}