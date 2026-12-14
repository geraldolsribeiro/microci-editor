/**
 * microCI Editor API v1 client.
 *
 * Thin `fetch` wrapper: token header on every request, per-request timeout,
 * structured error decoding into typed subclasses. Never logs the token or
 * the request body, and never retries silently.
 */

import {
  API_ERROR_CODES,
  type ConfigResponse,
  type ConflictDetails,
  type SaveResponse,
  type SessionResponse,
  type ValidateDiagnostic,
  type ValidateResponse,
  type ValidationDetails,
} from './contracts.js';

export { API_ERROR_CODES };

/** Default per-request timeout, matching the documented contract. */
export const DEFAULT_TIMEOUT_MS = 10_000;

/** API v1 base path. */
export const API_BASE_PATH = '/api/v1';

/** Base class for typed API failures. */
export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details: unknown;

  constructor(status: number, code: string, message: string, details: unknown = undefined) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

/** 412: the server document changed since our last load/save. */
export class RevisionConflictError extends ApiError {
  readonly serverRevision: string;
  readonly serverSource: string;

  constructor(details: ConflictDetails) {
    super(412, API_ERROR_CODES.revisionConflict, 'The configuration changed on the server.', details);
    this.name = 'RevisionConflictError';
    this.serverRevision = details.serverRevision;
    this.serverSource = details.serverSource;
  }
}

/** 422: the submitted source is not valid. */
export class InvalidSourceError extends ApiError {
  readonly diagnostics: ValidateDiagnostic[];

  constructor(message: string, diagnostics: ValidateDiagnostic[]) {
    super(422, API_ERROR_CODES.invalidSource, message, { diagnostics });
    this.name = 'InvalidSourceError';
    this.diagnostics = diagnostics;
  }
}

export interface ApiClientOptions {
  /** The session token, sent as `X-microCI-Token`. */
  token: string;
  /** Optional origin/prefix override (tests, mocks). */
  baseUrl?: string;
  /** Per-request timeout in milliseconds. */
  timeoutMs?: number;
  /** Injected fetch (tests). */
  fetchImpl?: typeof globalThis.fetch;
}

export interface ApiClient {
  getSession(): Promise<SessionResponse>;
  getConfig(): Promise<ConfigResponse>;
  saveConfig(source: string, revision?: string): Promise<SaveResponse>;
  validate(source: string): Promise<ValidateResponse>;
}

export function createApiClient(options: ApiClientOptions): ApiClient {
  const baseUrl = options.baseUrl ?? '';
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const fetchImpl = options.fetchImpl ?? globalThis.fetch;

  async function request<T>(
    method: 'GET' | 'PUT' | 'POST',
    path: string,
    body?: unknown,
    ifMatch?: string,
  ): Promise<T> {
    const controller = new AbortController();
    const headers = new Headers({
      Accept: 'application/json',
      'X-microCI-Token': options.token,
    });
    if (body !== undefined) headers.set('Content-Type', 'application/json');
    if (ifMatch !== undefined) headers.set('If-Match', ifMatch);

    let timer: ReturnType<typeof setTimeout> | undefined;
    let response: Response;
    const fetchPromise = fetchImpl(`${baseUrl}${API_BASE_PATH}${path}`, {
      method,
      headers,
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
      signal: controller.signal,
    });
    // Swallow late rejections that arrive after the race settled (e.g. an
    // aborted fetch rejecting after the timeout already fired).
    fetchPromise.catch(() => {});
    try {
      response = await Promise.race([
        fetchPromise,
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => {
            controller.abort();
            reject(new ApiError(
              0,
              API_ERROR_CODES.unavailable,
              'The microCI server did not respond within the request timeout.',
            ));
          }, timeoutMs);
        }),
      ]);
    } catch (error) {
      if (error instanceof ApiError) throw error;
      throw new ApiError(
        0,
        API_ERROR_CODES.unavailable,
        'The microCI server is not reachable (timeout or network failure).',
      );
    } finally {
      if (timer !== undefined) clearTimeout(timer);
    }

    if (response.ok) {
      return (await response.json()) as T;
    }
    throw await decodeError(response);
  }

  return {
    getSession: () => request<SessionResponse>('GET', '/session'),

    getConfig: () => request<ConfigResponse>('GET', '/config'),

    saveConfig: (source, revision) =>
      request<SaveResponse>('PUT', '/config', { source }, revision),

    validate: (source) => request<ValidateResponse>('POST', '/validate', { source }),
  };
}

/** Decode a non-2xx response into a typed ApiError subclass. */
async function decodeError(response: Response): Promise<ApiError> {
  let parsed: { error?: { code?: string; message?: string; details?: unknown } } = {};
  try {
    parsed = (await response.json()) as typeof parsed;
  } catch {
    // Non-JSON error body: fall through with status-only info.
  }
  const error = parsed.error;
  const code = error?.code ?? `http_${response.status}`;
  const message = error?.message ?? `Request failed with HTTP ${response.status}.`;
  const details = error?.details;

  if (response.status === 412 && isConflictDetails(details)) {
    return new RevisionConflictError(details);
  }
  if (response.status === 422) {
    const diagnostics = isValidationDetails(details) ? details.diagnostics : [];
    return new InvalidSourceError(message, diagnostics);
  }
  return new ApiError(response.status, code, message, details);
}

function isConflictDetails(value: unknown): value is ConflictDetails {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as ConflictDetails).serverRevision === 'string' &&
    typeof (value as ConflictDetails).serverSource === 'string'
  );
}

function isValidationDetails(value: unknown): value is ValidationDetails {
  return (
    typeof value === 'object' &&
    value !== null &&
    Array.isArray((value as ValidationDetails).diagnostics)
  );
}