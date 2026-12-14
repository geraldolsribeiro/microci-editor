// Exhaustive validation against real microCI pipeline files, copied verbatim
// from the upstream microCI project (test/ and new/ folders). File names are
// the original repository-relative paths with "/" replaced by "__".
//
// Each fixture must: parse with the engine, validate against the schema with
// zero errors, and survive a stringify → re-parse round-trip unchanged.

import { readdirSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { PipelineDocumentImpl } from '../src/engine/document.js';
import { validate } from '../src/generated/pipeline-validator.js';
import { readFixture } from './helpers.js';

const FIXTURE_DIR = 'microci-real';

function fixtureNames(): string[] {
  return readdirSync(new URL(`./fixtures/${FIXTURE_DIR}/`, import.meta.url))
    .filter((name) => name.endsWith('.yml') || name.endsWith('.yaml'))
    .sort();
}

const fixtures = fixtureNames();

describe('real microCI pipelines (fixtures from the upstream project)', () => {
  it('bundles the full set of upstream pipeline files', () => {
    expect(fixtures.length).toBe(121);
  });

  describe.each(fixtures)('%s', (name) => {
    const source = readFixture(`${FIXTURE_DIR}/${name}`);

    it('parses without fatal errors', () => {
      const result = PipelineDocumentImpl.parse(source);
      expect(result.ok, result.ok ? '' : result.error.message).toBe(true);
    });

    it('validates against the pipeline schema with zero errors', () => {
      const result = PipelineDocumentImpl.parse(source);
      expect(result.ok, result.ok ? '' : result.error.message).toBe(true);
      if (!result.ok) return;
      const plain = result.document.toPlain();
      const ok = validate(plain);
      expect(
        ok ? [] : (validate.errors ?? []).map((error) => `${error.instancePath} ${error.message}`),
        `schema errors in ${name}`,
      ).toEqual([]);
    });

    it('round-trips through stringify and re-parse unchanged', () => {
      const result = PipelineDocumentImpl.parse(source);
      expect(result.ok, result.ok ? '' : result.error.message).toBe(true);
      if (!result.ok) return;
      const before = result.document.toPlain();
      const reparsed = PipelineDocumentImpl.parse(result.document.stringify());
      expect(reparsed.ok, reparsed.ok ? '' : reparsed.error.message).toBe(true);
      if (!reparsed.ok) return;
      expect(reparsed.document.toPlain()).toEqual(before);
    });
  });
});