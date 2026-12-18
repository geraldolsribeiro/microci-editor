---
title: "Minimal C++ reference server for editor↔microCI integration"
status: draft
created: "2026-12-18T05:20:36.249Z"
updated: "2026-12-18T05:35:40.339Z"
type: feature
---

# Minimal C++ reference server for editor↔microCI integration

Build a **dev-only** minimal HTTP server inside `microci-editor` that implements
the API v1 contract (`docs/editor-api-v1.md`) against a real file on disk.
It is the reference implementation that specifies exactly what the microCI
project must add to `microCI --editor` (today it only serves static HTML, so
the editor falls back to standalone mode). Once the editor works against this
server, the same contract is ported to microCI (separate repo, read-only here).

**Status: DONE** — all phases complete, gates green (666 unit tests, 28 e2e
tests incl. 4 new dev-server tests, artifact unchanged), committed on
`feature/dev-reference-server` → PR.

## Scenario model (already supported by the editor, documented here)

- **Standalone (no backend)** — open the HTML alone (file:// or any static
  host): no `/api/v1`, fragment absent → localStorage drafts + file
  import/download. Server-dependent features (server Save, conflict dialog)
  are naturally suppressed. **No editor code change needed.**
- **Coupled (main scenario)** — `microCI --editor` (or this dev server) serves
  the HTML *and* the API; the editor boots in embedded mode via
  `#mode=embedded&token=…`, loads the initially-picked `.microCI.yml` through
  `GET /api/v1/config`, and the Toolbar **Save** button PUTs back to the same
  file with `If-Match` optimistic concurrency (412 → ConflictDialog).

## Phase 1: `dev/server/main.cpp` — zero-dependency C++17 server — DONE

POSIX-socket server (thread-per-connection, mutex on file read-modify-write).
Flags: `--port` (10000), `--config` (./.microCI.yml), `--html`
(dist/editor.html), `--token` (random hex), `--open`. Injects the bootstrap
`<script>` into the served HTML; routes per contract (session/config/validate/
stop); revision = FNV-1a content hash (`W/"<hex>"`); `.bak` + atomic tmp+rename
save; 401/404/412/422/428 error bodies. Fixed during smoke-testing: missing
`htons()` on sin_port, const-correctness on the mutex.

## Phase 2: tooling — DONE

Makefile: `dev-server-build`, `dev-server` (PORT ?= 10000, seeds
`dev/server/scratch.microCI.yml` from the default sample, requires
`dist/editor.html`), `dev-server-test`; `distclean` also removes
`dev/server/build`. `.gitignore` covers build/, scratch config, *.bak.

## Phase 3: e2e proof — `e2e/dev-server.spec.ts` — DONE

Skips without binary+artifact; spawns the server on :18410 with a temp config:

1. **401 without token** (plain fetch).
2. **Embedded boot** via injected bootstrap (no fragment — URL stays clean;
   editor shows the config's steps, not the default sample).
3. **Save round-trip**: edit, Save, status bar "Saved", disk updated, `.bak`
   matches the previous content, revision advanced.
4. **Conflict**: external overwrite → Save gets 412 → ConflictDialog
   ("The server version of … changed").

Fixture-shape lesson: pipelines are top-level `steps:`, not nested under
`pipeline:`.

## Phase 4: documentation — DONE

`dev/server/README.md` (usage, scenario table, endpoint table, revision
semantics, **6-item "What must change in the microCI project" checklist** +
the e2e acceptance gate); pointer in `docs/editor-api-v1.md`; CHANGELOG
`[Unreleased]` note.

## Verification — DONE

`make check` 666/666 ✓ · typos clean ✓ · `make dist` + verify:artifact ✓
(artifact unchanged: 1466.3 KiB raw / 367.4 KiB gzip) · `make e2e` 28/28 ✓ ·
manual `make dev-server` smoke ✓.

## Follow-up (separate repo, needs user go-ahead)

Port the contract into `microCI --editor` per the checklist in
`dev/server/README.md`; acceptance gate = the four e2e scenarios here.