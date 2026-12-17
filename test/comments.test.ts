import { describe, expect, it } from 'vitest';

import { OperationError, type PipelineDocument, PipelineDocumentImpl } from '../src/engine/index.js';

function doc(source: string): PipelineDocument {
  const result = PipelineDocumentImpl.parse(source);
  if (!result.ok) throw new Error('source failed to parse');
  return result.document;
}

describe('getComment', () => {
  it('reads inline and leading comments', () => {
    const d = doc(
      [
        '# why we build',
        'build: 1 # ship it',
        '',
        '# about test',
        'test: 2',
        '',
      ].join('\n'),
    );
    expect(d.getComment('build')).toEqual({
      commentBefore: 'why we build',
      comment: 'ship it',
    });
    expect(d.getComment('test')).toEqual({
      commentBefore: 'about test',
      comment: null,
    });
  });

  it('returns null for nodes without comments', () => {
    const d = doc('a: 1\n');
    expect(d.getComment('a')).toBeNull();
  });

  it('throws for missing paths', () => {
    const d = doc('a: 1\n');
    expect(() => d.getComment('nope')).toThrow(/not found/i);
  });
});

describe('setComment', () => {
  it('adds a leading and an inline comment and round-trips through stringify', () => {
    const d = doc('build: 1\n');
    d.setComment('build', { before: 'compiled often', inline: 'cached' });
    const out = d.stringify();
    expect(out).toContain('# compiled often\nbuild: 1 # cached');
  });

  it('replaces an existing comment', () => {
    const d = doc('a: 1 # old\n');
    d.setComment('a', { inline: 'new' });
    expect(d.stringify()).toBe('a: 1 # new\n');
    expect(d.getComment('a')).toEqual({ commentBefore: null, comment: 'new' });
  });

  it('removes a comment with null', () => {
    const d = doc('# leading\na: 1 # inline\n');
    d.setComment('a', { before: null, inline: null });
    expect(d.getComment('a')).toBeNull();
    expect(d.stringify()).toBe('a: 1\n');
  });

  it('rejects empty strings', () => {
    const d = doc('a: 1\n');
    expect(() => d.setComment('a', { inline: '   ' })).toThrow(OperationError);
  });

  it('rejects comments on aliases', () => {
    const d = doc('base: &b 1\nother: *b\n');
    expect(() => d.setComment('other', { inline: 'nope' })).toThrow(OperationError);
  });

  it('keeps unknown fields and unrelated comments intact', () => {
    const d = doc(
      [
        '# header',
        'a: 1 # keep me',
        'b: 2',
        '',
      ].join('\n'),
    );
    d.setComment('b', { before: 'added' });
    const out = d.stringify();
    expect(out).toContain('# header');
    expect(out).toContain('a: 1 # keep me');
    expect(out).toContain('# added\nb: 2');
  });
});