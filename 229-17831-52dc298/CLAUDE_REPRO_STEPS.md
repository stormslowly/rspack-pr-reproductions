# An injected change for a virtual child no longer invalidates a directly watched directory symlink

Watch the directory `alias -> ctx` alone. Inject a change to `alias/virtual.js` without creating that file. The watchpack call uses the context as the item and the virtual child as the file, matching the arguments to the [native shim](https://github.com/web-infra-dev/rspack/blob/52dc29813fe994001f864f5fe34f68abb458b219/packages/rspack/src/NativeWatchFileSystem.ts#L105-L112). The shim forwards the file to the Rust API. Create a real sibling afterwards as a positive control.

Watchpack reports a change for the child. The base reports a context removal for the absent child. Both aggregate the logical directory as changed. Head delivers neither callback for the injection. All three report the real write.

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
