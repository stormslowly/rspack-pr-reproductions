# A missing output directory keeps a file subscribed to the old symlink target

Watch `current/dist/generated.js` with `follow_symlinks: true`. Initially `current -> A`, and both A and B have a populated dist directory. Move `A/dist` out of the way and wait for the removal. Atomically switch to B and back to A while `A/dist` is still absent, waiting for each notification. Retain the subscription with an empty dependency delta in `watch()`. Recreate `A/dist`, write its file, edit it, then edit B's copy.

Each write to A should report the logical path. B should be silent. The probe checks each aggregate callback against that path, with a separate two-second timeout per operation. It also reads the edited file through the logical path.

| Revision | Create A file | Edit A file | Edit B file |
| --- | --- | --- | --- |
| Merge base `defa84945d38c42d490c5c5a1f1a22ed4e5299b6` | reported | reported | silent |
| [#17495](https://github.com/web-infra-dev/rspack/pull/17495) `fa9b33bd80282ee0e4c1678a3b6c7bb1cc076dcc` | silent | silent | reported |

[Case 178](../178-17495-f55301f/CLAUDE_REPRO_STEPS.md) now passes when only the leaf file is missing. Here the entire output directory is missing. The base retains the A subscription and recovers when the directory reappears. The PR switches it to B, but [the parent check](https://github.com/web-infra-dev/rspack/blob/fa9b33bd80282ee0e4c1678a3b6c7bb1cc076dcc/crates/rspack_watcher/src/subscriptions/update.rs#L89-L91) returns false when switching back. The watcher keeps B and loses the ability to recover A.

## Repeat

Run from this directory on Linux x86_64 with `BASE` and `HEAD_TREE` set to absolute paths of separate Rspack worktrees at the two commits above. Verified on Linux 5.15.120 with Node.js 22.16.0 and rustc 1.102.0-nightly (8eb778d04 2026-11-12). Each executable uses its worktree's Rust watcher and real filesystem events.

```sh
set -eu
for tree in "$BASE" "$HEAD_TREE"; do
  mkdir -p "$tree/crates/rspack_watcher/examples"
  cp dist_rollback.rs "$tree/crates/rspack_watcher/examples/"
  (cd "$tree" && git rev-parse HEAD && CARGO_TARGET_DIR="$tree/target" CARGO_PROFILE_DEV_DEBUG=0 cargo build --locked -q -p rspack_watcher --example dist_rollback)
done
node verify.mjs "$BASE/target/debug/examples/dist_rollback" "$HEAD_TREE/target/debug/examples/dist_rollback"
```

The verifier asserts the observed regression. After a fix both lines should match the base.
