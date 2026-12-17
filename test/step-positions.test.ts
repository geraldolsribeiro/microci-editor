import { describe, expect, it } from 'vitest';
import { findStepOffset } from '../src/ui/step-positions.js';

/** Character offset of the start of 0-based `lineIndex` in `source`. */
function lineOffset(source: string, lineIndex: number): number {
  return source
    .split('\n')
    .slice(0, lineIndex)
    .reduce((sum, line) => sum + line.length + 1, 0);
}

describe('findStepOffset', () => {
  it('finds the offset of each step item', () => {
    const source = [
      'microciVersion: "1"',
      'steps:',
      '  - name: build',
      '    plugin:',
      '      name: bash',
      '  - name: test',
      '    plugin:',
      '      name: bash',
      '',
    ].join('\n');
    expect(findStepOffset(source, 0)).toBe(lineOffset(source, 2));
    expect(findStepOffset(source, 1)).toBe(lineOffset(source, 5));
  });

  it('ignores nested list items inside a step', () => {
    const source = [
      'steps:',
      '  - name: build',
      '    volumes:',
      '      - /tmp/cache:/tmp/cache',
      '    devices:',
      '      - /dev/fuse:/dev/fuse',
      '  - name: test',
      '    bash: make test',
      '',
    ].join('\n');
    expect(findStepOffset(source, 0)).toBe(lineOffset(source, 1));
    expect(findStepOffset(source, 1)).toBe(lineOffset(source, 6));
    expect(findStepOffset(source, 2)).toBeNull();
  });

  it('handles a sequence at the same indentation as the steps key', () => {
    const source = [
      'steps:',
      '- name: build',
      '- name: test',
      'other: 1',
      '- phantom',
      '',
    ].join('\n');
    expect(findStepOffset(source, 0)).toBe(lineOffset(source, 1));
    expect(findStepOffset(source, 1)).toBe(lineOffset(source, 2));
    // The dash under `other:` must not be counted as a step.
    expect(findStepOffset(source, 2)).toBeNull();
  });

  it('skips comments and blank lines between steps', () => {
    const source = [
      'steps:',
      '  - name: build',
      '',
      '  # note for test',
      '  - name: test',
      '',
    ].join('\n');
    expect(findStepOffset(source, 0)).toBe(lineOffset(source, 1));
    expect(findStepOffset(source, 1)).toBe(lineOffset(source, 4));
  });

  it('handles a dash alone on its line with the name below', () => {
    const source = ['steps:', '  -', '    name: build', '  -', '    name: test', ''].join('\n');
    expect(findStepOffset(source, 0)).toBe(lineOffset(source, 1));
    expect(findStepOffset(source, 1)).toBe(lineOffset(source, 3));
  });

  it('ignores multi-line scalar continuations inside a step', () => {
    const source = [
      'steps:',
      '  - name: build',
      '    description: |',
      '      first line',
      '      - not a step dash',
      '  - name: test',
      '',
    ].join('\n');
    expect(findStepOffset(source, 0)).toBe(lineOffset(source, 1));
    expect(findStepOffset(source, 1)).toBe(lineOffset(source, 5));
  });

  it('returns null for empty or non-sequence steps values', () => {
    expect(findStepOffset('steps: []\n', 0)).toBeNull();
    expect(findStepOffset('steps:\nother: 1\n', 0)).toBeNull();
    expect(findStepOffset('steps:\n  foo: bar\n', 0)).toBeNull();
    expect(findStepOffset('microciVersion: "1"\n', 0)).toBeNull();
  });

  it('ignores a steps key that is not top level', () => {
    const source = ['metadata:', '  steps:', '    - name: nope', ''].join('\n');
    expect(findStepOffset(source, 0)).toBeNull();
  });

  it('returns null for out-of-range or invalid indices', () => {
    const source = 'steps:\n  - name: only\n';
    expect(findStepOffset(source, 1)).toBeNull();
    expect(findStepOffset(source, -1)).toBeNull();
    expect(findStepOffset(source, 1.5)).toBeNull();
  });
});