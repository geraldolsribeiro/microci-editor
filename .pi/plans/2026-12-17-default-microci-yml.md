---
title: "Default to the real microCI .microCI.yml example"
status: draft
created: "2026-12-17T12:05:22.484Z"
type: feature
---

# Default to the real microCI `.microCI.yml` example

## Goal
- Default filename: `pipeline.yml` → **`.microCI.yml`**.
- Fresh configurations (first run + "Start fresh") open with the **real upstream example** from
  `https://raw.githubusercontent.com/geraldolsribeiro/microCI/refs/heads/master/.microCI.yml`
  (verbatim copy, 202 lines), replacing the tiny Rust-focused sample.
- A didactic example may replace this later — keep a seam for that.

## Approach
- Embed the upstream YAML as a static asset (`src/samples/microci.yml`, raw import via Vite `?raw`,
  same pattern as `src/help/`) — the artifact stays offline/self-contained. No runtime fetching.
- Keep the file **verbatim** (provenance + refresh command documented in `src/samples/README.md`,
  mirroring the `test/fixtures/microci-real/` contract).

## Phase 1: Sample asset
- Fetch upstream `.microCI.yml` → `src/samples/microci.yml` (byte-identical; verify with `diff`).
- Add `src/samples/README.md` with source URL + refresh command.

## Phase 2: Wire the new defaults
- `src/storage/standalone.ts`:
  - `STANDALONE_FILENAME = '.microCI.yml'`
  - `DEFAULT_SOURCE` = raw import of the sample (provenance comment).
  - `NEW_CONFIG_SOURCE = DEFAULT_SOURCE` (alias; comment notes a didactic example may diverge later).
- `src/ui/App.tsx`: replace the three `'pipeline.yml'` literals with `STANDALONE_FILENAME`.
- `src/ui/export.ts`: empty-name fallback `pipeline` → `.microCI` (so it yields `.microCI.yml`).

## Phase 3: Tests
- `test/export.test.ts`: fallback assertions `pipeline.yml` → `.microCI.yml` (3 spots).
- `test/standalone-storage.test.ts`: assert default filename is `.microCI.yml`; assert
  `DEFAULT_SOURCE` parses cleanly through the engine with ≥1 step; `NEW_CONFIG_SOURCE === DEFAULT_SOURCE`.

## Phase 4: Gate + commit
- ⏸️ pause after tests pass, before commit? No — run full gate and commit.
- `make check` (typecheck/lint/633+ tests) → `make e2e` → `make dist` → `npm run verify:artifact`.
- Commit: `Default new configurations to the real microCI .microCI.yml example`.

## Verification
- `curl` upstream URL and `diff` against `src/samples/microci.yml` → identical.
- `make check` green; e2e 21/21; artifact verifies OK (bundle grows ~7 KiB raw).
- Manual sanity: fresh localStorage load shows the real example with filename `.microCI.yml`.