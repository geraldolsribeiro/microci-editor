import { useState } from 'react';

import { ArrowDown, ArrowUp, ChevronRight, Copy, Plus, Trash2 } from 'lucide-react';

import type { PipelineDocument } from '../engine/index.js';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardAction,
  CardContent,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';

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
      <div className="mt-2 flex flex-col items-start gap-2 rounded-lg border border-dashed p-4 text-sm text-muted-foreground">
        <p>No steps defined.</p>
        <Button size="sm" variant="outline" onClick={() => onApply(addFirstStep)}>
          <Plus aria-hidden /> Add first step
        </Button>
      </div>
    );
  }

  return (
    <div className="mt-2 flex flex-col gap-3">
      {steps.map((step) => (
        <StepCard
          key={step.index}
          doc={doc}
          index={step.index}
          count={steps.length}
          onApply={onApply}
        />
      ))}
      <Button
        size="sm"
        variant="outline"
        className="self-start"
        onClick={() =>
          onApply((d) => d.addStep({ name: 'new-step', run: 'echo TODO' }))
        }
      >
        <Plus aria-hidden /> Add step
      </Button>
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
  // Steps start collapsed; the user expands the ones they want to edit.
  const [open, setOpen] = useState(false);

  return (
    <Card size="sm">
      <CardHeader>
        <CardTitle className="truncate text-sm" title={title}>
          <button
            type="button"
            className="flex w-full items-center gap-1.5 text-left"
            aria-expanded={open}
            onClick={() => setOpen((value) => !value)}
          >
            <ChevronRight
              className={`size-4 shrink-0 text-muted-foreground transition-transform ${open ? 'rotate-90' : ''}`}
              aria-hidden
            />
            <span className="truncate">{truncate(title, 40)}</span>
          </button>
        </CardTitle>
        <CardAction className="flex gap-0.5">
          <Button
            size="icon-xs"
            variant="ghost"
            aria-label={`Move ${title} up`}
            disabled={index === 0}
            onClick={() => onApply((d) => d.moveStep(index, index - 1))}
          >
            <ArrowUp aria-hidden />
          </Button>
          <Button
            size="icon-xs"
            variant="ghost"
            aria-label={`Move ${title} down`}
            disabled={index === count - 1}
            onClick={() => onApply((d) => d.moveStep(index, index + 1))}
          >
            <ArrowDown aria-hidden />
          </Button>
          <Button
            size="icon-xs"
            variant="ghost"
            aria-label={`Duplicate ${title}`}
            onClick={() => onApply((d) => d.duplicateStep(index))}
          >
            <Copy aria-hidden />
          </Button>
          <Button
            size="icon-xs"
            variant="ghost"
            aria-label={`Remove ${title}`}
            onClick={() => onApply((d) => d.removeStep(index))}
          >
            <Trash2 className="text-destructive" aria-hidden />
          </Button>
        </CardAction>
      </CardHeader>
      {open && (
        <CardContent className="flex flex-col gap-2">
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

        <div className="flex flex-col gap-1">
          <Label htmlFor={`step-note-${index}`} className="text-xs text-muted-foreground">
            Step note (comment)
          </Label>
          <Textarea
            key={`note-${index}-${note}`}
            id={`step-note-${index}`}
            rows={1}
            defaultValue={note}
            placeholder="Comment above this step…"
            className="min-h-7 text-sm"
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
          </div>
        </CardContent>
      )}
    </Card>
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
  const id = path.replaceAll('.', '-');
  const fieldProps = {
    id,
    key: `${path}-${current ?? ''}`,
    defaultValue: current ?? '',
    disabled: !exists,
    placeholder: exists ? '' : '(not set)',
    className: 'text-sm',
    onBlur: (event: { target: { value: string } }) => {
      const value = event.target.value;
      if (!exists || value === current) return;
      onApply((d) => d.setValue(path, value));
    },
  };

  return (
    <div className="flex flex-col gap-1">
      <Label htmlFor={id} className="text-xs text-muted-foreground">
        {label}
      </Label>
      {multiline ? (
        <Textarea rows={2} {...fieldProps} />
      ) : (
        <Input {...fieldProps} />
      )}
    </div>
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