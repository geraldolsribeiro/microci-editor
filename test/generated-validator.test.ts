import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { generatePluginCatalogCode, generateValidatorCode, HEADER } from '../scripts/compile-schema.mjs';
import { PipelineDocumentImpl, type PipelineDocument } from '../src/engine/index.js';
import { validatePipeline } from '../src/ui/validation.js';
import { parseFixture } from './helpers.js';

function parse(source: string): PipelineDocument {
  const result = PipelineDocumentImpl.parse(source);
  if (!result.ok) throw new Error(`unexpected parse error: ${result.error.message}`);
  return result.document;
}

describe('generated pipeline validator', () => {
  const repoRoot = join(import.meta.dirname, '..');

  it('is in sync with schema/microci-pipeline.schema.json', () => {
    // Regenerate the standalone validator in memory and compare it with the
    // committed file so a schema change can never silently drift.
    const schemaPath = join(repoRoot, 'schema', 'microci-pipeline.schema.json');
    const generatedPath = join(repoRoot, 'src', 'generated', 'pipeline-validator.js');

    const schema = JSON.parse(readFileSync(schemaPath, 'utf8'));
    const committed = readFileSync(generatedPath, 'utf8');

    expect(committed.startsWith(HEADER)).toBe(true);
    expect(committed.slice(HEADER.length).trimEnd()).toBe(generateValidatorCode(schema).trimEnd());
  });

  it('plugin catalog is in sync with schema/microci-pipeline.schema.json', () => {
    const schemaPath = join(repoRoot, 'schema', 'microci-pipeline.schema.json');
    const catalogPath = join(repoRoot, 'src', 'generated', 'plugin-catalog.ts');

    const schema = JSON.parse(readFileSync(schemaPath, 'utf8'));
    const committed = readFileSync(catalogPath, 'utf8');

    expect(committed.startsWith(HEADER)).toBe(true);
    expect(committed.slice(HEADER.length).trimEnd()).toBe(generatePluginCatalogCode(schema).trimEnd());
  });

  it('does not reference runtime code generation', () => {
    const committed = readFileSync(join(repoRoot, 'src', 'generated', 'pipeline-validator.js'), 'utf8');
    expect(committed).not.toContain('new Function');
    expect(committed).not.toContain('require(');
  });

  it('validates documents through validatePipeline', () => {
    // Smoke check: the precompiled validator produces the same issue shape
    // as the previous runtime-compiled one.
    expect(validatePipeline(parseFixture('kitchen-sink.yml'))).toEqual([]);

    const invalid = validatePipeline(parse('microciVersion: 42\n'));
    expect(invalid.length).toBeGreaterThan(0);
    expect(invalid[0]).toHaveProperty('code', 'type');
  });
});