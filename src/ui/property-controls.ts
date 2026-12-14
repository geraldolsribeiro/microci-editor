/**
 * Schema-driven property control descriptors (spec: typed property
 * controls). Pure functions so they are testable without a DOM; the React
 * side (`PropertyControl.tsx`) renders the matching input.
 */

import type { PluginFieldDescriptor } from '../generated/plugin-catalog.js';

export type ControlKind =
  | 'text'
  | 'multiline'
  | 'number'
  | 'boolean'
  | 'enum'
  | 'list'
  | 'map'
  | 'object'
  | 'unsupported';

export interface FieldDescriptor {
  key: string;
  label: string;
  kind: ControlKind;
  /** Enum values when the schema constrains them. */
  enumValues?: string[];
  description?: string;
}

/** String fields rendered as multiline textareas. */
const MULTILINE_FIELDS = new Set(['description', 'run', 'sh', 'bash']);

function humanize(key: string): string {
  return key
    .replace(/_/g, ' ')
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/^./, (first) => first.toUpperCase());
}

/**
 * Map a JSON-schema type (and the field key, for multiline hints) to a
 * control kind. Unknown/complex types degrade to `object` (read-only).
 */
export function controlKindFor(key: string, type: string | undefined, enumValues?: string[]): ControlKind {
  if (enumValues !== undefined && enumValues.length > 0) return 'enum';
  switch (type) {
    case 'string':
      return MULTILINE_FIELDS.has(key) ? 'multiline' : 'text';
    case 'number':
    case 'integer':
      return 'number';
    case 'boolean':
      return 'boolean';
    case 'array':
      return 'list';
    case 'object':
      return 'object';
    default:
      return 'unsupported';
  }
}

export interface SchemaStepField {
  key: string;
  type?: string;
  enum?: string[];
  description?: string;
}

/** Build descriptors for the fields a step declares in the schema. */
export function describeStepFields(fields: readonly SchemaStepField[]): FieldDescriptor[] {
  return fields.map((field) => ({
    key: field.key,
    label: humanize(field.key),
    kind: controlKindFor(field.key, field.type, field.enum),
    ...(field.enum !== undefined ? { enumValues: field.enum } : {}),
    ...(field.description !== undefined ? { description: field.description } : {}),
  }));
}

/** The step fields the editor knows about, derived from the schema. */
export const STEP_FIELD_DESCRIPTORS: FieldDescriptor[] = describeStepFields([
  { key: 'name', type: 'string', description: 'Step name shown in logs and the editor.' },
  { key: 'description', type: 'string' },
  { key: 'run', type: 'string' },
  { key: 'sh', type: 'string' },
  { key: 'bash', type: 'string' },
  { key: 'run_as', type: 'string' },
  { key: 'only', type: 'string' },
  { key: 'network', type: 'string' },
  { key: 'docker', type: 'string' },
]);

/** Root-level fields the editor edits structurally. */
export const DOCUMENT_FIELD_DESCRIPTORS: FieldDescriptor[] = [
  ...describeStepFields([
    { key: 'microciVersion', type: 'string' },
    { key: 'docker', type: 'string', description: 'Default Docker image for every step.' },
  ]),
  { key: 'envs', label: 'Envs', kind: 'map', description: 'Environment variables shared by all steps.' },
];

// ---- plugin catalog mapping ----

/** Map a generated catalog field kind onto an editor control kind. */
export function pluginFieldControlKind(kind: PluginFieldDescriptor['kind']): ControlKind {
  switch (kind) {
    case 'text':
      return 'text';
    case 'multiline':
      return 'multiline';
    case 'boolean':
      return 'boolean';
    case 'number':
      return 'number';
    case 'string-list':
      return 'list';
    case 'freeform':
      return 'object';
  }
}

/** Build descriptors for the editable fields of one catalog plugin. */
export function describePluginFields(
  fields: readonly PluginFieldDescriptor[],
): FieldDescriptor[] {
  return fields.map((field) => ({
    key: field.key,
    label: field.label,
    kind: pluginFieldControlKind(field.kind),
    ...(field.description !== undefined ? { description: field.description } : {}),
  }));
}

export type ValuePresence = 'absent' | 'null' | 'present';

/** Classify a raw value for the absent/null/empty distinction. */
export function presenceOf(exists: boolean, value: unknown): ValuePresence {
  if (!exists) return 'absent';
  if (value === null) return 'null';
  return 'present';
}