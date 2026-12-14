import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CircleCheck, Keyboard, TriangleAlert } from 'lucide-react';

import {
  type PipelineDocument,
  PipelineDocumentImpl,
  type ParseResult,
} from '../engine/index.js';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { createBrowserStorage, loadDraft, saveDraft } from './draft-store.js';
import { ExportButton } from './ExportButton.js';
import { IssuesPanel } from './IssuesPanel.js';
import { ShortcutsDialog } from './ShortcutsDialog.js';
import { StepList } from './StepList.js';
import { validatePipeline } from './validation.js';
import { YamlEditor } from './YamlEditor.js';

const DEFAULT_SOURCE = [
  '# Your pipeline. Your perimeter.',
  'microciVersion: "1"',
  'steps:',
  '  - name: build',
  '    description: |',
  '      Build the artifact.',
  '    run: cargo build --release',
  '  - name: test',
  '    run: cargo test',
  '',
].join('\n');

const browserStorage = createBrowserStorage();

/**
 * App shell: YAML editor on the left, pipeline inspector on the right.
 * Edits are saved to localStorage as a draft.
 */
export function App() {
  const [source, setSource] = useState<string>(
    () => loadDraft(browserStorage)?.source ?? DEFAULT_SOURCE,
  );

  useEffect(() => {
    saveDraft(browserStorage, source);
  }, [source]);

  const parseResult = useMemo(
    () => PipelineDocumentImpl.parse(source),
    [source],
  );

  const [actionError, setActionError] = useState<string | null>(null);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [savedFlash, setSavedFlash] = useState(false);
  const sourceRef = useRef(source);
  sourceRef.current = source;

  /** Flush the draft to storage and show brief feedback. */
  const saveNow = useCallback(() => {
    saveDraft(browserStorage, sourceRef.current);
    setSavedFlash(true);
    window.setTimeout(() => setSavedFlash(false), 1500);
  }, []);

  useEffect(() => {
    const isTypingTarget = (target: EventTarget | null): boolean =>
      target instanceof HTMLElement &&
      (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA');

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.isComposing) return;
      const mod = event.metaKey || event.ctrlKey;
      if (mod && event.key.toLowerCase() === 's') {
        event.preventDefault();
        saveNow();
        return;
      }
      if (mod && event.key === 'Enter') {
        event.preventDefault();
        // Parsing is memoized on the source; clearing the action error
        // refreshes the inspector after a fixed an operation.
        setActionError(null);
        return;
      }
      if (
        event.key === '?' &&
        !mod &&
        !event.altKey &&
        !isTypingTarget(event.target)
      ) {
        event.preventDefault();
        setShortcutsOpen(true);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [saveNow]);

  const issues = useMemo(
    () => (parseResult.ok ? validatePipeline(parseResult.document) : []),
    [parseResult],
  );
  const warnings = parseResult.ok ? parseResult.document.getWarnings() : [];

  /** Apply an engine mutation to a fresh parse of the current source. */
  const apply = useCallback((mutate: (doc: PipelineDocument) => void) => {
    setSource((prev) => {
      const result = PipelineDocumentImpl.parse(prev);
      if (!result.ok) return prev;
      try {
        mutate(result.document);
      } catch (error) {
        setActionError(error instanceof Error ? error.message : String(error));
        return prev;
      }
      setActionError(null);
      return result.document.stringify();
    });
  }, []);

  return (
    <main className="flex h-dvh flex-col bg-background text-foreground">
      <header className="flex items-baseline gap-3 border-b px-4 py-2">
        <h1 className="text-base font-semibold tracking-tight">microCI Editor</h1>
        <p className="text-xs text-muted-foreground">
          Your pipeline. Your perimeter. Your editor.
        </p>
        <div className="ml-auto flex items-center gap-2">
          {savedFlash && (
            <span
              className="flex items-center gap-1 text-xs text-muted-foreground"
              role="status"
            >
              <CircleCheck className="size-3.5 text-green-600" aria-hidden />
              Saved
            </span>
          )}
          <Button
            size="icon-sm"
            variant="outline"
            aria-label="Keyboard shortcuts"
            onClick={() => setShortcutsOpen(true)}
          >
            <Keyboard aria-hidden />
          </Button>
          <ExportButton source={source} />
        </div>
      </header>

      <div className="grid min-h-0 flex-1 grid-cols-[3fr_2fr]">
        <section
          className="min-h-0 border-r [&_.cm-editor]:h-full"
          aria-label="YAML editor"
        >
          <YamlEditor value={source} onValueChange={setSource} />
        </section>

        <section
          className="flex min-h-0 flex-col overflow-y-auto px-4 py-3"
          aria-label="Pipeline inspector"
        >
          <ParseStatus result={parseResult} />
          {actionError !== null && (
            <p
              className="mt-2 rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive"
              role="alert"
            >
              {actionError}
            </p>
          )}
          <IssuesPanel issues={issues} warnings={warnings} />
          {parseResult.ok && (
            <StepList document={parseResult.document} onApply={apply} />
          )}
        </section>
      </div>

      <ShortcutsDialog
        open={shortcutsOpen}
        onOpenChange={setShortcutsOpen}
      />
    </main>
  );
}

function ParseStatus({ result }: { result: ParseResult<PipelineDocument> }) {
  if (!result.ok) {
    const { line, column } = result.error;
    return (
      <p
        className="flex items-center gap-2 text-sm text-destructive"
        role="alert"
      >
        <TriangleAlert className="size-4 shrink-0" aria-hidden />
        <span>
          Parse error
          {line !== undefined
            ? ` at line ${line}, column ${column ?? '?'}`
            : ''}
          : {result.error.message}
        </span>
      </p>
    );
  }
  return (
    <div className="mb-2 flex items-center gap-2">
      <span className="text-xs text-muted-foreground">Status</span>
      <Badge variant="secondary">Document OK</Badge>
    </div>
  );
}