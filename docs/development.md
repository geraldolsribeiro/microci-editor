# Development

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
embedded mode. See [dev/server/README.md](../dev/server/README.md) for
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
