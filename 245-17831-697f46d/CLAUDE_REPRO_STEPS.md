# A retained symlink replays a consumed event when its new chain includes an already watched hop

Watch `src/left -> A/a.js` and `src/right -> B/b.js`. Pause, record the build start time and atomically replace right with a fresh symlink to the same B. Then switch left to point to right while preserving left's old mtime. Drain the pending change for right and re-register. Both files and both destinations are stable during this refresh. Append to B and A separately to check routing.

| Refresh case | Watchpack | Merge base | PR |
| --- | --- | --- | --- |
| Left now reaches B through right | Quiet | Quiet | Change for left |
| Same chain with directory dependencies | Quiet | Quiet | Change for left |
| Remove the direct right subscription during refresh | Quiet | Quiet | Change for left |
| Left points straight to B | Quiet | Quiet | Quiet |
| Right has no recent change | Quiet | Quiet | Quiet |

The PR checks the previous target set for B but registers the intermediate link through the ordinary entry attachment path. That path can replay right's timestamp as a change for left. [Watchpack uses the same map for resolved files and their hops](https://github.com/webpack/watchpack/blob/8ed656a7a3b880936fc16141c27379bcb68f3b37/lib/index.js#L1214-L1249) and updates the names on the previous watcher. The base lacks the same target tracking. The probe checks callbacks at the watcher boundary, without assuming a particular number of compiler builds.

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
