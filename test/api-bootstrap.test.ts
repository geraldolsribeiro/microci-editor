import { describe, expect, it } from 'vitest';

import {
  TOKEN_STORAGE_KEY,
  clearStoredToken,
  consumeBootstrap,
  loadStoredToken,
  parseEmbeddedFragment,
  type SessionStore,
} from '../src/api/bootstrap.js';

function memoryStore(initial: Record<string, string> = {}): SessionStore & { map: Map<string, string> } {
  const map = new Map(Object.entries(initial));
  return {
    map,
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => void map.set(key, value),
    removeItem: (key) => void map.delete(key),
  };
}

describe('parseEmbeddedFragment', () => {
  it('parses mode=embedded with a token (with and without #)', () => {
    expect(parseEmbeddedFragment('#mode=embedded&token=abc')).toEqual({ token: 'abc' });
    expect(parseEmbeddedFragment('mode=embedded&token=abc')).toEqual({ token: 'abc' });
  });

  it('parses embedded mode without a token', () => {
    expect(parseEmbeddedFragment('#mode=embedded')).toEqual({ token: null });
    expect(parseEmbeddedFragment('#mode=embedded&token=')).toEqual({ token: null });
  });

  it('returns null for standalone or missing fragments', () => {
    expect(parseEmbeddedFragment('')).toBeNull();
    expect(parseEmbeddedFragment('#')).toBeNull();
    expect(parseEmbeddedFragment('#mode=standalone&token=x')).toBeNull();
    expect(parseEmbeddedFragment('#foo=bar')).toBeNull();
  });
});

describe('consumeBootstrap', () => {
  it('stores the token in sessionStorage and scrubs the URL', () => {
    const store = memoryStore();
    const urls: string[] = [];
    const result = consumeBootstrap('#mode=embedded&token=secret', store, (url) => urls.push(url));

    expect(result).toEqual({ mode: 'embedded', token: 'secret' });
    expect(store.getItem(TOKEN_STORAGE_KEY)).toBe('secret');
    expect(urls).toEqual(['/']);
  });

  it('reports an error (no silent fallback) when the token is missing', () => {
    const store = memoryStore();
    const urls: string[] = [];
    const result = consumeBootstrap('#mode=embedded', store, (url) => urls.push(url));

    expect(result.mode).toBe('embedded');
    if (result.mode === 'embedded' && 'error' in result) {
      expect(result.error).toMatch(/token/i);
    } else {
      throw new Error('expected an embedded error result');
    }
    expect(store.getItem(TOKEN_STORAGE_KEY)).toBeNull();
    // The fragment is scrubbed even on failure.
    expect(urls).toEqual(['/']);
  });

  it('returns standalone for fragments without embedded mode', () => {
    const store = memoryStore();
    const urls: string[] = [];
    const result = consumeBootstrap('#foo=1', store, (url) => urls.push(url));
    expect(result).toEqual({ mode: 'standalone' });
    // Nothing to scrub: the URL is only touched for embedded requests.
    expect(urls).toEqual([]);
  });

  it('round-trips loadStoredToken and clearStoredToken', () => {
    const store = memoryStore();
    consumeBootstrap('#mode=embedded&token=t9', store, () => {});
    expect(loadStoredToken(store)).toBe('t9');
    clearStoredToken(store);
    expect(loadStoredToken(store)).toBeNull();
  });
});