/**
 * Default step folding for the YAML editor.
 *
 * The fold gutter (`foldGutter` in `basicSetup`) already renders a chevron
 * for every foldable step: `@codemirror/lang-yaml` marks each sequence
 * `Item` of `steps` with a fold range that keeps the item's first line
 * (`- name: …`) visible and folds its body. These helpers pre-apply that
 * same range for every step, so a freshly opened (or freshly replaced)
 * document starts with all steps collapsed — the chevron then toggles
 * individual steps exactly as before.
 */
import {
  ensureSyntaxTree,
  foldEffect,
  foldedRanges,
  syntaxTree,
  unfoldEffect,
} from '@codemirror/language';
import type { EditorState, TransactionSpec } from '@codemirror/state';
import { findStepOffset } from './step-positions.js';

/** How long to wait for a full parse while computing fold ranges. */
const PARSE_TIMEOUT_MS = 200;

/** A foldable document range, as consumed by CodeMirror's `foldEffect`. */
export interface FoldRange {
  from: number;
  to: number;
}

/**
 * Fold ranges for every step in `state`: the step's first line stays
 * visible, its body folds — the same ranges the fold gutter computes.
 *
 * The ranges come from the syntax tree rather than `foldable()`: a fresh
 * `EditorState` only parses up to its initial viewport (~3000 characters),
 * and `foldable()` reads that partial tree, so steps further down would
 * silently stay unfolded. `ensureSyntaxTree` completes the parse first;
 * oversized documents that do not finish in time fall back to whatever is
 * parsed and fold the steps that are visible.
 */
export function stepFoldRanges(state: EditorState): FoldRange[] {
  const doc = state.doc;
  const source = doc.toString();

  // First-line spans of every step; `findStepOffset` returns a line start.
  const spans: Array<{ from: number; to: number }> = [];
  for (let index = 0; ; index += 1) {
    const offset = findStepOffset(source, index);
    if (offset === null) break;
    const line = doc.lineAt(offset);
    spans.push({ from: line.from, to: line.to });
  }
  if (spans.length === 0) return [];

  const tree =
    ensureSyntaxTree(state, source.length, PARSE_TIMEOUT_MS) ?? syntaxTree(state);

  const ranges: FoldRange[] = [];
  const matched = new Set<number>();
  for (let cursor = tree.cursor(); cursor.next();) {
    if (cursor.type.name !== 'Item') continue;
    // A step's `Item` node starts on the step's first line (right after the
    // dash); nested list items live on later lines and never match.
    const spanIndex = spans.findIndex(
      (span) => cursor.from >= span.from && cursor.from < span.to,
    );
    // One fold per step, even if a flow style puts several nodes on the
    // step's first line.
    if (spanIndex < 0 || matched.has(spanIndex)) continue;
    matched.add(spanIndex);
    // Same formula as @codemirror/lang-yaml's fold info for `Item` nodes:
    // fold from the end of the first line to the end of the item.
    const from = doc.lineAt(cursor.from).to;
    const to = cursor.to;
    if (from < to) ranges.push({ from, to });
  }
  return ranges;
}

/** Transaction that folds every step; `null` when there is nothing to fold. */
export function foldSteps(state: EditorState): TransactionSpec | null {
  const ranges = stepFoldRanges(state);
  if (ranges.length === 0) return null;
  return { effects: ranges.map((range) => foldEffect.of(range)) };
}

/**
 * Transaction that unfolds the step at `stepIndex`, if it is currently
 * folded — selecting a step in the navigation expands it again.
 *
 * Returns `null` when there is nothing to unfold: the step index is out of
 * range, the step is already expanded, or its fold is gone.
 */
export function unfoldStep(
  state: EditorState,
  stepIndex: number,
): TransactionSpec | null {
  const doc = state.doc;
  const offset = findStepOffset(doc.toString(), stepIndex);
  if (offset === null) return null;
  const line = doc.lineAt(offset);
  // A step's fold starts at the end of its first line (see stepFoldRanges);
  // unfold exactly that range. `unfoldEffect` is a no-op unless the range
  // matches an existing fold, so an already-expanded step stays untouched.
  let target: FoldRange | null = null;
  foldedRanges(state).between(line.from, line.to + 1, (from, to) => {
    if (target === null && from >= line.from && from <= line.to) {
      target = { from, to };
    }
  });
  if (target === null) return null;
  return { effects: [unfoldEffect.of(target)] };
}