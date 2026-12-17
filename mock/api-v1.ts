/**
 * Mock microCI API v1 server (dev only — never shipped in the production
 * bundle). Implements `docs/editor-api-v1.md` against in-memory state so
 * the embedded deployment mode can be exercised end to end:
 *
 * - as a Vite dev-server middleware (see `vite-plugin-mock-api.ts`), and
 * - from Playwright tests via route interception, with per-test control
 *   hooks (`applyExternalChange`, `failNext`, `setReadOnly`) to simulate
 *   conflicts, read-only configs, validation errors and outages.
 *
 * Pure of framework APIs: requests/responses are plain objects, so the
 * same code runs under Vitest, Vite middleware and Playwright.
 */

import { parseDocument } from 'yaml';

import type { ValidateDiagnostic } from '../src/api/contracts.js';

export interface MockApiRequest {
  method: 'GET' | 'PUT' | 'POST' | string;
  /** Path after the `/api/v1` prefix, e.g. `/config`. */
  path: string;
  /** Header names are matched case-insensitively. */
  headers: Record<string, string>;
  /** Raw request body, if any. */
  body?: string;
}

export interface MockApiResponse {
  status: number;
  headers: Record<string, string>;
  /** JSON-encoded body. */
  body: string;
}

export interface MockApiState {
  source: string;
  revision: string;
  saves: number;
  readOnly: boolean;
}

export interface MockApiOptions {
  token: string;
  source: string;
  filename?: string;
  path?: string;
  revision?: string;
  readOnly?: boolean;
  /** Artificial latency for every response, in milliseconds. */
  delayMs?: number;
}

export interface MockApi {
  /** Live state, inspectable by tests. */
  state: MockApiState;
  handle(request: MockApiRequest): Promise<MockApiResponse>;
  /** Simulate another editor saving: replaces the stored document. */
  applyExternalChange(source: string): void;
  /** Make the next `count` requests fail with 503. */
  failNext(count: number): void;
  setReadOnly(readOnly: boolean): void;
}

function errorBody(code: string, message: string, details?: unknown): string {
  return JSON.stringify({
    error: details === undefined ? { code, message } : { code, message, details },
  });
}

function json(status: number, body: unknown, headers: Record<string, string> = {}): MockApiResponse {
  return { status, headers, body: JSON.stringify(body) };
}

function jsonError(
  status: number,
  code: string,
  message: string,
  details?: unknown,
): MockApiResponse {
  return { status, headers: {}, body: errorBody(code, message, details) };
}

function header(request: MockApiRequest, name: string): string | undefined {
  const target = name.toLowerCase();
  for (const [key, value] of Object.entries(request.headers)) {
    if (key.toLowerCase() === target) return value;
  }
  return undefined;
}

function parseBody(request: MockApiRequest): { source?: string } {
  if (request.body === undefined || request.body === '') return {};
  try {
    const parsed = JSON.parse(request.body) as { source?: unknown };
    return typeof parsed.source === 'string' ? { source: parsed.source } : {};
  } catch {
    return {};
  }
}

/** Minimal YAML syntax check for the mock (the real server validates more). */
function yamlSyntaxErrors(source: string): ValidateDiagnostic[] {
  const doc = parseDocument(source);
  if (doc.errors.length > 0) {
    return doc.errors.map((error) => ({
      path: '',
      message: error.message,
      severity: 'error' as const,
    }));
  }
  return [];
}

export function createMockApi(options: MockApiOptions): MockApi {
  const filename = options.filename ?? '.microCI.yml';
  const state: MockApiState = {
    source: options.source,
    revision: options.revision ?? 'W/"r1"',
    saves: 0,
    readOnly: options.readOnly ?? false,
  };
  let failBudget = 0;
  // Monotonic revision counter so new revisions never collide with the
  // initial one (parse its number when the caller supplies a custom value).
  let revisionCounter = Number(/r(\d+)/.exec(options.revision ?? '')?.[1] ?? 1);
  const nextRevision = (): string => `W/"r${(revisionCounter += 1)}"`;

  async function handle(request: MockApiRequest): Promise<MockApiResponse> {
    if (options.delayMs !== undefined && options.delayMs > 0) {
      await new Promise((resolve) => setTimeout(resolve, options.delayMs));
    }
    if (failBudget > 0) {
      failBudget -= 1;
      return jsonError(
        503,
        'unavailable',
        'The microCI repository is temporarily locked. Try again shortly.',
      );
    }

    const token = header(request, 'X-microCI-Token');
    if (token !== options.token) {
      return jsonError(401, 'unauthorized', 'Missing or invalid session token.');
    }

    const method = request.method.toUpperCase();
    const path = request.path.split('?')[0] ?? '/';

    if (method === 'GET' && path === '/session') {
      return json(200, {
        user: { name: 'mock-user' },
        capabilities: {
          canSave: !state.readOnly,
          canValidate: true,
          readOnly: state.readOnly,
        },
      });
    }

    if (method === 'GET' && path === '/config') {
      return {
        status: 200,
        headers: { ETag: state.revision },
        body: JSON.stringify({
          filename,
          ...(options.path !== undefined ? { path: options.path } : {}),
          source: state.source,
          revision: state.revision,
        }),
      };
    }

    if (method === 'PUT' && path === '/config') {
      if (state.readOnly) {
        return jsonError(403, 'forbidden', 'This configuration is read-only.');
      }
      const ifMatch = header(request, 'If-Match');
      if (ifMatch === undefined || ifMatch === '*') {
        return jsonError(
          428,
          'precondition_required',
          'Saves must send If-Match with the last known revision.',
        );
      }
      if (ifMatch !== state.revision) {
        return jsonError(412, 'revision_conflict', 'The configuration changed on the server.', {
          serverRevision: state.revision,
          serverSource: state.source,
        });
      }
      const { source } = parseBody(request);
      if (source === undefined) {
        return jsonError(
          422,
          'invalid_source',
          'The request body must include a source string.',
        );
      }
      const syntaxErrors = yamlSyntaxErrors(source);
      if (syntaxErrors.length > 0) {
        return jsonError(
          422,
          'invalid_source',
          'The submitted source is not valid YAML.',
          { diagnostics: syntaxErrors },
        );
      }
      const unchanged = source === state.source;
      state.source = source;
      state.saves += 1;
      if (!unchanged) state.revision = nextRevision();
      return {
        status: 200,
        headers: { ETag: state.revision },
        body: JSON.stringify({
          revision: state.revision,
          ...(unchanged ? {} : { backup: `${filename}.bak` }),
          savedAt: new Date().toISOString(),
          unchanged,
        }),
      };
    }

    if (method === 'POST' && path === '/validate') {
      const { source } = parseBody(request);
      const errors = source === undefined ? [] : yamlSyntaxErrors(source);
      return json(200, { ok: errors.length === 0, errors, warnings: [] });
    }

    return jsonError(404, 'not_found', `No route for ${method} ${path}.`);
  }

  return {
    state,
    handle,
    applyExternalChange(source: string): void {
      state.source = source;
      state.saves += 1;
      state.revision = nextRevision();
    },
    failNext(count: number): void {
      failBudget = count;
    },
    setReadOnly(readOnly: boolean): void {
      state.readOnly = readOnly;
    },
  };
}