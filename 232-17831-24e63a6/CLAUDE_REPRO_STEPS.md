# Injecting a virtual child through a directory alias leaks the physical path and can invalidate the wrong directories

Watch `alias -> ctx` and inject `alias/virtual.js` without writing it. The reference calls watchpack's `_onChange(alias, time, virtual, ...)`. The [native shim](https://github.com/web-infra-dev/rspack/blob/24e63a601ae9e0198bfa267644a042ee521a6eaa/packages/rspack/src/NativeWatchFileSystem.ts#L105-L112) passes the child to the Rust API. A real sibling write verifies the watcher remains active in each case.

| Scenario | Watchpack and merge base | PR |
| --- | --- | --- |
| Watch alias only | Child path alias/virtual.js, aggregate alias | Child path ctx/virtual.js, aggregate alias |
| Watch alias and ctx | Child path alias/virtual.js, aggregate alias | Child path ctx/virtual.js, aggregate alias and ctx |
| Ignore just ctx/virtual.js | Child path alias/virtual.js, aggregate alias | Neither raw nor aggregate notification |

The Rust handler labels an absent child as a context removal, which the binding delivers as a change with null mtime. The comparison checks the path and affected contexts. A real write in the shared directory correctly invalidates both subscriptions in all implementations.

## Rerun on Linux

Verified on Linux x86_64 5.15.120.bsk.3-amd64, Node.js 22.16.0 and rustc 1.102.0-nightly (8eb778d04 2026-11-12). Use two separate disposable Rspack worktrees and a watchpack checkout with graceful-fs 4.2.11 installed. Set `BASE`, `HEAD_TREE` and `WATCHPACK` to their absolute paths. Run from this case directory.

```sh
set -eu
test "$(git -C "$BASE" rev-parse HEAD)" = edc38e389e951d4e43f4d35a67caee9551d24f3d
test "$(git -C "$HEAD_TREE" rev-parse HEAD)" = 24e63a601ae9e0198bfa267644a042ee521a6eaa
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
