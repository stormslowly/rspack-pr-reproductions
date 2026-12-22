# A directory symlink switched during initial registration leaves the watcher on the old directory

The first dependency has a fixed ignore predicate that always returns false. It pauses once to let a second task atomically replace `current -> A` with an existing `current -> B`. All paths predate registration. The second dependency is `current/item.js`. The probe waits for watch completion before editing the two targets separately.

The merge base reports only the edit under B. The PR gives no warning at registration, misses the edit under B and reports the edit under A. Calling watch again repairs the routing. Switching before registration works on both revisions. Resolving the entire batch before the first predicate means that an answer for the second item can be stale before its parent watch is installed.

## Run on Linux

Use two disposable Rspack worktrees. Set `BASE` and `HEAD_TREE` to their absolute paths. Run from this directory. Tested with Linux x86_64 5.15.120.bsk.3-amd64, Node.js 22.16.0 and rustc 1.102.0-nightly (8eb778d04 2026-11-12). The verifier checks the observed difference and asserts that completed runs release their subscriptions.

```sh
set -eu
test "$(git -C "$BASE" rev-parse HEAD)" = c9ab0287de73cdd35fa1031bef5ea4a76b5918aa
test "$(git -C "$HEAD_TREE" rev-parse HEAD)" = 33c4652155582d2d8371169816ce650c15e92b0d
for tree in "$BASE" "$HEAD_TREE"; do
  mkdir -p "$tree/crates/rspack_watcher/examples"
  cp probe.rs "$tree/crates/rspack_watcher/examples/check256.rs"
  (cd "$tree" && CARGO_PROFILE_DEV_DEBUG=0 CARGO_TARGET_DIR="$tree/target" cargo build --locked -p rspack_watcher --example check256)
done
export BASE_BIN="$BASE/target/debug/examples/check256"
export HEAD_BIN="$HEAD_TREE/target/debug/examples/check256"
node verify.mjs
```
