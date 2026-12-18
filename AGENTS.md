# AGENTS.md

Guidance for AI coding agents working in this repository.

## Vision

**microCI Editor** — *Your pipeline. Your perimeter. Your editor.*

A visual, web-native editor for [microCI](https://microci.dev/) workflow
files (`.microCI.yml`) that runs **entirely in the browser**. The core
proposition is privacy and air-gap friendliness: a team can edit its
pipelines inside a sealed network without handing configuration files to an
external service. The editor runs in two modes:

- **Standalone** — fully offline; no backend, no telemetry, no network I/O.
  Everything happens locally on the user's machine.
- **Embedded** — served by a microCI server inside an iframe; the only
  permitted network I/O is same-origin HTTP to `/api/v1` (the documented
  Editor API). No cross-origin calls, no telemetry, ever.

The project is a reboot: the original Rust/egui implementation was removed
deliberately. Retain its functional requirements and domain knowledge
(workflow steps with `name`, `description`, `only`, `run_as`, `network`,
`docker`, `plugin` fields; comment-preserving editing; description
normalization on save), but implement everything new as a web-native core.

## Stack (locked)

| Concern       | Choice                             |
|---------------|------------------------------------|
| Language      | TypeScript (strict mode)           |
| UI            | React + shadcn/ui                  |
| YAML engine   | `eemeli/yaml` v2 (Document API)    |
| Source editor | CodeMirror 6                       |
| Validation    | JSON Schema + Ajv                  |
| Persistence   | `localStorage` drafts (standalone only); API v1 (embedded) |
| Build         | Vite + `vite-plugin-singlefile`    |
| Deployment    | Single-file `dist/editor.html`; static/offline or embedded via microCI server |

Do not introduce backend dependencies, cross-origin runtime network calls,
or non-browser-targeting packages into the app. Dev-only tooling (mock API)
lives in `mock/` and must be registered with `apply: 'serve'` so it can never
ship in the production bundle.

## Architectural invariants

These rules protect the editor's core promise — editing YAML without
destroying the user's intent. Violating any of them is a bug, not a
trade-off.

1. **The YAML Document AST is the authoritative representation.** Never
   model the configuration as plain JSON objects internally.
2. **Never round-trip through JSON.** Converting the whole document to JSON
   and back to YAML destroys comments, anchors, styles, and key order.
3. **Mutate scalar nodes in place** whenever possible.
4. **Reorder existing nodes rather than reconstructing them.**
5. **Preserve unknown fields.** The editor must never drop keys it doesn't
   understand — microCI evolves; the editor must not lag it.
6. **Preserve comments, anchors, aliases, and scalar styles** wherever the
   YAML library supports it.
7. **Reject invalid operations without corrupting the document.** A failed
   edit must leave the document byte-identical.
8. **Retain the original source text** for recovery and unchanged exports.
9. **UI components never call the engine or fetch APIs directly.** All
   mutations and persistence go through `EditorController`
   (`src/application/editor-controller.ts`) and the `ConfigurationStorage`
   abstraction (`src/storage/`).
10. **The shipped artifact is CSP-safe and self-contained:** no `new Function`
    (the Ajv validator is precompiled at build time), no workers, no source
    maps, no external script/link/URL references, and `dist/` contains
    exactly `editor.html`. `npm run verify:artifact` enforces this.

Known hard boundary: *comment preservation* (target) vs. *fully lossless
source editing* (out of scope). Exact indentation quirks, blank-line
placement, and comment re-association after structural edits are best
effort. Document limitations honestly in the README; never claim lossless.

## Repository layout

```
src/
  engine/        # standalone YAML document engine (PipelineDocument)
  application/   # EditorController — state, commands, history, conflicts
  api/           # API v1 contracts, client, embedded bootstrap
  storage/       # ConfigurationStorage impls (standalone, server, drafts)
  generated/     # precompiled Ajv validator (build-time, committed)
  ui/            # React + shadcn/ui application
  components/ui/ # shadcn/ui primitives
mock/            # dev-only API v1 mock (Vite middleware, apply: 'serve')
scripts/         # compile-schema, import-plugin-docs, package-artifact, verify-artifact
schema/          # JSON Schema for microCI pipelines
test/            # Vitest unit/RTL suites + fixtures/
e2e/             # Playwright: smoke, embedded, artifact, accessibility
editor.html      # Vite entry (index.html exists only on gh-pages, as the built artifact)
.microCI.yml     # real workflow, used as an engine-test fixture
```

Layering rule: the **engine** (YAML editing core) must remain free of React,
browser-API, and HTTP dependencies so it can be unit-tested headlessly and
reused. `application`/`storage` depend on the engine; the **UI** consumes the
controller, never the engine AST directly; the engine never imports the UI.

## Commands

```sh
npm install
make check   # typecheck + lint + Vitest
make run     # Vite dev server with the API v1 mock (standalone mode)
make dist    # compile schema → tsc → vite build → dist/editor.html
make verify  # assert the artifact is a single self-contained editor.html
make e2e     # Playwright suites
make dev-server         # rebuild the artifact, then run the C++ reference
                        # server (backend-enabled mode) on :10000
make dev-server-test    # e2e scenarios against it (also rebuilds first)
```

(Check `package.json` scripts and the Makefile as the source of truth; keep
the README in sync when scripts change.) After editing
`schema/microci-pipeline.schema.json`, run `npm run compile-schema` and
commit the regenerated `src/generated/pipeline-validator.js`.

## Testing requirements

- Vitest for all tests. Fixtures live in `test/fixtures/` and are shared
  between engine tests and UI tests.
- Every fixture must exercise: document comments, inline comments,
  multiline block scripts, anchors, aliases, quoted strings, and unknown
  fields.
- Tests assert **both** semantic correctness of produced YAML **and**
  preservation of comments/anchors/styles.
- Round-trip tests: parse → stringify an unmodified fixture and diff the
  output; document every tolerated deviation.

## Phases

All phases of the original reboot plan (engine → React shell → validation →
export) and of the frontend-evolution spec (standalone + embedded +
single-file, Phases A–G) are **done**. See
`docs/implementation-report.md` for the full report and
`.pi/plans/` for the plans.

Do not start new work while tests are failing; every change must keep
`make check` green, and changes to UI/packaging must keep `make e2e` and
`make verify` green.

## Git workflow

- Branch → PR → `gh pr checks --watch` green → merge → checkout `main`,
  `git pull --ff-only`, delete the branch. Never push to `main` directly.
- **Always ask the user for confirmation before merging a PR**, even when
  every CI check is green. Merge with a merge commit (`gh pr merge --merge`)
  only after explicit approval.
- Commit discipline: small, focused commits at every relevant success; no
  WIP commits. All gates (`make check`, and `make e2e` + `make verify` when
  packaging is touched) must be green before committing.
- Commit messages: short imperative summaries, capitalized (e.g.
  "Attach the generated editor to releases", "Bump version 0.4.1",
  "Release 0.4.1").
- Keep changes focused: one logical change per commit; run the relevant
  gates before each commit.
- Stacked PRs (base is another open PR): before the base branch is deleted,
  rebase the stacked branch onto `origin/main` and retarget the PR. A PR
  merged while its base is a side branch lands on that branch — not on
  `main` — and deleting the base branch orphans the merge.

## Versioning

- Semantic Versioning; the single source of truth is the `version` field in
  `package.json`. Bump it with
  `npm version x.y.z --no-git-tag-version` (never let npm create tags or
  commits).
- Release flow: branch `release/x.y.z` → update `CHANGELOG.md`
  ([see Changelog](#changelog)) → bump the version → commit
  "Release X.Y.Z" → PR → merge → tag `vX.Y.Z` on `main`.
- The `release.yml` workflow builds the artifact on `v*` tags and attaches
  it as `index.html` to the GitHub Release; release notes are curated by
  hand from the changelog section for that version.

## Changelog

`CHANGELOG.md` follows [Keep a Changelog](https://keepachangelog.com/)
with Semantic Versioning. Rules when updating it:

- One `## [x.y.z] - YYYY-MM-DD` section per release tag, plus an
  `[Unreleased]` section at the top for changes on `main` since the last
  tag. Latest release on top (reverse chronological).
- Inside each section, group entries under `### Added`, `### Changed`,
  `### Fixed`, `### Documentation`, `### Tests`, `### Removed` (only the
  groups that apply).
- Derive entries from the commit messages between tags
  (`git log --no-merges <prev>..<tag>`). When a message is vague, inspect
  the commit diff and describe what actually changed.
- Deduplicate: repeated per-item commits inside one release collapse into a
  single bullet listing all items. Never repeat the same change in two
  sections.
- Keep issue references (`#NN`) that appear in commit messages.
- End the file with link definitions, one per version:
  `[x.y.z]: https://github.com/geraldolsribeiro/microci-editor/compare/...`
  plus `[Unreleased]: .../compare/<latest>...HEAD`.
- On a version bump, rename `[Unreleased]` to the new version (with the
  date) and update the link definitions — never leave the same content
  under both.

## Conventions

- TypeScript strict; no `any` in public APIs; prefer discriminated unions
  for errors/results over exceptions crossing module boundaries.
- ESM only; Vite handles bundling.
- Keep the engine deterministic and synchronous — YAML editing here is fast
  enough; no async plumbing without a measured reason.
- Offline-first: standalone mode has no network access at all; embedded mode
  only talks to same-origin `/api/v1`.
- Never log tokens, request bodies, or pipeline contents; the embedded token
  lives only in the URL fragment (briefly), sessionStorage, and the
  `X-microCI-Token` header.
- Update this file when the stack, invariants, or phases change.

## Domain knowledge (carried over from the Rust editor)

- A microCI workflow is a mapping whose `steps` key holds a sequence of
  step mappings. Common editable fields per step: `name`, `description`,
  `only`, `run_as`, `network`, `docker`, plus `plugin` blocks.
- Legacy editor behaviors worth keeping: strip empty `description` keys on
  save; keep non-empty `description` adjacent to `name`.
- `.microCI.yml` in the repo root is a valid, real-world fixture — use it
  in engine tests.
