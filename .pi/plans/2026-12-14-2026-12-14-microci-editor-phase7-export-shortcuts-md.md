---
title: "MicroCI Editor — Phase 7: Export, Shortcuts & Maintenance"
status: draft
created: "2026-12-14T17:04:12.685Z"
updated: "2026-12-14T17:15:58.436Z"
type: feature
---

# MicroCI Editor — Phase 7: Export, Shortcuts & Maintenance
Status: done | Type: feature

---
Build on the completed Phase 6 UI: make the editor useful for real files
(export), pleasant to drive (shortcuts), and healthy (dependency upkeep).

## Phase 7a: Export / download YAML — ✅ done (`072dee1`)
- `src/ui/export.ts`: `sanitizeFileName` + `downloadYaml` with injectable
  `DownloadDeps` (testable headless); `test/export.test.ts` (6 tests).
- `ExportButton.tsx`: header popover with filename input → `.yml` download.

## Phase 7b: Keyboard shortcuts — ✅ done (`12ff869`)
- `Ctrl/Cmd+S` saves draft (with "Saved" feedback), `Ctrl/Cmd+Enter`
  clears action errors, `?` opens `ShortcutsDialog` (shadcn Dialog),
  plus a header Keyboard button. IME-composition and text-field guards.

## Phase 7c: Dependency maintenance (npm audit) — ✅ done (`7206681`)
- Upgraded `vitest` + `@vitest/ui` to 5.x; zero code changes needed.
- `npm audit`: **0 vulnerabilities** (was 4, incl. 2 critical via tinypool).

## Phase 7d: e2e smoke test — ✅ done (`83a535e`)
- Playwright + Chromium headless; `playwright.config.ts` auto-boots the
  dev server on port 5273.
- `e2e/smoke.spec.ts` (4 tests): boot + default pipeline, add step,
  parse error surfacing (undefined alias), draft persistence on reload.
- `npm run e2e` + `make e2e` targets; README updated; artifacts gitignored.

## Verification per phase
- `make check` (typecheck + 110 unit tests) + `make dist` green per commit.
- `npm run e2e`: 4 passed. Manual smoke via `make run`.

## Out of scope (later)
- Plugin-block editing UI, per-step shortcuts, multi-file tabs,
  offline PWA packaging.