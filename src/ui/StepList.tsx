import { createElement } from 'react';

import { type PipelineDocument } from '../engine/index.js';

/** Fields rendered for every step, in display order. */
const STEP_FIELDS = [
  { key: 'name', label: 'Name', multiline: false },
  { key: 'description', label: 'Description', multiline: true },
  { key: 'run_as', label: 'Run as', multiline: false },
  { key: 'only', label: 'Only', multiline: false },
  { key: 'network', label: 'Network', multiline: false },
  { key: 'docker', label: 'Docker', multiline: false },
] as const;

interface StepListProps {
  document: PipelineDocument;
  /** Apply an engine mutation and propagate the new source upward. */
  onApply: (mutate: (doc: PipelineDocument) => void) => void;
}

export function StepList({ document: doc, onApply }: StepListProps) {
  const steps = doc.getSteps();

  if (steps.length === 0) {
    return (
      <div className="steps-empty">
        <p>No steps defined.</p>
        <button type="button" onClick={() => onApply(addFirstStep)}>
          Add first step
        </button>
      </div>
    );
  }

  return (
    <div className="step-list">
      {steps.map((step) => (
        <StepCard
          key={step.index}
          doc={doc}
          index={step.index}
          count={steps.length}
          onApply={onApply}
        />
      ))}
      <button
        type="button"
        className="add-step"
        onClick={() =>
          onApply((d) => d.addStep({ name: 'new-step', run: 'echo TODO' }))
        }
      >
        + Add step
      </button>
    </div>
  );
}

function addFirstStep(d: PipelineDocument): void {
  // A document without a `steps:` key needs the key created first; the
  // engine refuses to create keys via setValue, so use the explicit
  // structural operation before adding.
  d.ensureSteps();
  d.addStep({ name: 'new-step', run: 'echo TODO' });
}

interface StepCardProps {
  doc: PipelineDocument;
  index: number;
  count: number;
  onApply: (mutate: (doc: PipelineDocument) => void) => void;
}

function StepCard({ doc, index, count, onApply }: StepCardProps) {
  const title = readString(doc, `steps.${index}.name`) ?? '(unnamed step)';
  const note = doc.getComment(`steps.${index}`)?.commentBefore ?? '';

  return (
    <article className="step-card" data-step-index={index}>
      <header className="step-card-header">
        <strong title={title}>{truncate(title, 40)}</strong>
        <span className="step-card-actions">
          <button
            type="button"
            aria-label={`Move ${title} up`}
            disabled={index === 0}
            onClick={() => onApply((d) => d.moveStep(index, index - 1))}
          >
            ▲
          </button>
          <button
            type="button"
            aria-label={`Move ${title} down`}
            disabled={index === count - 1}
            onClick={() => onApply((d) => d.moveStep(index, index + 1))}
          >
            ▼
          </button>
          <button
            type="button"
            aria-label={`Duplicate ${title}`}
            onClick={() => onApply((d) => d.duplicateStep(index))}
          >
            ⧉
          </button>
          <button
            type="button"
            aria-label={`Remove ${title}`}
            onClick={() => onApply((d) => d.removeStep(index))}
          >
            ✕
          </button>
        </span>
      </header>

      {STEP_FIELDS.map((field) => (
        <StepField
          key={field.key}
          doc={doc}
          stepPath={`steps.${index}`}
          fieldKey={field.key}
          label={field.label}
          multiline={field.multiline}
          onApply={onApply}
        />
      ))}

      <label className="step-field">
        <span>Step note (comment)</span>
        <textarea
          key={`note-${index}-${note}`}
          rows={1}
          defaultValue={note}
          placeholder="Comment above this step…"
          onBlur={(event) => {
            const value = event.target.value;
            if (value === note) return;
            onApply((d) =>
              d.setComment(`steps.${index}`, {
                before: value.trim().length > 0 ? value : null,
              }),
            );
          }}
        />
      </label>
    </article>
  );
}

interface StepFieldProps {
  doc: PipelineDocument;
  stepPath: string;
  fieldKey: string;
  label: string;
  multiline: boolean;
  onApply: (mutate: (doc: PipelineDocument) => void) => void;
}

function StepField({ doc, stepPath, fieldKey, label, multiline, onApply }: StepFieldProps) {
  const path = `${stepPath}.${fieldKey}`;
  const exists = doc.has(path);
  const current = exists ? readString(doc, path) : undefined;
  const tag = multiline ? 'textarea' : 'input';

  return (
    <label className="step-field">
      <span>{label}</span>
      {createElement(tag, {
        key: `${path}-${current ?? ''}`,
        ...(multiline ? { rows: 2 } : {}),
        defaultValue: current ?? '',
        disabled: !exists,
        placeholder: exists ? '' : '(not set)',
        onBlur: (event: { target: { value: string } }) => {
          const value = event.target.value;
          if (!exists || value === current) return;
          onApply((d) => d.setValue(path, value));
        },
      })}
    </label>
  );
}

function readString(doc: PipelineDocument, path: string): string | undefined {
  if (!doc.has(path)) return undefined;
  const value = doc.getValue(path);
  if (typeof value === 'string') return value;
  if (value === null || value === undefined) return '';
  return JSON.stringify(value);
}

function truncate(text: string, max: number): string {
  return text.length <= max ? text : `${text.slice(0, max - 1)}…`;
}