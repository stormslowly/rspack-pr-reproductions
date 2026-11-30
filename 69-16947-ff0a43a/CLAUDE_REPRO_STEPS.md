# Re-registering a deleted file as missing can resurrect its previous timestamp

Watch a file explicitly through a directory symlink under a watched context, using the default `followSymlinks: false`. Withdraw the file subscription while keeping the parent context. On the following watch, withdraw the context as well. Delete the physical file after both withdrawals have finished, then register the logical path as a missing dependency. The missing-path snapshot should return `null`.

| Fixture | Revision | File still on disk | Snapshot after missing registration | Following watch cycle |
| --- | --- | --- | --- | --- |
| Directory symlink, target outside the context | Merge base | No | `null` | `null` |
| Same symlink | PR | No | `1600000000000` | `1600000000000` |
| Ordinary child directory, included in the parent scan | PR | No | `null` | `null` |
| Ordinary child directory excluded from the scan by an `ignored` predicate, explicit file accepted | Merge base | No | `null` | `null` |
| Same scan exclusion | PR | No | `1600000000000` | `1600000000000` |

The earlier explicit subscription records the file's real, aged mtime. [Withdrawing the file preserves that record while an ancestor context is registered](https://github.com/web-infra-dev/rspack/blob/ff0a43abefcfd1cdf163ba8bbd892618ffb24653/crates/rspack_watcher/src/paths.rs#L357-L366). When the ancestor is withdrawn, [the PR only clears file records for members of `context_files`](https://github.com/web-infra-dev/rspack/blob/ff0a43abefcfd1cdf163ba8bbd892618ffb24653/crates/rspack_watcher/src/paths/entries.rs#L227-L249). The parent scan skipped this subtree, so the stale explicit record survives. The next missing registration [exports that record's timestamp](https://github.com/web-infra-dev/rspack/blob/ff0a43abefcfd1cdf163ba8bbd892618ffb24653/crates/rspack_watcher/src/directory_watcher.rs#L263-L275).

## Re-run

Run the following commands in this case directory on Linux x86-64 with Node.js 22.22.3. The verifier drives the actual native watch API, waits for a distinct readiness callback after every subscription update, and reads the native file time table. Each trial uses a fresh process and filesystem fixture. Both repetitions with the symlink gave the same results.

```sh
gh run download 46278241696 -R web-infra-dev/rspack -n bindings-x86_64-unknown-linux-gnu -D base
gh run download 46345339116 -R web-infra-dev/rspack -n bindings-x86_64-unknown-linux-gnu -D head
node verify.mjs
```

The control is the [Linux x86-64 glibc binding from the merge base](https://github.com/web-infra-dev/rspack/actions/runs/46278241696/artifacts/15316989048), `f4c21b630a745c5855431c7b87fd10739e48d7e5`. Its parent is `d5c46486f85eaadaf6c542446814e485a4023f98`. The [PR binding](https://github.com/web-infra-dev/rspack/actions/runs/46345339116/artifacts/15344246031) comes from test merge `48729af502127cfdc258cd8bdf7af7522190aeec`. Its parents in order are the control and [the reviewed head](https://github.com/web-infra-dev/rspack/commit/ff0a43abefcfd1cdf163ba8bbd892618ffb24653), `ff0a43abefcfd1cdf163ba8bbd892618ffb24653`. The test merge and head have the same Git tree, `3a7c52bb4809dcc433de22668b91e11ef0b46a1f`.

The SHA-256 hashes of the extracted bindings are `9d508c4ea9b87cdc99ad6c2b5e87e1adcc9814c20ef53b6227e9e93070ccbe4f` (control) and `7a3350269d79f9aab7bcbc5a2f1aa4d9c53f0baf130bf8e7f946c5808123386f` (PR).
