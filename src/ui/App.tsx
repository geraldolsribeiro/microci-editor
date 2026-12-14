import { useCallback, useEffect, useMemo, useState } from 'react';

import {
  type PipelineDocument,
  PipelineDocumentImpl,
  type ParseResult,
} from '../engine/index.js';
import { createBrowserStorage, loadDraft, saveDraft } from './draft-store.js';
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
 * App shell: YAML editor on the left, live pipeline summary on the right.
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
    <main className="app">
      <header className="app-header">
        <h1>microCI Editor</h1>
        <p className="tagline">Your pipeline. Your perimeter. Your editor.</p>
      </header>

      <div className="app-body">
        <section className="editor-pane" aria-label="YAML editor">
          <YamlEditor value={source} onValueChange={setSource} />
        </section>

        <section className="summary-pane" aria-label="Pipeline summary">
          <ParseStatus result={parseResult} />
          <IssuesPanel issues={issues} warnings={warnings} />
          {actionError !== null && (
            <p className="action-error" role="alert">
              {actionError}
            </p>
          )}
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
      <p className="parse-error" role="alert">
        Parse error{line !== undefined ? ` at line ${line}, column ${column ?? '?'}` : ''}:{' '}
        {result.error.message}
      </p>
    );
  }
  const warnings = result.document.getWarnings();
  if (warnings.length > 0) {
    return (
      <p className="parse-warnings" role="status">
        {warnings.length} warning(s): {warnings[0]}
      </p>
    );
  }
  return <p className="parse-ok" role="status">Document OK</p>;
}