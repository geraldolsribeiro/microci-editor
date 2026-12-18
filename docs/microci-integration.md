# Integrating the microCI Editor API into the microCI project

> **Audience**: an AI coding agent (or developer) working **in the
> [microCI](https://github.com/geraldolsribeiro/microCI) repository** to
> implement `microCI --editor`. This document is self-contained: everything
> needed to implement and verify the integration is here.
>
> The editor frontend is finished and shipped. It only needs the host server
> to speak **API v1**. Nothing in the editor needs to change.

## Mission

Make `microCI --editor` serve the single-file editor and the API v1
contract on `127.0.0.1:10000`, so the editor boots in **embedded mode**:
load the project's `.microCI.yml`, edit it, save it back with optimistic
concurrency, and handle conflicts.

Today `microCI --editor` only serves a static `index.html` (the editor then
boots in standalone mode). The reference implementation of every piece below
lives in the microci-editor repo at `dev/server/main.cpp` (~500 lines on
cpp-httplib 0.71.0 — the **exact same library version** microCI vendors in
`include/3rd/httplib.h`), and can be adapted directly.

## Hard constraints

- Bind **`127.0.0.1` only**; no CORS headers; same-origin only.
- Every `/api/v1` request must carry `X-microCI-Token: <token>`; reject
  anything else with `401` and the structured error body (below).
- All `PUT` saves are **conditional** on `If-Match` — never overwrite
  blindly.
- `/stop` must keep working as it does today.
- Do not change the editor artifact; only the microCI server side.

## The wire contract (API v1)

All routes are prefixed `/api/v1`. All responses are JSON. Error responses
always use this body:

```json
{
  "error": {
    "code": "revision_conflict",
    "message": "Human-readable explanation.",
    "details": {}
  }
}
```

`code` is a stable machine-readable string. `details` is endpoint-specific
and optional.

### `GET /api/v1/session`

```json
{
  "user": { "name": "microci" },
  "capabilities": { "canSave": true, "canValidate": true, "readOnly": false }
}
```

Report `readOnly: true` / `canSave: false` when the configuration must not
be modified.

### `GET /api/v1/config`

Read the configuration file **from disk on every request**. Respond `200`
with the revision in **both** the body and the `ETag` header:

```json
{
  "filename": ".microCI.yml",
  "path": "/abs/path/to/.microCI.yml",
  "source": "microciVersion: \"1\"\nsteps: []\n",
  "revision": "W/\"a1b2c3d4e5f60708\""
}
```

### `PUT /api/v1/config`

Request body: `{ "source": "<full YAML source>" }`.
Header: `If-Match: <revision>` — required, `*` is **not** accepted.

Rules, in order:

1. Missing/`*` `If-Match` → `428`, code `precondition_required`.
2. Body without a `source` string → `422`, code `invalid_source`.
3. Re-read the file from disk; compute its **current** revision.
4. `If-Match != currentRevision` → `412`, code `revision_conflict`, with
   `details: { "serverRevision": "<current>", "serverSource": "<content>" }`.
5. Otherwise: if content is identical, respond without touching the disk
   and with `"unchanged": true`. If different: write the current content to
   `<file>.bak`, then swap the new content in **atomically** (write
   `<file>.tmp` + `rename`).

Success `200` (always include the new `ETag` header):

```json
{
  "revision": "W/\"d4e5f6a7b8c9d0e1\"",
  "backup": "/abs/path/to/.microCI.yml.bak",
  "savedAt": "2026-12-14T09:30:00Z",
  "unchanged": false
}
```

(`backup` is omitted when `unchanged` is `true`.)

### `POST /api/v1/validate`

Request: `{ "source": "<full YAML source>" }`.

The editor validates client-side, so a permissive host is fine:

```json
{ "ok": true, "errors": [], "warnings": [] }
```

`ok` must be `false` when `errors` is non-empty; each entry is
`{ "path", "message", "severity" }`.

### Revision algorithm (keep this exact)

```
revision = "W/\"" + hex(FNV-1a-64(file content bytes)) + "\""
```

FNV-1a 64-bit: offset basis `0xcbf29ce484222325`, prime
`0x100000001b1f`, formatted `%016llx`. Deriving the revision **from the
file on disk** (not from memory) is what makes external edits — someone
running `microCI` or editing the file in another editor — automatically
change the revision, so the next editor save correctly collides with `412`
without any bookkeeping.

The editor treats revisions as opaque bytes and echoes them back verbatim;
it compares them from `GET`/`PUT` responses and `If-Match` headers.

## Boot sequence and the token

The editor enters embedded mode from a URL fragment
`#mode=embedded&token=<hex>`. It moves the token to `sessionStorage`,
scrubs the URL, and sends it as `X-microCI-Token` on every API call. It
**never** falls back to standalone mode if the token is missing — so the
fragment (or the injected script below) is mandatory.

Two supported ways to deliver it; either works, the second is what the
reference dev server does and is the smoothest UX (any plain visit boots
embedded):

1. Open the browser with
   `http://127.0.0.1:10000/#mode=embedded&token=<hex>`; or
2. Inject a one-line script immediately before `</head>` of the served HTML:

```html
<script>if(!location.hash)location.hash="mode=embedded&token=TOKEN";</script>
```

Generate a fresh random **128-bit hex** token per server run.

## Checklist for the microCI codebase

`src/main.cpp` already has the static server and `/stop`; work from there.

1. **Config file selection** — accept a path, e.g. `microCI --editor
   [path]`, defaulting to `.microCI.yml` in the current directory; resolve
   it to an absolute path for `GET /config` responses.
2. **Serve the editor HTML** with the bootstrap script injected (see
   above).
3. **Add the four `/api/v1` routes** exactly per the contract, guarded by
   the `X-microCI-Token` check (`401` otherwise). Unknown `/api/v1` routes →
   `404` with the error body.
4. **Save semantics** — conditional `If-Match`, `412` with
   `serverRevision`/`serverSource`, `.bak` backup, atomic tmp+rename write,
   `unchanged` detection (see rules above).
5. **Keep the constraints** — `127.0.0.1` bind, no CORS, `/stop` intact.
6. **Docs** — `docs/122_embedded_editor.md` in microCI currently says
   embedded mode "is not implemented by `microCI --editor` yet"; drop that
   limitation and describe load/save + conflict behavior.

The reference implementation to adapt: microci-editor
`dev/server/main.cpp` + `dev/server/README.md` (routes, hashing, atomic
write, HTML injection are all there; only the file paths, token issuance
and config-file selection differ).

## Acceptance tests

All must hold against a running `microCI --editor` (use a scratch copy of
a pipeline file):

1. **Token gate** — `GET /api/v1/config` without `X-microCI-Token` →
   `401` + error body; with the token → `200` + `ETag`.
2. **Bootstrap injection** — opening `http://127.0.0.1:10000/` in a browser
   boots the editor in embedded mode (no fragment needed); the address bar
   shows no token afterwards.
3. **Disk round-trip** — edit a step in the editor, Save → file on disk
   changed, `<file>.bak` holds the previous content, response had a new
   `revision`, and a second Save of the *same* content succeeds with
   `"unchanged": true` (**no false conflict** — the editor refreshes its
   revision after every successful save).
4. **External edit → conflict** — modify the file on disk externally, then
   Save in the editor → `412`; the editor's conflict dialog offers the
   server content and reloading adopts it.
5. **Precondition** — `PUT` without `If-Match` → `428`.
6. **Stop** — `GET /stop` still shuts the server down.

Equivalent curl sketch:

```bash
T=<token from the served page>
curl -i http://127.0.0.1:10000/api/v1/config -H "X-microCI-Token: $T"
curl -i -X PUT http://127.0.0.1:10000/api/v1/config -H "X-microCI-Token: $T" \
  -H 'If-Match: W/"bogus"' -d '{"source":"microciVersion: \"1\"\n"}'   # expect 412
curl -i -X PUT http://127.0.0.1:10000/api/v1/config -H "X-microCI-Token: $T" \
  -d '{"source":"x"}'                                                  # expect 428
```

## Out of scope

- Any change to the editor frontend or artifact.
- Authentication beyond the per-run session token (the bind to loopback is
  the security boundary).
- Cross-origin access, HTTPS, or remote hosts.
