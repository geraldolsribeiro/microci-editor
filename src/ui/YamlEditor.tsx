import { useEffect, useRef } from 'react';
import { yaml } from '@codemirror/lang-yaml';
import { EditorState, StateEffect, StateField, type Extension } from '@codemirror/state';
import { Decoration, EditorView, type DecorationSet } from '@codemirror/view';
import { basicSetup } from 'codemirror';
import { foldSteps, unfoldStep } from './folding.js';
import { findStepOffset } from './step-positions.js';

/** Carries the requested reveal-step index into the highlight field. */
const revealStepEffect = StateEffect.define<number | null>();

/**
 * Decorations marking the step revealed by the navigation pane: a subtle
 * background on the step's header line plus an emphasis mark on its `name`
 * key and value, so the step is easy to locate after scrolling.
 */
function stepTargetDecorations(state: EditorState, stepIndex: number): DecorationSet {
  const offset = findStepOffset(state.doc.toString(), stepIndex);
  if (offset === null) return Decoration.none;
  const line = state.doc.lineAt(offset);
  const decorations = [Decoration.line({ class: 'cm-step-target' }).range(line.from)];
  const nameMatch = /\bname\s*:/.exec(line.text);
  if (nameMatch !== null && nameMatch.index !== undefined) {
    decorations.push(
      Decoration.mark({ class: 'cm-step-name' }).range(line.from + nameMatch.index, line.to),
    );
  }
  return Decoration.set(decorations, true);
}

const revealHighlightField = StateField.define<DecorationSet>({
  create: () => Decoration.none,
  update: (set, tr) => {
    set = set.map(tr.changes);
    for (const effect of tr.effects) {
      if (!effect.is(revealStepEffect)) continue;
      const index = effect.value;
      set = index === null ? Decoration.none : stepTargetDecorations(tr.state, index);
    }
    return set;
  },
  provide: (field) => EditorView.decorations.from(field),
});

interface YamlEditorProps {
  value: string;
  onValueChange: (value: string) => void;
  /** Accessible label for the editor region. */
  ariaLabel?: string;
  /**
   * Step index to reveal; when it changes, the pane scrolls to that step's
   * first line (scroll alignment with the pipeline navigation pane).
   */
  revealStep?: number | null;
}

/**
 * CodeMirror 6 YAML editor with two-way binding.
 *
 * The parent owns the source string; this component reports every local
 * edit through `onValueChange` and replaces its document when the parent
 * changes the value from the outside.
 */
export function YamlEditor({ value, onValueChange, ariaLabel = 'YAML source', revealStep }: YamlEditorProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<EditorView | null>(null);
  const valueRef = useRef(value);
  const onValueChangeRef = useRef(onValueChange);

  // Keep the latest value/callback available to the editor's event handlers.
  // Declared before the mount effect so the initial document sees `value`.
  useEffect(() => {
    valueRef.current = value;
    onValueChangeRef.current = onValueChange;
  });

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    const extensions: Extension[] = [
      basicSetup,
      yaml(),
      EditorView.lineWrapping,
      // The contenteditable host carries the region's accessible name.
      EditorView.contentAttributes.of({ 'aria-label': ariaLabel }),
      EditorView.updateListener.of((update) => {
        if (update.docChanged) {
          onValueChangeRef.current(update.state.doc.toString());
        }
      }),
      revealHighlightField,
    ];

    const view = new EditorView({
      state: EditorState.create({ doc: valueRef.current, extensions }),
      parent: host,
    });
    viewRef.current = view;
    // Make the content an explicit Tab stop. Longer documents make the
    // scroller scrollable, and a scrollable region must offer keyboard
    // access: `.cm-content` is contenteditable but carries no tabindex, so
    // assistive tech and Tab users need an explicit focus target.
    view.contentDOM.tabIndex = 0;

    // Steps start collapsed: pre-apply the fold the gutter chevron would
    // produce for each step (see ./folding.ts). The dispatch also refreshes
    // the syntax-tree snapshot, so chevrons render for every step.
    const initialFold = foldSteps(view.state);
    if (initialFold !== null) view.dispatch(initialFold);

    return () => {
      view.destroy();
      viewRef.current = null;
    };
    // The editor is created once per accessible-name identity; `value` syncs
    // through the effect below.
  }, [ariaLabel]);

  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    if (view.state.doc.toString() === value) return;
    view.dispatch({
      changes: { from: 0, to: view.state.doc.length, insert: value },
    });
    // A replaced document counts as opened too: keep its steps collapsed.
    const replacementFold = foldSteps(view.state);
    if (replacementFold !== null) view.dispatch(replacementFold);
  }, [value]);

  // When the selection changes, expand the step, highlight it, and position
  // it as the second visible line (one line of context above it).
  // `findStepOffset` only counts the dashes at the `steps` sequence items'
  // indentation, so nested lists inside a step never shift the count.
  useEffect(() => {
    const view = viewRef.current;
    if (view === null) return;
    const index = revealStep ?? null;
    // Selecting a step also expands it: unfold its fold (if any) so the body
    // becomes visible before the pane is positioned.
    if (index !== null) {
      const unfold = unfoldStep(view.state, index);
      if (unfold !== null) view.dispatch(unfold);
    }
    view.dispatch({ effects: revealStepEffect.of(index) });
    if (index === null) return;
    const offset = findStepOffset(view.state.doc.toString(), index);
    if (offset === null) return;
    const line = view.state.doc.lineAt(offset);
    const block = view.lineBlockAt(line.from);
    const scroller = view.scrollDOM;
    const maxScrollTop = Math.max(0, scroller.scrollHeight - scroller.clientHeight);
    scroller.scrollTop = Math.min(Math.max(0, block.top - block.height), maxScrollTop);
  }, [revealStep]);

  return (
    <div
      ref={hostRef}
      className="h-full [&_.cm-editor]:h-full [&_.cm-scroller]:overflow-auto"
      role="region"
      aria-label={ariaLabel}
    />
  );
}
