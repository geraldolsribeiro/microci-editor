# microCI Editor API v1

The embedded deployment of the microCI Editor talks to the microCI server
over a small, same-origin HTTP API. This document is the contract between
the editor frontend (`src/api/`) and any host implementing API v1.

A minimal, dependency-free reference implementation lives in
[`dev/server/main.cpp`](../dev/server/main.cpp) (see
[`dev/server/README.md`](../dev/server/README.md) for how to run it and for
the host-integration checklist); `e2e/dev-server.spec.ts` verifies the editor
against it end to end.

- **Versioning**: paths are prefixed with `/api/v1`. Breaking changes bump
  the prefix.
- **Transport**: JSON over HTTP, same origin only. The editor never calls a
  cross-origin URL in embedded mode.
- **Auth**: every request sends `X-microCI-Token: <token>`. The token is
  obtained from the URL fragment (`#mode=embedded&token=…`), moved to
  `sessionStorage` immediately, and scrubbed from the URL. It is never
  written to `localStorage`, logs, or query strings.

## Error model

All non-2xx responses carry a structured body:

```json
{
  "error": {
    "code": "revision_conflict",
    "message": "Human-readable explanation.",
    "details": {}
  }
}
```

`code` is a stable machine-readable string; `message` is for humans;
`details` is optional, endpoint-specific.

| HTTP status | Meaning in this API |
| --- | --- |
| `401` | Missing or invalid token. |
| `403` | Token valid but the configuration is read-only. |
| `404` | No configuration configured for this session. |
| `412` | Revision conflict: the stored document changed since the editor's last load/save. `details.serverRevision` and `details.serverSource` carry the server state. |
| `422` | The submitted source is not valid YAML or violates the pipeline schema. `details.diagnostics` is an array of `{ path, message, severity }`. |
| `428` | Precondition required: `PUT` without `If-Match` while the server holds a revision. |
| `503` | Server temporarily unavailable (e.g. repository locked, disk full). |

## Endpoints

### `GET /api/v1/session`

Returns session capabilities. The editor uses this once at startup.

**200**

```json
{
  "user": { "name": "geraldo" },
  "capabilities": {
    "canSave": true,
    "canValidate": true,
    "readOnly": false
  }
}
```

### `GET /api/v1/config`

Fetch the configuration document.

**200** — body and `ETag` header both carry the revision:

```json
{
  "filename": ".microCI.yml",
  "path": "/srv/projects/acme/.microCI.yml",
  "source": "microciVersion: \"1\"\nsteps: []\n",
  "revision": "W/\"a1b2c3\""
}
```

### `PUT /api/v1/config`

Save the configuration. Requires `If-Match` with the revision the editor
last saw (from load or a previous save).

Request:

```json
{ "source": "…full YAML source…" }
```

`If-Match: "W/\"a1b2c3\""` (header; `*` is not accepted).

**200** — saved:

```json
{
  "revision": "W/\"d4e5f6\"",
  "backup": ".microCI.yml.bak.2026-12-14T09-30-00Z",
  "savedAt": "2026-12-14T09:30:00Z",
  "unchanged": false
}
```

`unchanged: true` means the stored document already had identical content
(no backup was created). A new `ETag` header is always returned.

**412** — conflict (details carry `serverRevision` + `serverSource`),
**422** — invalid YAML/schema (details carry `diagnostics`),
**428** — missing `If-Match`,
**403** — read-only.

### `POST /api/v1/validate`

Validate a source without saving it.

Request: `{ "source": "…" }`

**200**

```json
{
  "ok": true,
  "errors": [],
  "warnings": [
    { "path": "steps.0", "message": "step name is empty", "severity": "warning" }
  ]
}
```

`ok` is `false` when `errors` is non-empty.

## Revision (ETag) rules

- Revisions are opaque strings. The editor treats them as byte values and
  echoes them back verbatim in `If-Match`.
- Every `PUT` is conditional: the server must reject with `412` (changed) or
  `428` (missing) rather than blindly overwriting.
- The editor sends the revision it last observed — from the initial load or
  from the most recent successful save — so concurrent editors conflict
  instead of silently clobbering each other.

## Timeouts and retries

- The client applies a **10 second** timeout per request (abortable).
- On timeout, network failure, or `503`, the editor surfaces the failure in
  the status bar and keeps the document editable. `GET` requests may be
  retried; `PUT` is only retried after the user re-saves (the `If-Match`
  revision is refreshed from a `GET` in the conflict flow).
- No request is ever retried silently in the background.