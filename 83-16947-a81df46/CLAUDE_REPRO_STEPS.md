# Registering many missing dependencies in one directory delays the first watch notification

The verifier registers distinct optional files as missing. One has appeared since dependency collection. It measures the time from `NativeWatcher.watch()` to delivery of that file in the real aggregate callback. Both revisions report the expected file and export all remaining paths as absent. An alternate run spreads the same number of candidates across 64 existing directories.

| Paths | Parent directories | Main baseline median | Reviewed PR median |
| ---: | ---: | ---: | ---: |
| 8,192 | 1 | 49.2 ms | 65.7 ms |
| 32,768 | 1 | 177.3 ms | 389.7 ms |
| 32,768 | 64 | 223.6 ms | 214.7 ms |

The times are medians of three interleaved runs per revision. Timed work includes the JavaScript-to-native call, dependency registration, the scan, and the 5 ms aggregate timeout. File creation and snapshot validation run outside the timer.

For each new missing path the PR searches the entire accumulation vector for its parent, including all the distinct missing paths appended so far. This makes the grouping work quadratic within a parent even with zero file/missing overlap. The base visits the missing set directly. [Grouping loop](https://github.com/web-infra-dev/rspack/blob/a81df4641c9b263f958ab14aff406c550f6c460a/crates/rspack_watcher/src/scan/targets.rs#L266)

## Repeat the comparison

Run on Linux x86-64 with glibc and Node.js 22. The recorded runs used Node 22.16.0, Linux 5.15.120 and glibc 2.36. Each trial runs the real binding in a fresh process.

```sh
gh run download 46454420698 -R web-infra-dev/rspack -n bindings-x86_64-unknown-linux-gnu -D base
gh run download 46454438935 -R web-infra-dev/rspack -n bindings-x86_64-unknown-linux-gnu -D head
node verify.mjs
```

The CI Diff jobs checked out the two branch commits directly. The head commit's parent is the merge base. Both bindings were tested on the same Linux machine.

| Artifact | Commit built | Parent | SHA-256 of the extracted binding |
| --- | --- | --- | --- |
| [Main baseline](https://github.com/web-infra-dev/rspack/actions/runs/46454420698/artifacts/15396335957) | `77e9e3b8fc5355ed64a3841747a6d73c84520f76` | `84a9da489f631646424e2fd024523cf748d08924` | `7ca56bf8735c0f264f6e70cf900d7202e0640c0cbefa0f29f189c3d8776abbb0` |
| [Reviewed PR](https://github.com/web-infra-dev/rspack/actions/runs/46454438935/artifacts/15396031530) | `a81df4641c9b263f958ab14aff406c550f6c460a` | `77e9e3b8fc5355ed64a3841747a6d73c84520f76` | `e632bbf67835873b77b17f4595b30bab7cbf2fe1726945f15172492ef1a183da` |
