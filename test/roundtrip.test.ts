import { describe, expect, it } from 'vitest';

import { type PipelineDocument, PipelineDocumentImpl } from '../src/engine/index.js';
import { readFixture, readRepoFile } from './helpers.js';

function parse(source: string): PipelineDocument {
  const result = PipelineDocumentImpl.parse(source);
  if (!result.ok) throw new Error(`parse failed: ${result.error.message}`);
  return result.document;
}

describe('round trip', () => {
  it('an unmodified kitchen-sink document exports its original source verbatim', () => {
    const source = readFixture('kitchen-sink.yml');
    const d = parse(source);
    expect(d.isModified()).toBe(false);
    expect(d.stringify()).toBe(source);
  });

  it('the real .microCI.yml fixture parses without errors or warnings', () => {
    const source = readRepoFile('.microCI.yml');
    const result = PipelineDocumentImpl.parse(source);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.document.getWarnings()).toEqual([]);
      expect(result.document.getSteps().length).toBeGreaterThan(0);
    }
  });

  it('editing one value keeps every comment, anchor, alias, and unknown field', () => {
    const source = readFixture('kitchen-sink.yml');
    const d = parse(source);
    d.setValue('microciVersion', '2');

    const out = d.stringify();
    expect(out).toContain('# Document header comment');
    expect(out).toContain('# A second header line.');
    expect(out).toContain('microciVersion: "2"'); // quoted style preserved
    expect(out).toContain('defaults: &defaults');
    expect(out).toContain('<<: *defaults');
    expect(out).toContain('run_as: *testUser');
    expect(out).toContain('x-perimeter:');
    expect(out).toContain('owner: platform-team # inline comment inside unknown block');
    expect(out).toContain('futureField:');
  });

  it('renaming a step keeps its end-of-line comment on the new name', () => {
    const d = parse(readFixture('kitchen-sink.yml'));
    d.setValue('steps.0.name', 'compile');
    const out = d.stringify();
    expect(out).toContain('compile # end-of-line comment on step name');
  });

  it('edits compose: steps + comments + values all survive together', () => {
    const d = parse(readFixture('kitchen-sink.yml'));
    d.setValue('microciVersion', '2');
    d.addStep({ name: 'lint', run: 'golangci-lint run' }, 0);
    d.setComment('steps.1', { before: 'runs the test suite' });
    d.moveStep(0, 2);

    const out = d.stringify();
    expect(out).toContain('# Document header comment');
    expect(out).toContain('microciVersion: "2"');
    expect(out.indexOf('name: build')).toBeLessThan(out.indexOf('name: lint'));
    expect(out).toContain('# runs the test suite');
    expect(out).toContain('&testUser');
    expect(d.getSteps().map((s) => s.name)).toEqual(['build', 'test', 'lint']);

    // The result must itself be parseable and warning-free.
    const reparsed = PipelineDocumentImpl.parse(out);
    expect(reparsed.ok).toBe(true);
    if (reparsed.ok) {
      expect(reparsed.document.getWarnings()).toEqual([]);
    }
  });
});