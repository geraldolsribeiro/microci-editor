import { useEffect, useRef } from 'react';
import { yaml } from '@codemirror/lang-yaml';
import { EditorState, type Extension } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { basicSetup } from 'codemirror';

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
    ];

    const view = new EditorView({
      state: EditorState.create({ doc: valueRef.current, extensions }),
      parent: host,
    });
    viewRef.current = view;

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
  }, [value]);

  // Scroll the requested step into view when the selection changes
  // (scroll alignment with the pipeline navigation pane).
  useEffect(() => {
    const view = viewRef.current;
    if (view === null || revealStep === null || revealStep === undefined) return;
    const target = findStepLine(view, revealStep);
    if (target === null) return;
    view.dispatch({
      effects: EditorView.scrollIntoView(target, { y: 'nearest', yMargin: 48 }),
    });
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

/**
 * Heuristic: locate the `steps:` key, then find the first sequence dash of
 * the requested item. Returns the position to scroll to, or null when the
 * step cannot be found.
 */
function findStepLine(view: EditorView, stepIndex: number): number | null {
  const doc = view.state.doc;
  let inSteps = false;
  let seen = 0;
  for (let i = 1; i <= doc.lines; i++) {
    const line = doc.line(i);
    const text = line.text;
    if (!inSteps) {
      if (/^steps\s*:/.test(text)) inSteps = true;
      continue;
    }
    if (/^\s*-/.test(text)) {
      if (seen === stepIndex) return line.from;
      seen++;
    } else if (/^\S/.test(text) && text !== '') {
      // Dedented out of the steps block.
      inSteps = /^steps\s*:/.test(text);
    }
  }
  return null;
}