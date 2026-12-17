# Implementation report

Status of the "MicroCI Editor — Evolution: Full Frontend Spec"
(standalone + embedded + single-file). This report covers scope delivered,
verification evidence, deviations from the plan, and known limitations.

## Scope delivered

### Phase A — Engine assessment & completion
- Verified and tested that `stringify()` on an unmodified document returns
  the original source bytes verbatim; codified the comment policy for
  remove/duplicate/move in tests.
- Added safety guards: `MAX_SOURCE_BYTES` (2 MiB parse cap) and
  `MAX_ALIAS_RESOLUTIONS` (100 000) with `toPlain(aliasLimit?)`; exceeding
  the alias cap throws `OperationError` and leaves the document unmodified.

### Phase B — Application layer & storage abstraction
- `src/storage/configuration.ts`: `Configuration`, `SaveResult`,
  `ConfigurationStorage` (React-free).
- `src/application/editor-controller.ts`: document lifecycle (original/
  current/last-saved, revision, dirty), command routing, bounded (~100)
  snapshot undo/redo, storage-backed draft recovery with debounce.
- `App.tsx` refactored to `useSyncExternalStore` over the controller; no
  engine calls in React components.

### Phase C — Graphical interface evolution
- 3-pane collapsible layout (pipeline nav | structured editor | YAML
  source), toolbar, StatusBar (mode/dirty/revision/backup), diagnostics
  panel merging parser warnings and schema issues.
- Schema-typed property controls (string/number/bool/enum/multiline/list)
  with absent vs null vs empty distinction; unknown fields read-only.

### Phase D — Standalone operation
- File-API import with size cap and YAML-only filter, New configuration,
  confirm-on-replace, draft-recovery banner (same identity / different
  revision), settings to disable draft persistence and clear drafts.
- Drafts are namespaced by identity+mode and survive restarts.

### Phase E — Embedded operation (API v1)
- `docs/editor-api-v1.md`: session/config/validate endpoints, error codes,
  ETag/If-Match revision rules.
- `src/api/`: typed contracts, client (`X-microCI-Token`, `If-Match`, 10 s
  timeout, structured `ApiError`/`RevisionConflictError`/
  `InvalidSourceError`), and fragment bootstrap (token → sessionStorage,
  URL scrubbed, **no silent fallback**).
- `src/storage/server-storage.ts` + controller conflict state; conflict
  dialog with side-by-side compare, download-local, reload-server, and
  keep-local resolution.
- `mock/api-v1.ts` (framework-free) powering both the dev Vite middleware
  (`apply: 'serve'`) and Playwright route interception; verified absent
  from production builds.

### Phase F — Production packaging (single file)
- Build-time precompiled Ajv standalone validator
  (`scripts/compile-schema.mjs` → `src/generated/pipeline-validator.js`):
  no runtime `new Function`, CSP-safe. Drift test keeps it in sync.
- `vite-plugin-singlefile` + `scripts/package-artifact.mjs` produce
  `dist/editor.html` as the **only** file in `dist/` (~1.0 MiB raw,
  ~0.36 MiB gzip; fonts and all assets inlined).
- ESLint 10 flat config; `scripts/verify-artifact.mjs` mechanically
  enforces self-containment (exactly one file, no external refs, no
  source maps, no workers).
- Artifact e2e: boots from `file://`, zero external network requests,
  editing works, axe accessibility clean.

### Phase G — Hardening & documentation
- Docs: `architecture.md`, `yaml-preservation.md`,
  `build-and-distribution.md`, `security.md`,
  `editor-api-v1.md` (this report: `implementation-report.md`).
- README and AGENTS.md updated to describe both deployment modes and the
  current invariants.
- Security pass: grep-verified no `innerHTML`/`dangerouslySetInnerHTML`, no
  `eval`/`new Function` outside the generated validator, no console
  logging, token only in sessionStorage and the `X-microCI-Token` header;
  resource limits documented in `security.md`.
- Accessibility pass: CodeMirror content host now exposes an accessible
  name (`aria-label` via `EditorView.contentAttributes`); dialogs are
  non-dismissable where required; `e2e/accessibility.spec.ts` runs axe
  scans (wcag2a/aa, 21a/21aa) against the standalone app and the single-file
  artifact, and verifies dialog focus behavior.

## Verification

Final clean-checkout gate (`npm ci && npm run build && npm run verify:artifact
&& npm run e2e`) — see the plan's Progress log for per-phase results:

- Unit/RTL: 261 Vitest tests across 25 files green.
- E2E (Playwright, Chromium): smoke (7), embedded (8), artifact (2),
  accessibility (3) — 20 tests green.
- `make lint` clean; `npm run verify:artifact` passes (single `editor.html`,
  no external references, no workers, no source maps).
- Artifact boots from `file://` with zero non-`file:`/`data:`/`blob:`
  requests.

## Post-delivery review (hardening)

After Phase G the whole project was reviewed and the following issues were
found and fixed:

- **Global shortcut leak**: `?` typed inside the CodeMirror editor (a
  contenteditable host) opened the shortcuts dialog and swallowed the
  keystroke. `isTypingTarget` now also covers `isContentEditable`, and a
  smoke test guards the fix.
- **Broken Pages workflow**: `.github/workflows/pages.yml` still built the
  deleted Rust project with `trunk`. It now builds the Node artifact,
  verifies it, and deploys `editor.html` (also as `index.html`) to GitHub
  Pages; a new `ci.yml` runs typecheck/lint/tests plus build/verify/e2e.
- **Gate/doc drift**: `make check` did not run ESLint although the README
  and AGENTS.md said it did; the target now includes `lint`.
- Shortcuts dialog: documented `Ctrl/Cmd + Y` and made the save description
  mode-neutral; CSP guidance in `security.md` corrected for the inlined
  artifact (hashing alternative noted).

## Deviations from the plan

- **Spec section numbering**: the plan references spec §§8–20, but no
  numbered spec document exists in the repo; the report above serves as the
  §20 implementation report, mapping each phase to its deliverables.
- **Phase E save-pipeline details**: local syntax check before PUT,
  concurrent-save guard, and edits-during-save-keep-dirty are implemented
  in the controller; the "reload confirm with unsaved changes" uses the
  conflict dialog flow rather than a separate confirmation, because the
  conflict dialog is already non-dismissable and explicit.
- **PWA assets**: `assets/manifest.json` and `assets/sw.js` remain in the
  repo as legacy files, unreferenced by the app and excluded from the
  artifact.

## Known limitations

- Comment re-association after structural edits is best effort; untouched
  regions may re-serialize with rare whitespace drift after an edit
  (see `yaml-preservation.md`).
- Merge keys (`<<:`) appear as `<<` in the plain projection used for
  validation.
- Standalone drafts are unencrypted `localStorage` (documented; can be
  disabled in Settings).
- The single-file artifact is ~1 MiB raw; acceptable for an embedded
  server-side iframe, but the plan's optional font-size reduction was not
  needed (Geist variable font inlined at ~360 KiB gzip total).