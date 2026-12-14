---
title: "MicroCI Editor — Evolution: Full Frontend Spec (standalone + embedded + single-file)"
status: in_progress
created: "2026-12-14T17:27:08.796Z"
type: feature
---

# MicroCI Editor — Evolution: Full Frontend Spec
Status: in_progress | Type: feature

## Progress log

- **Phase A DONE** (commit 7b91e54): `stringify()` verbatim verified; comment policies tested (remove drops middle step's comments; seq-head comment stays — known limitation); 2MB parse size cap + alias resolution cap (OperationError, no mutation); 116 tests green.
- **Collapsible steps** (commit 4fc58a9): step cards start collapsed; expand via header toggle.
- **Phase B DONE** (commit 8a0f460): `src/storage/configuration.ts` (Configuration/SaveResult/ConfigurationStorage/EditorMode); draft store v2 (`src/storage/draft-store.ts`) with identity+mode namespacing + legacy v1 migration; `src/storage/standalone.ts`; `src/application/editor-controller.ts` (lifecycle, commands, bounded undo/redo snapshots with coalescing, save pipeline with concurrent-save guard, dirty-on-edit-during-save, revision adoption); App.tsx drives the controller via `useSyncExternalStore` (no engine calls in components); Ctrl+Z / Ctrl+Shift+Z / Ctrl+Y wired; 142 unit tests + 4 e2e green; `make check` + `make dist` pass.
- **Phase C DONE**: 3-pane collapsible layout (pipeline nav | structured editor + diagnostics | YAML source) with toolbar and StatusBar; typed property controls with absent/null/present states (`property-controls.ts`, `PropertyControl.tsx`); `DiagnosticsPanel` with merged, step-clickable diagnostics; selection synced across panes with scroll-into-view; engine `removeKey` + `setOrCreate` operations with tests; RTL test suite (`test/ui/`, jsdom) and updated e2e; 185 unit tests + 5 e2e green; `make check` + `make dist` pass.

---
Evolve the existing app (Phases 1–7 complete, 110 tests green) into the
production-oriented editor defined by the new spec: standalone + embedded
modes, single-file artifact, controller/history, mock API, full docs.
Engine stays untouched unless tests reveal violations. Baseline: 110 unit
tests + 4 e2e passing; build = multi-asset `dist/`.

Architecture mapping (adapt, don't reorganize):
- `src/engine/` = domain layer (YAML Document Engine, validation adapter)
- `src/application/` = NEW editor controller, lifecycle, commands, history
- `src/storage/` = NEW ConfigurationStorage + standalone/server/draft adapters
- `src/api/` = NEW embedded HTTP contract + client
- `src/ui/` = presentation (keep; shadcn lives in `src/components/ui/`)

## Phase A — Engine assessment & completion (small, targeted)
- Audit `stringify()`: unmodified source must return original bytes verbatim
  (verify + test). Define & test comment policy on remove/duplicate/replace.
- Add engine guards: parse size limit, merge/alias expansion caps (throw
  `OperationError`, no mutation).
- Keep 110 tests green; add ~6 engine tests. Verify: `make check` + `make dist`.

## Phase B — Application layer & storage abstraction
- `src/storage/configuration.ts`: interfaces (`Configuration`, `SaveResult`,
  `ConfigurationStorage`, spec §8, no React).
- `src/application/editor-controller.ts`: document lifecycle
  (original/current/last-saved/revision/dirty/status), command routing,
  bounded snapshot undo/redo (cap ~100).
- Refactor `App.tsx` to drive the controller (no engine calls in components);
  draft store namespaced by identity+mode with debounce, `Draft` metadata
  (§12), graceful storage failure, migrate old key. ~15 tests.

## Phase C — Graphical interface evolution
- 3-pane layout (pipeline nav | structured editor | YAML source) collapsible;
  toolbar (New/Open/Save/Download/Reload/Undo/Redo/Validate/Copy/Settings);
  StatusBar (mode, dirty, revision, backup).
- Typed property controls from schema (string/number/bool/enum/multiline/list)
  with absent vs null vs empty distinction; unknown fields read-only, never
  dropped; step selection state; diagnostics panel merging parser + schema
  diagnostics. ~10 RTL tests.

## Phase D — Standalone operation
- File API import (size cap, YAML-only), New configuration, confirm on
  replacing loaded content, draft recovery on startup (same-identity offer /
  different-revision conflict), settings to disable persistence / clear drafts.
- e2e: import fixture → edit → undo/redo → download → assert comments preserved.

## Phase E — Embedded operation (API v1)
- `docs/editor-api-v1.md` (session/config/validate/errors, ETag rules);
  `src/api/` contracts + client (`X-microCI-Token`, If-Match revision,
  structured errors incl. 412/428/503, timeouts).
- Bootstrap parses `#mode=embedded&token=…`, moves token to sessionStorage,
  scrubs URL via History API, no silent fallback.
- `src/storage/server-storage.ts`; save pipeline §11 (local syntax check →
  PUT → revision update; concurrent-save guard; edits-during-save keep dirty;
  412 conflict dialog with compare/download local/discard+reload; reload
  confirm with unsaved changes).
- Mock API v1 (dev-only Vite middleware + Playwright route interception:
  session, save success/conflict, read-only, validation errors, failures,
  latency; excluded from prod bundle). ~8 e2e tests per spec §17.

## Phase F — Production packaging (single file)
- `vite-plugin-singlefile` → `dist/editor.html` (inlined JS/CSS/fonts, no
  workers, no source maps; drop @fontsource if size demands).
- CSP-safe Ajv via build-time precompiled standalone validators replacing
  runtime `new Function` codegen.
- Scripts `lint` (eslint + typescript-eslint) and `verify:artifact` (assert
  dist/ contains exactly editor.html, report raw + gzip size).
- Playwright test asserting zero external requests; Makefile targets `lint`,
  `verify`; verify artifact works from `file://`.

## Phase G — Hardening & documentation
- Docs (`architecture.md`, `editor-api-v1.md`, `yaml-preservation.md`,
  `build-and-distribution.md`, `security.md`); update README + AGENTS.md
  invariants.
- Security pass (limits, no innerHTML, CSP-compat, token hygiene) +
  accessibility (focus traps, aria); final test sweep; implementation report
  per spec §20.

## Verification gates
- Every phase: `make check` + `make dist` green; C–G also `make e2e`.
- Final: clean checkout `npm ci && npm run build && npm run verify:artifact && npm run e2e`.