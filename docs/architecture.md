# Architecture

microCI Editor is a browser-native, comment-preserving YAML editor for
microCI pipeline files. It runs in two deployment modes:

- **Standalone** — a static app (single file, `dist/editor.html`) opened from
  disk (`file://`) or any static host. Fully offline; the only persistence is
  `localStorage` drafts.
- **Embedded** — the same app served by a microCI server inside an iframe.
  The server exposes [API v1](./editor-api-v1.md) at same-origin `/api/v1`;
  the editor loads and saves the server's configuration file and never
  persists locally.

## Layering

```
src/
  engine/        YAML document engine (PipelineDocument) — pure, no React/DOM/HTTP
  application/   EditorController — document lifecycle, commands, history,
                 conflict handling. The only place UI state is produced.
  api/           API v1 contracts, typed client, embedded bootstrap
                 (token from URL fragment → sessionStorage + URL scrubbing).
  storage/       ConfigurationStorage implementations:
                   standalone.ts  — default source + draft-backed storage
                   server-storage.ts — API v1 ↔ Configuration, revision tracking
                   draft-store.ts — localStorage draft persistence (versioned)
                   settings.ts    — user settings (draft persistence toggle)
                   configuration.ts — shared types (Configuration, SaveResult)
  ui/            React + shadcn/ui components. Consume the controller only —
                 never the engine AST, never fetch directly.
  components/ui/ shadcn/ui primitives.
mock/            Dev-only mock of API v1 (Vite middleware, `apply: 'serve'`).
scripts/         Build tooling (schema precompile, doc import, artifact packaging/verify).
schema/          JSON Schema for microCI pipelines (draft 2020-12).
test/ e2e/       Vitest unit/RTL suites; Playwright end-to-end suites.
```

Dependency rule: `engine` depends on nothing but `yaml`. `application` and
`storage` depend on `engine`. `api` depends on `contracts` only. `ui` depends
on `application` (via `EditorController`) and renders state — components
never call engine or fetch APIs themselves.

## Data flow

1. **Load.** The controller calls `ConfigurationStorage.load()`, parses the
   source with `PipelineDocumentImpl.parse()`, and adopts it as the working
   configuration. Parse failures surface as `state.loadError`/`parseError`
   instead of throwing.
2. **Edit.** UI commands go through `controller.applyCommand()`, which
   re-parses, mutates the AST, and stringifies. Every accepted mutation
   pushes a bounded snapshot (~100) onto the undo stack; `setSource` from
   the CodeMirror pane coalesces rapid keystrokes.
3. **Save.** `controller.save()` runs the save pipeline: local syntax check →
   `PUT` (embedded) or draft/local persistence (standalone) → revision update.
   A `412 revision_conflict` becomes `state.conflict`, resolved explicitly by
   the user in the conflict dialog (reload server version, or keep local and
   overwrite on next save).
4. **Validate.** `validatePipeline()` runs the precompiled Ajv standalone
   validator against the document's plain projection; parser warnings and
   schema issues are merged into one diagnostics list.

## State management

There is no Redux and no context store. `EditorController` owns all state
and exposes `subscribe`/`getState` for `useSyncExternalStore`; `App.tsx`
reads `state` and dispatches commands. Autosave (standalone) and draft
recovery are effects in `App.tsx` driven by controller state.

## Engine guarantees

See [yaml-preservation.md](./yaml-preservation.md). Highlights: unmodified
documents export their original bytes verbatim; mutations never round-trip
through JSON; failed operations throw without modifying the document; parse
has a 2 MiB cap and alias resolution a 100 000-resolution cap.

## Schema validation

`schema/microci-pipeline.schema.json` (draft 2020-12) is compiled at build
time by `scripts/compile-schema.mjs` into a self-contained ESM validator
(`src/generated/pipeline-validator.js`), so the schema and the generated
artifact can never drift. The runtime bundle never executes
`new Function`, so the artifact is safe under a strict CSP. Regenerate
with `npm run compile-schema`; tests assert the committed generated file
is in sync with the schema.

Per-plugin help in the guide pane comes from upstream: `scripts/import-plugin-docs.mjs`
fetches the plugin pages from the published documentation site
(<https://github.com/geraldolsribeiro/microci.dev>, the built mkdocs site;
pages live at `plugins/NNN_plugin_*/index.html`), extracts their article
content into committed HTML fragments (`src/help/plugins/`), strips
references that cannot resolve inside the editor, and regenerates the
`src/help/plugin-docs.ts` lookup. Re-run it after the upstream docs site is
rebuilt and published. `MICROCI_DOCS_REF` selects the branch or tag
(default `master`); discovery uses one GitHub API call and page bodies come
from raw.githubusercontent.com, so an optional `GITHUB_TOKEN` only matters
under repeated runs or CI.

## Testing strategy

- **Vitest** (`test/`): engine round-trip/preservation suites, controller,
  storage, API client/bootstrap, mock API, and RTL suites for UI components
  (jsdom), including plugin selection and per-plugin field editing. Fixtures
  in `test/fixtures/` include the repo's real `.microCI.yml` plus
  `test/fixtures/microci-real/`, 121 genuine pipeline files copied from the
  upstream microCI repository and validated against the schema on every run.
- **Playwright** (`e2e/`): smoke (standalone flows), embedded (API v1 via
  route interception against the framework-free `mock/api-v1.ts`), artifact
  (`file://` boot with zero external requests), accessibility (axe-core).
- Dev-only tooling (`mock/`) is registered with `apply: 'serve'` and is
  verified absent from production builds.