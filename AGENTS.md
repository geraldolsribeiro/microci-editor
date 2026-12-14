# AGENTS.md

Guidance for AI coding agents working in this repository.

## Vision

**microCI Editor** — *Your pipeline. Your perimeter. Your editor.*

A visual, web-native editor for [microCI](https://microci.dev/) workflow
files (`.microCI.yml`) that runs **entirely in the browser**. The core
proposition is privacy and air-gap friendliness: a team can edit its
pipelines inside a sealed network without handing configuration files to an
external service. There is **no backend, no telemetry, no network I/O** —
ever. Everything the editor does happens locally on the user's machine.

The project is a reboot: the original Rust/egui implementation was removed
deliberately. Retain its functional requirements and domain knowledge
(workflow steps with `name`, `description`, `only`, `run_as`, `network`,
`docker`, `plugin` fields; comment-preserving editing; description
normalization on save), but implement everything new as a web-native core.

## Stack (locked)

| Concern       | Choice                             |
|---------------|------------------------------------|
| Language      | TypeScript (strict mode)           |
| UI            | React + shadcn/ui                  |
| YAML engine   | `eemeli/yaml` v2 (Document API)    |
| Source editor | CodeMirror 6                       |
| Validation    | JSON Schema + Ajv                  |
| Persistence   | `localStorage`                     |
| Build         | Vite                               |
| Deployment    | Static / offline (no server logic) |

Do not introduce backend dependencies, runtime network calls, or
non-browser-targeting packages into the app.

## Architectural invariants

These rules protect the editor's core promise — editing YAML without
destroying the user's intent. Violating any of them is a bug, not a
trade-off.

1. **The YAML Document AST is the authoritative representation.** Never
   model the configuration as plain JSON objects internally.
2. **Never round-trip through JSON.** Converting the whole document to JSON
   and back to YAML destroys comments, anchors, styles, and key order.
3. **Mutate scalar nodes in place** whenever possible.
4. **Reorder existing nodes rather than reconstructing them.**
5. **Preserve unknown fields.** The editor must never drop keys it doesn't
   understand — microCI evolves; the editor must not lag it.
6. **Preserve comments, anchors, aliases, and scalar styles** wherever the
   YAML library supports it.
7. **Reject invalid operations without corrupting the document.** A failed
   edit must leave the document byte-identical.
8. **Retain the original source text** for recovery and unchanged exports.

Known hard boundary: *comment preservation* (target) vs. *fully lossless
source editing* (out of scope). Exact indentation quirks, blank-line
placement, and comment re-association after structural edits are best
effort. Document limitations honestly in the README; never claim lossless.

## Repository layout (target)

```
src/
  engine/        # standalone YAML document engine (PipelineDocument)
  ui/            # React + shadcn/ui application
  editor/        # CodeMirror 6 integration
  schema/        # JSON Schema for microCI workflows + Ajv wiring
test/
  fixtures/      # representative .microCI.yml files (shared with engine tests)
index.html       # Vite entry
.microCI.yml     # sample workflow (kept from the Rust era, still valid)
microCI.yml.sample
```

Layering rule: the **engine** (YAML editing core) must remain free of React
and browser-API dependencies so it can be unit-tested headlessly and reused.
The UI consumes the engine; the engine never imports the UI.

## Commands

```sh
npm install
npm run dev        # Vite dev server
npm run build      # typecheck + production build (static output)
npm run test       # Vitest
npm run typecheck  # tsc --noEmit (strict)
```

(Check `package.json` scripts as the source of truth; keep the README in
sync when scripts change.)

## Testing requirements

- Vitest for all tests. Fixtures live in `test/fixtures/` and are shared
  between engine tests and UI tests.
- Every fixture must exercise: document comments, inline comments,
  multiline block scripts, anchors, aliases, quoted strings, and unknown
  fields.
- Tests assert **both** semantic correctness of produced YAML **and**
  preservation of comments/anchors/styles.
- Round-trip tests: parse → stringify an unmodified fixture and diff the
  output; document every tolerated deviation.

## Phases

- **Phase 1 (done):** remove legacy Rust project.
- **Phase 2:** YAML document engine — standalone TypeScript library
  (`PipelineDocument`: parse, path-based get/set, step
  add/remove/duplicate/reorder, comments, serialize, validation). All core
  tests must pass before any UI work.
- **Phase 3:** React + shadcn/ui shell; CodeMirror 6 source view backed by
  the engine.
- **Phase 4:** validation UX (Ajv + JSON Schema), localStorage persistence,
  import/export.

Do not start a later phase while earlier-phase tests are failing.

## Conventions

- TypeScript strict; no `any` in public APIs; prefer discriminated unions
  for errors/results over exceptions crossing module boundaries.
- ESM only; Vite handles bundling.
- Keep the engine deterministic and synchronous — YAML editing here is fast
  enough; no async plumbing without a measured reason.
- Offline-first: if a feature would need a network call, it is out of scope.
- Update this file when the stack, invariants, or phases change.

## Domain knowledge (carried over from the Rust editor)

- A microCI workflow is a mapping whose `steps` key holds a sequence of
  step mappings. Common editable fields per step: `name`, `description`,
  `only`, `run_as`, `network`, `docker`, plus `plugin` blocks.
- Legacy editor behaviors worth keeping: strip empty `description` keys on
  save; keep non-empty `description` adjacent to `name`.
- `.microCI.yml` and `microCI.yml.sample` in the repo root are valid,
  real-world fixtures — use them in engine tests.
