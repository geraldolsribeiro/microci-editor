import { useCallback, useEffect, useMemo, useState } from 'react';
import { TriangleAlert } from 'lucide-react';

import {
  type PipelineDocument,
  PipelineDocumentImpl,
  type ParseResult,
} from '../engine/index.js';
import { Badge } from '@/components/ui/badge';
import { createBrowserStorage, loadDraft, saveDraft } from './draft-store.js';
import { ExportButton } from './ExportButton.js';
import { IssuesPanel } from './IssuesPanel.js';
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
        <div className="ml-auto">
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