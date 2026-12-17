---
title: "MicroCI Editor — Evolution: Full Frontend Spec (standalone + embedded + single-file)"
status: done
created: "2026-12-14T17:27:08.796Z"
updated: "2026-12-14T19:45:39.910Z"
type: feature
---

# MicroCI Editor — Evolution: Full Frontend Spec

Status: done | Type: feature

## Progress log (appended after delivery)

All phases 1–7 and A–G are complete (commits through `8067e3a`).

### Phase H — Post-delivery review & fixes (DONE)
Full-project review after Phase G; findings fixed:

- **Real bug:** the global `?` shortcut fired while typing in the CodeMirror
  editor (contenteditable, not caught by `isTypingTarget`) — the dialog
  opened and swallowed the keystroke. Fix: treat `isContentEditable` as a
  typing target; new smoke test guards it.
- **Broken CI:** `pages.yml` still built the deleted Rust project with
  `trunk` — rewritten to build/verify the single-file artifact and deploy
  it to GitHub Pages; new `ci.yml` runs typecheck+lint+test and
  build+verify+e2e on Node 22.
- `make check` now runs ESLint (README/AGENTS already claimed it did).
- Shortcuts dialog: `Ctrl/Cmd + Y` entry added; save description made
  mode-neutral. CSP guidance corrected in `docs/security.md`.
- Gates after the fixes: 261 unit tests, 20 e2e, lint clean, artifact
  verified.

Status: done | all phases complete.
