# An injected virtual child of a nested directory symlink also invalidates its independently watched outer alias

Watch both `alias -> pkg` and `alias/sub -> external`. Inject a single change for `alias/sub/virtual.js` without creating the file. The two directories resolve to disjoint targets.

The base delivers one raw context removal and invalidates only `alias/sub`. The PR delivers the same raw event but adds `alias` to the aggregate because both logical paths match by prefix. A real write in the outer directory checks that its watch was active in both runs.

## Run on Linux

Use separate clean Rspack worktrees. The probe uses the public Rust watcher, sends a marker after the injection to confirm delivery, and checks that unsubscribing empties the index. The verifier asserts the difference observed on Linux x86_64 5.15.120.bsk.3-amd64 with Node.js 22.16.0 and rustc 1.102.0-nightly (8eb778d04 2026-11-12).

Set `BASE` and `HEAD_TREE` to the absolute worktree paths and run from this directory.

```sh
set -eu
test "$(git -C "$BASE" rev-parse HEAD)" = edc38e389e951d4e43f4d35a67caee9551d24f3d
test "$(git -C "$HEAD_TREE" rev-parse HEAD)" = f907f0e16b02663826ed8d0c64ebdc45e1111432
for tree in "$BASE" "$HEAD_TREE"; do
  mkdir -p "$tree/crates/rspack_watcher/examples"
  cp inject251.rs "$tree/crates/rspack_watcher/examples/"
  (cd "$tree" && CARGO_PROFILE_DEV_DEBUG=0 CARGO_TARGET_DIR="$tree/target" cargo build --locked -p rspack_watcher --example inject251)
done
export BASE_BIN="$BASE/target/debug/examples/inject251"
export HEAD_BIN="$HEAD_TREE/target/debug/examples/inject251"
node verify.mjs
```
