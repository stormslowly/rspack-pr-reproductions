# A delayed symlink resolution overwrites a fresh subscription to the same logical file

Watch `ctx/link.js -> A`, replace it with a link to B, and hold B's asynchronous Rust `ignored` predicate. Remove the file subscription and verify that both index counts reach zero. Point the link at C, add it back and refresh once with empty deltas. Release the old result and edit C, B and A in separate windows. The links to A and C have aged timestamps so that the initial scans do not schedule extra rebinds.

The predicate always returns false. A semaphore controls only when it completes. The watchpack reference uses its synchronous predicate with the same return value. The immediate Rust control runs the same PR binary with the semaphore open from the start. This exercises the public Rust API and does not measure the frequency of this ordering through the JS binding.

| Implementation | After releasing the old result | Edits reported for link.js |
| --- | --- | --- |
| Watchpack | C | C |
| Merge base | No physical target tracking | None |
| PR, immediate | C | C |
| PR, delayed | B, despite realpath still returning C | B |

The delayed PR run records C in the timestamp table before releasing the old result. Afterwards B replaces C. A newly allocated logical subscription starts its sequence at zero, so its first refresh reuses the sequence number of the old in-flight resolution. The old-target notification is new relative to the merge base.

## Rerun on Linux

Verified on Linux x86_64 5.15.120.bsk.3-amd64, Node.js 22.16.0 and rustc 1.102.0-nightly (8eb778d04 2026-11-12). Use two separate disposable Rspack worktrees and a watchpack checkout with graceful-fs 4.2.11 installed. Set `BASE`, `HEAD_TREE` and `WATCHPACK` to their absolute paths. Run from this case directory.

```sh
set -eu
test "$(git -C "$BASE" rev-parse HEAD)" = edc38e389e951d4e43f4d35a67caee9551d24f3d
test "$(git -C "$HEAD_TREE" rev-parse HEAD)" = 24e63a601ae9e0198bfa267644a042ee521a6eaa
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
