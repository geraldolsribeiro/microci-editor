import { describe, expect, it } from 'vitest';

import {
  OperationError,
  PathNotFoundError,
  PipelineDocumentImpl,
  PipelineParseError,
  parseFixture,
  readFixture,
} from './helpers.js';

describe('PipelineDocument.parse', () => {
  it('parses a valid document', () => {
    const result = PipelineDocumentImpl.parse(readFixture('kitchen-sink.yml'));
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.document.isModified()).toBe(false);
      expect(result.document.getOriginalSource()).toBe(readFixture('kitchen-sink.yml'));
    }
  });

  it('reports parse errors with source position', () => {
    const result = PipelineDocumentImpl.parse(readFixture('invalid.yml'));
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toBeInstanceOf(PipelineParseError);
      expect(result.error.line).toBe(4);
      expect(result.error.column).toBeGreaterThan(0);
      expect(result.error.message).toContain('quote');
    }
  });

  it('accepts an empty document', () => {
    const result = PipelineDocumentImpl.parse('');
    expect(result.ok).toBe(true);
  });

  it('collects parser warnings', () => {
    // An anchor ending in ':' is ambiguous — yaml reports it as a warning.
    const result = PipelineDocumentImpl.parse('a: &amb: 1\n');
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.document.getWarnings().length).toBeGreaterThan(0);
      expect(result.document.getWarnings()[0]).toContain('ambiguous');
    }
  });

  it('accepts documents with duplicate keys (reported via validation, not fatal)', () => {
    const result = PipelineDocumentImpl.parse('a: 1\na: 2\n');
    expect(result.ok).toBe(true);
  });
});

describe('stringify', () => {
  it('returns the original source for unmodified documents', () => {
    const doc = parseFixture('kitchen-sink.yml');
    expect(doc.stringify()).toBe(doc.getOriginalSource());
  });

  it('serializes the AST after modification', () => {
    const doc = parseFixture('kitchen-sink.yml');
    doc.setValue('steps[0].name', 'build-renamed');
    expect(doc.isModified()).toBe(true);
    expect(doc.stringify()).toContain('build-renamed');
  });
});

describe('getValue / has', () => {
  const doc = parseFixture('kitchen-sink.yml');

  it('reads top-level and nested values', () => {
    expect(doc.getValue('microciVersion')).toBe('1');
    expect(doc.getValue('steps[0].name')).toBe('build');
    expect(doc.getValue('steps[1].description')).toBe('single-quoted scalar');
    expect(doc.getValue('x-perimeter.airGap')).toBe(true);
    expect(doc.getValue('steps[0].futureField.nested')).toBe(42);
  });

  it('reads multiline block scalars intact', () => {
    const description = doc.getValue('steps[0].description');
    expect(description).toContain('Multiline block script kept intact:');
    expect(String(description)).toContain('cargo build --release');
  });

  it('accepts steps.N as steps[N]', () => {
    expect(doc.getValue('steps.0.name')).toBe(doc.getValue('steps[0].name'));
  });

  it('resolves aliases on read', () => {
    expect(doc.getValue('steps[1].run_as')).toBe('test');
  });

  it('returns deep copies that cannot corrupt the document', () => {
    const steps = doc.getValue('steps') as Array<Record<string, unknown>>;
    steps.length = 0;
    expect(doc.getValue('steps[1].name')).toBe('test');
  });

  it('throws PathNotFoundError for missing paths', () => {
    expect(() => doc.getValue('nope')).toThrow(PathNotFoundError);
    expect(() => doc.getValue('steps[9].name')).toThrow(PathNotFoundError);
    expect(() => doc.getValue('microciVersion.sub')).toThrow(PathNotFoundError);
  });

  it('has() reports existence without throwing', () => {
    expect(doc.has('steps[0].name')).toBe(true);
    expect(doc.has('steps[0].nope')).toBe(false);
    expect(doc.has('steps.0')).toBe(true);
  });
});

describe('setValue', () => {
  it('edits scalars in place, preserving quoting style', () => {
    const doc = parseFixture('kitchen-sink.yml');
    doc.setValue('microciVersion', '2');
    const out = doc.stringify();
    expect(out).toContain('microciVersion: "2"'); // quotes preserved
  });

  it('edits nested scalars', () => {
    const doc = parseFixture('kitchen-sink.yml');
    doc.setValue('steps[1].description', 'rewritten');
    expect(doc.getValue('steps[1].description')).toBe('rewritten');
    expect(doc.stringify()).not.toContain('single-quoted scalar');
  });

  it('replaces scalars with collections', () => {
    const doc = parseFixture('kitchen-sink.yml');
    doc.setValue('steps[0].futureField.nested', { deep: [1, 2] });
    expect(doc.getValue('steps[0].futureField.nested')).toEqual({ deep: [1, 2] });
  });

  it('rejects missing paths without corrupting the document', () => {
    const doc = parseFixture('kitchen-sink.yml');
    const before = doc.getOriginalSource();
    expect(() => doc.setValue('steps[0].missing', 'x')).toThrow(PathNotFoundError);
    expect(doc.isModified()).toBe(false);
    expect(doc.stringify()).toBe(before);
  });

  it('rejects editing aliases', () => {
    const doc = parseFixture('kitchen-sink.yml');
    expect(() => doc.setValue('steps[1].run_as', 'other')).toThrow(OperationError);
    expect(doc.isModified()).toBe(false);
  });

  it('rejects replacing the document root', () => {
    const doc = parseFixture('kitchen-sink.yml');
    expect(() => doc.setValue('', { steps: [] })).toThrow(OperationError);
  });

  it('rejects undefined values', () => {
    const doc = parseFixture('kitchen-sink.yml');
    expect(() => doc.setValue('steps[0].name', undefined)).toThrow(OperationError);
  });

  it('propagates PathParseError for malformed paths', () => {
    const doc = parseFixture('kitchen-sink.yml');
    expect(() => doc.setValue('steps[', 'x')).toThrow();
  });
});

describe('removeKey', () => {
  it('removes a mapping key without touching siblings', () => {
    const doc = parseFixture('kitchen-sink.yml');
    doc.removeKey('steps[0].description');
    expect(doc.has('steps[0].description')).toBe(false);
    expect(doc.getValue('steps[0].name')).toBe(doc.getValue('steps[0].name'));
    expect(doc.isModified()).toBe(true);
  });

  it('removes the key together with comments attached to it', () => {
    const doc = PipelineDocumentImpl.parse(
      ['steps:', '  - # trailing note', '    name: build', '    # about run', '    run: make', '    only: main', ''].join('\n'),
    );
    if (!doc.ok) throw doc.error;
    doc.document.removeKey('steps[0].run');
    const out = doc.document.stringify();
    expect(out).not.toContain('# about run');
    expect(out).toContain('name: build');
    expect(out).toContain('only: main');
    expect(out).toContain('# trailing note');
  });

  it('throws PathNotFoundError for absent keys', () => {
    const doc = parseFixture('kitchen-sink.yml');
    const before = doc.getOriginalSource();
    expect(() => doc.removeKey('steps[0].nope')).toThrow(PathNotFoundError);
    expect(doc.isModified()).toBe(false);
    expect(doc.stringify()).toBe(before);
  });

  it('refuses to remove the root', () => {
    const doc = parseFixture('kitchen-sink.yml');
    expect(() => doc.removeKey('')).toThrow(OperationError);
  });

  it('propagates PathParseError for malformed paths', () => {
    const doc = parseFixture('kitchen-sink.yml');
    expect(() => doc.removeKey('steps[')).toThrow();
  });
});

describe('setOrCreate', () => {
  it('creates a new mapping key at the end', () => {
    const doc = parseFixture('kitchen-sink.yml');
    doc.setOrCreate('steps[0].extraNote', 'hello');
    expect(doc.getValue('steps[0].extraNote')).toBe('hello');
    const out = doc.stringify();
    expect(out).toContain('extraNote: hello');
    expect(out).toContain('name: build');
  });

  it('delegates to setValue when the key already exists', () => {
    const doc = parseFixture('kitchen-sink.yml');
    doc.setOrCreate('steps[0].only', 'main');
    expect(doc.getValue('steps[0].only')).toBe('main');
  });

  it('creates nested keys when the parent exists', () => {
    const result = PipelineDocumentImpl.parse(
      ['steps:', '  - name: build', '    docker:', '      platform: linux', ''].join('\n'),
    );
    if (!result.ok) throw result.error;
    const doc = result.document;
    doc.setOrCreate('steps[0].docker.image', 'alpine');
    expect(doc.getValue('steps[0].docker.image')).toBe('alpine');
    expect(doc.stringify()).toContain('image: alpine');
  });

  it('rejects creating keys under a non-mapping parent', () => {
    const doc = parseFixture('kitchen-sink.yml');
    expect(() => doc.setOrCreate('steps[0].name.deeper', 'x')).toThrow(OperationError);
  });

  it('throws PathNotFoundError when the parent does not exist', () => {
    const doc = parseFixture('kitchen-sink.yml');
    expect(() => doc.setOrCreate('steps[0].nope.deeper', 'x')).toThrow(PathNotFoundError);
    expect(doc.isModified()).toBe(false);
  });

  it('refuses undefined values and the root', () => {
    const doc = parseFixture('kitchen-sink.yml');
    expect(() => doc.setOrCreate('', 'x')).toThrow(OperationError);
    expect(() => doc.setOrCreate('steps[0].nope', undefined)).toThrow(OperationError);
  });
});

describe('preservation invariants', () => {
  it('keeps unknown fields after edits elsewhere', () => {
    const doc = parseFixture('kitchen-sink.yml');
    doc.setValue('steps[0].only', 'develop');
    const out = doc.stringify();
    expect(out).toContain('x-perimeter:');
    expect(out).toContain('airGap: true');
    expect(out).toContain('futureField:');
    expect(out).toContain('nested: 42');
  });

  it('keeps anchors, aliases and merge keys after edits elsewhere', () => {
    const doc = parseFixture('kitchen-sink.yml');
    doc.setValue('steps[0].name', 'build-v2');
    const out = doc.stringify();
    expect(out).toContain('&defaults');
    expect(out).toContain('*defaults');
    expect(out).toContain('&testUser');
    expect(out).toContain('*testUser');
    expect(out).toContain('<<:');
  });

  it('keeps comments after edits elsewhere', () => {
    const doc = parseFixture('kitchen-sink.yml');
    doc.setValue('steps[0].name', 'build-v2');
    const out = doc.stringify();
    expect(out).toContain('# Document header comment');
    expect(out).toContain('# end-of-line comment on step name');
    expect(out).toContain('# Full-line comment between sequence items.');
  });
});
describe('duplicate keys', () => {
  it('reports duplicate keys as warnings with line numbers', () => {
    const result = PipelineDocumentImpl.parse(
      'microciVersion: "1"\nsteps:\n  - name: a\n    name: b\n    only: main\n',
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const warnings = result.document.getWarnings();
    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toContain('Duplicate key "name"');
    expect(warnings[0]).toContain('line 4');
  });

  it('reports duplicates inside nested mappings too', () => {
    const result = PipelineDocumentImpl.parse('a:\n  b: 1\n  b: 2\n');
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.document.getWarnings()).toHaveLength(1);
  });

  it('leaves clean documents warning-free', () => {
    expect(parseFixture('kitchen-sink.yml').getWarnings()).toEqual([]);
  });

  it('still opens documents with duplicate keys', () => {
    const result = PipelineDocumentImpl.parse('steps:\n  - name: a\n    name: b\n');
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    // toJS collapses duplicates (last wins); the warning is how we surface it.
    expect(result.document.toPlain()).toEqual({ steps: [{ name: 'b' }] });
  });
});

describe('toPlain', () => {
  it('returns the whole document as alias-resolved plain data', () => {
    const doc = parseFixture('kitchen-sink.yml');
    const plain = doc.toPlain() as { steps: Array<Record<string, unknown>> };
    expect(plain.steps).toHaveLength(2);
    expect(plain.steps[0]?.name).toBe('build');
    // The merge key stays visible as `<<` with its alias resolved.
    expect(plain.steps[0]?.['<<']).toEqual({ network: 'bridge', docker: 'node:20' });
    expect(plain.steps[1]?.run_as).toBe('test');
  });

  it('returns null for an empty document', () => {
    const result = PipelineDocumentImpl.parse('');
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.document.toPlain()).toBeNull();
  });
});

describe('source fidelity & safety limits', () => {
  it('returns the original source byte-for-byte when unmodified', () => {
    const source = readFixture('kitchen-sink.yml');
    const doc = parseFixture('kitchen-sink.yml');
    expect(doc.isModified()).toBe(false);
    expect(doc.stringify()).toBe(source);
  });

  it('refuses to parse sources above the size cap', () => {
    const oversize = `# pad\n${'x'.repeat(PipelineDocumentImpl.MAX_SOURCE_BYTES + 1)}`;
    const result = PipelineDocumentImpl.parse(oversize);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toBeInstanceOf(PipelineParseError);
      expect(result.error.message).toMatch(/maximum size/);
    }
  });

  it('refuses alias graphs that exceed the resolution cap', () => {
    const items = Array.from({ length: 20 }, () => '  - *base').join('\n');
    const source = `base: &base { x: 1 }\nsteps:\n${items}\n`;
    const doc = parseSource(source);
    // Below the cap: resolves fine.
    expect(doc.toPlain(100)).not.toBeNull();
    // Above the cap: refused without mutating the document.
    expect(() => doc.toPlain(5)).toThrow(OperationError);
    expect(doc.isModified()).toBe(false);
  });
});

describe('comment policies for destructive operations', () => {
  it('removeStep drops a middle step together with its comments', () => {
    const source = [
      'steps:',
      '  # Note for the first step.',
      '  - name: first',
      '    run: echo one',
      '  # Note for the second step.',
      '  - name: second',
      '    run: echo two',
      '  # Note for the third step.',
      '  - name: third',
      '    run: echo three',
      '',
    ].join('\n');
    const doc = parseSource(source);
    doc.removeStep(1);
    const out = doc.stringify();
    expect(out).not.toContain('Note for the second step.');
    expect(out).not.toContain('name: second');
    // Comments attached to surviving steps are untouched.
    expect(out).toContain('Note for the first step.');
    expect(out).toContain('Note for the third step.');
    expect(doc.getComment('steps.1')?.commentBefore).toBe(
      'Note for the third step.',
    );
  });

  it('removeStep leaves the sequence-head comment behind (known limitation)', () => {
    // A comment before the first sequence item is stored on the sequence
    // node itself; removing that first step cannot carry it away.
    const source = [
      'steps:',
      '  # Head comment.',
      '  - name: only',
      '',
    ].join('\n');
    const doc = parseSource(source);
    doc.removeStep(0);
    expect(doc.stringify()).toContain('# Head comment.');
    expect(doc.getComment('steps')?.commentBefore).toBe('Head comment.');
  });

  it('duplicateStep copies the comments attached to the step it clones', () => {
    const source = [
      'steps:',
      '  - name: first',
      '    # Inline note on the run command.',
      '    run: echo one',
      '',
    ].join('\n');
    const doc = parseSource(source);
    doc.duplicateStep(0);
    const out = doc.stringify();
    expect(out.match(/Inline note on the run command\./g)).toHaveLength(2);
  });
});

function parseSource(source: string) {
  const result = PipelineDocumentImpl.parse(source);
  if (!result.ok) throw result.error;
  return result.document;
}
