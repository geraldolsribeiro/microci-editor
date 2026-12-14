---
title: "MicroCI Editor — Evolution: Full Frontend Spec (standalone + embedded + single-file)"
status: draft
created: "2026-12-14T17:27:08.796Z"
type: feature
---

# MicroCI Editor — Evolution: Full Frontend Spec
Status: draft | Type: feature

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
- `src/storage/configuration.ts`: `Configuration`, `SaveResult`,
  `ConfigurationStorage` interfaces (spec §8) — no React.
- `src/application/editor-controller.ts`: document lifecycle (original /
  current / last-saved / revision / dirty / status), command routing for all
  structured mutations, bounded snapshot undo/redo (cap ~100 entries).
- Refactor `App.tsx` to drive the controller (no engine calls in components).
- Draft store: namespace by identity+mode, `Draft` metadata shape (§12),
  debounce, storage-failure graceful handling; migrate old key.
- Tests: controller + history + draft isolation (~15 tests). `make check`.

## Phase C — Graphical interface evolution
- 3-pane layout: pipeline nav | structured editor | YAML source, collapsible
  panels; toolbar (New/Open/Save/Download/Reload/Undo/Redo/Validate/Copy/
  Settings) + StatusBar (mode, dirty, revision, backup).
- Typed property controls from schema: string/number/bool/enum/multiline/list;
  absent vs null vs empty distinction; unknown fields shown read-only, never
  dropped. Step selection state.
- Diagnostics panel merges parser + schema + (later) native diagnostics.
- Tests: RTL component tests for typed editor + status bar (~10 tests).

## Phase D — Standalone operation
- File import via File API (size cap, YAML-only accept), New configuration,
  explicit confirm when replacing loaded content; download already exists.
- Draft recovery flow on startup (same-identity offer, different-revision
  conflict), settings to disable persistence / clear drafts.
- Extend e2e (standalone spec): import fixture → edit → undo/redo →
  download → assert comments preserved in downloaded file. `make check` + `make e2e`.

## Phase E — Embedded operation (API v1)
- `docs/editor-api-v1.md` (session/config/validate/errors, ETag rules).
- `src/api/`: contracts + client (token via `X-microCI-Token`, If-Match
  revision, structured error mapping incl. 412/428/503, timeouts).
- Bootstrap: parse `#mode=embedded&token=…`, move token to sessionStorage,
  scrub URL via History API; no silent fallback on failure.
- `src/storage/server-storage.ts`: load/save/validate adapters.
- Save pipeline (§11): local syntax check → PUT → revision update; concurrent-
  save guard; edits-during-save keep dirty; 412 conflict dialog (compare,
  download local, discard+reload). Reload with unsaved-changes confirm.
- Mock API v1 (dev-only Vite middleware + Playwright route interception):
  session, save success/conflict, read-only, validation errors, failures,
  latency. Excluded from prod bundle.
- Embedded e2e suite per spec §17 (~8 tests). `make check` + `make e2e`.

## Phase F — Production packaging (single file)
- `vite-plugin-singlefile` → `dist/editor.html` (JS/CSS/fonts inlined, no
  workers, no source maps); drop @fontsource if size demands (system fonts).
- CSP-safe Ajv: build-time standalone validators (precompile schema to TS/JS
  module) replacing runtime `new Function` codegen.
- Scripts: `lint` (eslint + typescript-eslint, minimal config),
  `verify:artifact` (assert dist/ contains exactly editor.html; report raw +
  gzip size); Playwright test asserting zero external requests on the artifact.
- Makefile targets: `lint`, `verify`. Verify: artifact works from `file://`.

## Phase G — Hardening & documentation
- Docs: `docs/architecture.md`, `docs/editor-api-v1.md` (finalized in E),
  `docs/yaml-preservation.md` (policies + limitations),
  `docs/build-and-distribution.md`, `docs/security.md`. Update README +
  AGENTS.md invariants (AST preservation, single-file, offline, backend split,
  unknown-field preservation, no rewrites, tests after changes).
- Security pass: size/complexity limits, no innerHTML/dangerous injection,
  CSP-compatible everything, token hygiene audit; accessibility pass
  (focus traps, aria on panels/toolbar); final full test sweep.
- Implementation report per spec §20 (features, decisions, test results,
  artifact location + sizes, limitations, C++ integration requirements).

## Verification gates
- Every phase: `make check` + `make dist` green; phases C–G also `make e2e`.
- Final: `npm ci && npm run build && npm run verify:artifact && npm run e2e`
  from a clean checkout.