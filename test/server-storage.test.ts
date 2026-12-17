import { describe, expect, it } from 'vitest';

import {
  createServerStorage,
  type ApiClientLike,
} from '../src/storage/server-storage.js';
import type { DraftStorage } from '../src/storage/draft-store.js';

function fakeClient(overrides: Partial<ApiClientLike> = {}): ApiClientLike & {
  saveCalls: Array<{ source: string; revision: string | undefined }>;
} {
  const saveCalls: Array<{ source: string; revision: string | undefined }> = [];
  return {
    saveCalls,
    async getConfig() {
      return {
        filename: '.microCI.yml',
        path: '/srv/x/.microCI.yml',
        source: 'microciVersion: "1"\n',
        revision: 'r1',
      };
    },
    async saveConfig(source: string, revision?: string) {
      saveCalls.push({ source, revision });
      return { revision: 'r2', savedAt: '2026-12-14T09:30:00Z' };
    },
    ...overrides,
  };
}

function fakeDraftStorage(): DraftStorage & { map: Map<string, string> } {
  const map = new Map<string, string>();
  return {
    map,
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => void map.set(key, value),
    removeItem: (key: string) => void map.delete(key),
  };
}

describe('server storage', () => {
  it('maps the server config to a Configuration with revision and path', async () => {
    const storage = createServerStorage(fakeClient());
    const config = await storage.load();

    expect(config.identity).toBe('.microCI.yml');
    expect(config.filename).toBe('.microCI.yml');
    expect(config.path).toBe('/srv/x/.microCI.yml');
    expect(config.source).toContain('microciVersion');
    expect(config.revision).toBe('r1');
    expect(config.writable).toBe(true);
  });

  it('omits path when the server does not send one', async () => {
    const storage = createServerStorage(
      fakeClient({
        async getConfig() {
          return { filename: 'c.yml', source: 'a: 1', revision: 'r1' };
        },
      }),
    );
    const config = await storage.load();
    expect(config.path).toBeUndefined();
  });

  it('saves with the current revision and returns the server result', async () => {
    const client = fakeClient();
    const storage = createServerStorage(client);

    const result = await storage.save({
      identity: 'id',
      filename: '.microCI.yml',
      source: 'microciVersion: "1"\nsteps: []\n',
      revision: 'r1',
      writable: true,
    });

    expect(client.saveCalls).toEqual([
      {
        source: 'microciVersion: "1"\nsteps: []\n',
        revision: 'r1',
      },
    ]);
    expect(result.revision).toBe('r2');
    expect(result.savedAt).toBe('2026-12-14T09:30:00Z');
  });

  it('saves without a revision when unknown (server replies 428)', async () => {
    const client = fakeClient();
    const storage = createServerStorage(client);

    await storage.save({
      identity: 'id',
      filename: '.microCI.yml',
      source: 'a: 1',
      writable: true,
    });

    expect(client.saveCalls[0]?.revision).toBeUndefined();
  });

  it('caches successful saves as embedded drafts with the base revision', async () => {
    const drafts = fakeDraftStorage();
    const storage = createServerStorage(fakeClient(), { drafts });

    await storage.save({
      identity: 'proj-1',
      filename: '.microCI.yml',
      source: 'a: 1\n',
      revision: 'r1',
      writable: true,
    });

    const raw = drafts.map.get('microci-editor:draft:embedded:proj-1');
    expect(raw).toBeDefined();
    const draft = JSON.parse(raw ?? '{}') as {
      mode: string;
      identity: string;
      source: string;
      modified: boolean;
      baseRevision?: string;
    };
    expect(draft.mode).toBe('embedded');
    expect(draft.identity).toBe('proj-1');
    expect(draft.source).toBe('a: 1\n');
    expect(draft.modified).toBe(true);
    expect(draft.baseRevision).toBe('r1');
  });

  it('propagates client errors (e.g. conflicts) to the caller', async () => {
    const storage = createServerStorage(
      fakeClient({
        async saveConfig() {
          throw new Error('boom');
        },
      }),
    );
    await expect(
      storage.save({ identity: 'i', filename: 'f', source: 'a', writable: true }),
    ).rejects.toThrow('boom');
  });
});