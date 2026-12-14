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

  if (field.kind === 'list' && Array.isArray(value)) {
    return <ListControl id={id} field={field} doc={doc} path={path} onApply={onApply} />;
  }

  if (field.kind === 'map' && isPlainRecord(value)) {
    return <MapControl id={id} field={field} doc={doc} path={path} onApply={onApply} />;
  }

  // Non-conforming value types are shown read-only; the YAML editor remains
  // the source of truth so nothing is ever dropped silently.
  if (
    field.kind !== 'text' &&
    field.kind !== 'boolean' &&
    field.kind !== 'number' &&
    typeof value !== 'string'
  ) {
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

  if (field.kind === 'number' && (typeof value === 'number' || typeof value === 'string')) {
    return (
      <NumberInput
        id={id}
        value={value}
        onCommit={(next) => {
          if (next === value) return;
          onApply((d) => d.setValue(path, next));
        }}
      />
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

/** Numeric input tolerant of string-encoded numbers in the source. */
function NumberInput({
  id,
  value,
  onCommit,
}: {
  id: string;
  value: number | string;
  onCommit: (next: number | string) => void;
}) {
  return (
    <Input
      key={`${id}-${value}`}
      id={id}
      inputMode="decimal"
      defaultValue={String(value)}
      onBlur={(event) => {
        const text = event.target.value;
        if (text.trim().length === 0) {
          onCommit('');
          return;
        }
        const parsed = Number(text);
        onCommit(Number.isNaN(parsed) ? text : parsed);
      }}
      className="text-sm"
    />
  );
}

/** Editable list of strings (YAML sequence of scalars). */
function ListControl({
  id,
  field,
  doc,
  path,
  onApply,
}: ScalarInputProps) {
  const value = doc.getValue(path);
  const items = Array.isArray(value) ? (value as unknown[]) : [];

  const commitItems = (next: unknown[]) => {
    onApply((d) => d.setValue(path, next));
  };

  return (
    <div className="flex flex-col gap-1">
      {items.map((item, index) => (
        <div key={`${path}-${index}`} className="flex items-center gap-1">
          <Input
            id={items.length > 0 ? `${id}-${index}` : id}
            aria-label={`${field.label} item ${index + 1}`}
            defaultValue={typeof item === 'string' ? item : JSON.stringify(item)}
            readOnly={typeof item !== 'string'}
            onBlur={(event) => {
              const next = [...items];
              next[index] = event.target.value;
              commitItems(next);
            }}
            className="h-8 text-sm"
          />
          <Button
            size="sm"
            variant="ghost"
            aria-label={`Remove ${field.label} item ${index + 1}`}
            title="Remove this item"
            onClick={() => commitItems(items.filter((_, i) => i !== index))}
          >
            ×
          </Button>
        </div>
      ))}
      <Button
        size="sm"
        variant="outline"
        onClick={() => commitItems([...items.map((item) => (typeof item === 'string' ? item : '')), ''])}
      >
        + Add item
      </Button>
    </div>
  );
}

/** Editable mapping of scalar values (e.g. envs), one row per key. */
function MapControl({ id, field, doc, path, onApply }: ScalarInputProps) {
  const value = doc.getValue(path);
  const record = isPlainRecord(value) ? value : {};
  const entries = Object.entries(record);
  const [newKey, setNewKey] = useState('');

  const addKey = () => {
    const key = newKey.trim();
    if (key.length === 0 || key in record) return;
    setNewKey('');
    onApply((d) => d.setOrCreate(`${path}.${key}`, ''));
  };

  return (
    <div className="flex flex-col gap-1">
      {entries.map(([key, entryValue]) => {
        const scalar = entryValue === null || ['string', 'number', 'boolean'].includes(typeof entryValue);
        return (
          <div key={`${path}.${key}`} className="flex items-center gap-1">
            <span className="w-28 shrink-0 truncate font-mono text-xs text-muted-foreground" title={key}>
              {key}
            </span>
            <Input
              id={`${id}.${key}`}
              aria-label={`${field.label} ${key}`}
              defaultValue={scalar ? String(entryValue) : JSON.stringify(entryValue)}
              readOnly={!scalar}
              onBlur={(event) => {
                const next = event.target.value;
                if (next === String(entryValue)) return;
                onApply((d) => d.setValue(`${path}.${key}`, next));
              }}
              className="h-8 text-sm"
            />
            <Button
              size="sm"
              variant="ghost"
              aria-label={`Remove ${field.label} entry ${key}`}
              title="Remove this entry"
              onClick={() => onApply((d) => d.removeKey(`${path}.${key}`))}
            >
              ×
            </Button>
          </div>
        );
      })}
      <div className="flex items-center gap-1">
        <Input
          id={`${id}.new-key`}
          aria-label={`New ${field.label} key`}
          value={newKey}
          onChange={(event) => setNewKey(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') addKey();
          }}
          placeholder="new key…"
          className="h-8 text-sm"
        />
        <Button size="sm" variant="outline" onClick={addKey}>
          + Add
        </Button>
      </div>
    </div>
  );
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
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