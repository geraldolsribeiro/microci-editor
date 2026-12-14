import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { CircleCheck, Keyboard, TriangleAlert } from 'lucide-react';

import {
  type PipelineDocument,
  PipelineDocumentImpl,
  type ParseResult,
} from '../engine/index.js';
import { EditorController } from '../application/editor-controller.js';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { createBrowserStorage } from '../storage/draft-store.js';
import { createStandaloneStorage } from '../storage/standalone.js';
import { ExportButton } from './ExportButton.js';
import { IssuesPanel } from './IssuesPanel.js';
import { ShortcutsDialog } from './ShortcutsDialog.js';
import { StepList } from './StepList.js';
import { validatePipeline } from './validation.js';
import { YamlEditor } from './YamlEditor.js';

const browserDraftStorage = createBrowserStorage();
const standaloneStorage = createStandaloneStorage(browserDraftStorage);

const controller = new EditorController(standaloneStorage);

/**
 * App shell: YAML editor on the left, pipeline inspector on the right.
 * All document state flows through the EditorController; components never
 * call the engine directly. Edits are persisted as an identity-namespaced
 * draft so a refresh never loses work.
 */
export function App() {
  useEffect(() => {
    void controller.init();
  }, []);

  const state = useSyncExternalStore(
    controller.subscribe,
    controller.getState,
    controller.getState,
  );

  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [savedFlash, setSavedFlash] = useState(false);

  /** Save the draft, flush pending writes, and show brief feedback. */
  const saveNow = useCallback(() => {
    void controller.save().then((ok) => {
      if (!ok) return;
      setSavedFlash(true);
      window.setTimeout(() => setSavedFlash(false), 1500);
    });
  }, []);

  useEffect(() => {
    const isTypingTarget = (target: EventTarget | null): boolean =>
      target instanceof HTMLElement &&
      (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA');

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.isComposing) return;
      const mod = event.metaKey || event.ctrlKey;
      const key = event.key.toLowerCase();
      if (mod && key === 's') {
        event.preventDefault();
        saveNow();
        return;
      }
      if (mod && key === 'z') {
        event.preventDefault();
        if (event.shiftKey) controller.redo();
        else controller.undo();
        return;
      }
      if (mod && key === 'y') {
        event.preventDefault();
        controller.redo();
        return;
      }
      if (mod && event.key === 'Enter') {
        event.preventDefault();
        controller.clearActionError();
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

  const parseResult = useMemo(
    () => PipelineDocumentImpl.parse(state.source),
    [state.source],
  );
  const issues = useMemo(
    () => (parseResult.ok ? validatePipeline(parseResult.document) : []),
    [parseResult],
  );
  const warnings = parseResult.ok ? parseResult.document.getWarnings() : [];

  /** Apply an engine mutation through the controller (with history). */
  const apply = useCallback(
    (mutate: (doc: PipelineDocument) => void) => {
      controller.applyCommand(mutate);
    },
    [],
  );

  const handleSourceChange = useCallback((next: string) => {
    controller.setSource(next, { coalesce: true });
  }, []);

  return (
    <main className="flex h-dvh flex-col bg-background text-foreground">
      <header className="flex items-baseline gap-3 border-b px-4 py-2">
        <h1 className="text-base font-semibold tracking-tight">microCI Editor</h1>
        <p className="text-xs text-muted-foreground">
          Your pipeline. Your perimeter. Your editor.
        </p>
        <div className="ml-auto flex items-center gap-2">
          {state.dirty && (
            <span className="text-xs text-muted-foreground" role="status">
              Unsaved changes
            </span>
          )}
          {state.saving && (
            <span className="text-xs text-muted-foreground" role="status">
              Saving…
            </span>
          )}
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
          <ExportButton source={state.source} />
        </div>
      </header>

      <div className="grid min-h-0 flex-1 grid-cols-[3fr_2fr]">
        <section
          className="min-h-0 border-r [&_.cm-editor]:h-full"
          aria-label="YAML editor"
        >
          <YamlEditor value={state.source} onValueChange={handleSourceChange} />
        </section>

        <section
          className="flex min-h-0 flex-col overflow-y-auto px-4 py-3"
          aria-label="Pipeline inspector"
        >
          <ParseStatus result={parseResult} />
          {state.actionError !== null && (
            <p
              className="mt-2 rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive"
              role="alert"
            >
              {state.actionError}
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