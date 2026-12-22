# A file symlink retargeted to the same path with a trailing slash retains an unreachable target

Start with `link.js -> pkg/a.js`, where the target is a regular file. Atomically switch the destination to `pkg/a.js/` and call watch with empty deltas. On Linux, stat on the link now fails with ENOTDIR. The hop list has not changed but the final component must now be a directory.

The merge base stays quiet on target edits throughout because it does not track the external file. The PR reports it through the broken link on a retained subscription. A fresh PR subscription to the same broken link stays quiet. Restoring the valid link and refreshing restores notifications. The verifier runs both the synchronous and asynchronous registration paths.

## Run on Linux

Use two disposable Rspack worktrees. Set `BASE` and `HEAD_TREE` to their absolute paths. Run from this directory. Tested with Linux x86_64 5.15.120.bsk.3-amd64, Node.js 22.16.0 and rustc 1.102.0-nightly (8eb778d04 2026-11-12). The verifier checks the observed difference and asserts that completed runs release their subscriptions.

```sh
set -eu
test "$(git -C "$BASE" rev-parse HEAD)" = c9ab0287de73cdd35fa1031bef5ea4a76b5918aa
test "$(git -C "$HEAD_TREE" rev-parse HEAD)" = 33c4652155582d2d8371169816ce650c15e92b0d
for tree in "$BASE" "$HEAD_TREE"; do
  mkdir -p "$tree/crates/rspack_watcher/examples"
  cp probe.rs "$tree/crates/rspack_watcher/examples/check258.rs"
  (cd "$tree" && CARGO_PROFILE_DEV_DEBUG=0 CARGO_TARGET_DIR="$tree/target" cargo build --locked -p rspack_watcher --example check258)
done
export BASE_BIN="$BASE/target/debug/examples/check258"
export HEAD_BIN="$HEAD_TREE/target/debug/examples/check258"
node verify.mjs
```
