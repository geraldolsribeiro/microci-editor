import Ajv2020 from 'ajv/dist/2020.js';
import type { ErrorObject, ValidateFunction } from 'ajv';

import type { PipelineDocument, ValidationIssue } from '../engine/index.js';

import schema from '../../schema/microci-pipeline.schema.json';

let cachedValidator: ValidateFunction | null = null;

function getValidator(): ValidateFunction {
  cachedValidator ??= new Ajv2020({ allErrors: true }).compile(schema);
  return cachedValidator;
}

/**
 * Validate a parsed document against the microCI pipeline schema.
 * Returns one issue per schema violation; an empty array means the
 * document is valid (or empty documents are handled by the caller).
 */
export function validatePipeline(document: PipelineDocument): ValidationIssue[] {
  const plain = document.toPlain();
  if (plain === null) return [];
  const validate = getValidator();
  if (validate(plain)) return [];
  return (validate.errors ?? []).map(toIssue);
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