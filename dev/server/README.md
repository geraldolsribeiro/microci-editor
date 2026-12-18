# Dev reference server

A **development/testing tool** for the [microci-editor](https://github.com/geraldolsribeiro/microci-editor)
project — it is **never shipped** (nothing here enters `dist/`).

`main.cpp` is a minimal C++17 HTTP server built on **cpp-httplib** — the
same library and version (0.71.0) the microCI project vendors in
`include/3rd/httplib.h`; the identical header is vendored here next to
`main.cpp` so code ports over unchanged. It implements the **API v1 contract**
described in [`docs/editor-api-v1.md`](../../docs/editor-api-v1.md) against a
real file on disk. It plays the role that the microCI backend plays in the embedded
deployment scenario, so:

- the editor's embedded mode (load → edit → save → conflict) can be
  exercised end to end **without** the microCI project (`make dev-server-test`);
- it doubles as the **reference implementation** for what
  [`microCI --editor`](https://github.com/geraldolsribeiro/microCI) must add
  — today that server only serves the static `index.html`, so the editor
  boots in standalone mode there.

## Usage

```bash
make dev-server-build          # g++ -std=c++17 -pthread → dev/server/build/
make dist                      # build the single-file editor (dist/editor.html)
make dev-server                # serve dist/editor.html + API on :10000
make dev-server PORT=18000     # any port
make dev-server-test           # run e2e/dev-server.spec.ts against it
```

`make dev-server` seeds `dev/server/scratch.microCI.yml` from the default
sample on first run (gitignored, along with `build/` and `*.bak`). Flags:

```text
--port N       listen port (default 10000, like `microCI --editor`)
--config PATH  the pipeline file to load and save (default ./.microCI.yml)
--html PATH    single-file editor to serve (default dist/editor.html)
--token HEX    session token (default: random 128-bit hex per run)
--open         best-effort xdg-open of the editor URL
```

Bind is `127.0.0.1` only, same as microCI. `GET /stop` shuts the server down
(mirroring `microCI --editor`).

## How the two deployment scenarios behave

| Scenario | Boot | Load | Save |
| --- | --- | --- | --- |
| **Standalone (no server)** — open the HTML from `file://` or any static host | no fragment → standalone mode | default sample, `localStorage` drafts, file import | local only: draft autosave + **Download YAML** (server features suppressed) |
| **Coupled (main)** — this server or `microCI --editor` | served HTML injects `#mode=embedded&token=…`, the app scrubs it and stores the token in `sessionStorage` | `GET /api/v1/config` loads the initially-picked file | Toolbar **Save** PUTs back to the same file with `If-Match` optimistic concurrency |

## Endpoints implemented

All `/api/v1` routes require the `X-microCI-Token` header (401 otherwise) and
answer with the structured error body from the contract.

| Route | Behavior |
| --- | --- |
| `GET /`, `/index.html`, `/editor.html` | serves the editor HTML with an injected `<script>` that sets the bootstrap fragment when the URL has none |
| `GET /api/v1/session` | `canSave/canValidate: true`, `readOnly: false` |
| `GET /api/v1/config` | `{filename, path, source, revision}` + `ETag` |
| `PUT /api/v1/config` | `If-Match` required (428), mismatch → 412 with `details.serverRevision/serverSource`, bad body → 422; on success: `.bak` backup + atomic write (tmp + rename), responds `{revision, backup, savedAt, unchanged}` |
| `POST /api/v1/validate` | always `{ok:true,…}` — the editor validates client-side; a real host may add schema checks |
| `GET /stop` | goodbye page, then exit |

**Revision semantics**: `revision = W/"<fnv1a-64 hex of file content>"`,
recomputed from disk on every request. External edits therefore change the
revision automatically and the next save collides (412) — no in-memory
bookkeeping needed. An identical `PUT` reports `unchanged: true` and keeps
the revision.

## What must change in the microCI project

Checklist for wiring the real `microCI --editor` (this repo is the reference
for each item; `src/main.cpp` already has the static server and `/stop`):

1. **Pick the configuration file.** Add a way to choose which
   `.microCI.yml` the editor loads and saves (e.g. `microCI --editor
   [path]`, defaulting to the file in the current directory). Pass its
   absolute path to the editor server.
2. **Serve the API** on the same `127.0.0.1:10000` server, under `/api/v1`,
   following the table above and [`docs/editor-api-v1.md`](../../docs/editor-api-v1.md).
   The reference `main.cpp` (~500 lines on cpp-httplib, the library already
   vendored in `include/3rd/httplib.h`) can be adapted directly — same
   header, same routes, only the file paths, token issuance and config-file
   selection differ.
3. **Issue a token per server run** and get it to the editor. Two options,
   both supported by the editor today:
   - open the browser with `http://127.0.0.1:10000/#mode=embedded&token=…`
     (the app moves the token to `sessionStorage` and scrubs the URL); or
   - inject the same one-line `<script>` into the served HTML (what this dev
     server does — any plain visit then boots embedded).
   Reject API requests without `X-microCI-Token` (401 + error body).
4. **Save semantics**: compare `If-Match` against the revision of the file
   **as it is on disk right now** (content hash keeps external edits working),
   answer 412 with `details.serverRevision` and `details.serverSource`, write
   `<file>.bak` of the previous content, then swap the file atomically
   (tmp + rename).
5. **Keep the constraints**: bind `127.0.0.1` only, no CORS headers, same
   origin only, `/stop` still works.
6. **Update the docs**: `docs/122_embedded_editor.md` currently says the
   embedded mode "is not implemented by `microCI --editor` yet" — drop that
   limitation once the API lands, and mention load/save + conflict behavior.

Verification gate for the microCI side: everything in
[`e2e/dev-server.spec.ts`](../../e2e/dev-server.spec.ts) (token rejection,
injected bootstrap, disk round-trip with backup, external-edit 412) must pass
against `microCI --editor` the same way it passes against this server.