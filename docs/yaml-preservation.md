# YAML preservation policy

The editor's core promise: editing a pipeline must not destroy the author's
intent. This document defines what is preserved, how, and the documented
limits.

## Invariants

1. **The YAML AST is authoritative.** The document is modeled as an
   `eemeli/yaml` v2 `Document`; the editor never converts whole documents to
   JSON and back.
2. **Unmodified documents round-trip verbatim.** `stringify()` on a document
   that has not been mutated returns the original source bytes exactly.
3. **Mutations are surgical.** Scalars are edited in place (style, quoting,
   and anchors preserved); sequences are reordered by moving existing nodes,
   not reconstructing them.
4. **Unknown fields survive.** Keys the schema does not define are kept and
   surfaced read-only in the property controls.
5. **Failed operations do not corrupt.** Any throwing operation leaves the
   document byte-identical; parse failures are returned, not thrown.

## What is preserved across edits

- Comments (before-key, inline, and section comments) in untouched regions.
- Anchors and aliases; alias resolution is capped (100 000 resolutions) and
  refuses deep graphs with an `OperationError` rather than partially
  expanding.
- Scalar styles: quoting, block scalars (`|`, `>`), flow vs block collections.
- Key order and indentation of untouched regions.
- Duplicate keys parse as warnings (`DUPLICATE_KEY`) so imperfect files stay
  editable.

## Comment policy on structural edits

- `removeStep`/`removeKey` drop the comment attached to the removed node.
- `duplicateStep` copies the source step including its comments.
- `moveStep` moves nodes (and their comments) without reconstruction.
- A comment written *before the first item of a sequence* is stored on the
  sequence node itself; reordering items does not move it.

## Documented limitations

The editor is comment-preserving, **not** a lossless YAML pretty-printer:

- After an edit, untouched regions are re-serialized by the `yaml` library
  and may differ in whitespace or line wrapping in rare cases (blank-line
  placement, indentation quirks).
- Comment re-association after structural edits is best effort.
- Merge keys (`<<:`) appear as `<<` in the plain projection used for
  validation.
- Description normalization on save is a deliberate legacy behavior from the
  Rust editor (empty `description` keys are stripped).

## Engine guards

- `MAX_SOURCE_BYTES` — 2 MiB parse cap.
- `MAX_ALIAS_RESOLUTIONS` — 100 000; exceeding it throws
  `OperationError("Alias resolution exceeded the safety limit; the document
  was not modified.")`.
- `toPlain(aliasLimit?)` accepts a lower cap for callers that need one.

## Verification

`test/roundtrip.test.ts`, `test/comments.test.ts`, and `test/document.test.ts`
assert byte-verbatim round-trips on the fixtures (including the repo's real
`.microCI.yml`) and preservation of comments, anchors, aliases, and styles
after every supported mutation.