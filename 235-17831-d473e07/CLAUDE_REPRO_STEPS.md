# A retained file symlink continues to invalidate the build when its logical path becomes ignored

Watch `ctx/link.js -> one/a.js` as a file with a single predicate backed by mutable state. Append to the target, exclude the logical path only, call `watch()` with the same dependency, and append to the target again. Re-enable the logical path and repeat. Native receives empty dependency deltas on both refreshes, as it does in [NativeWatchFileSystem](https://github.com/web-infra-dev/rspack/blob/d473e07766f5d3227f009b27b380174eacb535bb/packages/rspack/src/NativeWatchFileSystem.ts#L519-L535). The predicate object never changes.

| Implementation | Before | Ignored | Re-enabled |
| --- | --- | --- | --- |
| [Watchpack](https://github.com/webpack/watchpack/blob/8ed656a7a3b880936fc16141c27379bcb68f3b37/lib/index.js#L1214-L1224) | Reported | Quiet | Reported |
| Merge base | Quiet | Quiet | Quiet |
| PR | Reported | Reported | Reported |

The new issue is the raw and aggregate notification for the excluded logical path. The base did not follow this target at all. On the PR, the retained async path bypasses the initial logical predicate check. This matters when the user's exclusion list changes between builds.

## Rerun on Linux

Verified on Linux x86_64 5.15.120.bsk.3-amd64, Node.js 22.16.0 and rustc 1.102.0-nightly (8eb778d04 2026-11-12). Use two separate disposable Rspack worktrees and a watchpack checkout with graceful-fs 4.2.11 installed. Set `BASE`, `HEAD_TREE` and `WATCHPACK` to their absolute paths. Run from this case directory.

```sh
set -eu
test "$(git -C "$BASE" rev-parse HEAD)" = edc38e389e951d4e43f4d35a67caee9551d24f3d
test "$(git -C "$HEAD_TREE" rev-parse HEAD)" = d473e07766f5d3227f009b27b380174eacb535bb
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
