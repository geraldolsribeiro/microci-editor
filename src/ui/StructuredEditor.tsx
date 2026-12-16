/**
 * Structured editor pane: typed controls for the selected step (driven by
 * the pipeline schema) plus document-level fields. Unknown keys are shown
 * read-only and are never dropped (spec: unknown fields preserved).
 */

import { useEffect, useMemo, useRef } from 'react';

import type { PipelineDocument } from '../engine/index.js';
import { PLUGIN_CATALOG, PLUGIN_NAMES } from '../generated/plugin-catalog.js';
import {
  type FieldDescriptor,
  DOCUMENT_FIELD_DESCRIPTORS,
  STEP_FIELD_DESCRIPTORS,
  describePluginFields,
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

  // ---- plugin selection -------------------------------------------------

  const pluginPath = `steps.${selectedStep ?? 0}.plugin`;
  const hasPlugin = selectedStep !== null && doc.has(pluginPath);
  const pluginNameValue = hasPlugin ? doc.getValue(`${pluginPath}.name`) : undefined;
  const currentPlugin = typeof pluginNameValue === 'string' ? pluginNameValue : '';
  const catalogEntry = PLUGIN_CATALOG.find((entry) => entry.name === currentPlugin);

  const pluginFields: FieldDescriptor[] = catalogEntry
    ? describePluginFields(catalogEntry.fields)
    : [];

  // Keys of the plugin mapping the catalog does not describe (unknown plugin,
  // or extra keys on a known plugin). Rendered as editable controls when the
  // value type is supported, so free-form keys stay reachable.
  const pluginExtraFields: FieldDescriptor[] = [];
  const pluginValue = hasPlugin ? doc.getValue(pluginPath) : undefined;
  if (typeof pluginValue === 'object' && pluginValue !== null && !Array.isArray(pluginValue)) {
    const covered = new Set(['name', ...pluginFields.map((field) => field.key)]);
    for (const [key, value] of Object.entries(pluginValue as Record<string, unknown>)) {
      if (covered.has(key)) continue;
      pluginExtraFields.push({
        key,
        label: key,
        kind: kindForValue(value),
      });
    }
  }

  const selectPlugin = (name: string) => {
    onApply((d) => {
      if (name === '') {
        if (d.has(pluginPath)) d.removeKey(pluginPath);
        return;
      }
      if (!d.has(pluginPath)) d.setOrCreate(pluginPath, {});
      d.setOrCreate(`${pluginPath}.name`, name);
    });
  };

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
            <div className="flex flex-col gap-1">
              <Label htmlFor={`prop-plugin-${selectedStep}`} className="text-xs text-muted-foreground">
                Plugin
              </Label>
              <select
                id={`prop-plugin-${selectedStep}`}
                value={currentPlugin}
                onChange={(event) => selectPlugin(event.target.value)}
                className="h-8 w-full rounded-md border border-input bg-transparent px-2 text-sm shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
              >
                <option value="">(no plugin)</option>
                {PLUGIN_NAMES.map((name) => (
                  <option key={name} value={name}>
                    {name}
                  </option>
                ))}
                {currentPlugin !== '' && !PLUGIN_NAMES.includes(currentPlugin) && (
                  <option value={currentPlugin}>{currentPlugin} (custom)</option>
                )}
              </select>
              <p className="text-xs text-muted-foreground">
                {catalogEntry
                  ? `${catalogEntry.name} plugin fields below.`
                  : hasPlugin
                    ? currentPlugin === ''
                      ? 'Plugin name is missing — pick one above (schema requires it).'
                      : `Unknown plugin "${currentPlugin}": extra keys stay editable below.`
                    : 'No plugin set — microCI rejects steps without a plugin.'}
              </p>
            </div>

            {pluginFields.map((field) => (
              <PropertyControl
                key={field.key}
                field={field}
                doc={doc}
                path={`${pluginPath}.${field.key}`}
                onApply={onApply}
              />
            ))}

            {pluginExtraFields.map((field) => (
              <PropertyControl
                key={`extra-${field.key}`}
                field={field}
                doc={doc}
                path={`${pluginPath}.${field.key}`}
                onApply={onApply}
              />
            ))}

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

/** Best-effort control kind for a free-form (unknown) plugin value. */
function kindForValue(value: unknown): FieldDescriptor['kind'] {
  if (typeof value === 'boolean') return 'boolean';
  if (typeof value === 'number') return 'number';
  if (Array.isArray(value)) return 'list';
  if (typeof value === 'object' && value !== null) return 'object';
  return 'text';
}