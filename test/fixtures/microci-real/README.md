# Real microCI pipeline fixtures

These files are copied verbatim from the upstream [microCI](https://github.com/intmain/microCI)
project (`test/` and `new/` folders) and are used by
`test/real-pipelines.test.ts` to validate the schema and the round-trip
behaviour against real-world pipelines.

File names are the original repository-relative paths with `/` replaced by
`__` (for example `test__runtime__bash_01__.microCI.yml`).

Only genuine pipeline files are kept: top-level `steps` must be a list whose
entries all have a string `name`. Do not hand-edit these files; re-copy from
upstream if the reference project changes.