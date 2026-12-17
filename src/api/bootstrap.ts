/**
 * Embedded-mode bootstrap (spec: token hygiene).
 *
 * The host opens the editor with `#mode=embedded&token=…`. This module
 * parses that fragment, moves the token into sessionStorage under a fixed
 * key, and scrubs the URL with the History API — the token must never
 * survive in the address bar, `localStorage`, or logs. There is no silent
 * fallback: a request for embedded mode that cannot be satisfied reports an
 * error state instead of degrading to standalone.
 */

/** sessionStorage key holding the embedded session token. */
export const TOKEN_STORAGE_KEY = 'microci-editor:embedded-token';

/** Minimal sessionStorage shape (testable without a DOM). */
export interface SessionStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export type BootstrapResult =
  | { mode: 'standalone' }
  | { mode: 'embedded'; token: string }
  | { mode: 'embedded'; error: string };

/**
 * Parse the URL fragment for embedded-mode parameters. Pure: no DOM, no
 * storage side effects. Returns null when the fragment does not request
 * embedded mode.
 */
export function parseEmbeddedFragment(hash: string): { token: string | null } | null {
  const normalized = hash.startsWith('#') ? hash.slice(1) : hash;
  if (normalized === '') return null;
  const params = new URLSearchParams(normalized);
  if (params.get('mode') !== 'embedded') return null;
  const token = params.get('token');
  return { token: token !== null && token !== '' ? token : null };
}

/**
 * Consume the bootstrap fragment: store the token in sessionStorage and
 * scrub the URL. `replaceUrl` should map to `history.replaceState(null, '', '/')`.
 */
export function consumeBootstrap(
  hash: string,
  store: SessionStore,
  replaceUrl: (url: string) => void,
): BootstrapResult {
  const parsed = parseEmbeddedFragment(hash);
  if (parsed === null) return { mode: 'standalone' };

  // Scrub the fragment regardless of the outcome so the token never lingers.
  replaceUrl('/');

  if (parsed.token === null) {
    return {
      mode: 'embedded',
      error: 'Embedded mode was requested but no token was provided in the URL.',
    };
  }

  store.setItem(TOKEN_STORAGE_KEY, parsed.token);
  return { mode: 'embedded', token: parsed.token };
}

/** Read the token previously stored by `consumeBootstrap`, if any. */
export function loadStoredToken(store: SessionStore): string | null {
  return store.getItem(TOKEN_STORAGE_KEY);
}

/** Forget the stored token (logout / teardown). */
export function clearStoredToken(store: SessionStore): void {
  store.removeItem(TOKEN_STORAGE_KEY);
}