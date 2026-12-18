# microCI Editor

> Your pipeline. Your perimeter. Your editor.

**[Try it online → https://geraldolsribeiro.github.io/microci-editor/](https://geraldolsribeiro.github.io/microci-editor/)**

A browser-native editor for [microCI](https://microci.org) YAML pipeline
files. It parses YAML into an AST, lets you edit the pipeline structure and
values, and writes the file back **without destroying your comments,
anchors, aliases, quoting style, or unknown fields**.

- **Runs entirely in your browser.** No backend, no network calls, no
  telemetry. Your pipeline never leaves your machine.
- **Comment-preserving.** Edits are applied to the YAML AST, never through a
  JSON round-trip, so everything you did not touch survives byte-for-byte.
- **Offline-ready.** The build produces a single self-contained
  `dist/editor.html` that opens straight from disk (`file://`) or from any
  static host.

## Deployment modes

- **Standalone** — open `dist/editor.html` locally or host it anywhere.
  Fully offline; edits are kept as browser-local drafts (`localStorage`),
  which can be disabled in Settings. Every [release](https://github.com/geraldolsribeiro/microci-editor/releases)
  attaches the prebuilt single-file editor as `index.html`.
- **Embedded** — served by a microCI server inside an iframe. The editor
  loads and saves the server's configuration through the same-origin
  [API v1](./docs/editor-api-v1.md) with optimistic concurrency and an
  explicit conflict flow. No local persistence in this mode.

## Toolbar

The toolbar buttons, what each one does, and in which deployment mode it
is enabled:

```
┌─────┬─────────────────────────────────────────────────────────────────────────────┬────────────┐
│ Cmd │ Command description                                                         │ Mode       │
├─────┼─────────────────────────────────────────────────────────────────────────────┼────────────┤
│ 📄  │ New — Start a fresh configuration                                           │ Standalone │
├─────┼─────────────────────────────────────────────────────────────────────────────┼────────────┤
│ 📂  │ Open — Open a configuration from disk                                       │ Standalone │
├─────┼─────────────────────────────────────────────────────────────────────────────┼────────────┤
│ 📤  │ Import YAML file — Bring a YAML file in as the current document             │ Standalone │
├─────┼─────────────────────────────────────────────────────────────────────────────┼────────────┤
│ 💾  │ Save — Write the current configuration to the project pipeline file on disk │ Embedded   │
├─────┼─────────────────────────────────────────────────────────────────────────────┼────────────┤
│ 💾  │ Save — Store the current configuration as a draft in the browser            │ Standalone │
├─────┼─────────────────────────────────────────────────────────────────────────────┼────────────┤
│ 📥  │ Download YAML — Download the current pipeline as a YAML file                │ Both modes │
├─────┼─────────────────────────────────────────────────────────────────────────────┼────────────┤
│ 🔄  │ Reload from storage — Discard unsaved changes and reload from storage       │ Both modes │
├─────┼─────────────────────────────────────────────────────────────────────────────┼────────────┤
│ ↩️  │ Undo — Undo the last edit                                                   │ Both modes │
├─────┼─────────────────────────────────────────────────────────────────────────────┼────────────┤
│ ↪️  │ Redo — Redo the last undone edit                                            │ Both modes │
├─────┼─────────────────────────────────────────────────────────────────────────────┼────────────┤
│ 📋  │ Copy YAML — Copy the current YAML to the clipboard                          │ Both modes │
├─────┼─────────────────────────────────────────────────────────────────────────────┼────────────┤
│ ⚙️  │ Settings — Open the editor settings                                         │ Both modes │
└─────┴─────────────────────────────────────────────────────────────────────────────┴────────────┘
```

The `Cmd` column shows representative glyphs; the real toolbar renders the
same actions as [lucide](https://lucide.dev) icons. The same table is
rendered inside the app on the guide pane's home page.

## Status

The full frontend spec is implemented: comment-preserving YAML engine,
React + shadcn/ui client (CodeMirror source pane, structured step editor,
schema-typed property controls, diagnostics), standalone and embedded
operation, and a single-file CSP-safe production artifact. See
[docs/implementation-report.md](./docs/implementation-report.md) for the
phase-by-phase report.

## Engine usage

The engine (`src/engine/`) is a standalone TypeScript library with no React
or browser dependencies. See [docs/engine-usage.md](./docs/engine-usage.md)
for parsing, reading, editing, comments, paths and the error model.

## Documented limitations

The editor is comment-preserving, **not** a lossless YAML pretty-printer —
see [docs/limitations.md](./docs/limitations.md) and
[docs/yaml-preservation.md](./docs/yaml-preservation.md) for the full
policy and safety limits.

## Documentation

- [Architecture](./docs/architecture.md) — layering, data flow, testing
  strategy.
- [Engine usage](./docs/engine-usage.md) — the standalone YAML document
  library: paths, editing, error model.
- [YAML preservation](./docs/yaml-preservation.md) — invariants and limits.
- [Editor API v1](./docs/editor-api-v1.md) — embedded-mode server contract.
- [microCI integration](./docs/microci-integration.md) — agent-ready
  instructions for implementing API v1 inside the microCI server.
- [Build & distribution](./docs/build-and-distribution.md) — the single-file
  artifact and deployment modes.
- [Security](./docs/security.md) — token hygiene, limits, host
  responsibilities.
- [Development](./docs/development.md) — build, test and dev-server
  workflows.
- [Documented limitations](./docs/limitations.md) — known limits of the
  YAML engine.
- [Implementation report](./docs/implementation-report.md) — scope, verification,
  deviations.

## Development

See [docs/development.md](./docs/development.md) for the build, test,
dev-server and schema-compilation workflows.

## License

MIT — see [LICENSE-MIT](./LICENSE-MIT).