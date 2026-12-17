---
title: "Plugin picker with microCI step templates"
status: draft
created: "2026-12-17T15:42:58.264Z"
updated: "2026-12-17T16:08:06.094Z"
type: feature
---

# Plugin picker with microCI step templates

When the user clicks **Add step**, the editor asks which plugin to use and
inserts a step pre-filled from microCI's official template (`new/` folder of
`geraldolsribeiro/microCI`), preserving the template's comments and styles.

## Decisions (from Q&A)
- Embed **all 29 step templates** (files in `new/` containing a top-level
  `steps:` key). Config-only files (`clang-format_config.yml`,
  `gitlab-ci.yml`, `mkdocs_material_config.yml`) and `.md` are excluded.
- Multi-step recipes insert **all their steps** (e.g. cpp → 4 steps).
- Always insert **at the end** of the steps sequence.
- Picker identifier = **filename stem** (matches microCI docs naming, e.g.
  `poppler` even though its template internally uses the `bash` plugin).

## Phase 1: Fetch script + template assets

- [x] `scripts/fetch-step-templates.mjs`, mirroring `import-plugin-docs.mjs`
  conventions (trees API for discovery, raw.githubusercontent.com for bodies,
  `MICROCI_TEMPLATES_REF` env default `master`, optional `GITHUB_TOKEN`,
  User-Agent header):
  - discover `new/*.yml` blobs in `geraldolsribeiro/microCI@REF`;
  - keep files whose content has a line matching `/^steps\s*:/`;
  - write each byte-identical to `src/templates/<name>.yml`;
  - regenerate `src/templates/index.ts` (code-gen, like `plugin-docs.ts`):
    `?raw` imports (bindings sanitized for hyphens), exported
    `STEP_TEMPLATES: readonly StepTemplate[]` sorted by plugin name;
  - warn (not delete) about stale `.yml` files in `src/templates/`.
- [x] `src/templates/README.md` — provenance + refresh command
  (`npm run fetch:templates`), do-not-hand-edit note (style of
  `src/samples/README.md`).
- [x] `package.json`: `"fetch:templates": "node scripts/fetch-step-templates.mjs"`.
- [x] Run the script → 29 templates + `index.ts` land in `src/templates/`.
- [x] Verify: typecheck, lint, all templates parse.

## Phase 2: Engine API

- [x] `PipelineDocument.addStepsFromTemplate(templateSource: string): void`
  in `src/engine/document.ts` (+ interface):
  - parse `templateSource`; on failure throw `OperationError`;
  - template must be a mapping with a non-empty `steps` sequence, else
    `OperationError`;
  - `ensureSteps()` on the target document (auto-create `steps:`);
  - append `cloneNode(item)` for every template step item (comments, scalar
    styles, key order preserved; anchors stripped by `cloneNode`);
  - `#markModified()`.
- [x] Unit tests (`test/templates.test.ts`):
  - inserts all steps of a multi-step template at the end;
  - template comments survive `stringify()`;
  - auto-creates `steps:` when absent; existing steps untouched;
  - errors: unparseable template, no `steps:`, `steps:` not a sequence;
  - every bundled `STEP_TEMPLATES` entry parses and yields ≥1 step; keys
    unique + sorted; every template inserts through the API.

## Phase 3: Plugin picker dialog

- [x] `src/ui/PluginPickerDialog.tsx` (shadcn Dialog + Input, pattern of
  `ShortcutsDialog`): title "Choose a plugin", search box filtering by
  plugin name (case-insensitive substring), scrollable list of buttons from
  `STEP_TEMPLATES`, empty state; `onPick(plugin)`; Escape/backdrop close via
  Dialog defaults. Query resets on close.
- [x] `PipelineNav.tsx`: "Add step" opens the picker (local state); on pick:
  `onApply((d) => d.addStepsFromTemplate(source))` then `onSelect(first
  inserted index)`; the nav scroll + editor unfold/highlight follow from the
  existing selection effects.
- [x] UI tests: `test/ui/plugin-picker.test.tsx` (list renders all templates,
  search filters, empty state, pick reports the plugin name) + updated
  `test/ui/pipeline-nav.test.tsx` (picker flow, captured mutator inserts the
  template, `onSelect` receives the first new index).

## Phase 4: e2e + gate

- [x] e2e (smoke.spec.ts): `addStepViaPicker` helper; "adding a step asks for
  a plugin and inserts its template" (dialog → pick `bash` → editor shows
  template content, nav gains the step, it is selected); import/undo test and
  all embedded specs updated to the picker flow.
- [x] Full gate: typecheck ✓ · `make check` 657 tests / 30 files ✓ ·
  `make e2e` 23 passed ✓ · `make dist` + `verify:artifact` ✓ ·
  artifact 1465.7 KiB raw / 366.8 KiB gzip (+27.5 KiB / +7 KiB gzip over
  1438.2/359.8) · lint ✓ · typos ✓.

## Commits
1. `Fetch step templates from GitHub` — script, `src/templates/`, README,
   package.json. (3adb950)
2. `Add addStepsFromTemplate to the document engine` — engine + tests. (9ce92e9)
3. `Ask for a plugin when adding a step` — dialog, nav wiring, tests + e2e.