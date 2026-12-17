/**
 * Dev-only Vite plugin exposing the mock microCI API v1 at `/api/v1/*`
 * (see `mock/api-v1.ts` and `docs/editor-api-v1.md`). It exists so the
 * embedded deployment mode can be tried manually against a local dev
 * server; `apply: 'serve'` keeps it out of production builds entirely.
 *
 * Dev token: `microci-dev-token`. Try it with a URL like
 * `http://localhost:5173/#mode=embedded&token=microci-dev-token` — the
 * editor scrubs the token from the URL and stores it in sessionStorage.
 */

import type { IncomingMessage } from 'node:http';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import type { Plugin } from 'vite';

import { createMockApi, type MockApiResponse } from './api-v1.js';

export const MOCK_API_TOKEN = 'microci-dev-token';
const API_PREFIX = '/api/v1';

function readBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on('data', (chunk: Buffer) => chunks.push(chunk));
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

function toHeaderRecord(
  headers: IncomingMessage['headers'],
): Record<string, string> {
  const record: Record<string, string> = {};
  for (const [key, value] of Object.entries(headers)) {
    if (typeof value === 'string') record[key] = value;
    else if (Array.isArray(value) && typeof value[0] === 'string') record[key] = value[0];
  }
  return record;
}

export function microciMockApiPlugin(): Plugin {
  return {
    name: 'microci-mock-api',
    apply: 'serve',
    configureServer(server) {
      const api = createMockApi({
        token: MOCK_API_TOKEN,
        // Seed the mock server with the same real example a fresh standalone
        // configuration starts from. Read from disk (dev-only Node context)
        // so the config bundle never pulls in the app's `?raw` imports.
        source: readFileSync(join(server.config.root, 'src/samples/microci.yml'), 'utf-8'),
        filename: '.microCI.yml',
      });

      server.middlewares.use(async (req, res, next) => {
        const url = req.url ?? '';
        if (!url.startsWith(`${API_PREFIX}/`) && url !== API_PREFIX) return next();

        const method = (req.method ?? 'GET').toUpperCase();
        if (method !== 'GET' && method !== 'PUT' && method !== 'POST') {
          res.statusCode = 405;
          res.end();
          return;
        }

        const body =
          method === 'GET' ? undefined : await readBody(req);
        const response: MockApiResponse = await api.handle({
          method,
          path: url.slice(API_PREFIX.length) || '/',
          headers: toHeaderRecord(req.headers),
          ...(body !== undefined ? { body } : {}),
        });

        res.statusCode = response.status;
        res.setHeader('Content-Type', 'application/json');
        for (const [key, value] of Object.entries(response.headers)) {
          res.setHeader(key, value);
        }
        res.end(response.body);
      });
    },
  };
}