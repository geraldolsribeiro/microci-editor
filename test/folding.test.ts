import { readFileSync } from 'node:fs';
import { EditorState } from '@codemirror/state';
import { yaml } from '@codemirror/lang-yaml';
import { codeFolding, foldState, foldable } from '@codemirror/language';
import { describe, expect, it } from 'vitest';
import {
  foldSteps,
  stepFoldRanges,
  unfoldStep,
  type FoldRange,
} from '../src/ui/folding.js';

const SAMPLE = readFileSync('src/samples/microci.yml', 'utf-8');

function stateFor(doc: string): EditorState {
  return EditorState.create({ doc, extensions: [yaml(), codeFolding()] });
}

describe('stepFoldRanges', () => {
  it('folds every step of the real microCI example', () => {
    const state = stateFor(SAMPLE);
    const ranges = stepFoldRanges(state);

    // The pinned sample has 15 steps; nested lists inside a step must not
    // add ranges of their own.
    expect(ranges).toHaveLength(15);

    // Ranges are ordered and never overlap.
    for (let i = 1; i < ranges.length; i += 1) {
      expect(ranges[i]!.from).toBeGreaterThan(ranges[i - 1]!.to);
    }

    // Each fold keeps the step's first line visible: `from` is the end of a
    // `- name: …` line, and the body extends to the end of the step.
    for (const range of ranges) {
      const line = state.doc.lineAt(range.from);
      expect(line.to).toBe(range.from);
      expect(line.text.trim()).toMatch(/^-\s*name\s*:/);
      expect(range.to).toBeGreaterThan(range.from);
    }
  });

  it('matches the fold gutter chevron for the first step', () => {
    // The chevron's range comes from `foldable()`; the initial parse covers
    // the first steps, so the first computed range must agree exactly. This
    // guards against drift from @codemirror/lang-yaml's fold formula.
    const state = stateFor(SAMPLE);
    const [first] = stepFoldRanges(state);
    expect(first).toBeDefined();
    const line = state.doc.lineAt(first!.from);
    expect(foldable(state, line.from, line.to)).toEqual(first);
  });

  it('returns no ranges without steps', () => {
    const state = stateFor('microciVersion: "1"\n');
    expect(stepFoldRanges(state)).toEqual([]);
    expect(foldSteps(state)).toBeNull();
  });

  it('ignores nested lists inside a step', () => {
    const doc = [
      'steps:',
      '  - name: a',
      '    plugin:',
      '      name: bash',
      '      items:',
      '        - one',
      '        - two',
      '  - name: b',
      '    cmd: run',
      '',
    ].join('\n');
    expect(stepFoldRanges(stateFor(doc))).toHaveLength(2);
  });

  it('supports block sequences at the key indentation', () => {
    const doc = 'steps:\n- name: a\n  cmd: x\n- name: b\n  cmd: y\n';
    expect(stepFoldRanges(stateFor(doc))).toHaveLength(2);
  });

  it('tolerates invalid YAML', () => {
    expect(() => stepFoldRanges(stateFor('steps:\n  - name: [unclosed\n'))).not.toThrow();
  });
});

describe('foldSteps', () => {
  it('applies one fold per step', () => {
    const state = stateFor(SAMPLE);
    const transaction = foldSteps(state);
    expect(transaction).not.toBeNull();

    // After the transaction, the fold state holds one replacement
    // decoration per folded step.
    const next = state.update(transaction!).state;
    expect(next.field(foldState).size).toBe(15);
  });
});

/** Enumerate the ranges currently held by the fold state. */
function foldedRangeList(state: EditorState): FoldRange[] {
  const ranges: FoldRange[] = [];
  state.field(foldState).between(0, state.doc.length, (from, to) => {
    ranges.push({ from, to });
  });
  return ranges;
}

describe('unfoldStep', () => {
  it('unfolds only the selected step', () => {
    const state = stateFor(SAMPLE);
    const folded = state.update(foldSteps(state)!).state;
    const ranges = stepFoldRanges(state);

    const unfold = unfoldStep(folded, 3);
    expect(unfold).not.toBeNull();
    const next = folded.update(unfold!).state;

    // Step 3's fold is gone; every other step stays folded.
    const remaining = foldedRangeList(next);
    expect(remaining).toHaveLength(14);
    expect(remaining).not.toContainEqual(ranges[3]);
    for (const [index, range] of ranges.entries()) {
      if (index !== 3) expect(remaining).toContainEqual(range);
    }
  });

  it('returns null when the step is not folded', () => {
    const state = stateFor(SAMPLE);
    expect(unfoldStep(state, 0)).toBeNull();
  });

  it('returns null for an unknown step index', () => {
    const state = stateFor(SAMPLE);
    const folded = state.update(foldSteps(state)!).state;
    expect(unfoldStep(folded, 99)).toBeNull();
    expect(unfoldStep(folded, -1)).toBeNull();
  });
});