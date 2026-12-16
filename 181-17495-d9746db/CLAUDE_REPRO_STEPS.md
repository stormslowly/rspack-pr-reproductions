# Switching back through a dangling symlink keeps the watcher on B

Watch an explicit file with `follow_symlinks: true` and `current -> A`. Start with both versions present. Make one symlink dangling, wait for the removal, then atomically switch current to B and back to A. Wait for both switch notifications and call `watch()` with empty dependency deltas before restoring A.

The same probe exercises two ways to reach [the directory check](https://github.com/web-infra-dev/rspack/blob/d9746db16599d25b325bf01b1fd5523305629247/crates/rspack_watcher/src/subscriptions/update.rs#L86-L92).

- `directory` watches `current/generated.js`. Move A aside before switching. On return, current itself is dangling. Recreate A and its file. In [case 179](../179-17495-fa9b33b/CLAUDE_REPRO_STEPS.md) only a subdirectory was missing and current still resolved to a directory.
- `leaf` watches `current/entry.js`. In A, entry.js links to generated.js. In B, entry.js is a regular file. Delete A/generated.js before switching. On return, current resolves to A but A/entry.js is dangling. Regenerate A/generated.js.

Each creation and subsequent edit of A/generated.js should report the logical file. Editing the old B file should be silent. The probe checks the exact aggregate callback path for each operation with a two-second timeout and reads the edited contents through current.

| Revision | Mode | Create A | Edit A | Edit B |
| --- | --- | --- | --- | --- |
| Merge base `defa84945d38c42d490c5c5a1f1a22ed4e5299b6` | both | reported | reported | silent |
| [#17495](https://github.com/web-infra-dev/rspack/pull/17495) `d9746db16599d25b325bf01b1fd5523305629247` | both | silent | silent | reported |

The base retains A throughout. The PR moves the watch to B on the first switch. On the return, metadata reports NotFound and at least one hop fails `is_dir()`. Classification returns None, so [the refresh skips this file](https://github.com/web-infra-dev/rspack/blob/d9746db16599d25b325bf01b1fd5523305629247/crates/rspack_watcher/src/subscriptions/update.rs#L130-L132) without dropping B or tracking the return of A. The regression is the lost recovery after switching back.

## Repeat

Run from this directory on Linux x86_64 with `BASE` and `HEAD_TREE` set to absolute paths of separate Rspack worktrees at the two commits above. Verified on Linux 5.15.120 with Node.js 22.16.0 and rustc 1.102.0-nightly (8eb778d04 2026-11-12). Each executable uses its worktree's Rust watcher and real filesystem events.

```sh
set -eu
for tree in "$BASE" "$HEAD_TREE"; do
  mkdir -p "$tree/crates/rspack_watcher/examples"
  cp dangling_rollback.rs "$tree/crates/rspack_watcher/examples/"
  (cd "$tree" && git rev-parse HEAD && CARGO_TARGET_DIR="$tree/target" CARGO_PROFILE_DEV_DEBUG=0 cargo build --locked -q -p rspack_watcher --example dangling_rollback)
done
node verify.mjs "$BASE/target/debug/examples/dangling_rollback" "$HEAD_TREE/target/debug/examples/dangling_rollback"
```

The verifier asserts the observed regression. After a fix each head result should match the corresponding base result.
