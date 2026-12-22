# Deleting a symlink target reports the link as changed when the context was registered first

Watch `src/`, which contains a file symlink `src/link.js` pointing to an external `pkg/a.js`. Add the link as a file dependency on the next watch call, keeping the context. Delete only the target. The symlink still exists on disk, but following it fails. The probe checks the last raw event for the link and the final aggregate separately, then restores the target and edits it.

| Subscription order | Watchpack aggregate for link.js | Merge base | PR aggregate for link.js |
| --- | --- | --- | --- |
| Context, then file | Removed | Quiet | Changed |
| Context, then missing | Removed | Quiet | Changed |
| File, then context | Changed | Quiet | Changed |
| File and context together | Changed | Quiet | Changed |

Watchpack [visits watchers in insertion order](https://github.com/webpack/watchpack/blob/8ed656a7a3b880936fc16141c27379bcb68f3b37/lib/DirectoryWatcher.js#L610-L624). When the context subscribes first, the internal target watcher [forwards the link invalidation](https://github.com/webpack/watchpack/blob/8ed656a7a3b880936fc16141c27379bcb68f3b37/lib/DirectoryWatcher.js#L1283-L1287) before the explicit watcher reports removal. The PR emits the explicit removal immediately but queues the forwarded change until after the subscriber loop. That change wins the aggregate in both orders. The base did not forward the external target deletion at all. The comparison concerns the new classification and event ordering. It does not require identical counts for consecutive change events.

## Rerun on Linux

Verified on Linux x86_64 5.15.120.bsk.3-amd64, Node.js 22.16.0 and rustc 1.102.0-nightly (8eb778d04 2026-11-12). Use two separate disposable Rspack worktrees and a watchpack checkout with graceful-fs 4.2.11 installed. Set `BASE`, `HEAD_TREE` and `WATCHPACK` to their absolute paths. Run from this case directory.

```sh
set -eu
test "$(git -C "$BASE" rev-parse HEAD)" = edc38e389e951d4e43f4d35a67caee9551d24f3d
test "$(git -C "$HEAD_TREE" rev-parse HEAD)" = e5578a66e06108fffe7dbf0e5c46408317ca5e82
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
