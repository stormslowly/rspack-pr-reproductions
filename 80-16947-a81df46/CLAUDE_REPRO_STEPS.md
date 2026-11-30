# A template saved during the initial directory scan can remain stale in the emitted asset

A compiler plugin watches `templates` as a context and emits `templates/pages/home.html` as an asset. Only the context is a dependency. The `ignored` callback returns false and synchronizes one real file save with the first scan of the nested directory. The source already contains `version-2` when registration finishes.

| Observed stage | Main baseline | Reviewed PR |
| --- | --- | --- |
| Emitted asset after registration settles | `version-2` | `version-1` |
| Watch snapshot matches the on-disk template mtime | Yes | No |
| Asset after an unrelated edit forces a rebuild | `version-2` | `version-2` |

Both runs per revision agreed. A positive control saves the template in `afterEmit`, before scan registration begins. The PR updates the asset and timestamp in that control. The directories' birthtimes and initial file mtimes predate the watch, so they cannot supply an incidental rebuild.

The PR reads every child's metadata before awaiting the filter, and commits those saved values after the filter returns. On Linux a newly discovered subdirectory receives its own nonrecursive watch after the initial tree scan. The base calls the filter before reading the file's metadata. [Metadata read](https://github.com/web-infra-dev/rspack/blob/a81df4641c9b263f958ab14aff406c550f6c460a/crates/rspack_watcher/src/scan/mod.rs#L548) · [Installing the watches](https://github.com/web-infra-dev/rspack/blob/a81df4641c9b263f958ab14aff406c550f6c460a/crates/rspack_watcher/src/lib.rs#L514)

## Repeat the comparison

Run on Linux x86-64 with glibc and Node.js 22. The recorded runs used Node 22.16.0, Linux 5.15.120 and glibc 2.36. Each trial runs the real binding in a fresh process.

```sh
gh run download 46454420698 -R web-infra-dev/rspack -n bindings-x86_64-unknown-linux-gnu -D base
gh run download 46454438935 -R web-infra-dev/rspack -n bindings-x86_64-unknown-linux-gnu -D head
npm pack @rspack-canary/core@2.3.5-canary-f4c21b63-20261129172709 --ignore-scripts --registry=https://registry.npmjs.org
tar -xzf rspack-canary-core-2.3.5-canary-f4c21b63-20261129172709.tgz
node verify.mjs
```

The CI Diff jobs checked out the two branch commits directly. The head commit's parent is the merge base. Both bindings were tested on the same Linux machine.

| Artifact | Commit built | Parent | SHA-256 of the extracted binding |
| --- | --- | --- | --- |
| [Main baseline](https://github.com/web-infra-dev/rspack/actions/runs/46454420698/artifacts/15396335957) | `77e9e3b8fc5355ed64a3841747a6d73c84520f76` | `84a9da489f631646424e2fd024523cf748d08924` | `7ca56bf8735c0f264f6e70cf900d7202e0640c0cbefa0f29f189c3d8776abbb0` |
| [Reviewed PR](https://github.com/web-infra-dev/rspack/actions/runs/46454438935/artifacts/15396031530) | `a81df4641c9b263f958ab14aff406c550f6c460a` | `77e9e3b8fc5355ed64a3841747a6d73c84520f76` | `e632bbf67835873b77b17f4595b30bab7cbf2fe1726945f15172492ef1a183da` |
