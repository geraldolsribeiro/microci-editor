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

export const STANDALONE_IDENTITY = 'standalone-default';
export const STANDALONE_FILENAME = 'pipeline.yml';

export const DEFAULT_SOURCE = [
  '# Your pipeline. Your perimeter.',
  'microciVersion: "1"',
  'steps:',
  '  - name: build',
  '    description: |',
  '      Build the artifact.',
  '    plugin:',
  '      name: bash',
  '      bash: cargo build --release',
  '  - name: test',
  '    plugin:',
  '      name: bash',
  '      bash: cargo test',
  '',
].join('\n');

/** Source used by "New configuration": a minimal, valid pipeline. */
export const NEW_CONFIG_SOURCE = [
  '# New microCI pipeline',
  'microciVersion: "1"',
  'steps: []',
  '',
].join('\n');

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