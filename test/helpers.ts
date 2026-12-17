import { readFileSync } from 'node:fs';

import { PipelineDocumentImpl, type PipelineDocument } from '../src/engine/document.js';
import { PipelineParseError, PathNotFoundError, OperationError } from '../src/engine/errors.js';

export function readFixture(name: string): string {
  const url = new URL(`./fixtures/${name}`, import.meta.url);
  return readFileSync(url, 'utf8');
}

/** Read a real-world file from the repository root (e.g. `.microCI.yml`). */
export function readRepoFile(name: string): string {
  const url = new URL(`../${name}`, import.meta.url);
  return readFileSync(url, 'utf8');
}

export function parseFixture(name: string): PipelineDocument {
  const result = PipelineDocumentImpl.parse(readFixture(name));
  if (!result.ok) {
    throw new Error(`Fixture ${name} failed to parse: ${result.error.message}`);
  }
  return result.document;
}

export { PipelineDocumentImpl, PipelineParseError, PathNotFoundError, OperationError };