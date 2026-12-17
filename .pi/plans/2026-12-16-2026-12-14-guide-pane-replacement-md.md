---
title: "Replace the inspector pane with a YAML editing guide pane"
status: done
created: "2026-12-16T10:39:06.936Z"
updated: "2026-12-16T10:48:35.244Z"
type: feature
---

# Replace the inspector pane with a YAML editing guide pane

## Goal

Replace the middle pane (StructuredEditor inspector) with a **guide pane** that
helps the user edit the YAML file manually. When a step is selected, the guide
shows that step's plugin documentation. Step/plugin/field editing through the
inspector UI is removed — editing happens in the YAML source, guided by the
pane.

## Key decisions

- **Source of help content: upstream pre-built HTML.** microCI's mkdocs site
  (`../microCI/site/<slug>/index.html`, 33 plugin pages) already contains
  per-plugin documentation. A repo script extracts each page's
  `<article class="md-content__inner md-typeset">` content into
  `src/help/plugins/<slug>.html` fragments (committed). **No markdown library
  in the app** — fragments are rendered directly with
  `dangerouslySetInnerHTML` (trusted, GPL-compatible content).
- **Extraction rules** (in `scripts/import-plugin-docs.mjs`, re-runnable):
  keep article content; drop headerlink anchors; strip `href` from internal
  links (keep external http/https/mailto and `#` anchors); drop internal
  `<img>` tags (upstream asset paths don't resolve in the editor).
- **Slug → plugin name**: strip `^\d+_plugin_` prefix. Covers all 29 catalog
  plugins plus 4 doc-only pages (`mkdocs_material_config`, `clang-format_config`,
  `cpp_compiler`, `default_docker_images`).
- **Full replacement**: `StructuredEditor.tsx`, `PropertyControl.tsx`,
  `property-controls.ts` and their UI tests are removed (dead after the swap).
- **Diagnostics stay**: `DiagnosticsPanel` remains in the middle pane below the
  guide content.
- **No-selection state**: small hand-written `src/help/overview.html` fragment
  (editor tour, preservation guarantees, how to hand-edit `steps`).
- **Pane identity**: `PaneVisibility.structured` → `guide`; StatusBar toggle
  "Toggle guide pane" (BookOpen icon); pane `aria-label="Pipeline guide"`.
- **No resizable divider** (user asked for a simple pane).
- CSS: compact Material-content subset scoped to the guide container
  (typography, tables, `pre/code`, Pygments token colors, `.highlight`).

## Phase 1: Import upstream docs

- [ ] `scripts/import-plugin-docs.mjs` (upstream path arg, default
      `../microCI/site`): extract fragments to `src/help/plugins/*.html` and
      emit `src/help/plugin-docs.ts` (imports + `getPluginHelp(name)` map).
- [ ] `src/help/overview.html` (hand-written).
- [ ] `src/raw.d.ts`: `declare module '*?raw'`.
- [ ] Size check (expect ~380 kB raw fragments, ~70 kB gzip).
- Gate: `make check`; commit.

## Phase 2: GuidePane + CSS

- [ ] `src/ui/GuidePane.tsx`: props `{ document, selectedStep }`; reads step
      name/plugin via document API; renders overview by default, plugin docs
      when selected; `aria-label` on wrapper; DiagnosticsPanel stays sibling.
- [ ] Guide typography/token CSS in `src/index.css`.
- [ ] Unit tests `test/ui/guide-pane.test.tsx` (overview default; plugin docs
      for selected step; unknown plugin fallback; escaping of step name).
- Gate: `make check`; commit.

## Phase 3: Swap the pane, remove the inspector

- [ ] `App.tsx`: middle pane renders `GuidePane`; remove `StructuredEditor`.
- [ ] Delete `src/ui/StructuredEditor.tsx`, `src/ui/PropertyControl.tsx`,
      `src/ui/property-controls.ts` + their three UI test files (confirm no
      other importers first).
- [ ] Rename `PaneVisibility.structured` → `guide` (`App.tsx`, `StatusBar.tsx`,
      `test/ui/status-bar.test.tsx`); update labels/icons.
- [ ] e2e: `inspector()` → guide helper; rewrite inspector-dependent smoke
      tests as guide assertions; name-edit in comment-preservation test goes
      through the YAML source.
- [ ] Docs: README, `docs/architecture.md`, AGENTS.md inspector mentions.
- Gates: `make check`, `make e2e`, `make dist` + `npm run verify:artifact`.
- Commit.

## Verification

- `make check` green at every phase; `make e2e` green; artifact single-file +
  CSP-safe; bundle delta reported.
- Manual: select steps with different plugins in dev; guide shows the right
  plugin docs; scroll sync + highlight still work.