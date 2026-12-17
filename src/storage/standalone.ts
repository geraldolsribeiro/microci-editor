/**
 * Standalone-mode configuration storage: the YAML lives in the browser,
 * persisted as an identity-namespaced draft. Bootstraps from an existing
 * draft (migrating the legacy single-slot draft when present) or falls
 * back to the default sample pipeline.
 */

import type { Configuration, ConfigurationStorage, SaveResult } from './configuration.js';
import {
  type DraftStorage,
  loadDraft,
  migrateLegacyDraft,
  saveDraft,
} from './draft-store.js';
import microciExample from '../samples/microci.yml?raw';

export const STANDALONE_IDENTITY = 'standalone-default';
export const STANDALONE_FILENAME = '.microCI.yml';

/**
 * Default document for a fresh configuration: the upstream microCI example
 * pipeline, copied verbatim into `src/samples/microci.yml` (see that
 * folder's README for the source and refresh command). A didactic starter
 * example may replace it later.
 */
export const DEFAULT_SOURCE = microciExample;

/** Source used by "New configuration"; currently the same real example. */
export const NEW_CONFIG_SOURCE = DEFAULT_SOURCE;

export interface StandaloneStorageOptions {
  identity?: string;
  filename?: string;
  defaultSource?: string;
}

/**
 * Build the standalone `ConfigurationStorage` on top of a draft store.
 * Drafts are written on every save; the initial load prefers the most
 * recent draft for this identity.
 */
export function createStandaloneStorage(
  drafts: DraftStorage,
  options: StandaloneStorageOptions = {},
): ConfigurationStorage {
  const identity = options.identity ?? STANDALONE_IDENTITY;
  const filename = options.filename ?? STANDALONE_FILENAME;
  const defaultSource = options.defaultSource ?? DEFAULT_SOURCE;

  return {
    async load(): Promise<Configuration> {
      let draft =
        loadDraft(drafts, 'standalone', identity) ??
        migrateLegacyDraft(drafts, 'standalone', identity, filename);
      if (draft === null) {
        saveDraft(drafts, {
          mode: 'standalone',
          identity,
          filename,
          source: defaultSource,
          modified: false,
        });
        draft = { formatVersion: 2, mode: 'standalone', identity, filename, source: defaultSource, modified: false, updatedAt: Date.now() };
      }
      return {
        identity,
        filename,
        source: draft.source,
        writable: true,
      };
    },
    async save(configuration): Promise<SaveResult> {
      saveDraft(drafts, {
        mode: 'standalone',
        identity,
        filename,
        source: configuration.source,
        modified: true,
      });
      return { savedAt: new Date().toISOString() };
    },
  };
}