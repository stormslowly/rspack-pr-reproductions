# Breaking a symlink cycle can turn a real deletion into a change when a child is also subscribed

Create `src/a -> b` and `src/b -> a`. Watch `src/a/x` before `src/a` so the separate cached-parent issue in case 247 is excluded. Delete a and check with lstat that it is absent. The driver handles watchpack's initial ELOOP errors and examines the subsequent unlink window separately. It then creates a valid symlink to a directory and edits the child to check recovery.

| Initial subscriptions | Watchpack for a | Merge base for a | PR for a |
| --- | --- | --- | --- |
| a alone | Removed | Removed | Removed |
| a/x, a | Removed | Removed | Remove followed by change, aggregated as changed |

The PR delivers the deletion first. A parent guard queues another rebind with change notification enabled. A resolved target path can exist in the resolver output even if no file exists there. The later change overwrites the removal. The verifier compares the classification of a, since the merge base did not report the removal of its child. Recovery and subsequent child edits work on all three implementations.

## Rerun on Linux

Verified on Linux x86_64 5.15.120.bsk.3-amd64, Node.js 22.16.0 and rustc 1.102.0-nightly (8eb778d04 2026-11-12). Use two separate disposable Rspack worktrees and a watchpack checkout with graceful-fs 4.2.11 installed. Set `BASE`, `HEAD_TREE` and `WATCHPACK` to their absolute paths. Run from this case directory.

```sh
set -eu
test "$(git -C "$BASE" rev-parse HEAD)" = edc38e389e951d4e43f4d35a67caee9551d24f3d
test "$(git -C "$HEAD_TREE" rev-parse HEAD)" = 301e4938d7d8a2c6164056d0657c217e42cbebac
test "$(git -C "$WATCHPACK" rev-parse HEAD)" = 8ed656a7a3b880936fc16141c27379bcb68f3b37
for tree in "$BASE" "$HEAD_TREE"; do
  mkdir -p "$tree/crates/rspack_watcher/examples"
  cp watch17831.rs "$tree/crates/rspack_watcher/examples/"
  (cd "$tree" && CARGO_PROFILE_DEV_DEBUG=0 CARGO_TARGET_DIR="$tree/target" cargo build --locked -p rspack_watcher --example watch17831)
done
export BASE_BIN="$BASE/target/debug/examples/watch17831"
export HEAD_BIN="$HEAD_TREE/target/debug/examples/watch17831"
export WATCHPACK
node verify.mjs
```

The verifier asserts the observed difference. It uses the real Rust watcher and watchpack with `followSymlinks` enabled, a 50 ms aggregate timeout and separate temporary fixtures. Both Rust runs check that removing the subscription clears the index.
