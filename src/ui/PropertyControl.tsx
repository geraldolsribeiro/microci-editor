/**
 * Typed property control (spec: Phase C). Renders one schema-driven input
 * with an explicit presence model:
 *
 * - **absent** — the key is not in the YAML; the control is disabled and
 *   offers a "Set" affordance that creates it.
 * - **null** — the key exists with a null value; shown distinctly and can
 *   be given a value or removed entirely.
 * - **present** — the key exists with a value (possibly empty string).
 */

import { useState } from 'react';

import type { PipelineDocument } from '../engine/index.js';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { type FieldDescriptor, type ValuePresence, presenceOf } from './property-controls.js';

interface PropertyControlProps {
  field: FieldDescriptor;
  doc: PipelineDocument;
  path: string;
  onApply: (mutate: (doc: PipelineDocument) => void) => void;
}

export function PropertyControl({ field, doc, path, onApply }: PropertyControlProps) {
  const exists = doc.has(path);
  const raw = exists ? doc.getValue(path) : undefined;
  const presence: ValuePresence = presenceOf(exists, raw);
  const inputId = `prop-${path.replaceAll('.', '-')}`;

  if (presence === 'absent') {
    return (
      <div className="flex flex-col gap-1">
        <Label htmlFor={inputId} className="text-xs text-muted-foreground">
          {field.label}
        </Label>
        <div className="flex items-center gap-2">
          <Input
            id={inputId}
            disabled
            placeholder="(not set)"
            className="text-sm"
          />
          <Button
            size="sm"
            variant="outline"
            onClick={() => onApply((d) => d.setOrCreate(path, ''))}
          >
            Set
          </Button>
        </div>
      </div>
    );
  }

  if (presence === 'null') {
    return (
      <div className="flex flex-col gap-1">
        <div className="flex items-center gap-2">
          <Label htmlFor={inputId} className="text-xs text-muted-foreground">
            {field.label}
          </Label>
          <Badge variant="outline" className="text-[10px]">null</Badge>
        </div>
        <div className="flex items-center gap-2">
          <ScalarInput
            id={inputId}
            field={field}
            doc={doc}
            path={path}
            onApply={onApply}
          />
          <Button
            size="sm"
            variant="ghost"
            aria-label={`Remove ${field.label}`}
            title="Remove the key entirely"
            onClick={() => onApply((d) => d.removeKey(path))}
          >
            Unset
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-1">
      <Label htmlFor={inputId} className="text-xs text-muted-foreground">
        {field.label}
      </Label>
      <ScalarInput
        id={inputId}
        field={field}
        doc={doc}
        path={path}
        onApply={onApply}
      />
    </div>
  );
}

interface ScalarInputProps {
  id: string;
  field: FieldDescriptor;
  doc: PipelineDocument;
  path: string;
  onApply: (mutate: (doc: PipelineDocument) => void) => void;
}

/** The actual input for a present (non-absent) value. */
function ScalarInput({ id, field, doc, path, onApply }: ScalarInputProps) {
  const value = doc.getValue(path);

  // Non-conforming value types are shown read-only; the YAML editor remains
  // the source of truth so nothing is ever dropped silently.
  if (field.kind !== 'text' && field.kind !== 'boolean' && typeof value !== 'string') {
    return (
      <div className="flex items-center gap-2">
        <Input
          id={id}
          readOnly
          value={JSON.stringify(value)}
          className="text-sm"
          title="Non-string value; edit it in the YAML source"
        />
      </div>
    );
  }

  const commitString = (next: string) => {
    if (next === value) return;
    onApply((d) => d.setValue(path, next));
  };

  if (field.kind === 'multiline') {
    return (
      <Textarea
        key={`${path}-${value}`}
        id={id}
        rows={2}
        defaultValue={typeof value === 'string' ? value : ''}
        onBlur={(event) => commitString(event.target.value)}
        className="text-sm"
      />
    );
  }

  if (field.kind === 'boolean') {
    const current = typeof value === 'boolean' ? value : false;
    return (
      <input
        key={`${path}-${current}`}
        id={id}
        type="checkbox"
        defaultChecked={current}
        onChange={(event) => {
          const next = event.target.checked;
          if (next !== value) onApply((d) => d.setValue(path, next));
        }}
        className="size-4 accent-primary"
      />
    );
  }

  if (field.kind === 'enum' && field.enumValues !== undefined) {
    return (
      <select
        key={`${path}-${value}`}
        id={id}
        defaultValue={typeof value === 'string' ? value : ''}
        onChange={(event) => commitString(event.target.value)}
        className="h-8 w-full rounded-md border border-input bg-transparent px-2 text-sm"
      >
        <option value="" disabled>
          (choose)
        </option>
        {field.enumValues.map((option) => (
          <option key={option} value={option}>
            {option}
          </option>
        ))}
      </select>
    );
  }

  return (
    <Input
      key={`${path}-${value}`}
      id={id}
      defaultValue={typeof value === 'string' ? value : ''}
      onBlur={(event) => commitString(event.target.value)}
      className="text-sm"
    />
  );
}

/** Read-only rendering of keys the schema does not know about. */
export function UnknownFieldRow({ keyName, value }: { keyName: string; value: unknown }) {
  const [expanded, setExpanded] = useState(false);
  const display =
    typeof value === 'string'
      ? value
      : JSON.stringify(value) ?? String(value);
  return (
    <div className="flex flex-col gap-0.5">
      <button
        type="button"
        className="flex items-center gap-1 text-left text-xs text-muted-foreground hover:text-foreground"
        aria-expanded={expanded}
        onClick={() => setExpanded((prev) => !prev)}
      >
        <span className="font-mono">{keyName}</span>
        <span className="truncate font-mono">
          {expanded ? '' : truncate(display, 48)}
        </span>
      </button>
      {expanded && (
        <pre className="overflow-x-auto rounded bg-muted p-2 font-mono text-xs">
          {JSON.stringify(value, null, 2)}
        </pre>
      )}
    </div>
  );
}

function truncate(text: string, max: number): string {
  return text.length <= max ? text : `${text.slice(0, max - 1)}…`;
}