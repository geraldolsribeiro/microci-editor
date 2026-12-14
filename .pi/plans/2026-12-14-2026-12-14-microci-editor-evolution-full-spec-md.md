---
title: "MicroCI Editor — Evolution: Full Frontend Spec (standalone + embedded + single-file)"
status: in_progress
created: "2026-12-14T17:27:08.796Z"
updated: "2026-12-14T19:12:38.615Z"
type: feature
---

# MicroCI Editor — Evolution: Full Frontend Spec
Status: in_progress | Type: feature

## Progress log

_(see prior entries)_

- **Phase E DONE**:
  - E1 (commit `7b91e54`→ see git log): `docs/editor-api-v1.md`, `src/api/{contracts,client,bootstrap}.ts` — typed client with `X-microCI-Token`, If-Match, 10s timeout, structured 412/422 decoding; fragment bootstrap with sessionStorage token + URL scrubbing, no silent fallback.
  - E2: `src/storage/server-storage.ts` (server config ↔ Configuration, draft caching of saves) + controller 412 conflict state and `resolveConflict('reload-server'|'keep-local')`.
  - E3: App wired for embedded mode (server storage, fatal-error screen with retry, no autosave, disabled New/Open/Import, conflict dialog with compare/download/keep/discard, mode in StatusBar); 6 RTL tests.
  - E4: `mock/api-v1.ts` framework-free mock (auth, ETag/If-Match, 401/403/404/412/422/428/503, YAML checks, injection hooks) + dev-only Vite middleware (`apply: 'serve'`, verified out of dist) + 8 Playwright e2e via route interception. Suite: 258 unit + 14 e2e green.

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