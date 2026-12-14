import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { Keyboard } from 'lucide-react';

import {
  type PipelineDocument,
  PipelineDocumentImpl,
} from '../engine/index.js';
import { EditorController } from '../application/editor-controller.js';
import { createBrowserStorage } from '../storage/draft-store.js';
import { createStandaloneStorage } from '../storage/standalone.js';
import { downloadYaml } from './export.js';
import { Button } from '@/components/ui/button';
import { DiagnosticsPanel } from './DiagnosticsPanel.js';
import { PipelineNav } from './PipelineNav.js';
import { ShortcutsDialog } from './ShortcutsDialog.js';
import { StatusBar, type PaneVisibility } from './StatusBar.js';
import { StructuredEditor } from './StructuredEditor.js';
import { Toolbar } from './Toolbar.js';
import { validatePipeline } from './validation.js';
import { YamlEditor } from './YamlEditor.js';

const browserDraftStorage = createBrowserStorage();
const standaloneStorage = createStandaloneStorage(browserDraftStorage);

const controller = new EditorController(standaloneStorage);

/** Autosave debounce for draft persistence (spec: never lose work). */
const AUTOSAVE_DELAY_MS = 800;

/**
 * App shell (spec: Phase C): three collapsible panes — pipeline navigation,
 * structured editor, and YAML source — plus toolbar and status bar. All
 * document state flows through the EditorController; components never call
 * the engine directly. Selecting a step in one pane scrolls the others to
 * the same step.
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
  const [selectedStep, setSelectedStep] = useState<number | null>(null);
  const [copyFeedback, setCopyFeedback] = useState(false);
  const [panes, setPanes] = useState<PaneVisibility>({
    nav: true,
    structured: true,
    yaml: true,
  });

  const parseResult = useMemo(
    () => PipelineDocumentImpl.parse(state.source),
    [state.source],
  );
  const document = parseResult.ok ? parseResult.document : null;
  const issues = useMemo(
    () => (document !== null ? validatePipeline(document) : []),
    [document],
  );
  const stepCount = document?.getSteps().length ?? 0;

  // Keep the selection within the current step count.
  useEffect(() => {
    setSelectedStep((prev) =>
      prev !== null && prev >= stepCount ? null : prev,
    );
  }, [stepCount]);

  // Debounced autosave: keeps the standalone draft fresh so a refresh never
  // loses work (spec §11 adapted for standalone mode).
  useEffect(() => {
    if (state.loading || state.saving || !state.dirty) return;
    const timer = window.setTimeout(() => {
      void controller.save();
    }, AUTOSAVE_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [state.source, state.loading, state.saving, state.dirty]);

  /** Apply an engine mutation through the controller (with history). */
  const apply = useCallback((mutate: (doc: PipelineDocument) => void) => {
    controller.applyCommand(mutate);
  }, []);

  const handleSourceChange = useCallback((next: string) => {
    controller.setSource(next, { coalesce: true });
  }, []);

  const handleSave = useCallback(() => {
    void controller.save();
  }, []);

  const handleDownload = useCallback(() => {
    const filename = state.config?.filename ?? 'pipeline.yml';
    downloadYaml(state.source, filename);
  }, [state.source, state.config]);

  const handleCopy = useCallback(() => {
    navigator.clipboard
      .writeText(state.source)
      .then(() => {
        setCopyFeedback(true);
        window.setTimeout(() => setCopyFeedback(false), 1500);
      })
      .catch(() => {
        /* Clipboard unavailable (e.g. insecure context); ignore. */
      });
  }, [state.source]);

  const togglePane = useCallback((pane: keyof PaneVisibility) => {
    setPanes((prev) => ({ ...prev, [pane]: !prev[pane] }));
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
        handleSave();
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
  }, [handleSave]);

  return (
    <main className="flex h-dvh flex-col bg-background text-foreground">
      <header className="flex items-center gap-2 border-b px-3 py-1.5">
        <h1 className="text-sm font-semibold tracking-tight">microCI Editor</h1>
        <p className="hidden text-xs text-muted-foreground sm:block">
          Your pipeline. Your perimeter. Your editor.
        </p>
        <div className="ml-auto flex items-center gap-1">
          <Button
            size="icon-sm"
            variant="outline"
            aria-label="Keyboard shortcuts"
            onClick={() => setShortcutsOpen(true)}
          >
            <Keyboard aria-hidden />
          </Button>
        </div>
      </header>

      <Toolbar
        state={state}
        onNew={() => {}}
        onOpen={() => {}}
        onSave={handleSave}
        onDownload={handleDownload}
        onReload={() => {}}
        onUndo={() => controller.undo()}
        onRedo={() => controller.redo()}
        onCopy={handleCopy}
        onSettings={() => {}}
        copyFeedback={copyFeedback}
      />

      <div className="flex min-h-0 flex-1">
        {panes.nav && (
          <aside className="w-60 shrink-0 overflow-hidden border-r p-2">
            {document !== null && (
              <PipelineNav
                document={document}
                selected={selectedStep}
                onSelect={setSelectedStep}
                onApply={apply}
              />
            )}
          </aside>
        )}

        {panes.structured && (
          <section
            className="flex min-w-0 flex-1 flex-col overflow-y-auto border-r px-3 py-3"
            aria-label="Pipeline inspector"
          >
            {document !== null ? (
              <StructuredEditor
                document={document}
                selectedStep={selectedStep}
                onApply={apply}
              />
            ) : (
              <p className="text-sm text-muted-foreground">
                The source does not parse yet; fix the YAML to edit structured
                properties.
              </p>
            )}
            <DiagnosticsPanel
              parseError={state.parseError}
              issues={issues}
              warnings={state.warnings}
              onSelectStep={setSelectedStep}
            />
          </section>
        )}

        {panes.yaml && (
          <section className="flex min-w-0 flex-1 flex-col" aria-label="YAML source">
            <YamlEditor
              value={state.source}
              onValueChange={handleSourceChange}
              revealStep={selectedStep}
            />
          </section>
        )}
      </div>

      <StatusBar
        state={state}
        errorCount={
          (state.parseError !== null ? 1 : 0) + issues.length
        }
        warningCount={state.warnings.length}
        panes={panes}
        onTogglePane={togglePane}
        mode="standalone"
      />

      <ShortcutsDialog open={shortcutsOpen} onOpenChange={setShortcutsOpen} />
    </main>
  );
}