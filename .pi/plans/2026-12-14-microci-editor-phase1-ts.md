---
title: "MicroCI Editor reboot — Phase 1: YAML Document Engine (TypeScript)"
status: draft
created: "2026-12-14T15:19:45.222Z"
updated: "2026-12-14T15:49:06.428Z"
type: feature
---

# MicroCI Editor reboot — Phase 1: YAML Document Engine (TypeScript) [done]
feature · 2026-12-14

All phases complete as of commits `9117b44..91a0f3e` (75 tests passing).

## Phase 1: Remove legacy + AGENTS.md — ✅ `9117b44`, `261a6a8`
- Removed all Rust/egui artifacts; kept LICENSE, assets, docs, samples.
- New AGENTS.md: air-gapped vision, locked stack, 8 invariants, roadmap.

## Phase 2: TS scaffold — ✅ `b1f37c1`
- Strict ESM/NodeNext tsconfig, Vitest + @vitest/ui, `yaml` v2 dep.

## Phase 3: Engine core — ✅ `e3a4292`, `fc3cb5b`, `af67ddf`, `017ec08`
- `path.ts`: dot/bracket/quoted segments, `steps.N` alias, typed parse errors.
- `document.ts`: `PipelineDocument` — parse-as-result (never throws), strict
  get/set (in-place scalar edits, no key creation), stringify (verbatim when
  unmodified), warnings, steps add/remove/duplicate/move, comment
  get/set following the parser's key-stored convention.
- `node-clone.ts`: deep clone with anchor stripping for duplicates.
- `errors.ts`: PipelineParseError, PathNotFoundError, OperationError.

## Phase 4: Fixtures + tests — ✅ `5fad294`, `e82bbd1`
- kitchen-sink + invalid fixtures; real `.microCI.yml` as repo fixture.
- 75 tests: paths, document ops, steps, comments, round-trip preservation.

## Phase 5: Docs — ✅ `91a0f3e`
- README with usage, path syntax, error model, documented limitations.

## Known limitations (documented in README)
- Comment before first list item belongs to the sequence; moves don't carry it.
- After edits, untouched regions re-serialize via `yaml` (rare whitespace drift).
- Duplicate keys = warnings (files stay editable); validation phase will flag them.

## Next (future plan)
- Phase 6: React + shadcn/ui client, CodeMirror 6, schema validation (Ajv),
  localStorage drafts, static offline deploy.