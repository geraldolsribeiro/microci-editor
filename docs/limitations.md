# Documented limitations

The editor is comment-preserving, **not** a lossless YAML pretty-printer —
see [YAML preservation](./yaml-preservation.md) for the full policy,
including anchor/alias handling, the comment policy on structural edits,
and safety limits (2 MiB parse cap, 100 000 alias-resolution cap).
