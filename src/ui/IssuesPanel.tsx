import { CircleAlert, TriangleAlert } from 'lucide-react';

import type { ValidationIssue } from '../engine/index.js';

interface IssuesPanelProps {
  /** Schema validation issues (Ajv). */
  issues: ValidationIssue[];
  /** Parser warnings, e.g. duplicate keys. */
  warnings: readonly string[];
}

/** Surfaces schema issues and parser warnings; hidden when everything is clean. */
export function IssuesPanel({ issues, warnings }: IssuesPanelProps) {
  if (issues.length === 0 && warnings.length === 0) return null;

  return (
    <section className="mt-2" aria-label="Issues">
      <h2 className="mb-1 text-xs font-medium text-muted-foreground">
        Issues ({issues.length + warnings.length})
      </h2>
      <ul className="flex flex-col gap-1.5">
        {issues.map((issue) => (
          <li
            key={`issue-${issue.path}-${issue.code}`}
            className="flex items-baseline gap-2 rounded-md border border-destructive/40 bg-destructive/10 px-2.5 py-1.5 text-sm"
          >
            <CircleAlert
              className="size-3.5 shrink-0 translate-y-0.5 text-destructive"
              aria-hidden
            />
            <code className="shrink-0 text-xs text-destructive">
              {issue.path === '' ? '(root)' : issue.path}
            </code>
            <span className="text-foreground/90">{issue.message}</span>
          </li>
        ))}
        {warnings.map((warning) => (
          <li
            key={`warning-${warning}`}
            className="flex items-baseline gap-2 rounded-md border border-yellow-500/40 bg-yellow-500/10 px-2.5 py-1.5 text-sm text-yellow-700 dark:text-yellow-300"
          >
            <TriangleAlert className="size-3.5 shrink-0 translate-y-0.5" aria-hidden />
            <span>{warning}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}