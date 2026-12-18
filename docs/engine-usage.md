# Engine usage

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

## Path syntax

Paths address nodes with dot keys, bracket indices, and quoted segments:

- `steps.0.name` and `steps[0].name` are equivalent
- `x-perimeter.owner`
- `steps["weird.key"].run` — quoted segments may contain dots

Paths are strict: they never create keys, and out-of-range indexes or missing
keys throw `PathNotFoundError`. Malformed paths throw `PathParseError`.

## Error model

- `PipelineDocumentImpl.parse()` returns a `ParseResult` — `{ ok: false,
  error: PipelineParseError }` on failure; it never throws.
- Mutating operations throw `OperationError` / `PathNotFoundError` **without
  modifying the document**.
- Parser warnings (e.g. duplicate keys, ambiguous anchors) are collected via
  `doc.getWarnings()` so imperfect files stay editable.
