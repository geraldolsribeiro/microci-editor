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
    <section className="issues-panel" aria-label="Issues">
      <h2>
        Issues{' '}
        <span className="issues-count">
          ({issues.length + warnings.length})
        </span>
      </h2>
      <ul>
        {issues.map((issue) => (
          <li key={`issue-${issue.path}-${issue.code}`} className="issue issue-error">
            <code>{issue.path === '' ? '(root)' : issue.path}</code>
            <span>{issue.message}</span>
          </li>
        ))}
        {warnings.map((warning) => (
          <li key={`warning-${warning}`} className="issue issue-warning">
            <span>{warning}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}