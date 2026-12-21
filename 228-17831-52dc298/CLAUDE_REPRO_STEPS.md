# Retargeting a context file symlink drops its timestamp and hides its subsequent removal

Watch only the directory `ctx` containing `link.js -> ../one/a.js` (the probe uses absolute links). Rename a staged link from outside the watched directory over it, pointing to `two/b.js`. Wait for the aggregate, check the file timestamp table and unlink the link itself. Creating a sibling confirms the context is still live.

Watchpack and the base both keep the timestamp after the switch and invalidate `ctx` after unlink. Head reports the switch, drops the live link from the timestamp table, and sends neither the raw removal nor the aggregate for unlink. A second event on the link can repopulate the timestamp, so this fixture stages the new link outside the watched directories.

## Rerun on Linux

Verified on Linux x86_64 5.15.120.bsk.3-amd64, Node.js 22.16.0 and rustc 1.102.0-nightly (8eb778d04 2026-11-12). Use two separate disposable Rspack worktrees and a watchpack checkout with graceful-fs 4.2.11 installed. Set `BASE`, `HEAD_TREE` and `WATCHPACK` to their absolute paths. Run from this case directory.

```sh
set -eu
test "$(git -C "$BASE" rev-parse HEAD)" = edc38e389e951d4e43f4d35a67caee9551d24f3d
test "$(git -C "$HEAD_TREE" rev-parse HEAD)" = 52dc29813fe994001f864f5fe34f68abb458b219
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
