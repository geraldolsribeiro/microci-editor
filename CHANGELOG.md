# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [0.4.4] - 2026-12-18

### Changed

- Refreshed the plugin documentation: re-imported all 33 plugin help
  fragments from the upstream microCI.dev docs site (rewritten
  common-options tables and refreshed content).

### Documentation

- `docs/microci-integration.md` now specifies the boot fragment is
  injected before `</head>`, correcting the documented injection point.

## [0.4.3] - 2026-12-18

### Added

- The top banner shows the editor version (from `package.json` at build
  time), next to the title.
- GitHub link button in the top bar opens the project repository in a new
  tab.
- The guide pane's home page lists every toolbar button with its
  description and the deployment mode it is enabled in, reusing the same
  icons the toolbar renders.
- Documentation: a toolbar table in the README; Engine usage,
  Development and Documented limitations moved to dedicated docs files;
  and `docs/microci-integration.md`, an agent-ready guide for
  implementing the API v1 contract inside the microCI server.

### Changed

- The Download button moved next to Import and uses the download icon;
  the guide's mode table no longer wraps and describes Save separately
  per mode.

## [0.4.2] - 2026-12-18

### Added

- Minimal C++ reference server for the embedded deployment mode under
  `dev/server/` (dev/test only, never shipped): implements the API v1
  contract against a real file, doubles as the integration reference for
  `microCI --editor`, and is built on the same vendored cpp-httplib the
  microCI project uses. `make dev-server` rebuilds the artifact and
  serves it; `make dev-server-test` verifies it.

### Fixed

- Saving a second time no longer fails with a spurious "the server
  version changed" conflict: the client now sends the revision returned
  by the previous save, and "Save anyway" (keep local) lets the next
  save go through.

### Documentation

- Development docs now describe both modes side by side — standalone
  (`make run`, mock API) and backend-enabled (`make dev-server`) — and
  correct the embedded boot fragment to `#mode=embedded&token=…`.
- `AGENTS.md` gains the git workflow (branch → PR → checks → merge with
  user confirmation), versioning, and changelog conventions.

## [0.4.1] - 2026-12-17

### Added

- Link to the hosted editor at
  https://geraldolsribeiro.github.io/microci-editor/ in the README.
- Every release now attaches the generated single-file editor as an
  `index.html` release asset, built and verified by CI.

### Fixed

- The hosted editor now always shows the latest version: every load
  retires stale service workers and cache storage left behind by old
  deployments, which previously kept serving the old version until
  visitors hard-refreshed several times.

## [0.4.0] - 2026-12-17

### Added

- Plugin picker for adding steps: "Add step" asks which plugin to use and
  inserts its official step template; multi-step recipes (such as the C++
  template) insert every step of the recipe.
- Step templates for all 29 official microCI plugins, embedded in the single
  offline artifact and refreshed from upstream with `npm run fetch:templates`.
- `addStepsFromTemplate` in the document engine, which inserts a plugin
  template and separates the new block from existing steps with a blank line.
- A warning in the diagnostics panel when multiple pipeline steps share the
  same name; it covers hand-edited and imported YAML as well as inserted
  templates.
- Selecting a step in the pipeline navigation now unfolds that step in the
  YAML editor.

### Changed

- New configurations start from the real microCI `.microCI.yml` example
  instead of a generated placeholder.
- Pipeline steps are folded by default in the YAML editor.
- The guide pane describes unknown-key preservation in positive,
  user-facing wording.

## [0.3.0] - 2026-12-17

### Added

- Web-native reboot: the Rust/egui desktop app was replaced by a
  TypeScript engine and React client that runs in the browser and is
  packaged as a single, fully offline HTML artifact.
- Comment-preserving YAML document engine on `eemeli/yaml`, keeping
  comments, anchors, aliases, scalar styles, key order and unknown
  fields intact across edits.
- Pipeline navigation, step list, property controls, diagnostics panel
  with JSON-schema validation, and the embedded `/api/v1` HTTP API.

[Unreleased]: https://github.com/geraldolsribeiro/microci-editor/compare/v0.4.4...HEAD
[0.4.4]: https://github.com/geraldolsribeiro/microci-editor/compare/v0.4.3...v0.4.4
[0.4.3]: https://github.com/geraldolsribeiro/microci-editor/compare/v0.4.2...v0.4.3
[0.4.2]: https://github.com/geraldolsribeiro/microci-editor/compare/v0.4.1...v0.4.2
[0.4.1]: https://github.com/geraldolsribeiro/microci-editor/compare/v0.4.0...v0.4.1
[0.4.0]: https://github.com/geraldolsribeiro/microci-editor/compare/v0.3.0...v0.4.0
[0.3.0]: https://github.com/geraldolsribeiro/microci-editor/compare/v0.1.1...v0.3.0