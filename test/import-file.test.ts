import { describe, expect, it } from 'vitest';

import {
  MAX_IMPORT_BYTES,
  baseName,
  isYamlFilename,
  readYamlFile,
  type ImportableFile,
} from '../src/ui/import-file.js';

function fakeFile(name: string, text: string): ImportableFile {
  return {
    name,
    size: text.length,
    text: async () => text,
  };
}

describe('isYamlFilename', () => {
  it('accepts .yml and .yaml (case-insensitive)', () => {
    expect(isYamlFilename('pipeline.yml')).toBe(true);
    expect(isYamlFilename('pipeline.yaml')).toBe(true);
    expect(isYamlFilename('PIPELINE.YAML')).toBe(true);
  });

  it('rejects other extensions and extensionless names', () => {
    expect(isYamlFilename('pipeline.json')).toBe(false);
    expect(isYamlFilename('pipeline.txt')).toBe(false);
    expect(isYamlFilename('pipeline')).toBe(false);
    expect(isYamlFilename('archive.yml.zip')).toBe(false);
  });
});

describe('baseName', () => {
  it('strips directory parts', () => {
    expect(baseName('/home/user/project/pipeline.yml')).toBe('pipeline.yml');
    expect(baseName('C:\\Projects\\microci.yml')).toBe('microci.yml');
    expect(baseName('plain.yml')).toBe('plain.yml');
  });
});

describe('readYamlFile', () => {
  it('reads a valid YAML file', async () => {
    const result = await readYamlFile(fakeFile('pipeline.yml', 'microciVersion: "1"\nsteps: []\n'));
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok');
    expect(result.filename).toBe('pipeline.yml');
    expect(result.source).toContain('microciVersion');
  });

  it('rejects non-YAML extensions', async () => {
    const result = await readYamlFile(fakeFile('pipeline.json', '{}'));
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error).toMatch(/\.yml|\.yaml|YAML/i);
  });

  it('rejects files over the size cap', async () => {
    const big = 'a'.repeat(MAX_IMPORT_BYTES + 1);
    const result = await readYamlFile(fakeFile('big.yml', big));
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error).toMatch(/larger|limit/i);
  });

  it('rejects empty files', async () => {
    const result = await readYamlFile(fakeFile('empty.yml', ''));
    expect(result.ok).toBe(false);
  });

  it('rejects whitespace-only files', async () => {
    const result = await readYamlFile(fakeFile('blank.yml', '   \n\n  '));
    expect(result.ok).toBe(false);
  });

  it('rejects when the file cannot be read', async () => {
    const broken: ImportableFile = {
      name: 'broken.yml',
      size: 10,
      text: async () => {
        throw new Error('read failure');
      },
    };
    const result = await readYamlFile(broken);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error).toMatch(/read|could not/i);
  });
});