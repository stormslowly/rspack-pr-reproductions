# A missing generated file loses its watch when the parent symlink switches back

Watch `current/generated.js` with `follow_symlinks: true`. Both A and B start with a regular file and `current` points to A. Delete A's file, switch the symlink atomically to B, then switch back to A before regenerating the file. The probe waits for the removal and both switch notifications. It calls `watch()` with empty dependency deltas to retain the same logical file.

Recreating and editing A's file should each report `current/generated.js`. Editing B's file should be silent. Each operation gets a separate two-second window for an aggregate callback. The probe checks the exact logical path and verifies the contents through the symlink.

| Revision | Create A | Edit A | Edit B |
| --- | --- | --- | --- |
| Merge base `defa84945d38c42d490c5c5a1f1a22ed4e5299b6` | reported | reported | silent |
| [#17495](https://github.com/web-infra-dev/rspack/pull/17495) `f55301f408994de2a976eafa08410def6dd0f0dc` | silent | silent | reported |

The base leaves the original A subscription in place throughout. The PR moves it to B on the first switch. On the return to A, [the classifier](https://github.com/web-infra-dev/rspack/blob/f55301f408994de2a976eafa08410def6dd0f0dc/crates/rspack_watcher/src/subscriptions/update.rs#L79-L98) handles a missing file only when the symlink hop equals the logical file. Here the hop is `current` and the file is `current/generated.js`. The [early return](https://github.com/web-infra-dev/rspack/blob/f55301f408994de2a976eafa08410def6dd0f0dc/crates/rspack_watcher/src/subscriptions/update.rs#L162) leaves the B subscription active.

## Repeat

Run from this case directory on Linux x86_64. Set `BASE` and `HEAD_TREE` to two clean Rspack worktrees at the commits above. Tested with Linux 5.15.120, Node.js 22.16.0 and rustc 1.102.0-nightly (8eb778d04 2026-11-12). The example uses the public Rust watcher with real filesystem events.

```sh
set -eu
for tree in "$BASE" "$HEAD_TREE"; do
  mkdir -p "$tree/crates/rspack_watcher/examples"
  cp parent_rollback.rs "$tree/crates/rspack_watcher/examples/"
  (cd "$tree" && git rev-parse HEAD && CARGO_TARGET_DIR="$tree/target" CARGO_PROFILE_DEV_DEBUG=0 cargo build --locked -q -p rspack_watcher --example parent_rollback)
done
node verify.mjs "$BASE/target/debug/examples/parent_rollback" "$HEAD_TREE/target/debug/examples/parent_rollback"
```

The verifier asserts the observed difference. A fixed head should print `create_A=true edit_A=true edit_B=false` like the base.
