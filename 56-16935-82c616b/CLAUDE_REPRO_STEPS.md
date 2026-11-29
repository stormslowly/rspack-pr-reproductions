# Unwatching two contexts in different orders changes a retained symlink's file timestamp

With `followSymlinks: false`, register a directory symlink in `files`. Register the link and its containing directory in `directories`. These subscriptions can be used independently by plugins. Remove one directory subscription per watch cycle and keep the file subscription active. The verifier waits for a distinct marker outside the contexts after each update. The symlink and target are left untouched.

| Order of directory withdrawal | Control file timestamp | PR file timestamp |
| --- | --- | --- |
| Link, then parent | `1600000000000` | Existence-only entry, no timestamp |
| Parent, then link | `1600000000000` | `1600000000000` |

Both orders finish with the same file subscription and zero directory subscriptions for the link. [Watchpack 2.6.4](https://github.com/webpack/watchpack/tree/c68fe7cad300ce9c1b499afde6714f02fbe1fff1) also returned the timestamp after withdrawing the link context first on the same Linux host. The CI merge's first-parent binding returned the timestamp in that order as well.

When the link context is withdrawn while its parent is still watched, the PR records the symlink as a directory member. This overwrites the independent file record. After the parent is withdrawn, there is only an existence-only entry left in the file timestamp table. [Context withdrawal](https://github.com/web-infra-dev/rspack/blob/82c616bfcf418ce4ba680b5f9bf191adf1b52721/crates/rspack_watcher/src/paths.rs#L484-L494) · [File record update](https://github.com/web-infra-dev/rspack/blob/82c616bfcf418ce4ba680b5f9bf191adf1b52721/crates/rspack_watcher/src/directory_watcher.rs#L169-L179)

## Repeat

Run in this case directory on Linux. Each binding and withdrawal order uses its own process and temporary project.

```sh
gh run download 45994103736 -R web-infra-dev/rspack -n bindings-x86_64-unknown-linux-gnu -D base
gh run download 46231781364 -R web-infra-dev/rspack -n bindings-x86_64-unknown-linux-gnu -D head
node verify.mjs base/rspack.linux-x64-gnu.node head/rspack.linux-x64-gnu.node
```

The Linux x86-64/glibc comparison used Node.js 22.22.3. The [control binding](https://github.com/web-infra-dev/rspack/actions/runs/45994103736/job/140489248131) is the merge base `15ba844c2da0d8ff0ebbcd0e54fe929b06ab3de2`. The reviewed PR head is `82c616bfcf418ce4ba680b5f9bf191adf1b52721`. The [candidate binding](https://github.com/web-infra-dev/rspack/actions/runs/46231781364/job/141249071656) is CI test merge `48ae11c9a5c08fb586da19bc7ce8d41b7c24588d`, whose parents are `183f0bcfc24635d9474999bf3eae2a919578daca` and the reviewed head. The watcher and its Node binding wrapper match the reviewed head.
