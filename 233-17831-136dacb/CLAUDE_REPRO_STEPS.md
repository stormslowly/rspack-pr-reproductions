# One injected virtual child notifies both a directory alias and its parent and duplicates the raw callback

Watch both `app` and `app/alias`, a symlink to the external directory `ctx`. Inject a single change for `app/alias/virtual.js` without creating the child. The reference calls watchpack's `_onChange(alias, time, child, ...)`. The [native shim](https://github.com/web-infra-dev/rspack/blob/136dacb520d49c3c2ee10ef925c5d258fcf92725/packages/rspack/src/NativeWatchFileSystem.ts#L105-L112) forwards the child path to the Rust watcher.

| Implementation | Raw child callbacks | Aggregated changes |
| --- | --- | --- |
| Watchpack | 1 | app/alias |
| Merge base | 1 | app/alias |
| PR | 2 | app/alias and app |

The ordinary injection walks up from the missing logical owner to `app`. The explicit symlink directory notification independently emits another batch for the alias. The Rust handler labels each missing child event as a context removal, which the binding delivers as a change with null mtime. A later real write checks the alias is live.

## Rerun on Linux

Verified on Linux x86_64 5.15.120.bsk.3-amd64, Node.js 22.16.0 and rustc 1.102.0-nightly (8eb778d04 2026-11-12). Use two separate disposable Rspack worktrees and a watchpack checkout with graceful-fs 4.2.11 installed. Set `BASE`, `HEAD_TREE` and `WATCHPACK` to their absolute paths. Run from this case directory.

```sh
set -eu
test "$(git -C "$BASE" rev-parse HEAD)" = edc38e389e951d4e43f4d35a67caee9551d24f3d
test "$(git -C "$HEAD_TREE" rev-parse HEAD)" = 136dacb520d49c3c2ee10ef925c5d258fcf92725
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
