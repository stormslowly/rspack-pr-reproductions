# Swapping the destinations of two retained symlinks replays a consumed edit during re-registration

Initially watch only `src/left -> A/a.js` and `src/right -> B/b.js`. Pause, record the build start time, swap the two links while preserving their old mtimes, and append to both files. Drain pending events. Both aliases are in the drained set on watchpack and the PR. Re-register the same dependencies with the recorded start time, without further disk activity. Finally edit B and A separately to check the new mapping.

| Refresh case | Watchpack | Merge base | PR |
| --- | --- | --- | --- |
| Files in separate parent directories | Quiet | Quiet | One repeated alias |
| Directory symlinks with a changed child in each directory | Quiet | Quiet | One repeated alias |
| Files with a common parent | Quiet | Quiet | Quiet |
| Extra direct subscriptions to both files | Quiet | Quiet | Quiet |
| Swap without editing either file | Quiet | Quiet | Quiet |

The alias varies with the order of the retained rebinds. Closing the first old subscription can tear down a directory still needed by the second alias. The new directory's initial scan reports an edit even though the previous target snapshot suppressed attach notices. [Watchpack keeps the existing physical watchers](https://github.com/webpack/watchpack/blob/8ed656a7a3b880936fc16141c27379bcb68f3b37/lib/index.js#L740-L775). The base does not follow the file aliases and its later directory routing differs. The comparison isolates the extra raw and aggregate callbacks during refresh. Case 241 retained or dropped a separate direct subscription instead of swapping two aliases.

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
