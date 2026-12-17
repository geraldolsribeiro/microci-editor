import { describe, expect, it } from 'vitest';

import { OperationError, type PipelineDocument, PipelineDocumentImpl } from '../src/engine/index.js';
import { readFixture } from './helpers.js';

const KITCHEN_SINK = readFixture('kitchen-sink.yml');

function doc(source = KITCHEN_SINK): PipelineDocument {
  const result = PipelineDocumentImpl.parse(source);
  if (!result.ok) throw new Error('fixture failed to parse');
  return result.document;
}

describe('getSteps', () => {
  it('lists steps with their names in document order', () => {
    expect(doc().getSteps()).toEqual([
      { index: 0, name: 'build' },
      { index: 1, name: 'test' },
    ]);
  });

  it('returns an empty list when there are no steps', () => {
    expect(doc('name: solo\n').getSteps()).toEqual([]);
  });
});

describe('addStep', () => {
  it('appends a step and hoists name/description first', () => {
    const d = doc();
    d.addStep({
      run: 'echo done',
      description: 'Third step',
      name: 'finish',
    });
    const out = d.stringify();
    const stepBlock = out.slice(out.indexOf('name: finish') - 200);
    expect(stepBlock.indexOf('name:')).toBeLessThan(stepBlock.indexOf('description:'));
    expect(stepBlock.indexOf('description:')).toBeLessThan(stepBlock.indexOf('run:'));
    expect(d.getSteps()).toEqual([
      { index: 0, name: 'build' },
      { index: 1, name: 'test' },
      { index: 2, name: 'finish' },
    ]);
  });

  it('inserts at an index', () => {
    const d = doc();
    d.addStep({ name: 'early' }, 0);
    expect(d.getSteps()[0]).toEqual({ index: 0, name: 'early' });
    expect(d.getSteps()[2]).toEqual({ index: 2, name: 'test' });
  });

  it('rejects out-of-range insert indexes without mutating', () => {
    const d = doc();
    expect(() => d.addStep({ name: 'x' }, 99)).toThrow(OperationError);
    expect(d.getSteps()).toHaveLength(2);
  });

  it('rejects non-integer indexes', () => {
    const d = doc();
    expect(() => d.addStep({ name: 'x' }, 1.5)).toThrow(OperationError);
  });

  it('fails on documents without a steps sequence', () => {
    const d = doc('name: solo\n');
    expect(() => d.addStep({ name: 'x' })).toThrow(OperationError);
  });
});

describe('removeStep', () => {
  it('removes the step at an index', () => {
    const d = doc();
    d.removeStep(0);
    expect(d.getSteps()).toEqual([{ index: 0, name: 'test' }]);
    expect(d.getValue('steps.0.name')).toBe('test');
  });

  it('rejects out-of-range indexes without mutating', () => {
    const d = doc();
    expect(() => d.removeStep(2)).toThrow(OperationError);
    expect(() => d.removeStep(-1)).toThrow(OperationError);
    expect(d.getSteps()).toHaveLength(2);
  });
});

describe('duplicateStep', () => {
  it('inserts a copy directly after the original', () => {
    const d = doc();
    d.duplicateStep(0);
    expect(d.getSteps().map((s) => s.name)).toEqual(['build', 'build', 'test']);
    expect(d.getValue('steps.1.description')).toBe(d.getValue('steps.0.description'));
  });

  it('preserves comments and block scalar styles in the copy', () => {
    const d = doc();
    d.duplicateStep(0);
    const out = d.stringify();
    // The comment before the first list item belongs to the sequence itself
    // and is not duplicated (documented limitation).
    expect(out.match(/# Leading comment for the first step\./g)).toHaveLength(1);
    expect(out.match(/cargo build --release/g)).toHaveLength(2); // literal block kept intact in both
    expect(out).toContain('<<: *defaults');
  });

  it('strips anchors from the copy so they are not redefined', () => {
    const d = doc();
    d.duplicateStep(1); // the step that owns &testUser
    const out = d.stringify();
    expect(out.match(/&testUser/g)).toHaveLength(1); // only the original
    expect(d.getValue('steps.2.run_as')).toBe('test'); // alias in copy still resolves
  });

  it('rejects out-of-range indexes', () => {
    const d = doc();
    expect(() => d.duplicateStep(5)).toThrow(OperationError);
  });
});

describe('moveStep', () => {
  it('reorders steps', () => {
    const d = doc();
    d.moveStep(0, 1);
    expect(d.getSteps().map((s) => s.name)).toEqual(['test', 'build']);
  });

  it('keeps a comment attached to the sequence head with the sequence', () => {
    const d = doc();
    d.moveStep(0, 1);
    const out = d.stringify();
    // Known limitation: a comment before the first list item is stored on the
    // sequence node itself, so it stays at the head of the list after a move.
    const commentAt = out.indexOf('# Leading comment for the first step.');
    const firstItem = out.indexOf('- name:', commentAt);
    expect(commentAt).toBeGreaterThan(-1);
    expect(firstItem).toBeGreaterThan(commentAt);
    expect(out.slice(firstItem)).toContain('name: &testUser test');
  });

  it('is a no-op for the same index', () => {
    const d = doc();
    const before = d.stringify();
    d.moveStep(1, 1);
    expect(d.isModified()).toBe(false);
    expect(d.stringify()).toBe(before);
  });

  it('rejects out-of-range indexes without mutating', () => {
    const d = doc();
    expect(() => d.moveStep(0, 7)).toThrow(OperationError);
    expect(d.getSteps().map((s) => s.name)).toEqual(['build', 'test']);
  });
});
describe('ensureSteps', () => {
  it('creates a steps sequence in an empty document', () => {
    const d = doc('');
    d.ensureSteps();
    d.addStep({ name: 'first', run: 'echo hi' });
    expect(d.getSteps().map((s) => s.name)).toEqual(['first']);
    expect(d.stringify()).toContain('steps:');
  });

  it('creates the steps key when the document has none', () => {
    const d = doc('name: solo\n');
    d.ensureSteps();
    d.addStep({ name: 'only', run: 'true' });
    const out = d.stringify();
    expect(out).toContain('name: solo');
    expect(d.getSteps().map((s) => s.name)).toEqual(['only']);
  });

  it('replaces an empty steps value with a sequence', () => {
    const d = doc('name: solo\nsteps:\n');
    d.ensureSteps();
    d.addStep({ name: 'only', run: 'true' });
    expect(d.getSteps()).toHaveLength(1);
  });

  it('is a no-op when steps is already a sequence', () => {
    const d = doc();
    const before = d.stringify();
    d.ensureSteps();
    expect(d.isModified()).toBe(false);
    expect(d.stringify()).toBe(before);
  });

  it('rejects a non-sequence steps value without mutating', () => {
    const d = doc('steps: nope\n');
    expect(() => d.ensureSteps()).toThrow(OperationError);
    expect(d.stringify()).toBe('steps: nope\n');
  });

  it('rejects a non-mapping root without mutating', () => {
    const d = doc('- one\n- two\n');
    expect(() => d.ensureSteps()).toThrow(OperationError);
    expect(d.stringify()).toBe('- one\n- two\n');
  });
});
