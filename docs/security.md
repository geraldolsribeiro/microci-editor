# Security

This document lists the security posture of microCI Editor: the guarantees
the client makes, and the responsibilities it expects from the host (the
microCI server) when the editor is embedded.

## Trust model

- **Standalone** mode has no backend: the artifact runs on the user's machine
  with no network access whatsoever. The only persistent data are
  `localStorage` drafts and settings, which never leave the origin.
- **Embedded** mode talks only to the **same-origin** `/api/v1` endpoints of
  the hosting microCI server. The client contains no other outbound
  channel: there is no telemetry, no analytics, no CDN, and no cross-origin
  `fetch` (enforced by linting conventions, the absence of external URLs in
  the bundle, and the artifact e2e test).

## Token handling (embedded mode)

The session token travels the shortest possible path and is never persisted
durably:

1. The host opens the iframe with `#mode=embedded&token=…`. URL **fragments
   are never sent to servers**, so the token never appears in server logs.
2. `src/api/bootstrap.ts` immediately:
   - moves the token into `sessionStorage` (cleared when the tab closes),
   - scrubs the fragment with `history.replaceState`, so the token does not
     survive in the address bar, in `document.referrer` snapshots, or in
     history.
3. The token is sent **only** as the `X-microCI-Token` header to the
   same-origin API. It is never written to `localStorage`, never logged, and
   never included in error messages.
4. There is **no silent fallback**: an embedded request with a missing or
   rejected token shows a fatal error screen with Retry rather than
   degrading to standalone behavior.

The client cannot defend against a host that embeds the token in the URL
*query* string or in the page HTML; the host should follow the guidance
below instead.

## Host (server) responsibilities

When serving or iframing the editor, the microCI server should:

- Set a restrictive CSP on the page that hosts the editor. The artifact is
  fully inlined (no external scripts, styles, or fonts), so a practical
  policy is:
  `default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline';
  font-src data:; img-src 'self' data:; frame-ancestors 'self'`.
  (`'unsafe-inline'` for scripts/styles is unavoidable because the bundle
  ships as one HTML file; for stronger isolation the server can instead hash
  the inline blocks and drop `'unsafe-inline'`.)
- Set `Content-Security-Policy: frame-ancestors` on the API origin to
  restrict which pages may embed the editor.
- Issue short-lived, per-session tokens; validate `X-microCI-Token` on every
  request; return 401/403 as specified in
  [editor-api-v1.md](./editor-api-v1.md).
- Avoid reflecting the raw HTML fragment; the app scrubs it client-side.

## Content handling

- **No `innerHTML`/`dangerouslySetInnerHTML`** anywhere in `src/` or `mock/`
  (grep-verified in CI review); all user-controlled YAML is rendered as text
  (`<pre>`, CodeMirror).
- **No runtime code execution**: the JSON Schema validator is precompiled to
  static ESM by `scripts/compile-schema.mjs`; there is no `new Function`, no
  `eval`, no workers, no source maps in the shipped bundle — verified
  mechanically by `scripts/verify-artifact.mjs` and `e2e/artifact.spec.ts`.
- **Import/Export** operate on user-selected files via the File System
  Access APIs and browser downloads; the app never auto-fetches remote URLs.

## Resource limits (client)

| Guard | Limit | Behavior |
| --- | --- | --- |
| Source parse cap | 2 MiB (`MAX_SOURCE_BYTES`) | Over-cap sources are rejected with a clear error. |
| Alias resolution cap | 100 000 (`MAX_ALIAS_RESOLUTIONS`) | Refuses YAML "billion laughs" graphs; the document is left unmodified. |
| Undo history | ~100 snapshots | Bounds memory; older states are dropped. |
| API timeout | 10 s per request (`DEFAULT_TIMEOUT_MS`) | Aborted and reported as `unavailable`; no silent retries. |
| Draft writes | gated by user setting | Can be fully disabled. |

## Data at rest

- Standalone drafts and settings live in `localStorage` under
  `microci-editor:*` keys — local, unencrypted, same-origin only. Users who
  consider draft data sensitive can disable draft persistence in Settings
  (`gateDraftWrites`); the setting is honored by every write path.
- Embedded mode writes nothing to disk: no drafts, no autosave, no token
  copy in local storage.

## Supply chain

Dependencies are limited to the runtime stack (`react`, `yaml`, `ajv` at
build time, CodeMirror 6, radix/shadcn primitives) plus dev tooling.
Production builds inline everything; the artifact has no runtime dependency
fetches (`e2e/artifact.spec.ts` asserts zero external requests).