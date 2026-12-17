import { describe, expect, it, vi } from 'vitest';

import {
  type DownloadDeps,
  downloadYaml,
  sanitizeFileName,
} from '../src/ui/export.js';

describe('sanitizeFileName', () => {
  it('forces a .yml extension', () => {
    expect(sanitizeFileName('my-pipeline')).toBe('my-pipeline.yml');
    expect(sanitizeFileName('my-pipeline.yml')).toBe('my-pipeline.yml');
    expect(sanitizeFileName('my-pipeline.yaml')).toBe('my-pipeline.yml');
  });

  it('replaces illegal characters and whitespace', () => {
    expect(sanitizeFileName('my pipeline: v2')).toBe('my-pipeline-v2.yml');
    expect(sanitizeFileName('a\\b/c*d?e"f<g>h|i')).toBe(
      'a-b-c-d-e-f-g-h-i.yml',
    );
  });

  it('falls back to the default configuration name when nothing usable remains', () => {
    expect(sanitizeFileName('')).toBe('.microCI.yml');
    expect(sanitizeFileName('   ')).toBe('.microCI.yml');
    expect(sanitizeFileName('///')).toBe('.microCI.yml');
  });
});

describe('downloadYaml', () => {
  it('creates a blob URL, saves with a sanitized name, and revokes it', () => {
    const deps = recordingDeps();
    downloadYaml('microciVersion: "1"\n', 'pipeline', deps);

    expect(deps.created.length).toBe(1);
    expect(deps.saved).toEqual([
      { href: 'blob:mock-url', filename: 'pipeline.yml' },
    ]);
    expect(deps.revoked).toEqual(['blob:mock-url']);
  });

  it('writes the source through the blob', async () => {
    const deps = recordingDeps();
    const source = 'steps:\n  - name: build\n';
    downloadYaml(source, 'out', deps);
    const blob = deps.created[0]!;
    await expect(blob.text()).resolves.toBe(source);
    expect(blob.type).toBe('text/yaml;charset=utf-8');
  });

  it('revokes the object URL even when saving throws', () => {
    const deps: DownloadDeps = {
      createObjectUrl: () => 'blob:x',
      revokeObjectUrl: vi.fn(),
      save: () => {
        throw new Error('download blocked');
      },
    };
    expect(() => downloadYaml('a: 1\n', 'f', deps)).toThrow('download blocked');
    expect(deps.revokeObjectUrl).toHaveBeenCalledWith('blob:x');
  });
});

function recordingDeps(): DownloadDeps & {
  created: Blob[];
  saved: Array<{ href: string; filename: string }>;
  revoked: string[];
} {
  const created: Blob[] = [];
  const saved: Array<{ href: string; filename: string }> = [];
  const revoked: string[] = [];
  return {
    created,
    saved,
    revoked,
    createObjectUrl: (blob) => {
      created.push(blob);
      return 'blob:mock-url';
    },
    revokeObjectUrl: (url) => revoked.push(url),
    save: (href, filename) => saved.push({ href, filename }),
  };
}