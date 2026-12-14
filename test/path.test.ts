import { describe, expect, it } from 'vitest';

import { PathParseError, childPath, formatPath, parsePath } from '../src/engine/path.js';

describe('parsePath', () => {
  it('parses the empty path as the document root', () => {
    expect(parsePath('')).toEqual([]);
  });

  it('parses dot-separated keys', () => {
    expect(parsePath('steps.name')).toEqual([
      { type: 'key', name: 'steps' },
      { type: 'key', name: 'name' },
    ]);
  });

  it('parses numeric segments as keys (indices use brackets or digits after a dot)', () => {
    expect(parsePath('steps.0')).toEqual([
      { type: 'key', name: 'steps' },
      { type: 'key', name: '0' },
    ]);
  });

  it('parses bracket indices', () => {
    expect(parsePath('steps[2].run')).toEqual([
      { type: 'key', name: 'steps' },
      { type: 'index', index: 2 },
      { type: 'key', name: 'run' },
    ]);
  });

  it('parses a leading bracket index', () => {
    expect(parsePath('[0]')).toEqual([{ type: 'index', index: 0 }]);
  });

  it('parses quoted segments containing dots', () => {
    expect(parsePath('steps."plugin.items".docker')).toEqual([
      { type: 'key', name: 'steps' },
      { type: 'key', name: 'plugin.items' },
      { type: 'key', name: 'docker' },
    ]);
  });

  it('parses single-quoted segments with escapes', () => {
    expect(parsePath("'a\\'b'.c")).toEqual([
      { type: 'key', name: "a'b" },
      { type: 'key', name: 'c' },
    ]);
  });

  it('rejects a path starting with a dot', () => {
    expect(() => parsePath('.steps')).toThrow(PathParseError);
  });

  it('rejects a path ending with a dot', () => {
    expect(() => parsePath('steps.')).toThrow(PathParseError);
  });

  it('rejects empty segments', () => {
    expect(() => parsePath('steps..name')).toThrow(PathParseError);
  });

  it('rejects non-numeric bracket content', () => {
    expect(() => parsePath('steps[abc]')).toThrow(PathParseError);
    expect(() => parsePath('steps[-1]')).toThrow(PathParseError);
  });

  it('rejects unterminated brackets and quotes', () => {
    expect(() => parsePath('steps[2')).toThrow(PathParseError);
    expect(() => parsePath('steps."unterminated')).toThrow(PathParseError);
    expect(() => parsePath("steps.'unterminated")).toThrow(PathParseError);
  });

  it('reports the error position', () => {
    try {
      parsePath('steps."x');
      expect.unreachable('should have thrown');
    } catch (error) {
      expect(error).toBeInstanceOf(PathParseError);
      const { position } = error as PathParseError;
      expect(position).toBe(6);
    }
  });
});

describe('formatPath', () => {
  it('round-trips parsed paths', () => {
    for (const path of ['steps', 'steps[0].name', 'a.b.c', 'steps[1][2].x']) {
      expect(formatPath(parsePath(path))).toBe(path);
    }
  });

  it('quotes names with special characters', () => {
    expect(formatPath(parsePath('a."b.c".d'))).toBe('a."b.c".d');
  });

  it('renders the empty path as empty', () => {
    expect(formatPath([])).toBe('');
  });
});

describe('childPath', () => {
  it('appends keys and indices', () => {
    expect(childPath('steps', { type: 'key', name: 'name' })).toBe('steps.name');
    expect(childPath('steps', { type: 'index', index: 3 })).toBe('steps[3]');
    expect(childPath('', { type: 'key', name: 'root' })).toBe('root');
  });

  it('quotes special names', () => {
    expect(childPath('a', { type: 'key', name: 'x.y' })).toBe('a."x.y"');
  });
});