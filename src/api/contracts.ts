/**
 * microCI Editor API v1 contracts.
 *
 * Mirrors `docs/editor-api-v1.md`. Pure types only — no runtime code, no
 * React, no browser APIs — so both the client and any mock server can
 * import them.
 */

/** Structured error body sent by the API on non-2xx responses. */
export interface ApiErrorBody {
  error: {
    code: string;
    message: string;
    /** Endpoint-specific payload; narrowed by the error codes below. */
    details?: unknown;
  };
}

/** `GET /api/v1/session` → 200 */
export interface SessionResponse {
  user: { name: string };
  capabilities: {
    canSave: boolean;
    canValidate: boolean;
    readOnly: boolean;
  };
}

/** `GET /api/v1/config` → 200 (revision also sent as the ETag header). */
export interface ConfigResponse {
  filename: string;
  path?: string;
  source: string;
  revision: string;
}

/** `PUT /api/v1/config` → 200 */
export interface SaveResponse {
  revision: string;
  backup?: string;
  savedAt?: string;
  unchanged?: boolean;
}

/** A single validation diagnostic (API v1 error model). */
export interface ValidateDiagnostic {
  path: string;
  message: string;
  severity: 'error' | 'warning';
}

/** `POST /api/v1/validate` → 200 */
export interface ValidateResponse {
  ok: boolean;
  errors: ValidateDiagnostic[];
  warnings: ValidateDiagnostic[];
}

/** `details` of a 412 response. */
export interface ConflictDetails {
  serverRevision: string;
  serverSource: string;
}

/** `details` of a 422 response. */
export interface ValidationDetails {
  diagnostics: ValidateDiagnostic[];
}

/** Stable API error codes (see the error model in the docs). */
export const API_ERROR_CODES = {
  unauthorized: 'unauthorized',
  forbidden: 'forbidden',
  notFound: 'not_found',
  revisionConflict: 'revision_conflict',
  invalidSource: 'invalid_source',
  preconditionRequired: 'precondition_required',
  unavailable: 'unavailable',
} as const;