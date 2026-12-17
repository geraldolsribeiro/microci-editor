---
title: "MicroCI Editor — Phase 6: React UI Client"
status: draft
created: "2026-12-14T15:56:53.935Z"
updated: "2026-12-14T16:26:56.935Z"
type: feature
---

# MicroCI Editor — Phase 6: React UI Client
Status: done | Created: 2026-12-14T15:56:53.935Z | Type: feature

---
# MicroCI Editor — Phase 6: React UI Client

Build the browser client on top of the finished engine. Engine stays
React-free; UI consumes `src/engine/` only through its public API.

## Phase 6a: React + Vite app shell — ✅ done (`9638ac4`)
- Install `react`, `react-dom`, `@vitejs/plugin-react`; verify esbuild works.
- `index.html`, `src/main.tsx`, `src/ui/App.tsx` (renders engine smoke UI).
- tsconfig: add `jsx: react-jsx`, `DOM` lib; keep strict.
- Verify: `npm run build`, `npm test` green.

## Phase 6b: Draft store (localStorage) — ✅ done (`f0ee188`)
- `src/ui/draft-store.ts`: load/save named drafts; injectable storage
  interface so it is testable headless; versioned payload (source + mtime).
- Vitest suite with fake storage.

## Phase 6c: CodeMirror 6 YAML editor — ✅ done (`58034f0`)
- `@codemirror/lang-yaml` + basic setup; two-way binding: editor text ↔
  `PipelineDocument` re-parse on change; parse errors shown inline.

## Phase 6d: Step list + form panels — ✅ done (`c42f78d`)
- Step list (add/remove/duplicate/move up/down) via engine step ops.
- Editable fields: name, description, run_as, only, network, docker.
- Comments editing via `getComment`/`setComment`.
- Added `ensureSteps()` engine op for bootstrapping a missing `steps:` key.

## Phase 6e: Ajv schema validation — ✅ done (`bcb3cb8`)
- JSON Schema for microCI files; validate on parse; surface issues panel;
  flag duplicate keys (parser warnings) as issues.
- Engine extras: `toPlain()`, duplicate-key warnings (`getWarnings()`).

## Phase 6f: shadcn/ui + Tailwind styling — ✅ done (`aa9279b`)
- Tailwind v4 + shadcn/ui init; restyled App/StepList/IssuesPanel/YamlEditor
  with Button, Card, Input, Textarea, Label, Badge, lucide icons.
- Interim `src/ui/app.css` removed in favor of `src/index.css`.

## Verification per phase
- `npm run typecheck` + `npm test` green before every commit. (104 tests)
- `npm run build` succeeds; `npm run dev` manually smoke-checked at 6c/6f.

## Next (future)
- Export/download file, keyboard shortcuts, plugin-block editing, e2e tests.
- Address `npm audit` dev-chain vulns (vitest/tinypool → vitest@5 upgrade).