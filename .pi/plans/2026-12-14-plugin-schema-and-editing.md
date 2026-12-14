---
title: "Plugin-aware schema & structured editing"
status: draft
created: "2026-12-14T20:23:32.439Z"
type: feature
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

## Phase 1: Schema (`schema/microci-pipeline.schema.json`)
- Add top-level `envs`, `docker`; extend `step` and `ssh` defs.
- `$defs/plugins`: one subschema per plugin (types, descriptions, required, defaults
  documented); `plugin` def dispatches via `allOf` + `if/then` on `properties.name`.
- Unknown keys remain allowed everywhere (editor philosophy).
- Verify: `npm run compile-schema` succeeds; Ajv compiles the if/then.

## Phase 2: Plugin catalog generation (`scripts/compile-schema.mjs`)
- Emit `src/generated/plugin-catalog.ts` from `$defs/plugins`:
  `{ name, fields: [{ key, type: 'text'|'multiline'|'boolean'|'string-list'|'object',
  description?, defaultValue?, required? }] }`.
- Update `scripts/compile-schema.d.mts`; drift test regenerates & compares bytes.

## Phase 3: UI — plugin selector + fields
- Descriptors derived from the catalog via `property-controls.ts` helpers.
- `PropertyControl`: new `string-list` kind with row add/remove/edit control.
- `StructuredEditor`: Plugin select (catalog names + custom value + none) writing
  `steps.N.plugin.name` via `setOrCreate`; when a known plugin is selected, render its
  field controls at `steps.N.plugin.<key>` reusing `PropertyControl`.
- No engine calls in components (invariant 9) — all through `onApply`.

## Phase 4: Tests
- Schema tests: valid/invalid per-plugin examples, unknown plugin tolerated, required
  fields (git_deploy repo/git_dir/work_tree, git_publish git_url, beamer source,
  bash|sh anyOf).
- Catalog drift test in `test/generated-validator.test.ts` style.
- RTL: plugin select changes document; string-list add/remove.
- e2e smoke: choose plugin for a step, verify YAML updates.

## Phase 5: Docs
- README (schema + plugin editing), docs/architecture.md, docs/build-and-distribution.md
  (regeneration covers catalog).

## Verification
- `make check`, `make dist`, `npm run verify:artifact`, `make e2e` all green.
- Small focused commits per phase; typecheck+tests green before each.