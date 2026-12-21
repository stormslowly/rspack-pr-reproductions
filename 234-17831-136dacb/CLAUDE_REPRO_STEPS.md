# A virtual change through a directory alias is replayed when its unchanged physical directory is added later

Watch only `alias -> ctx` and save a build start time after the initial scan. Inject a virtual change for `alias/virtual.js`, wait for the aggregate and add `ctx` in the next watch call with that start time. The disk remains unchanged until the positive control. The old directory mtime rules out ordinary startup events.

| During the second watch call | Watchpack | Merge base | PR |
| --- | --- | --- | --- |
| No injection | Quiet | Quiet | Quiet |
| Logical injection | Quiet | Quiet | Raw and aggregated change for ctx |
| Same injection with only ctx/virtual.js ignored | Quiet | Quiet | Raw and aggregated change for ctx |

The original aggregate correctly contains only the alias. The PR advances the shared physical node's safe time, so a later subscription observes a spurious change. The ignored case isolates the logical notification from the additional physical stat. The probe checks the physical context timestamp and both notifications. A real sibling write then invalidates both subscriptions in every implementation.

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
