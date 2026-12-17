# Sample pipelines

`microci.yml` is a verbatim copy of the upstream microCI example pipeline
and is the default document a fresh configuration starts with (see
`DEFAULT_SOURCE` in `src/storage/standalone.ts`).

Source (refresh with the command below if it changes):

<https://raw.githubusercontent.com/geraldolsribeiro/microCI/refs/heads/master/.microCI.yml>

```sh
curl -fsSL \
  https://raw.githubusercontent.com/geraldolsribeiro/microCI/refs/heads/master/.microCI.yml \
  -o src/samples/microci.yml
```

Do not hand-edit `microci.yml`; it must stay byte-identical to the upstream
file so the editor starts with the genuine example. A didactic starter
example may be added here later.