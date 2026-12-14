/**
 * Structured editor pane: typed controls for the selected step (driven by
 * the pipeline schema) plus document-level fields. Unknown keys are shown
 * read-only and are never dropped (spec: unknown fields preserved).
 */

import { useEffect, useMemo, useRef } from 'react';

import type { PipelineDocument } from '../engine/index.js';
import {
  DOCUMENT_FIELD_DESCRIPTORS,
  STEP_FIELD_DESCRIPTORS,
} from './property-controls.js';
import { PropertyControl, UnknownFieldRow } from './PropertyControl.js';
import { Badge } from '@/components/ui/badge';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';

interface StructuredEditorProps {
  document: PipelineDocument;
  selectedStep: number | null;
  onApply: (mutate: (doc: PipelineDocument) => void) => void;
}

export function StructuredEditor({ document: doc, selectedStep, onApply }: StructuredEditorProps) {
  const plain = useMemo(() => doc.toPlain(), [doc]);
  const plainRecord =
    typeof plain === 'object' && plain !== null
      ? (plain as Record<string, unknown>)
      : null;

  const knownKeys = useMemo(
    () => new Set([...STEP_FIELD_DESCRIPTORS.map((f) => f.key), 'ssh', 'plugin']),
    [],
  );
  const knownRootKeys = useMemo(
    () => new Set([...DOCUMENT_FIELD_DESCRIPTORS.map((f) => f.key), 'steps']),
    [],
  );

  const steps = Array.isArray(plainRecord?.steps)
    ? (plainRecord.steps as Record<string, unknown>[])
    : [];
  const step = selectedStep !== null ? steps[selectedStep] : undefined;
  const stepName =
    selectedStep !== null
      ? (doc.getSteps()[selectedStep]?.name ?? '(unnamed step)')
      : '';

  const stepNote =
    selectedStep !== null
      ? (doc.getComment(`steps.${selectedStep}`)?.commentBefore ?? '')
      : '';

  // Scroll alignment: when the selection changes (from this pane or another),
  // bring the step section into view.
  const stepSectionRef = useRef<HTMLElement | null>(null);
  useEffect(() => {
    if (selectedStep === null) return;
    stepSectionRef.current?.scrollIntoView({ block: 'nearest' });
  }, [selectedStep]);

  return (
    <div className="flex min-h-0 flex-col gap-4" aria-label="Structured editor">
      <section className="flex flex-col gap-2">
        <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
          Document
        </p>
        {DOCUMENT_FIELD_DESCRIPTORS.map((field) => (
          <PropertyControl
            key={field.key}
            field={field}
            doc={doc}
            path={field.key}
            onApply={onApply}
          />
        ))}
        {plainRecord !== null && unknownRootEntries(plainRecord, knownRootKeys).map(([key, value]) => (
          <UnknownFieldRow key={key} keyName={key} value={value} />
        ))}
      </section>

      <section
        ref={stepSectionRef}
        className="flex flex-col gap-2"
        aria-label="Step properties"
      >
        <div className="flex items-center gap-2">
          <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
            Step
          </p>
          {selectedStep !== null && (
            <Badge variant="secondary" className="max-w-40 truncate">
              {selectedStep + 1}. {stepName}
            </Badge>
          )}
        </div>

        {selectedStep === null || step === undefined ? (
          <p className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">
            Select a step in the pipeline list to edit its properties.
          </p>
        ) : (
          <>
            {STEP_FIELD_DESCRIPTORS.map((field) => (
              <PropertyControl
                key={field.key}
                field={field}
                doc={doc}
                path={`steps.${selectedStep}.${field.key}`}
                onApply={onApply}
              />
            ))}

            <div className="flex flex-col gap-1">
              <Label htmlFor={`step-note-${selectedStep}`} className="text-xs text-muted-foreground">
                Step note (comment)
              </Label>
              <Textarea
                key={`note-${selectedStep}-${stepNote}`}
                id={`step-note-${selectedStep}`}
                rows={1}
                defaultValue={stepNote}
                placeholder="Comment above this step…"
                className="min-h-7 text-sm"
                onBlur={(event) => {
                  const value = event.target.value;
                  if (value === stepNote) return;
                  onApply((d) =>
                    d.setComment(`steps.${selectedStep}`, {
                      before: value.trim().length > 0 ? value : null,
                    }),
                  );
                }}
              />
            </div>

            {unknownStepEntries(step, knownKeys).map(([key, value]) => (
              <UnknownFieldRow key={key} keyName={key} value={value} />
            ))}
          </>
        )}
      </section>
    </div>
  );
}

function unknownRootEntries(
  plain: unknown,
  known: Set<string>,
): [string, unknown][] {
  if (typeof plain !== 'object' || plain === null) return [];
  return Object.entries(plain as Record<string, unknown>).filter(
    ([key]) => !known.has(key),
  );
}

function unknownStepEntries(
  step: Record<string, unknown>,
  known: Set<string>,
): [string, unknown][] {
  return Object.entries(step).filter(([key]) => !known.has(key));
}