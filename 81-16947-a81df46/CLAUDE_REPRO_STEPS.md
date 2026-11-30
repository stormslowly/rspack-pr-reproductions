# A restored context directory still reads as missing when it appears as a symlink

The compiler registers an absent optional templates directory as a context dependency with `followSymlinks: false`. A plugin consults `compiler.contextTimestamps` to select the workspace template or its fallback. Creating the directory symlink delivers a change to the compiler on both revisions.

| After creating the symlink | Main baseline | Reviewed PR |
| --- | --- | --- |
| Context timestamp | Present | `null` |
| Template listed in the file snapshot | Yes | No |
| Emitted asset after the change | `workspace page` | `fallback` |
| Asset after another source edit | `workspace page` | `fallback` |

The physical file contains `workspace page` throughout. Each revision repeated the result twice. Moving an ordinary directory into the same slot on the PR yields the real template and both timestamp entries.

The live event takes its directory flag from `symlink_metadata`. That flag selects whether to rescan absent explicit directory watches. A directory symlink therefore bypasses recovery, even though association with the explicit context still triggers a rebuild. The base checks whether the registered context now resolves to a directory and scans its entries. [Recovery condition](https://github.com/web-infra-dev/rspack/blob/a81df4641c9b263f958ab14aff406c550f6c460a/crates/rspack_watcher/src/events.rs#L154)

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
