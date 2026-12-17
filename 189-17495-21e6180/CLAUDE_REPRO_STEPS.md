# Moving a package back with its file symlink intact

Watch only `current/pkg/entry.js` with `follow_symlinks: true`. Initially `current -> A` and `A/pkg/entry.js -> ../../src/entry.js`. The other version has a regular file at `B/pkg/entry.js`.

1. Move the entire `A/pkg` directory aside and wait for the removal.
2. Atomically switch `current` to B and back to A, waiting for each change.
3. Call `watch()` with empty dependency deltas and rename the original package back into place. The symlink inside it never changes.
4. Wait for recovery and a quiet interval, then edit `src/entry.js` twice. Check each aggregate callback and read both edits through the logical path.

The watcher should report restoration and both edits to the same logical file. Each event has a separate two-second timeout.

| Revision | Restored | First edit | Second edit |
| --- | --- | --- | --- |
| Merge base | reported | reported | reported |
| PR head | reported | silent | silent |

The [subscription update](https://github.com/web-infra-dev/rspack/blob/21e6180005eb6b67499c8e47a81e04359fcd1c25/crates/rspack_watcher/src/subscriptions/update.rs#L145-L150) detaches the source when switching to B. On return, A/pkg is absent and the watcher tracks A/pkg/entry.js. Moving the directory back reports the file through [subtree recovery](https://github.com/web-infra-dev/rspack/blob/21e6180005eb6b67499c8e47a81e04359fcd1c25/crates/rspack_watcher/src/events/recover.rs#L198-L207). There is no separate creation event for the symlink inside the directory to reattach the source. The base retains the source subscription.

## Reproduce

Run from this case directory on Linux with two separate clean Rspack worktrees. Set `BASE` to the absolute path at `defa84945d38c42d490c5c5a1f1a22ed4e5299b6` and `HEAD_TREE` to the path at [#17495](https://github.com/web-infra-dev/rspack/pull/17495) commit `21e6180005eb6b67499c8e47a81e04359fcd1c25`. Verified three times on Linux 5.15.120 with Node.js 22.22.3 and rustc 1.102.0-nightly (8eb778d04 2026-11-12).

```sh
set -eu
for tree in "$BASE" "$HEAD_TREE"; do
  mkdir -p "$tree/crates/rspack_watcher/examples"
  cp restore_tree.rs "$tree/crates/rspack_watcher/examples/"
  (cd "$tree" && git rev-parse HEAD && CARGO_TARGET_DIR="$tree/target" CARGO_PROFILE_DEV_DEBUG=0 cargo build --locked -q -p rspack_watcher --example restore_tree)
done
node verify.mjs "$BASE/target/debug/examples/restore_tree" "$HEAD_TREE/target/debug/examples/restore_tree"
```

The verifier asserts the observed regression. After a fix both executables should print `restored=true first_edit=true second_edit=true`.
