# Rebinding a retained symlink replays an edit already consumed through the physical target

Watch `src/link -> A/entry` and independently watch `B/entry`. Pause, record the build start, replace the link with one pointing to B while preserving the link's aged mtime, and edit B once. Drain pending changes with `take_aggregated()` or `getAggregated()` and verify that B is present. Resume watching with the recorded start time. No write occurs in this interval. Then edit B once more to confirm the new subscription is live.

| Scenario | Watchpack at refresh | Merge base at refresh | PR at refresh |
| --- | --- | --- | --- |
| Keep the direct B watch | Quiet | Quiet | Raw and aggregate change for link |
| Drop the direct B watch in the same update | Quiet | Quiet | Raw and aggregate change for link |
| B was not watched and the edit was not pending | Change for link | Quiet | Change for link |
| B was watched but not edited | Quiet | Quiet | Quiet |

[Watchpack retains its existing watcher for B](https://github.com/webpack/watchpack/blob/8ed656a7a3b880936fc16141c27379bcb68f3b37/lib/index.js#L750-L758). Only a new watcher needs the start time for catch-up. The PR registers the retained alias as another subscriber to B and replays its cached change. The probe checks the extra watcher callback, not a full compiler rebuild. This differs from adding a new logical dependency. Here the link was watched throughout. The merge base does not track subsequent target edits through the alias.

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
