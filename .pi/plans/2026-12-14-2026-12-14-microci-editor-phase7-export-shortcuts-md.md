---
title: "MicroCI Editor — Phase 7: Export, Shortcuts & Maintenance"
status: draft
created: "2026-12-14T17:04:12.685Z"
type: feature
---

# MicroCI Editor — Phase 7: Export, Shortcuts & Maintenance
Status: draft | Type: feature

---
Build on the completed Phase 6 UI: make the editor useful for real files
(export), pleasant to drive (shortcuts), and healthy (dependency upkeep).

## Phase 7a: Export / download YAML — commit
- "Download .yml" button in the header (shadcn `Button`, `Download` icon).
- Build a `Blob` from the current source with a `text/yaml` MIME type,
  create an object URL, trigger an anchor click, revoke the URL.
- Filename suggestion: `pipeline.yml` (input to override before download,
  kept in a small popover — shadcn `Popover` + `Input`).
- Pure helper `src/ui/export.ts` (create + revoke object URL logic split
  from DOM trigger) so the naming logic is testable headless.
- Verify: typecheck + tests + build; manual smoke via `make run`.

## Phase 7b: Keyboard shortcuts — commit
- Global `useEffect` key handler in `App.tsx` (ignore events from IME
  composition and when focus is in CodeMirror's content for non-mod combos):
  - `Ctrl/Cmd+S`: flush draft + brief "Saved" feedback (preventDefault).
  - `Ctrl/Cmd+Enter`: re-parse & clear action errors (explicit refresh).
- `?` opens a shortcuts help dialog (shadcn `Dialog`) listing combos.
- Keep scope small: no per-step shortcuts yet.
- Verify: typecheck + tests + build; manual smoke.

## Phase 7c: Dependency maintenance (npm audit) — commit
- `npm audit` to re-check the vitest/tinypool dev-chain advisory.
- Upgrade `vitest` to 5.x (breaking changes: adapt config/tests as needed;
  `vitest.config.ts` and 104 tests must stay green).
- `npm audit` afterwards; record remaining advisories honestly if any
  (dev-only, no runtime impact).
- Verify: `make check` (typecheck + 104 tests) + `make dist`.

## Phase 7d (optional): e2e smoke test — commit
- Playwright (`@playwright/test`) with one smoke spec: app boots, editor
  renders, "Document OK" badge visible, adding a step updates YAML.
- `make e2e` target added to the Makefile.
- Only if install size/time budget looks acceptable; otherwise document
  as future work in README and skip.

## Verification per phase
- `make check` + `make dist` green before every commit.
- Manual smoke via `make run` for 7a/7b.

## Out of scope (later)
- Plugin-block editing UI, per-step shortcuts, multi-file tabs,
  offline PWA packaging.