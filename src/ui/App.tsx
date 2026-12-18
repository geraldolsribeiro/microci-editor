import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { Keyboard } from 'lucide-react';

import {
  type PipelineDocument,
  PipelineDocumentImpl,
} from '../engine/index.js';
import { EditorController } from '../application/editor-controller.js';
import { consumeBootstrap } from '../api/bootstrap.js';
import { createApiClient } from '../api/client.js';
import type {
  Configuration,
  ConfigurationStorage,
  EditorMode,
  SaveResult,
} from '../storage/configuration.js';
import { createServerStorage } from '../storage/server-storage.js';
import {
  clearAllDrafts,
  createBrowserStorage,
  type Draft,
  loadDraft,
} from '../storage/draft-store.js';
import {
  gateDraftWrites,
  loadSettings,
  saveSettings,
  type EditorSettings,
} from '../storage/settings.js';
import {
  DEFAULT_SOURCE,
  NEW_CONFIG_SOURCE,
  STANDALONE_FILENAME,
  STANDALONE_IDENTITY,
  createStandaloneStorage,
} from '../storage/standalone.js';
import { downloadYaml } from './export.js';
import { readYamlFile, type ImportResult } from './import-file.js';
import { Button } from '@/components/ui/button';
import { ConflictDialog } from './ConflictDialog.js';
import { ConfirmDialog } from './ConfirmDialog.js';
import { DiagnosticsPanel } from './DiagnosticsPanel.js';
import { DraftBanner } from './DraftBanner.js';
import { PipelineNav } from './PipelineNav.js';
import { SettingsDialog } from './SettingsDialog.js';
import { ShortcutsDialog } from './ShortcutsDialog.js';
import { GithubIcon } from './GithubIcon.js';
import { StatusBar, type PaneVisibility } from './StatusBar.js';
import { GuidePane } from './GuidePane.js';
import { Toolbar } from './Toolbar.js';
import { duplicateStepNameWarnings, validatePipeline } from './validation.js';
import { YamlEditor } from './YamlEditor.js';

const browserDraftStorage = createBrowserStorage();
// Draft writes respect the persistence setting; reads/removals pass through
// so recovery and "clear drafts" keep working when persistence is disabled.
const gatedDraftStorage = gateDraftWrites(browserDraftStorage, () =>
  loadSettings(browserDraftStorage).persistenceEnabled,
);
const standaloneStorage = createStandaloneStorage(gatedDraftStorage);

interface ConfirmRequest {
  title: string;
  description: string;
  confirmLabel: string;
  action: () => void;
}

/**
 * Deployment bootstrap (spec Phase E): the `#mode=embedded&token=…` fragment
 * is consumed once — the token moves to sessionStorage and the URL is
 * scrubbed. Embedded failures report an error state; there is no silent
 * fallback to standalone.
 */
const bootstrapResult = consumeBootstrap(
  window.location.hash,
  window.sessionStorage,
  (url) => window.history.replaceState(null, '', url),
);

export const editorMode: EditorMode =
  bootstrapResult.mode === 'embedded' && 'token' in bootstrapResult
    ? 'embedded'
    : 'standalone';

function failingStorage(message: string): ConfigurationStorage {
  return {
    async load(): Promise<Configuration> {
      throw new Error(message);
    },
    async save(): Promise<SaveResult> {
      throw new Error(message);
    },
  };
}

const embeddedErrorMessage =
  bootstrapResult.mode === 'embedded' && 'error' in bootstrapResult
    ? bootstrapResult.error
    : null;

const embeddedToken =
  bootstrapResult.mode === 'embedded' && 'token' in bootstrapResult
    ? bootstrapResult.token
    : null;

const controller =
  editorMode === 'embedded' && embeddedErrorMessage === null && embeddedToken !== null
    ? new EditorController(
        createServerStorage(createApiClient({ token: embeddedToken }), {
          drafts: gatedDraftStorage,
        }),
      )
    : new EditorController(
        editorMode === 'embedded' && embeddedErrorMessage !== null
          ? failingStorage(embeddedErrorMessage)
          : standaloneStorage,
      );

/** Autosave debounce for draft persistence (spec: never lose work). */
const AUTOSAVE_DELAY_MS = 800;

/**
 * App shell (spec: Phase C): three collapsible panes — pipeline navigation,
 * guide, and YAML source — plus toolbar and status bar. All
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
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [selectedStep, setSelectedStep] = useState<number | null>(null);
  const [copyFeedback, setCopyFeedback] = useState(false);
  const [settings, setSettings] = useState<EditorSettings>(() =>
    loadSettings(browserDraftStorage),
  );
  const [confirmRequest, setConfirmRequest] = useState<ConfirmRequest | null>(null);
  const [draftOffer, setDraftOffer] = useState<Draft | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const draftCheckDone = useRef(false);
  const [panes, setPanes] = useState<PaneVisibility>({
    nav: true,
    guide: true,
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
  const warnings = useMemo(
    () =>
      document !== null
        ? [...state.warnings, ...duplicateStepNameWarnings(document)]
        : state.warnings,
    [document, state.warnings],
  );
  const stepCount = document?.getSteps().length ?? 0;

  // Keep the selection within the current step count.
  useEffect(() => {
    setSelectedStep((prev) =>
      prev !== null && prev >= stepCount ? null : prev,
    );
  }, [stepCount]);

  // Debounced autosave: keeps the standalone draft fresh so a refresh never
  // loses work (spec §11 adapted for standalone mode). Embedded saves are
  // explicit — the server is the source of truth and gets no autosave storm.
  useEffect(() => {
    if (editorMode === 'embedded') return;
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

  /** Replace the open configuration (import/new), then persist immediately. */
  const replaceConfiguration = useCallback(
    (filename: string, source: string) => {
      controller.openConfiguration({
        identity: STANDALONE_IDENTITY,
        filename,
        source,
        writable: true,
      });
      setSelectedStep(null);
      void controller.save();
    },
    [],
  );

  const handleNew = useCallback(() => {
    if (editorMode === 'embedded') return;
    const open = () => replaceConfiguration(STANDALONE_FILENAME, NEW_CONFIG_SOURCE);
    if (controller.getState().dirty) {
      setConfirmRequest({
        title: 'Start a new configuration?',
        description:
          'The current document has unsaved changes. Starting fresh replaces it (undo history is cleared).',
        confirmLabel: 'Start fresh',
        action: open,
      });
    } else {
      open();
    }
  }, [replaceConfiguration]);

  const handleImportFile = useCallback(
    async (file: File) => {
      const result: ImportResult = await readYamlFile(file);
      if (!result.ok) {
        controller.reportError(result.error);
        return;
      }
      const open = () => replaceConfiguration(result.filename, result.source);
      if (controller.getState().dirty) {
        setConfirmRequest({
          title: `Replace current configuration with "${result.filename}"?`,
          description:
            'The current document has unsaved changes. Importing replaces it (undo history is cleared).',
          confirmLabel: 'Import file',
          action: open,
        });
      } else {
        open();
      }
    },
    [replaceConfiguration],
  );

  const openFilePicker = useCallback(() => {
    // In embedded mode the configuration is managed by the server; local
    // replace (new/import) is disabled.
    if (editorMode === 'embedded') return;
    const input = fileInputRef.current;
    if (input === null) return;
    input.value = '';
    input.click();
  }, []);

  const handleFileChosen = useCallback(
    (event: React.ChangeEvent<HTMLInputElement>) => {
      const file = event.target.files?.[0];
      if (file !== undefined) void handleImportFile(file);
    },
    [handleImportFile],
  );

  const handleReload = useCallback(() => {
    const reload = () => {
      draftCheckDone.current = false;
      void controller.init();
    };
    if (controller.getState().dirty) {
      setConfirmRequest({
        title: 'Reload from storage?',
        description:
          'The current document has unsaved changes. Reloading discards them and restores the stored state.',
        confirmLabel: 'Reload',
        action: reload,
      });
    } else {
      reload();
    }
  }, []);

  const handlePersistenceChange = useCallback((enabled: boolean) => {
    const next = { persistenceEnabled: enabled };
    setSettings(next);
    saveSettings(browserDraftStorage, next);
  }, []);

  const handleClearDrafts = useCallback((): number => {
    const removed = clearAllDrafts(browserDraftStorage);
    setDraftOffer(null);
    return removed;
  }, []);

  // Draft recovery offer: after the first successful load, offer the
  // restored unsaved draft (same identity) with a "start fresh" escape.
  // Standalone only — embedded drafts are crash-recovery caches, not offers.
  useEffect(() => {
    if (editorMode === 'embedded') return;
    if (state.loading || draftCheckDone.current) return;
    draftCheckDone.current = true;
    const draft = loadDraft(browserDraftStorage, 'standalone', STANDALONE_IDENTITY);
    if (draft !== null && draft.modified) setDraftOffer(draft);
  }, [state.loading]);

  const handleDownload = useCallback(() => {
    const filename = state.config?.filename ?? STANDALONE_FILENAME;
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
    // Typing targets include CodeMirror's contenteditable host: global
    // shortcuts must never fire (or swallow keys) while the user types.
    const isTypingTarget = (target: EventTarget | null): boolean =>
      target instanceof HTMLElement &&
      (target.isContentEditable ||
        target.tagName === 'INPUT' ||
        target.tagName === 'TEXTAREA');

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.isComposing) return;
      const mod = event.metaKey || event.ctrlKey;
      const key = event.key.toLowerCase();
      if (mod && key === 's') {
        event.preventDefault();
        handleSave();
        return;
      }
      if (mod && key === 'o') {
        event.preventDefault();
        openFilePicker();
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
  }, [handleSave, openFilePicker]);

  return (
    <main className="flex h-dvh flex-col bg-background text-foreground">
      {state.config === null && state.loadError !== null && !state.loading ? (
        // Fatal load failure (standalone read error or embedded bootstrap):
        // no silent fallback, an explicit error and a retry affordance.
        <div className="m-auto flex max-w-md flex-col items-center gap-4 p-6 text-center">
          <h1 className="text-lg font-semibold">microCI Editor could not start</h1>
          <p role="alert" className="text-sm text-muted-foreground">
            {state.loadError}
          </p>
          <Button onClick={() => controller.init()}>Retry</Button>
        </div>
      ) : (
        <>
      <header className="flex items-center gap-2 border-b px-3 py-1.5">
        <h1 className="text-sm font-semibold tracking-tight">microCI Editor</h1>
        <span
          className="rounded border px-1.5 py-0.5 text-xs text-muted-foreground"
          title={`microCI Editor v${__APP_VERSION__}`}
        >
          v{__APP_VERSION__}
        </span>
        <p className="hidden text-xs text-muted-foreground sm:block">
          Your pipeline. Your perimeter. Your editor.
        </p>
        <div className="ml-auto flex items-center gap-1">
          <Button
            size="icon-sm"
            variant="outline"
            aria-label="microCI Editor on GitHub"
            title="microCI Editor on GitHub"
            asChild
          >
            <a
              href="https://github.com/geraldolsribeiro/microci-editor"
              target="_blank"
              rel="noopener noreferrer"
            >
              <GithubIcon />
            </a>
          </Button>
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
        canReplace={editorMode === 'standalone'}
        onNew={handleNew}
        onOpen={openFilePicker}
        onSave={handleSave}
        onDownload={handleDownload}
        onReload={handleReload}
        onUndo={() => controller.undo()}
        onRedo={() => controller.redo()}
        onCopy={handleCopy}
        onSettings={() => setSettingsOpen(true)}
        copyFeedback={copyFeedback}
      />

      <input
        ref={fileInputRef}
        type="file"
        accept=".yml,.yaml,text/yaml"
        className="hidden"
        aria-label="Import YAML file"
        onChange={handleFileChosen}
      />

      {draftOffer !== null && (
        <DraftBanner
          filename={draftOffer.filename}
          updatedAt={draftOffer.updatedAt}
          onKeep={() => setDraftOffer(null)}
          onDiscard={() => {
            replaceConfiguration(draftOffer.filename, DEFAULT_SOURCE);
            setDraftOffer(null);
          }}
        />
      )}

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

        {panes.guide && (
          <section
            className="flex min-w-0 flex-1 flex-col overflow-y-auto border-r px-3 py-3"
            aria-label="Pipeline guide"
            // The guide content is plain HTML with no focusable controls;
            // make the scrollable pane itself keyboard-focusable so its
            // content can be scrolled without a pointer (axe
            // scrollable-region-focusable).
            tabIndex={0}
          >
            <GuidePane document={document} selectedStep={selectedStep} mode={editorMode} />
            <DiagnosticsPanel
              parseError={state.parseError}
              issues={issues}
              warnings={warnings}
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
        warningCount={warnings.length}
        panes={panes}
        onTogglePane={togglePane}
        mode={editorMode}
      />

      <ShortcutsDialog open={shortcutsOpen} onOpenChange={setShortcutsOpen} />

      <SettingsDialog
        open={settingsOpen}
        persistenceEnabled={settings.persistenceEnabled}
        onPersistenceChange={handlePersistenceChange}
        onClearDrafts={handleClearDrafts}
        onOpenChange={setSettingsOpen}
      />

      <ConfirmDialog
        open={confirmRequest !== null}
        title={confirmRequest?.title ?? ''}
        description={confirmRequest?.description ?? ''}
        {...(confirmRequest !== null ? { confirmLabel: confirmRequest.confirmLabel } : {})}
        onConfirm={() => {
          confirmRequest?.action();
          setConfirmRequest(null);
        }}
        onCancel={() => setConfirmRequest(null)}
      />

      {state.conflict !== null && (
        <ConflictDialog
          open
          serverSource={state.conflict.serverSource}
          localSource={state.source}
          filename={state.config?.filename ?? STANDALONE_FILENAME}
          onReloadServer={() => controller.resolveConflict('reload-server')}
          onKeepLocal={() => controller.resolveConflict('keep-local')}
          onDownloadLocal={() => {
            const name = state.config?.filename ?? STANDALONE_FILENAME;
            downloadYaml(state.source, name);
          }}
        />
      )}
        </>
      )}
    </main>
  );
}