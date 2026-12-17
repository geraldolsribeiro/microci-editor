import { describe, expect, it, vi } from 'vitest';

import {
  API_ERROR_CODES,
  API_BASE_PATH,
  ApiError,
  InvalidSourceError,
  RevisionConflictError,
  createApiClient,
} from '../src/api/client.js';

interface FakeCall {
  url: string;
  init: RequestInit;
}

function fakeFetch(handler: (call: FakeCall) => Response | Promise<Response>): {
  fetchImpl: typeof globalThis.fetch;
  calls: FakeCall[];
} {
  const calls: FakeCall[] = [];
  const fetchImpl = vi.fn(async (url: string | URL | Request, init: RequestInit = {}) => {
    const call: FakeCall = { url: String(url), init };
    calls.push(call);
    return handler(call);
  }) as unknown as typeof globalThis.fetch;
  return { fetchImpl, calls };
}

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('api client', () => {
  it('sends the token header and calls session/config/validate', async () => {
    const { fetchImpl, calls } = fakeFetch(() =>
      jsonResponse(200, {
        user: { name: 'geraldo' },
        capabilities: { canSave: true, canValidate: true, readOnly: false },
      }),
    );
    const client = createApiClient({ token: 'tok123', baseUrl: 'http://x', fetchImpl });

    const session = await client.getSession();

    expect(session.user.name).toBe('geraldo');
    const call = calls[0];
    if (call === undefined) throw new Error('no call recorded');
    expect(call.url).toBe(`http://x${API_BASE_PATH}/session`);
    const headers = call.init.headers as Headers;
    expect(headers.get('X-microCI-Token')).toBe('tok123');
  });

  it('fetches config and saves with If-Match and a JSON body', async () => {
    const { fetchImpl, calls } = fakeFetch((call) => {
      if (call.init.method === 'PUT') {
        return jsonResponse(200, { revision: 'r2', savedAt: '2026-12-14T09:30:00Z', unchanged: false });
      }
      return jsonResponse(200, { filename: '.microCI.yml', source: 'a: 1', revision: 'r1' });
    });
    const client = createApiClient({ token: 't', fetchImpl });

    const config = await client.getConfig();
    expect(config.revision).toBe('r1');

    const saved = await client.saveConfig('a: 2', 'r1');
    expect(saved.revision).toBe('r2');

    const put = calls[1];
    if (put === undefined) throw new Error('no PUT recorded');
    expect(put.init.method).toBe('PUT');
    const headers = put.init.headers as Headers;
    expect(headers.get('If-Match')).toBe('r1');
    expect(headers.get('Content-Type')).toBe('application/json');
    expect(put.init.body).toBe(JSON.stringify({ source: 'a: 2' }));
  });

  it('decodes 412 into RevisionConflictError with server state', async () => {
    const { fetchImpl } = fakeFetch(() =>
      jsonResponse(412, {
        error: {
          code: 'revision_conflict',
          message: 'changed',
          details: { serverRevision: 'r9', serverSource: 'server: true' },
        },
      }),
    );
    const client = createApiClient({ token: 't', fetchImpl });

    const error = await client.saveConfig('mine', 'r1').then(
      () => null,
      (e: unknown) => e,
    );
    expect(error).toBeInstanceOf(RevisionConflictError);
    const conflict = error as RevisionConflictError;
    expect(conflict.status).toBe(412);
    expect(conflict.serverRevision).toBe('r9');
    expect(conflict.serverSource).toBe('server: true');
  });

  it('decodes 422 into InvalidSourceError with diagnostics', async () => {
    const { fetchImpl } = fakeFetch(() =>
      jsonResponse(422, {
        error: {
          code: 'invalid_source',
          message: 'YAML is invalid',
          details: { diagnostics: [{ path: 'steps.0', message: 'missing name', severity: 'error' }] },
        },
      }),
    );
    const client = createApiClient({ token: 't', fetchImpl });

    const error = await client.validate('steps: [').catch((e: unknown) => e);
    expect(error).toBeInstanceOf(InvalidSourceError);
    expect((error as InvalidSourceError).diagnostics).toHaveLength(1);
  });

  it('decodes 401/403/428/503 into ApiError with stable codes', async () => {
    const cases: Array<[number, string]> = [
      [401, 'unauthorized'],
      [403, 'forbidden'],
      [428, 'precondition_required'],
      [503, 'unavailable'],
    ];
    for (const [status, code] of cases) {
      const { fetchImpl } = fakeFetch(() =>
        jsonResponse(status, { error: { code, message: `HTTP ${status}` } }),
      );
      const client = createApiClient({ token: 't', fetchImpl });
      const error = await client.getSession().catch((e: unknown) => e);
      expect(error).toBeInstanceOf(ApiError);
      expect((error as ApiError).status).toBe(status);
      expect((error as ApiError).code).toBe(code);
    }
  });

  it('handles non-JSON error bodies', async () => {
    const { fetchImpl } = fakeFetch(
      () => new Response('gateway exploded', { status: 502 }),
    );
    const client = createApiClient({ token: 't', fetchImpl });
    const error = await client.getSession().catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect((error as ApiError).status).toBe(502);
    expect((error as ApiError).code).toBe('http_502');
  });

  it('maps timeouts and network failures to ApiError(0)', async () => {
    const { fetchImpl } = fakeFetch(
      () => new Promise<Response>(() => {}), // never settles
    );
    const client = createApiClient({ token: 't', fetchImpl, timeoutMs: 20 });
    const error = await client.getSession().catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect((error as ApiError).status).toBe(0);
    expect((error as ApiError).code).toBe(API_ERROR_CODES.unavailable);
  });

  it('omits If-Match when saving without a known revision (server replies 428)', async () => {
    const { fetchImpl, calls } = fakeFetch(() =>
      jsonResponse(428, { error: { code: 'precondition_required', message: 'If-Match required' } }),
    );
    const client = createApiClient({ token: 't', fetchImpl });

    const error = await client.saveConfig('a: 1').catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect((error as ApiError).status).toBe(428);
    const call = calls[0];
    if (call === undefined) throw new Error('no call');
    expect((call.init.headers as Headers).get('If-Match')).toBeNull();
  });

  it('validates via POST /validate', async () => {
    const { fetchImpl, calls } = fakeFetch(() =>
      jsonResponse(200, { ok: true, errors: [], warnings: [] }),
    );
    const client = createApiClient({ token: 't', fetchImpl });
    const result = await client.validate('a: 1');
    expect(result.ok).toBe(true);
    const call = calls[0];
    if (call === undefined) throw new Error('no call');
    expect(call.init.method).toBe('POST');
    expect(call.url).toContain('/validate');
  });
});