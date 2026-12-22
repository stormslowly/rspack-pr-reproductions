# A context file symlink adds the external target and its unrelated siblings to the public timestamp table

Watch only `ctx`, which contains `link.js -> ../one/a.js` (an absolute symlink in the fixture). The external directory has a target and 256 sibling files. Capture the timestamp table after registration, edit one sibling and then the target in separate windows, and capture the table again.

| Implementation | Total rows | External rows | Sibling edit | Target edit |
| --- | --- | --- | --- | --- |
| Watchpack | 2 | 0 | Quiet | Reports ctx |
| Merge base | 2 | 0 | Quiet | Quiet |
| PR | 259 | 257 | Quiet | Reports ctx |

The PR correctly forwards the target edit. It also exports the entire external directory in both snapshots even though the only subscriber there is an internal link target watcher. This adds work proportional to the number of siblings on every snapshot and changes the keys that plugins see. [Watchpack](https://github.com/webpack/watchpack/blob/8ed656a7a3b880936fc16141c27379bcb68f3b37/lib/index.js#L1416-L1423) starts from explicit file and directory watchers and [recurses over nested directories](https://github.com/webpack/watchpack/blob/8ed656a7a3b880936fc16141c27379bcb68f3b37/lib/DirectoryWatcher.js#L2693-L2712). It keeps the external target watcher internal. The verifier compares file timestamp rows in Rust and the combined watchpack table. Both include the context and the link.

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
