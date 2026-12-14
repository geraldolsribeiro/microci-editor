/**
 * YAML file import helpers (standalone mode, spec Phase D). Pure and
 * DOM-free apart from the standard `File`/`Blob` shapes so the rules are
 * unit-testable: size cap, YAML-only extensions, and readable text.
 */

/** Maximum import size; matches the engine's parse limit (2 MiB). */
export const MAX_IMPORT_BYTES = 2 * 1024 * 1024;

const YAML_EXTENSIONS = ['.yml', '.yaml'];

export interface ImportSuccess {
  ok: true;
  /** File name without any directory components. */
  filename: string;
  source: string;
}

export interface ImportFailure {
  ok: false;
  error: string;
}

export type ImportResult = ImportSuccess | ImportFailure;

/** Base name of a path or file name, without directories. */
export function baseName(name: string): string {
  const trimmed = name.replace(/[/\\]+/g, '/').replace(/\/+$/, '');
  const parts = trimmed.split('/');
  return parts[parts.length - 1] ?? name;
}

export function isYamlFilename(name: string): boolean {
  const base = baseName(name).toLowerCase();
  return YAML_EXTENSIONS.some((ext) => base.endsWith(ext));
}

/** Minimal `File` shape used by the import rules (testable without a DOM). */
export interface ImportableFile {
  readonly name: string;
  readonly size: number;
  text(): Promise<string>;
}

/**
 * Validate and read an imported YAML file. Rejects non-YAML extensions and
 * files larger than `MAX_IMPORT_BYTES` before reading any content.
 */
export async function readYamlFile(file: ImportableFile): Promise<ImportResult> {
  const filename = baseName(file.name);
  if (!isYamlFilename(filename)) {
    return { ok: false, error: `"${filename}" is not a YAML file (expected .yml or .yaml).` };
  }
  if (file.size > MAX_IMPORT_BYTES) {
    const mb = (MAX_IMPORT_BYTES / (1024 * 1024)).toFixed(0);
    return { ok: false, error: `"${filename}" is larger than the ${mb} MB limit.` };
  }
  let source: string;
  try {
    source = await file.text();
  } catch {
    return { ok: false, error: `"${filename}" could not be read.` };
  }
  if (source.trim() === '') {
    return { ok: false, error: `"${filename}" is empty.` };
  }
  return { ok: true, filename, source };
}