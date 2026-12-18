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
or browser dependencies. It is usable today from Node or the browser:

```ts
import { PipelineDocumentImpl } from 'microci-editor';

// Parse failures are returned, never thrown.
const result = PipelineDocumentImpl.parse(source);
if (!result.ok) {
  console.error(result.error.message, result.error.line, result.error.col);
  return;
}
const doc = result.document;

// Read (alias-resolved deep copies).
doc.getSteps(); // [{ index: 0, name: 'build' }, ...]
doc.getValue('steps.0.run_as');

// Edit. Scalars are edited in place, preserving style and comments.
doc.setValue('microciVersion', '2');

// Structure operations on `steps`.
doc.addStep({ name: 'lint', run: 'golangci-lint run' }, 0);
doc.duplicateStep(1);
doc.moveStep(0, 2);
doc.removeStep(2);

// Comments.
doc.getComment('steps.0.name'); // { commentBefore: ..., comment: ... } | null
doc.setComment('steps.0.name', { inline: 'cached' });

// Serialize. Unmodified documents export their original source verbatim.
const output = doc.stringify();
```

### Path syntax

Paths address nodes with dot keys, bracket indices, and quoted segments:

- `steps.0.name` and `steps[0].name` are equivalent
- `x-perimeter.owner`
- `steps["weird.key"].run` — quoted segments may contain dots

Paths are strict: they never create keys, and out-of-range indexes or missing
keys throw `PathNotFoundError`. Malformed paths throw `PathParseError`.

### Error model

- `PipelineDocumentImpl.parse()` returns a `ParseResult` — `{ ok: false,
  error: PipelineParseError }` on failure; it never throws.
- Mutating operations throw `OperationError` / `PathNotFoundError` **without
  modifying the document**.
- Parser warnings (e.g. duplicate keys, ambiguous anchors) are collected via
  `doc.getWarnings()` so imperfect files stay editable.

## Documented limitations

The editor is comment-preserving, **not** a lossless YAML pretty-printer —
see [docs/yaml-preservation.md](./docs/yaml-preservation.md) for the full
policy, including anchor/alias handling, the comment policy on structural
edits, and safety limits (2 MiB parse cap, 100 000 alias-resolution cap).

## Documentation

- [Architecture](./docs/architecture.md) — layering, data flow, testing
  strategy.
- [YAML preservation](./docs/yaml-preservation.md) — invariants and limits.
- [Editor API v1](./docs/editor-api-v1.md) — embedded-mode server contract.
- [Build & distribution](./docs/build-and-distribution.md) — the single-file
  artifact and deployment modes.
- [Security](./docs/security.md) — token hygiene, limits, host
  responsibilities.
- [Implementation report](./docs/implementation-report.md) — scope, verification,
  deviations.

## Development

```sh
npm install
make check         # typecheck + lint + unit tests (vitest)
make run           # vite dev server with the API v1 mock (standalone mode)
make dist          # compile schema → tsc → vite build → dist/editor.html
make verify        # assert dist/ contains exactly a self-contained editor.html
make e2e           # playwright suites (first run: npx playwright install chromium)
```

`make run` exercises the **standalone (editor-only) mode**: the mock API
plugin stands in for the server and user data lives in `localStorage`.
To exercise the **server-coupled mode** — the real backend round-trip
against a file on disk — run the C++ reference server, which rebuilds the
artifact first so you always serve the latest version:

```sh
make dev-server                  # rebuilds dist/editor.html, serves http://127.0.0.1:10000 (PORT=… to change)
make dev-server-test             # e2e scenarios against the same binary (also rebuilds first)
```

The server seeds `dev/server/scratch.microCI.yml` from the default sample
and writes edits back to that file (with a `.bak`); the session token is
injected into the served page, so a plain visit to the URL boots in
embedded mode. See [dev/server/README.md](./dev/server/README.md) for
details.

After changing `schema/microci-pipeline.schema.json`, run
`npm run compile-schema` to regenerate the precompiled validator
(`src/generated/pipeline-validator.js`). The validator is compiled by Ajv
into plain ESM. Per-plugin help shown in the guide pane is imported from
the upstream mkdocs build with `scripts/import-plugin-docs.mjs`.

Tests live in `test/` and share fixtures in `test/fixtures/`, including the
repository's real `.microCI.yml` as a real-world fixture. The
`test/fixtures/microci-real/` suite validates every one of the 121 real
pipeline files from the upstream microCI repository (`test/` and `new/`
directories) against the schema and asserts comment-preserving round-trips.
End-to-end tests live in `e2e/` (smoke, embedded, artifact, accessibility)
and boot the Vite dev server automatically.

## License

MIT — see [LICENSE-MIT](./LICENSE-MIT).