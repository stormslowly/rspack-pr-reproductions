# Adding a symlink to an already watched target changes how its deletion is classified

The first call watches the physical file `pkg/a.js` and the context `src` containing `src/link.js -> pkg/a.js`. The next call adds `src/link.js` as a file dependency. Delete only the target. The probe checks the last raw event and aggregate separately, then restores and edits the target.

| How the old file watch is handled | Watchpack result for link.js | Merge base | PR |
| --- | --- | --- | --- |
| Keep it alongside the new alias | Changed | Quiet | Removed |
| Replace it with the alias in one call | Changed | Quiet | Removed |
| Drop it a full watch call before adding the alias | Removed | Quiet | Removed |

In case 237 the physical file was not explicitly watched before the context acquired its internal target watcher. Here it was. [Watchpack updates the paths on its existing watcher](https://github.com/webpack/watchpack/blob/8ed656a7a3b880936fc16141c27379bcb68f3b37/lib/index.js#L750-L758). The direct watcher runs before the internal watcher, so the forwarded change wins for the alias. The PR appends the alias after the internal watcher. Its final remove wins instead. The gap control verifies that retaining the physical watcher across the update is the distinguishing condition. The base only reports a deletion for the physical path if still subscribed.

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
