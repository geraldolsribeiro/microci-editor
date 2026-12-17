import type { ErrorObject } from 'ajv';

import type { PipelineDocument, ValidationIssue } from '../engine/index.js';

// Precompiled standalone validator (no runtime code generation, CSP-safe).
// Regenerate with `npm run compile-schema` after schema changes.
import { validate } from '../generated/pipeline-validator.js';

/**
 * Validate a parsed document against the microCI pipeline schema.
 * Returns one issue per schema violation; an empty array means the
 * document is valid (or empty documents are handled by the caller).
 */
export function validatePipeline(document: PipelineDocument): ValidationIssue[] {
  const plain = document.toPlain();
  if (plain === null) return [];
  if (validate(plain)) return [];
  return (validate.errors ?? []).map(toIssue);
}

/**
 * Warn about step names shared by two or more steps. Official templates
 * (e.g. fetch) reuse names on purpose, so duplicated names are a warning,
 * not a schema error.
 */
export function duplicateStepNameWarnings(
  document: PipelineDocument,
): string[] {
  const occurrences = new Map<string, number[]>();
  for (const step of document.getSteps()) {
    const name = step.name;
    if (name === undefined || name === '') continue;
    const seen = occurrences.get(name);
    if (seen) seen.push(step.index + 1);
    else occurrences.set(name, [step.index + 1]);
  }
  const warnings: string[] = [];
  for (const [name, indices] of occurrences) {
    if (indices.length > 1) {
      warnings.push(
        `Duplicate step name "${name}" used in steps ${indices.join(', ')}.`,
      );
    }
  }
  return warnings;
}

function toIssue(error: ErrorObject): ValidationIssue {
  const path = error.instancePath.replace(/^\//, '').replaceAll('/', '.');
  return {
    path,
    code: error.keyword,
    message: describe(error),
  };
}

function describe(error: ErrorObject): string {
  if (error.keyword === 'required' && typeof error.params.missingProperty === 'string') {
    return `Missing required property "${error.params.missingProperty}".`;
  }
  if (error.keyword === 'type') {
    const schema = error.schema as { type?: unknown } | undefined;
    const expected = Array.isArray(error.schema)
      ? (error.schema as unknown[]).join(' or ')
      : String(schema?.type ?? error.schema);
    return `Expected ${expected}.`;
  }
  if (error.keyword === 'minLength') {
    return 'Must not be empty.';
  }
  return error.message ?? 'Invalid value.';
}