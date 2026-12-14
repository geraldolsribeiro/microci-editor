/**
 * Diagnostics panel: merges parser errors, schema validation issues, and
 * parser warnings into one prioritized list (spec: Phase C). Clicking a
 * diagnostic tied to a step selects that step in the other panes.
 */

import { CircleAlert, TriangleAlert } from 'lucide-react';

import type { PipelineParseError, ValidationIssue } from '../engine/index.js';

interface DiagnosticsPanelProps {
  /** Fatal parse failure of the current source, if any. */
  parseError: PipelineParseError | null;
  /** Schema validation issues (Ajv); empty while the source does not parse. */
  issues: ValidationIssue[];
  /** Parser warnings, e.g. duplicate keys. */
  warnings: readonly string[];
  /** Select the step a diagnostic belongs to (path starts with `steps.<n>`). */
  onSelectStep?: (index: number) => void;
}

interface Diagnostic {
  key: string;
  severity: 'error' | 'warning';
  path?: string;
  stepIndex?: number;
  message: string;
}

/** Merge all diagnostics into the display order: parse error first. */
export function mergeDiagnostics(
  parseError: PipelineParseError | null,
  issues: ValidationIssue[],
  warnings: readonly string[],
): Diagnostic[] {
  const merged: Diagnostic[] = [];
  if (parseError !== null) {
    const where =
      parseError.line !== undefined
        ? ` (line ${parseError.line}, column ${parseError.column ?? '?'})`
        : '';
    merged.push({
      key: 'parse-error',
      severity: 'error',
      message: `Parse error${where}: ${parseError.message}`,
    });
  }
  for (const issue of issues) {
    const idx = stepIndexOf(issue.path);
    merged.push({
      key: `issue-${issue.path}-${issue.code}`,
      severity: 'error',
      path: issue.path,
      message: issue.message,
      ...(idx !== undefined ? { stepIndex: idx } : {}),
    });
  }
  for (const warning of warnings) {
    merged.push({
      key: `warning-${warning}`,
      severity: 'warning',
      message: warning,
    });
  }
  return merged;
}

function stepIndexOf(path: string): number | undefined {
  const match = /^steps\.(\d+)(\.|$)/.exec(path);
  return match === null ? undefined : Number(match[1]);
}

/** Renders merged diagnostics; hidden when everything is clean. */
export function DiagnosticsPanel({ parseError, issues, warnings, onSelectStep }: DiagnosticsPanelProps) {
  const diagnostics = mergeDiagnostics(parseError, issues, warnings);
  if (diagnostics.length === 0) return null;

  const errorCount = diagnostics.filter((d) => d.severity === 'error').length;

  return (
    <section className="mt-2" aria-label="Diagnostics" aria-live="polite">
      <h2 className="mb-1 text-xs font-medium text-muted-foreground">
        Diagnostics ({errorCount} error{errorCount === 1 ? '' : 's'},{' '}
        {diagnostics.length - errorCount} warning
        {diagnostics.length - errorCount === 1 ? '' : 's'})
      </h2>
      <ul className="flex flex-col gap-1.5">
        {diagnostics.map((diagnostic) => {
          const clickable = onSelectStep !== undefined && diagnostic.stepIndex !== undefined;
          const content = (
            <>
              {diagnostic.severity === 'error' ? (
                <CircleAlert
                  className="size-3.5 shrink-0 translate-y-0.5 text-destructive"
                  aria-hidden
                />
              ) : (
                <TriangleAlert
                  className="size-3.5 shrink-0 translate-y-0.5 text-yellow-600 dark:text-yellow-300"
                  aria-hidden
                />
              )}
              {diagnostic.path !== undefined && diagnostic.path !== '' && (
                <code className="shrink-0 text-xs text-muted-foreground">
                  {diagnostic.path}
                </code>
              )}
              <span className="text-foreground/90">{diagnostic.message}</span>
            </>
          );
          const className =
            diagnostic.severity === 'error'
              ? 'border-destructive/40 bg-destructive/10'
              : 'border-yellow-500/40 bg-yellow-500/10 text-yellow-700 dark:text-yellow-300';
          return (
            <li key={diagnostic.key} className="flex flex-col">
              {clickable ? (
                <button
                  type="button"
                  className={`flex items-baseline gap-2 rounded-md border px-2.5 py-1.5 text-left text-sm hover:brightness-95 ${className}`}
                  onClick={() => onSelectStep?.(diagnostic.stepIndex as number)}
                >
                  {content}
                </button>
              ) : (
                <span className={`flex items-baseline gap-2 rounded-md border px-2.5 py-1.5 text-sm ${className}`}>
                  {content}
                </span>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}