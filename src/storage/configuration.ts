/**
 * Storage contracts for configuration documents (spec §8).
 *
 * Implementations adapt a persistence medium (browser File API, the
 * embedded microCI HTTP server, in-memory tests) to a common shape.
 * Nothing here may depend on React or on the UI layer.
 */

/** A configuration document plus the metadata the editor needs. */
export interface Configuration {
  /** Stable identity for this configuration across sessions (draft namespacing). */
  identity: string;
  /** Display file name, e.g. `.microCI.yml`. */
  filename: string;
  /** Original path, when known. */
  path?: string;
  /** The complete YAML source. */
  source: string;
  /** Opaque server revision (ETag), when the source came from a server. */
  revision?: string;
  /** Whether saving is permitted for this configuration. */
  writable: boolean;
}

/** Outcome of a successful save. */
export interface SaveResult {
  /** New revision returned by the backend, when applicable. */
  revision?: string;
  /** Backup file created by the backend, when applicable. */
  backup?: string;
  /** Server-side save timestamp. */
  savedAt?: string;
  /** True when the backend detected identical content. */
  unchanged?: boolean;
}

/** A persistence backend for a single configuration. */
export interface ConfigurationStorage {
  load(): Promise<Configuration>;
  save(configuration: Configuration): Promise<SaveResult>;
}

/** Deployment mode; affects draft namespacing and available operations. */
export type EditorMode = 'standalone' | 'embedded';