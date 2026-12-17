/**
 * Typed errors and diagnostics for the microCI editor engine.
 *
 * The engine never throws untyped errors across its public API:
 * parsing failures are reported as values (`PipelineDocument.parse`),
 * while invalid operations throw the typed errors below.
 */

/** A YAML source that could not be parsed. Carries source position when available. */
export class PipelineParseError extends Error {
  override readonly name = 'PipelineParseError';

  constructor(
    message: string,
    readonly line: number | undefined = undefined,
    readonly column: number | undefined = undefined,
  ) {
    const where =
      line !== undefined && column !== undefined ? ` (line ${line}, column ${column})` : '';
    super(`${message}${where}`);
  }
}

/** A path string that could not be resolved inside the document. */
export class PathNotFoundError extends Error {
  override readonly name = 'PathNotFoundError';

  constructor(
    readonly path: string,
    readonly reason: string,
  ) {
    super(`Path "${path}" not found: ${reason}`);
  }
}

/** An operation that would corrupt or cannot act upon the document. */
export class OperationError extends Error {
  override readonly name = 'OperationError';

  constructor(message: string) {
    super(message);
  }
}

/** A structural or schema problem found by validation. Never throws. */
export interface ValidationIssue {
  /** Canonical YAML path of the offending node (empty string = document root). */
  readonly path: string;
  /** Stable machine-readable code, e.g. `root/not-a-map`. */
  readonly code: string;
  readonly message: string;
}

/** Discriminated result of {@link PipelineDocument.parse}. */
export type ParseResult<T> =
  | { readonly ok: true; readonly document: T }
  | { readonly ok: false; readonly error: PipelineParseError };