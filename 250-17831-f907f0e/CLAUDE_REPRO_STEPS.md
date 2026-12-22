# Injecting a change for an existing file symlink in a watched directory no longer invalidates the directory

Watch only `src` with `follow_symlinks` enabled. The link `src/link.js` points to an external file. Both have old timestamps. Inject a change at the link without writing to disk, as a plugin can do for an in-memory update.

The base sends one raw change for `src/link.js` and one aggregated change for `src`. The PR sends neither. The new binding makes the link compare equal to the saved target. Both the link and the physical entry can now be discarded as duplicate disk events. An independent write in the context still triggers both builds.

## Run on Linux

Use separate clean Rspack worktrees. The probe uses the public Rust watcher, sends a marker after the injection to confirm delivery, and checks that unsubscribing empties the index. The verifier asserts the difference observed on Linux x86_64 5.15.120.bsk.3-amd64 with Node.js 22.16.0 and rustc 1.102.0-nightly (8eb778d04 2026-11-12).

Set `BASE` and `HEAD_TREE` to the absolute worktree paths and run from this directory.

```sh
set -eu
test "$(git -C "$BASE" rev-parse HEAD)" = edc38e389e951d4e43f4d35a67caee9551d24f3d
test "$(git -C "$HEAD_TREE" rev-parse HEAD)" = f907f0e16b02663826ed8d0c64ebdc45e1111432
for tree in "$BASE" "$HEAD_TREE"; do
  mkdir -p "$tree/crates/rspack_watcher/examples"
  cp inject250.rs "$tree/crates/rspack_watcher/examples/"
  (cd "$tree" && CARGO_PROFILE_DEV_DEBUG=0 CARGO_TARGET_DIR="$tree/target" cargo build --locked -p rspack_watcher --example inject250)
done
export BASE_BIN="$BASE/target/debug/examples/inject250"
export HEAD_BIN="$HEAD_TREE/target/debug/examples/inject250"
node verify.mjs
```
