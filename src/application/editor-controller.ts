/**
 * Editor controller (spec §9): owns the document lifecycle — original,
 * current, and last-saved sources; revision; dirty state; and a bounded
 * undo/redo history of sources. Framework-agnostic: the UI subscribes to
 * state changes and dispatches commands through this class instead of
 * talking to the engine directly.
 *
 * History stores complete YAML sources, so undo/redo preserves comments,
 * anchors, and formatting by construction (spec §2 invariant 3).
 */

import { RevisionConflictError } from '../api/client.js';
import { PipelineDocumentImpl, type PipelineDocument, type PipelineParseError } from '../engine/index.js';
import type { Configuration, ConfigurationStorage, SaveResult } from '../storage/configuration.js';

export const DEFAULT_HISTORY_LIMIT = 100;

/** Server state captured when a save was rejected with a 412. */
export interface ConflictState {
  /** The server's current revision (what our save would clobber). */
  serverRevision: string;
  /** The server's current source, for comparison in the conflict UI. */
  serverSource: string;
}

export interface EditorState {
  /** The configuration currently open, or null while loading. */
  config: Configuration | null;
  /** Current YAML source. */
  source: string;
  /** True until the first successful load. */
  loading: boolean;
  /** True when the source differs from the last saved revision. */
  dirty: boolean;
  /** True while a save request is in flight. */
  saving: boolean;
  canUndo: boolean;
  canRedo: boolean;
  /** Fatal load failure, when any. */
  loadError: string | null;
  /** Parse failure of the current source, when any. */
  parseError: PipelineParseError | null;
  /** Duplicate-key warnings of the current source. */
  warnings: string[];
  /** Last failed action's message; cleared on the next successful action. */
  actionError: string | null;
  /** Server revision of the last saved state. */
  revision: string | undefined;
  /** Server timestamp of the last successful save. */
  savedAt: string | undefined;
  /** Backup file created by the last successful save. */
  backup: string | undefined;
  /** Pending revision conflict (412), when the user must resolve one. */
  conflict: ConflictState | null;
}

export interface EditorControllerOptions {
  /** Maximum number of undo snapshots; oldest entries are dropped. */
  historyLimit?: number;
  /** Consecutive `setSource` calls within this window merge into one undo entry. */
  coalesceWindowMs?: number;
}

export class EditorController {
  readonly #storage: ConfigurationStorage;
  readonly #historyLimit: number;
  readonly #coalesceWindowMs: number;

  #config: Configuration | null = null;
  #source = '';
  #lastSavedSource = '';
  #revision: string | undefined;
  #conflict: ConflictState | null = null;
  #savedAt: string | undefined;
  #backup: string | undefined;
  #loading = true;
  #saving = false;
  #loadError: string | null = null;
  #actionError: string | null = null;
  #undoStack: string[] = [];
  #redoStack: string[] = [];
  #lastSetSourceAt = 0;
  #coalescing = false;
  #cachedState: EditorState | null = null;

  readonly #listeners = new Set<() => void>();

  constructor(storage: ConfigurationStorage, options: EditorControllerOptions = {}) {
    this.#storage = storage;
    this.#historyLimit = options.historyLimit ?? DEFAULT_HISTORY_LIMIT;
    this.#coalesceWindowMs = options.coalesceWindowMs ?? 800;
    // Keep public methods safe to pass unbound (e.g. useSyncExternalStore).
    this.subscribe = this.subscribe.bind(this);
    this.getState = this.getState.bind(this);
    this.init = this.init.bind(this);
    this.save = this.save.bind(this);
    this.undo = this.undo.bind(this);
    this.redo = this.redo.bind(this);
    this.setSource = this.setSource.bind(this);
    this.applyCommand = this.applyCommand.bind(this);
    this.clearActionError = this.clearActionError.bind(this);
    this.openConfiguration = this.openConfiguration.bind(this);
    this.reportError = this.reportError.bind(this);
    this.resolveConflict = this.resolveConflict.bind(this);
  }

  subscribe(listener: () => void): () => void {
    this.#listeners.add(listener);
    return () => {
      this.#listeners.delete(listener);
    };
  }

  getState(): EditorState {
    if (this.#cachedState === null) this.#cachedState = this.#computeState();
    return this.#cachedState;
  }

  #computeState(): EditorState {
    const parsed = this.#parseCurrent();
    return {
      config: this.#config,
      source: this.#source,
      loading: this.#loading,
      dirty: this.#source !== this.#lastSavedSource,
      saving: this.#saving,
      canUndo: this.#undoStack.length > 0,
      canRedo: this.#redoStack.length > 0,
      loadError: this.#loadError,
      parseError: parsed.ok ? null : parsed.error,
      warnings: parsed.ok ? [...parsed.document.getWarnings()] : [],
      actionError: this.#actionError,
      revision: this.#revision,
      savedAt: this.#savedAt,
      backup: this.#backup,
      conflict: this.#conflict,
    };
  }

  /** Load the configuration from storage. */
  async init(): Promise<void> {
    this.#loading = true;
    this.#notify();
    try {
      const config = await this.#storage.load();
      this.#adoptConfiguration(config, config.source);
    } catch (error) {
      this.#loadError = error instanceof Error ? error.message : String(error);
      this.#loading = false;
      this.#notify();
    }
  }

  /**
   * Open a configuration directly (import, new, or a storage that already
   * resolved). Replaces the current editor state and history.
   */
  openConfiguration(config: Configuration, source?: string): void {
    this.#adoptConfiguration(config, source ?? config.source);
  }

  /** Apply a structured engine mutation to the current source. */
  applyCommand(mutate: (doc: PipelineDocument) => void): boolean {
    if (this.#saving) {
      this.#actionError = 'A save is in flight; wait for it to finish.';
      this.#notify();
      return false;
    }
    const parsed = this.#parseCurrent();
    if (!parsed.ok) {
      this.#actionError = 'Fix the YAML syntax error before applying changes.';
      this.#notify();
      return false;
    }
    this.#pushHistory();
    try {
      mutate(parsed.document);
    } catch (error) {
      this.#actionError = error instanceof Error ? error.message : String(error);
      this.#notify();
      return false;
    }
    this.#commit(parsed.document.stringify());
    return true;
  }

  /**
   * Replace the source from direct (YAML editor) input. Consecutive calls
   * inside the coalesce window produce a single undo entry.
   */
  setSource(source: string, options: { coalesce?: boolean } = {}): void {
    if (source === this.#source) return;
    const coalesce = options.coalesce === true;
    const now = Date.now();
    if (!(coalesce && this.#coalescing && now - this.#lastSetSourceAt <= this.#coalesceWindowMs)) {
      this.#pushHistory();
      this.#coalescing = coalesce;
    }
    this.#lastSetSourceAt = now;
    this.#commit(source);
  }

  undo(): boolean {
    const previous = this.#undoStack.pop();
    if (previous === undefined) return false;
    this.#redoStack.push(this.#source);
    this.#coalescing = false;
    this.#source = previous;
    this.#actionError = null;
    this.#notify();
    return true;
  }

  redo(): boolean {
    const next = this.#redoStack.pop();
    if (next === undefined) return false;
    this.#undoStack.push(this.#source);
    this.#coalescing = false;
    this.#source = next;
    this.#actionError = null;
    this.#notify();
    return true;
  }

  /**
   * Persist the current source (spec §11 save pipeline). Returns true on
   * success. Edits made while the save is in flight keep the document dirty.
   */
  async save(): Promise<boolean> {
    if (this.#saving) return false;
    const config = this.#config;
    if (config === null) return false;
    if (!config.writable) {
      this.#actionError = 'This configuration is read-only.';
      this.#notify();
      return false;
    }
    const parsed = this.#parseCurrent();
    if (!parsed.ok) {
      this.#actionError = 'Fix the YAML syntax error before saving.';
      this.#notify();
      return false;
    }

    const savingSource = this.#source;
    this.#saving = true;
    this.#actionError = null;
    this.#notify();
    try {
      const result: SaveResult = await this.#storage.save({ ...config, source: savingSource });
      // If the user edited during the save, only the saved revision counts
      // as saved; the newer edits remain dirty.
      if (savingSource === this.#source) {
        this.#lastSavedSource = savingSource;
      }
      this.#setRevision(result.revision);
      this.#savedAt = result.savedAt ?? this.#savedAt;
      if (result.backup !== undefined) this.#backup = result.backup;
      this.#conflict = null;
    } catch (error) {
      if (error instanceof RevisionConflictError) {
        // Spec §11: hand the conflict to the UI instead of a generic error.
        this.#conflict = {
          serverRevision: error.serverRevision,
          serverSource: error.serverSource,
        };
      } else {
        this.#actionError = error instanceof Error ? error.message : String(error);
      }
    } finally {
      this.#saving = false;
      this.#notify();
    }
    return this.#source === this.#lastSavedSource;
  }

  /** Surface an action error (e.g. a rejected import) in the status bar. */
  reportError(message: string): void {
    this.#actionError = message;
    this.#notify();
  }

  /**
   * Resolve a pending 412 revision conflict (spec §11):
   * - `reload-server`: discard local edits and adopt the server version.
   * - `keep-local`: acknowledge the server revision so the next save
   *   intentionally overwrites it (the conflict was shown to the user).
   */
  resolveConflict(action: 'reload-server' | 'keep-local'): void {
    const conflict = this.#conflict;
    if (conflict === null) return;
    this.#conflict = null;
    if (action === 'reload-server') {
      const base = this.#config;
      this.#adoptConfiguration(
        {
          identity: base?.identity ?? '',
          filename: base?.filename ?? '',
          ...(base?.path !== undefined ? { path: base.path } : {}),
          source: conflict.serverSource,
          revision: conflict.serverRevision,
          writable: base?.writable ?? true,
        },
        conflict.serverSource,
      );
      return;
    }
    this.#setRevision(conflict.serverRevision);
    this.#notify();
  }

  /**
   * Adopt a new server revision for both the state and the saved
   * configuration — saves send `If-Match` from the configuration, so the
   * two must stay in sync or every save after the first would conflict.
   */
  #setRevision(revision: string | undefined): void {
    if (revision === undefined) return;
    this.#revision = revision;
    if (this.#config !== null) {
      this.#config = { ...this.#config, revision };
    }
  }

  /** Clear the last action error (e.g. after the user fixed the YAML). */
  clearActionError(): void {
    if (this.#actionError === null) return;
    this.#actionError = null;
    this.#notify();
  }

  #adoptConfiguration(config: Configuration, source: string): void {
    this.#config = config;
    this.#source = source;
    this.#lastSavedSource = config.source;
    this.#revision = config.revision;
    this.#conflict = null;
    this.#savedAt = undefined;
    this.#backup = undefined;
    this.#loading = false;
    this.#saving = false;
    this.#loadError = null;
    this.#actionError = null;
    this.#undoStack = [];
    this.#redoStack = [];
    this.#coalescing = false;
    this.#notify();
  }

  #parseCurrent(): { ok: true; document: PipelineDocument } | { ok: false; error: PipelineParseError } {
    const result = PipelineDocumentImpl.parse(this.#source);
    if (!result.ok) return { ok: false, error: result.error };
    return { ok: true, document: result.document };
  }

  #pushHistory(): void {
    this.#undoStack.push(this.#source);
    if (this.#undoStack.length > this.#historyLimit) {
      this.#undoStack.splice(0, this.#undoStack.length - this.#historyLimit);
    }
    this.#redoStack = [];
  }

  #commit(source: string): void {
    this.#source = source;
    this.#actionError = null;
    this.#notify();
  }

  #notify(): void {
    this.#cachedState = null;
    for (const listener of [...this.#listeners]) listener();
  }
}

/** Structural alias so tests can pass a loosely typed mutator. */
export type PipelineDocumentLike = PipelineDocumentImpl;