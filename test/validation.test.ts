import { describe, expect, it } from 'vitest';

import { PipelineDocumentImpl, type PipelineDocument } from '../src/engine/index.js';
import { duplicateStepNameWarnings, validatePipeline } from '../src/ui/validation.js';
import { parseFixture, readRepoFile } from './helpers.js';

function parse(source: string): PipelineDocument {
  const result = PipelineDocumentImpl.parse(source);
  if (!result.ok) throw new Error(`unexpected parse error: ${result.error.message}`);
  return result.document;
}

describe('validatePipeline', () => {
  it('accepts the kitchen-sink fixture', () => {
    expect(validatePipeline(parseFixture('kitchen-sink.yml'))).toEqual([]);
  });

  it('accepts the real .microCI.yml from the repository root', () => {
    expect(validatePipeline(parse(readRepoFile('.microCI.yml')))).toEqual([]);
  });

  it('accepts a minimal valid pipeline', () => {
    expect(
      validatePipeline(parse('microciVersion: "1"\nsteps:\n  - name: build\n')),
    ).toEqual([]);
  });

  it('flags a step without a name', () => {
    const issues = validatePipeline(parse('steps:\n  - run: echo hi\n'));
    expect(issues).toHaveLength(1);
    expect(issues[0]).toMatchObject({ path: 'steps.0', code: 'required' });
    expect(issues[0]?.message).toContain('name');
  });

  it('flags a non-array steps value', () => {
    const issues = validatePipeline(parse('steps: nope\n'));
    expect(issues).toHaveLength(1);
    expect(issues[0]).toMatchObject({ path: 'steps', code: 'type' });
  });

  it('flags an empty step name', () => {
    const issues = validatePipeline(parse('steps:\n  - name: ""\n'));
    expect(issues).toHaveLength(1);
    expect(issues[0]?.path).toBe('steps.0.name');
    expect(issues[0]?.code).toBe('minLength');
  });

  it('flags a plugin without a name', () => {
    const issues = validatePipeline(parse('steps:\n  - name: s\n    plugin:\n      fix: true\n'));
    expect(issues).toHaveLength(1);
    expect(issues[0]).toMatchObject({ path: 'steps.0.plugin', code: 'required' });
  });

  it('allows unknown top-level and step fields', () => {
    const issues = validatePipeline(
      parse('x-custom: 1\nsteps:\n  - name: s\n    futureField: true\n'),
    );
    expect(issues).toEqual([]);
  });

  it('returns no issues for an empty document', () => {
    expect(validatePipeline(parse(''))).toEqual([]);
  });

  it('reports duplicate keys as parser warnings, not schema issues', () => {
    const doc = parse('steps:\n  - name: a\n    name: b\n');
    expect(validatePipeline(doc)).toEqual([]);
    expect(doc.getWarnings()).toHaveLength(1);
  });
});
describe('duplicateStepNameWarnings', () => {
  it('returns no warnings when every step name is unique', () => {
    const doc = parse(
      'steps:\n  - name: build\n  - name: test\n',
    );
    expect(duplicateStepNameWarnings(doc)).toEqual([]);
  });

  it('warns once per duplicated name with 1-based step numbers', () => {
    const doc = parse(
      'steps:\n  - name: build\n  - name: test\n  - name: build\n',
    );
    expect(duplicateStepNameWarnings(doc)).toEqual([
      'Duplicate step name "build" used in steps 1, 3.',
    ]);
  });

  it('reports each duplicated name separately', () => {
    const doc = parse(
      'steps:\n  - name: a\n  - name: b\n  - name: a\n  - name: b\n',
    );
    expect(duplicateStepNameWarnings(doc)).toEqual([
      'Duplicate step name "a" used in steps 1, 3.',
      'Duplicate step name "b" used in steps 2, 4.',
    ]);
  });

  it('ignores empty and missing names', () => {
    const doc = parse(
      'steps:\n  - name: ""\n  - run: echo hi\n  - name: ""\n',
    );
    expect(duplicateStepNameWarnings(doc)).toEqual([]);
  });

  it('treats a duplicated quoted name the same as a plain one', () => {
    const doc = parse(
      'steps:\n  - name: "Build app"\n  - name: Build app\n',
    );
    expect(duplicateStepNameWarnings(doc)).toEqual([
      'Duplicate step name "Build app" used in steps 1, 2.',
    ]);
  });
});
