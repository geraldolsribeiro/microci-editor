/**
 * YAML path parsing for the microCI editor engine.
 *
 * Paths address nodes inside a YAML document with a compact string syntax:
 *
 * - `steps.0.name` — dot-separated keys and sequence indices
 * - `steps[2].run` — bracket notation for indices (equivalent to `steps.2.run`)
 * - `steps."plugin.items".docker` — quoted segments for names containing dots
 * - `"a.b"."c"` — quoted keys anywhere; backslash escapes apply inside quotes
 *
 * The empty path `''` addresses the document root.
 */

export type PathSegment =
  | { readonly type: 'key'; readonly name: string }
  | { readonly type: 'index'; readonly index: number };

/** Raised when a path string cannot be parsed. */
export class PathParseError extends Error {
  override readonly name = 'PathParseError';

  constructor(
    readonly path: string,
    reason: string,
    readonly position: number,
  ) {
    super(`Invalid YAML path "${path}" at position ${position}: ${reason}`);
  }
}

const SPECIAL_CHARS = new Set(['.', '[', ']', '"', "'"]);

/**
 * Parses a YAML path into its segments.
 *
 * @throws {PathParseError} if the path string is malformed.
 */
export function parsePath(path: string): readonly PathSegment[] {
  if (path === '') {
    return [];
  }

  const segments: PathSegment[] = [];
  let i = 0;

  if (path[0] === '.') {
    throw new PathParseError(path, 'path cannot start with "."', 0);
  }

  while (i < path.length) {
    const char = path[i];
    if (char === undefined) break;

    if (char === '[') {
      const end = path.indexOf(']', i);
      if (end === -1) {
        throw new PathParseError(path, 'unterminated "["', i);
      }
      const body = path.slice(i + 1, end);
      if (!/^\d+$/.test(body)) {
        throw new PathParseError(path, `"${body}" is not a sequence index`, i);
      }
      segments.push({ type: 'index', index: Number.parseInt(body, 10) });
      i = end + 1;
      continue;
    }

    if (char === '.') {
      if (i + 1 >= path.length) {
        throw new PathParseError(path, 'path cannot end with "."', i);
      }
      if (path[i + 1] === '.') {
        throw new PathParseError(path, 'empty path segment', i + 1);
      }
      i += 1;
      continue;
    }

    let name: string;
    if (char === '"' || char === "'") {
      const [parsed, next] = readQuoted(path, i);
      name = parsed;
      i = next;
    } else {
      const start = i;
      while (i < path.length && path[i] !== '.' && path[i] !== '[') {
        i += 1;
      }
      name = path.slice(start, i);
    }

    if (name === '') {
      throw new PathParseError(path, 'empty path segment', i);
    }

    segments.push({ type: 'key', name });
  }

  return segments;
}

function readQuoted(path: string, start: number): [string, number] {
  const quote = path[start];
  let result = '';
  let i = start + 1;

  while (i < path.length) {
    const char = path[i];
    if (char === '\\') {
      const next = path[i + 1];
      if (next === undefined) {
        throw new PathParseError(path, 'trailing backslash', i);
      }
      result += next;
      i += 2;
      continue;
    }
    if (char === quote) {
      return [result, i + 1];
    }
    result += char;
    i += 1;
  }

  throw new PathParseError(path, `unterminated ${quote} segment`, start);
}

/** Renders segments back into a canonical path string (for messages/diagnostics). */
export function formatPath(segments: readonly PathSegment[]): string {
  let result = '';
  for (const [n, segment] of segments.entries()) {
    if (segment.type === 'index') {
      result += `[${segment.index}]`;
    } else {
      const prev = segments[n - 1];
      if (prev !== undefined && segment.type === 'key') {
        result += '.';
      }
      const needsQuotes =
        segment.name === '' || [...segment.name].some((c) => SPECIAL_CHARS.has(c));
      result += needsQuotes
        ? `"${segment.name.replaceAll('\\', '\\\\').replaceAll('"', '\\"')}"`
        : segment.name;
    }
  }
  return result;
}

/** Renders a segment path relative to an already-rendered parent path. */
export function childPath(parent: string, segment: PathSegment): string {
  if (segment.type === 'index') {
    return `${parent}[${segment.index}]`;
  }
  const needsQuotes =
    segment.name === '' || [...segment.name].some((c) => SPECIAL_CHARS.has(c));
  const rendered = needsQuotes
    ? `"${segment.name.replaceAll('\\', '\\\\').replaceAll('"', '\\"')}"`
    : segment.name;
  return parent === '' ? rendered : `${parent}.${rendered}`;
}