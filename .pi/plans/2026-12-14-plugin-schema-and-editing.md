---
title: "Plugin-aware schema & structured editing"
status: draft
created: "2026-12-14T20:23:32.439Z"
updated: "2026-12-14T20:57:38.719Z"
type: feature
---

# Plugin-Aware Schema & Structured Editing
Status: done | Created: 2026-12-14T20:23:32.439Z | Type: feature

---
# Plugin-Aware Schema & Structured Editing

Generate the full microCI YAML schema from the reference project (`../microCI/src`),
add a per-step plugin selector (`step.plugin.name`), and plugin-specific field editing.

## Reference analysis (done)
- 26 plugin names registered in `microCI/src/main.cpp` (skip, bash, asciidoc, docmd,
  doxygen, beamer, plantuml, pikchr, mermaid, git_deploy, git_publish, mkdocs_material,
  cppcheck, cpp, clang-tidy, clang-format, vhdl-format, golang, fetch, minio, jfrog,
  flawfinder, docker_build, pandoc, template, raspberry_pico, unsafe).
- Per-plugin keys extracted from each `*PluginStepParser.cpp` (`step["plugin"]["…"]`
  reads, types via `.as<T>()`/`.IsSequence()`, defaults).
- Step-level shared keys: name (required), description, only, docker, run_as, uid, gid,
  network, volumes, envs, devices, privileged, workspace, ssh{format,key,known_hosts,
  copy_from,copy_to}.
- Top-level: steps, envs (map), docker (global default image).
- Note: `docker_build` is registered to `DocmdPluginStepParser` in main.cpp (likely a
  reference-project bug); schema models the intended `DockerBuildPluginStepParser` keys.

## Phase 1: Schema (`schema/microci-pipeline.schema.json`) — DONE
- Top-level `microciVersion`, `steps`, `envs`, `docker`; `$defs` for `step`, `ssh`,
  `stringList`, `stringMap`, `plugin` (if/then dispatch on `properties.name.const`),
  `plugins` (28 entries incl. npm).
- Corrected against 121 real pipeline files from `../microCI/{test,new}` (volumes
  string-or-object, docker_build.version string|number, beamer lists/numbers,
  mkdocs_material.port string|number, nullable options, step-level `only`, skip.bash).
- poppler excluded (not a plugin upstream).
- Permanent fixtures `test/fixtures/microci-real/` (121 files) + `test/real-pipelines.test.ts`
  (parse OK, zero schema errors, round-trip stable). Commit: "Validate the pipeline
  schema against 121 real microCI files".

## Phase 2: Plugin catalog generation (`scripts/compile-schema.mjs`) — DONE
- Emits `src/generated/plugin-catalog.ts` (28 plugins; `PluginFieldDescriptor` with
  kind `text|multiline|boolean|number|string-list|freeform`).
- Byte-comparison drift test in `test/generated-validator.test.ts`.
  Commit: "Generate the plugin catalog from the schema".

## Phase 3: UI — plugin selector + fields — DONE
- `property-controls.ts`: `pluginFieldControlKind`, `describePluginFields`, `map`
  control kind, document-level `docker`/`envs` descriptors.
- `PropertyControl.tsx`: number, string-list (add/remove/edit rows) and mapping
  (envs key/value rows) controls.
- `StructuredEditor.tsx`: Plugin `<select>` (catalog + custom + none) writing
  `steps.N.plugin.name` via `setOrCreate`/`removeKey`; catalog field controls at
  `steps.N.plugin.<key>`; unknown plugin keys rendered as editable controls;
  status hint per selection state. All mutations through `onApply` (invariant 9).
- Commit: "Wire plugin selection and per-plugin field editing into the UI".

## Phase 4: Tests — DONE
- `test/ui/plugin-editor.test.tsx`: selector options, hydration, select/add/remove
  plugin, unknown plugin custom option + editable keys, catalog coverage.
- `test/ui/property-control.test.tsx`: catalog kind mapping, list/map/number controls.
- e2e smoke: plugin selection → fields → YAML update → "No errors".
- 641 unit tests / 27 files; 21 e2e passing.

## Phase 5: Docs — DONE
- README (regeneration covers catalog; real-fixture suite), docs/architecture.md
  (catalog generation, testing strategy), docs/build-and-distribution.md
  (schema-update section covers catalog drift test).

## Verification — GREEN
- `make check` (641 tests), `make dist` + `verify:artifact` (1108.8 KiB raw,
  378.3 KiB gzip), `make e2e` (21 passed).

## Progress log
- Phase 1 committed: "Validate the pipeline schema against 121 real microCI files".
- Phase 2 committed: "Generate the plugin catalog from the schema".
- Phase 3+4 committed: "Wire plugin selection and per-plugin field editing into the UI".
- Phase 5: docs update commit pending.