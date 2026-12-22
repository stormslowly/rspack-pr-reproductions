# An injected event through an unreachable symlink reports a removal for an unrelated missing dependency

Watch `pkg/generated.js` as a missing dependency. A symlink points through `pkg/absent/../generated.js`. POSIX lookup fails at `absent` even after `pkg/generated.js` exists.

A change injected for the broken link should leave the independent dependency untouched. The base stays quiet. The PR emits a raw removal and an aggregated removal for `pkg/generated.js`. The injected resolver disables the reachability check used by normal subscriptions. Creating the real file afterward notifies both builds while the link remains broken.

## Run on Linux

Use separate clean Rspack worktrees. The probe uses the public Rust watcher, sends a marker after the injection to confirm delivery, and checks that unsubscribing empties the index. The verifier asserts the difference observed on Linux x86_64 5.15.120.bsk.3-amd64 with Node.js 22.16.0 and rustc 1.102.0-nightly (8eb778d04 2026-11-12).

Set `BASE` and `HEAD_TREE` to the absolute worktree paths and run from this directory.

```sh
set -eu
test "$(git -C "$BASE" rev-parse HEAD)" = edc38e389e951d4e43f4d35a67caee9551d24f3d
test "$(git -C "$HEAD_TREE" rev-parse HEAD)" = f907f0e16b02663826ed8d0c64ebdc45e1111432
for tree in "$BASE" "$HEAD_TREE"; do
  mkdir -p "$tree/crates/rspack_watcher/examples"
  cp inject252.rs "$tree/crates/rspack_watcher/examples/"
  (cd "$tree" && CARGO_PROFILE_DEV_DEBUG=0 CARGO_TARGET_DIR="$tree/target" cargo build --locked -p rspack_watcher --example inject252)
done
export BASE_BIN="$BASE/target/debug/examples/inject252"
export HEAD_BIN="$HEAD_TREE/target/debug/examples/inject252"
node verify.mjs
```
