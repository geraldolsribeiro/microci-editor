/**
 * Embedded-mode configuration storage: the YAML lives on the microCI
 * server, reached through the API v1 client. Saves are conditional on the
 * last-seen revision (`If-Match`); a 412 surfaces as `RevisionConflictError`
 * for the controller to hand to the conflict UI.
 *
 * When a draft store is provided, every successful save also caches the
 * source as an `embedded`-mode draft (crash recovery only; the server
 * remains the source of truth on load).
 */

import type { ApiClient } from '../api/client.js';
import type { Configuration, ConfigurationStorage, SaveResult } from './configuration.js';
import { type DraftStorage, saveDraft } from './draft-store.js';

/** Structural subset of the API client that server storage needs. */
export type ApiClientLike = Pick<ApiClient, 'getConfig' | 'saveConfig'>;

export const EMBEDDED_IDENTITY_FALLBACK = 'embedded-config';
export const EMBEDDED_FILENAME_FALLBACK = '.microCI.yml';

export interface ServerStorageOptions {
  /** Draft identity; defaults to the server-provided filename. */
  identity?: string;
  /** Optional draft cache for crash recovery. */
  drafts?: DraftStorage;
}

export function createServerStorage(
  client: ApiClientLike,
  options: ServerStorageOptions = {},
): ConfigurationStorage {
  return {
    async load(): Promise<Configuration> {
      const config = await client.getConfig();
      const filename = config.filename ?? EMBEDDED_FILENAME_FALLBACK;
      return {
        identity: options.identity ?? filename,
        filename,
        ...(config.path !== undefined ? { path: config.path } : {}),
        source: config.source,
        revision: config.revision,
        // Read-only-ness is enforced server-side (403 on save); the client
        // cannot know it up front without an extra session round-trip.
        writable: true,
      };
    },

    async save(configuration): Promise<SaveResult> {
      const result = await client.saveConfig(
        configuration.source,
        configuration.revision,
      );
      if (options.drafts !== undefined) {
        saveDraft(options.drafts, {
          mode: 'embedded',
          identity: configuration.identity,
          filename: configuration.filename,
          source: configuration.source,
          modified: true,
          ...(configuration.revision !== undefined
            ? { baseRevision: configuration.revision }
            : {}),
        });
      }
      return {
        revision: result.revision,
        ...(result.backup !== undefined ? { backup: result.backup } : {}),
        ...(result.savedAt !== undefined ? { savedAt: result.savedAt } : {}),
        ...(result.unchanged !== undefined ? { unchanged: result.unchanged } : {}),
      };
    },
  };
}