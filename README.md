# microCI Editor

> Your pipeline. Your perimeter. Your editor.

A browser-native editor for [microCI](https://microci.org) YAML pipeline
files. It parses YAML into an AST, lets you edit the pipeline structure and
values, and writes the file back **without destroying your comments,
anchors, aliases, quoting style, or unknown fields**.

- **Runs entirely in your browser.** No backend, no network calls, no
  telemetry. Your pipeline never leaves your machine.
- **Comment-preserving.** Edits are applied to the YAML AST, never through a
  JSON round-trip, so everything you did not touch survives byte-for-byte.
- **Offline-ready.** The built app is static files; deploy anywhere or just
  open it locally.

## Status

The YAML document engine is implemented and covered by tests. The React
shadcn/ui client (CodeMirror editor, step list, form panels) is next — see
the phase roadmap in [AGENTS.md](./AGENTS.md).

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

The editor is comment-preserving, **not** a lossless YAML pretty-printer:

- A comment written before the first item of a list is stored on the sequence
  itself; reordering items does not move that comment.
- Fully unquoted, unmodified documents round-trip through their original
  source, but after an edit, untouched regions are re-serialized by the
  `yaml` library and may differ in whitespace or line wrapping in rare cases.
- Duplicate keys parse as warnings, not errors, so you can open and fix
  imperfect files; validation of duplicate keys is planned for the schema
  validation phase.

## Development

```sh
npm install
npm run typecheck   # tsc --noEmit (strict)
npm test            # vitest run
npm run test:ui     # vitest with browser UI (live feedback while developing)
npm run e2e         # playwright smoke tests (first run: npx playwright install chromium)
```

Tests live in `test/` and share fixtures in `test/fixtures/`, including the
repository's real `.microCI.yml` as a real-world fixture. End-to-end smoke
tests live in `e2e/` and boot the Vite dev server automatically.

## License

MIT — see [LICENSE-MIT](./LICENSE-MIT).