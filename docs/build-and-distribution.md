# Build & distribution

## Commands

| Command | Result |
| --- | --- |
| `make run` | Vite dev server with the API v1 mock (`mock/vite-plugin-mock-api.ts`, `apply: 'serve'`) — standalone (editor-only) mode. |
| `make check` | `typecheck` + `lint` + unit tests (Vitest). |
| `make dist` | `compile-schema` → `tsc --noEmit` → `vite build` → `scripts/package-artifact.mjs`. |
| `make verify` | `scripts/verify-artifact.mjs` — asserts the artifact is self-contained. |
| `make e2e` | Playwright suites (smoke, embedded, artifact, accessibility, dev-server). |
| `make dev-server-build` | Compile the C++ dev reference server (`dev/server/main.cpp`). |
| `make dev-server` | Rebuild the artifact (`dist`), then serve `dist/editor.html` + the API v1 contract from a file on disk (`PORT=…` to change; default 10000). |
| `make dev-server-test` | Playwright scenarios against the dev reference server (rebuilds the artifact and the binary first). |

CI runs the full sequence: `npm ci && npm run build && npm run verify:artifact
&& npm run e2e`.

## Single-file artifact

`make dist` produces **exactly one file**: `dist/editor.html` (~1.0 MiB raw,
~0.36 MiB gzip). Everything — JS, CSS, fonts, the precompiled JSON Schema
validator — is inlined by `vite-plugin-singlefile`; `scripts/package-artifact.mjs`
deletes every other artifact so `dist/` cannot ship a partial bundle.

The artifact is **CSP-safe and offline**:

- no external `script`/`link`/`url(...)` references,
- no `sourceMappingURL`, no workers,
- no runtime `new Function` (the Ajv validator is precompiled by
  `scripts/compile-schema.mjs` into plain ESM),
- no dev-only code (the mock API plugin is `apply: 'serve'`).

`scripts/verify-artifact.mjs` enforces all of the above mechanically; it
fails the build if any rule is violated. `e2e/artifact.spec.ts` boots the
built file via `file://` and asserts zero non-`file:`/`data:`/`blob:` network
requests plus axe accessibility.

## Deployment modes

### Standalone

Copy `dist/editor.html` anywhere and open it directly (`file://...`) or serve
it from any static host. No server, no backend. User data lives in
`localStorage` drafts on the same origin (`src/storage/draft-store.ts`);
settings (e.g. draft persistence) live in `src/storage/settings.ts`.

### Embedded (microCI server)

Serve the artifact from the microCI server (or reference the deployed file)
so the app and the [API v1](./editor-api-v1.md) share an origin:

1. The server opens the editor in an iframe with `#mode=embedded&token=…` in
   the URL.
2. `src/api/bootstrap.ts` moves the token from the fragment to
   `sessionStorage` and rewrites the URL to remove it (history replacement),
   so the token never appears in localStorage, logs, or referrers.
3. All API traffic goes to same-origin `/api/v1` with the token in the
   `X-microCI-Token` header. The server is expected to set a restrictive
   CSP (see [security.md](./security.md)); a `default-src 'self'` policy is
   satisfied because the bundle is fully inlined.
4. Embedded mode disables local persistence: no drafts, no autosave to
   storage, "New"/"Open"/"Import" disabled; saves are `PUT` calls with
   optimistic concurrency (revision + ETag) and an explicit conflict flow.
   Saving happens **only on explicit user action** — the toolbar Save
   button or Ctrl/Cmd+S; there is no autosave or unload-save in embedded
   mode.

## Local development with the backend

`make run` mocks the API; to exercise the real round-trip (load a file from
disk, edit, save it back, conflict on external edits), run the C++
reference server (the target rebuilds the artifact first, so the served
version is always current):

```sh
make dev-server    # rebuilds dist/editor.html + serves http://127.0.0.1:10000
```

The server reads and writes `dev/server/scratch.microCI.yml` (seeded from
the default sample on first run), writes a `.bak` before every save, and
injects the session token into the served page — a plain visit to the URL
boots in embedded mode. `make dev-server-test` runs the same contract as
Playwright scenarios against a temp copy. See
[dev/server/README.md](../dev/server/README.md) for flags, endpoints and
the porting checklist for the microCI project.

## Schema updates

Edit `schema/microci-pipeline.schema.json`, then run
`npm run compile-schema` to regenerate `src/generated/pipeline-validator.js`
(+ `.d.ts`) and `src/generated/plugin-catalog.ts`. The committed generated
files are the source of truth for builds; `test/generated-validator.test.ts`
and the plugin-catalog drift test fail if they drift from the schema.