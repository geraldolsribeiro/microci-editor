import { describe, expect, it } from 'vitest';

import { createMockApi, type MockApiResponse } from '../mock/api-v1.js';

const TOKEN = 'test-token';
const SOURCE = 'microciVersion: "1"\nsteps:\n  - name: build\n';

function makeApi(overrides: Record<string, unknown> = {}) {
  return createMockApi({ token: TOKEN, source: SOURCE, ...overrides });
}

function request(
  api: ReturnType<typeof makeApi>,
  method: string,
  path: string,
  options: { headers?: Record<string, string>; body?: unknown } = {},
): Promise<MockApiResponse> {
  return api.handle({
    method,
    path,
    headers: { 'X-microCI-Token': TOKEN, ...options.headers },
    ...(options.body !== undefined ? { body: JSON.stringify(options.body) } : {}),
  });
}

function parse<T>(response: MockApiResponse): T {
  return JSON.parse(response.body) as T;
}

describe('mock API v1 — auth', () => {
  it('rejects a missing or wrong token with 401', async () => {
    const api = makeApi();
    const missing = await api.handle({ method: 'GET', path: '/config', headers: {} });
    expect(missing.status).toBe(401);
    expect(parse<{ error: { code: string } }>(missing).error.code).toBe('unauthorized');

    const wrong = await request(api, 'GET', '/config', {
      headers: { 'X-microCI-Token': 'nope' },
    });
    expect(wrong.status).toBe(401);
  });

  it('matches the token header case-insensitively', async () => {
    const api = makeApi();
    const response = await api.handle({
      method: 'GET',
      path: '/config',
      headers: { 'x-microci-token': TOKEN },
    });
    expect(response.status).toBe(200);
  });
});

describe('mock API v1 — session and config', () => {
  it('GET /session reports capabilities', async () => {
    const api = makeApi();
    const response = await request(api, 'GET', '/session');
    expect(response.status).toBe(200);
    const body = parse<{ user: { name: string }; capabilities: { readOnly: boolean } }>(response);
    expect(body.user.name).toBeTypeOf('string');
    expect(body.capabilities.readOnly).toBe(false);
  });

  it('GET /config returns the source with a matching ETag', async () => {
    const api = makeApi();
    const response = await request(api, 'GET', '/config');
    expect(response.status).toBe(200);
    expect(response.headers['ETag']).toBe('W/"r1"');
    const body = parse<{ source: string; revision: string }>(response);
    expect(body.source).toBe(SOURCE);
    expect(body.revision).toBe('W/"r1"');
  });

  it('unknown routes return 404', async () => {
    const api = makeApi();
    const response = await request(api, 'GET', '/nope');
    expect(response.status).toBe(404);
  });
});

describe('mock API v1 — PUT /config', () => {
  it('saves with a matching If-Match and bumps the revision', async () => {
    const api = makeApi();
    const next = 'microciVersion: "2"\n';
    const response = await request(api, 'PUT', '/config', {
      headers: { 'If-Match': 'W/"r1"' },
      body: { source: next },
    });
    expect(response.status).toBe(200);
    const body = parse<{ revision: string; unchanged: boolean; backup?: string }>(response);
    expect(body.revision).not.toBe('W/"r1"');
    expect(body.unchanged).toBe(false);
    expect(body.backup).toBeDefined();
    expect(api.state.source).toBe(next);
  });

  it('reports unchanged saves without creating a backup', async () => {
    const api = makeApi();
    const response = await request(api, 'PUT', '/config', {
      headers: { 'If-Match': 'W/"r1"' },
      body: { source: SOURCE },
    });
    expect(response.status).toBe(200);
    const body = parse<{ unchanged: boolean; backup?: string }>(response);
    expect(body.unchanged).toBe(true);
    expect(body.backup).toBeUndefined();
  });

  it('requires If-Match (428) and rejects * (428)', async () => {
    const api = makeApi();
    const missing = await request(api, 'PUT', '/config', { body: { source: 'a: b\n' } });
    expect(missing.status).toBe(428);

    const star = await request(api, 'PUT', '/config', {
      headers: { 'If-Match': '*' },
      body: { source: 'a: b\n' },
    });
    expect(star.status).toBe(428);
  });

  it('rejects a stale revision with 412 and server details', async () => {
    const api = makeApi();
    api.applyExternalChange('name: external\n');
    const response = await request(api, 'PUT', '/config', {
      headers: { 'If-Match': 'W/"r1"' },
      body: { source: 'mine: yes\n' },
    });
    expect(response.status).toBe(412);
    const body = parse<{
      error: { code: string; details: { serverRevision: string; serverSource: string } };
    }>(response);
    expect(body.error.code).toBe('revision_conflict');
    expect(body.error.details.serverRevision).not.toBe('W/"r1"');
    expect(body.error.details.serverSource).toBe('name: external\n');
    expect(api.state.source).toBe('name: external\n');
  });

  it('rejects invalid YAML with 422 and diagnostics', async () => {
    const api = makeApi();
    const response = await request(api, 'PUT', '/config', {
      headers: { 'If-Match': 'W/"r1"' },
      body: { source: 'steps: [\n' },
    });
    expect(response.status).toBe(422);
    const body = parse<{
      error: { code: string; details: { diagnostics: { severity: string }[] } };
    }>(response);
    expect(body.error.code).toBe('invalid_source');
    expect(body.error.details.diagnostics.length).toBeGreaterThan(0);
    expect(api.state.source).toBe(SOURCE); // not saved
  });

  it('rejects read-only configs with 403 before any revision logic', async () => {
    const api = makeApi({ readOnly: true });
    const response = await request(api, 'PUT', '/config', {
      headers: { 'If-Match': 'W/"r1"' },
      body: { source: 'a: b\n' },
    });
    expect(response.status).toBe(403);
  });
});

describe('mock API v1 — POST /validate', () => {
  it('reports ok for valid sources', async () => {
    const api = makeApi();
    const response = await request(api, 'POST', '/validate', { body: { source: 'a: b\n' } });
    expect(response.status).toBe(200);
    expect(parse<{ ok: boolean }>(response).ok).toBe(true);
  });

  it('reports syntax errors for invalid sources', async () => {
    const api = makeApi();
    const response = await request(api, 'POST', '/validate', { body: { source: 'a: [\n' } });
    const body = parse<{ ok: boolean; errors: unknown[] }>(response);
    expect(body.ok).toBe(false);
    expect(body.errors.length).toBeGreaterThan(0);
  });
});

describe('mock API v1 — failure injection', () => {
  it('fails the configured number of requests with 503, then recovers', async () => {
    const api = makeApi();
    api.failNext(2);
    expect((await request(api, 'GET', '/config')).status).toBe(503);
    expect((await request(api, 'GET', '/config')).status).toBe(503);
    expect((await request(api, 'GET', '/config')).status).toBe(200);
  });

  it('applies artificial latency', async () => {
    const api = createMockApi({ token: TOKEN, source: SOURCE, delayMs: 60 });
    const start = Date.now();
    await request(api, 'GET', '/config');
    expect(Date.now() - start).toBeGreaterThanOrEqual(50);
  });
});