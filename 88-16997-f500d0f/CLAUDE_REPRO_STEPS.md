# Saving a template after its first scan can lose the context change

Register `project/templates` as a context and `project/generated/optional.js` as a missing dependency. The latter gives the baseline recursive coverage at `project`. Create two pre-existing templates inside `templates/pages`. The `ignored` callback always returns false. When the scan reaches its second template, the callback saves the first, which the scan has already indexed. The edit should invalidate the context and update the saved file's timestamp.

| Observation | Merge base | PR |
| --- | --- | --- |
| Kernel watch on `pages` when the file is saved | Yes | No |
| Context change reported after the first save | Yes | No |
| Watch snapshot contains the new file mtime | Yes | No |
| Later save after registration reports the context | Yes | Yes |

Both trials per revision agreed. The verifier waits for an independent file to report a real edit before reading the watch snapshot. The PR installs the discovered subdirectories after the entire context scan finishes. A save after the file's metadata was collected and before that installation is invisible to both the scan and the native event stream. [Watch registration order](https://github.com/web-infra-dev/rspack/blob/f500d0f7946c246464a4441e97566b6d8749d61c/crates/rspack_watcher/src/lib.rs#L451-L464)

## Repeat the comparison

Run from this case directory.

```sh
gh run download 46626378624 -R web-infra-dev/rspack -n bindings-x86_64-unknown-linux-gnu -D base
gh run download 46661703434 -R web-infra-dev/rspack -n bindings-x86_64-unknown-linux-gnu -D head
node verify.mjs
```

Tested on Linux x86-64 with glibc 2.36, kernel 5.15.120 and Node.js 22.16.0. The baseline is the merge base `af6c9858c63026e1de096a18545c843d1a075c6f`. PR CI checked out `ea22bd2a1b0155a2897132cae09e2563107333c9`. Its parents are the baseline and the reviewed head `f500d0f7946c246464a4441e97566b6d8749d61c`, in that order. The test merge and head have the same Git tree `3479bd997196f61862de07556e39c76fe340f1ed`. [CI checkout](https://github.com/web-infra-dev/rspack/actions/runs/46661703434/job/142693644348)

| CI binding | SHA-256 of the extracted file |
| --- | --- |
| [Merge base](https://github.com/web-infra-dev/rspack/actions/runs/46626378624/artifacts/15476520475) | `a036f6105d5896cf675669d3e3004aaf4228edd2c07eb7da7636fa4b656954a8` |
| [Reviewed change](https://github.com/web-infra-dev/rspack/actions/runs/46661703434/artifacts/15496190989) | `f9bc5b0faac32e4c4c967144c7b737e5f6a547970be4571c4c7c24076fb1043e` |
