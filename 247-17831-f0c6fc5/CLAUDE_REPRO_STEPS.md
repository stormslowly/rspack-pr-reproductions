# A cached symlink loop changes the initial classification of a missing child with registration order

Create `src/a -> b` and `src/b -> a`. Age both links and register the parent and child as file dependencies in one call. The child stays inaccessible with ELOOP throughout. The probe registers an error listener on watchpack to record ELOOP separately from the file notifications.

| File order | Watchpack | Merge base | PR with synchronous resolver |
| --- | --- | --- | --- |
| a, a/x | Removed a/x | Removed a/x | Remove followed by change, aggregated as changed |
| a/x, a | Removed a/x | Removed a/x | Removed a/x |
| a/x only | Removed a/x | Removed a/x | Removed a/x |

The parent-first path reuses a cached parent without incrementing the loop counter. The initial result lacks the loop entry as a hop. A later independent rebind adds it and sends an extra change. [Watchpack checks ELOOP on the child lookup](https://github.com/webpack/watchpack/blob/8ed656a7a3b880936fc16141c27379bcb68f3b37/lib/LinkResolver.js#L112-L121). The test records the observed order and final classification on Linux. The asynchronous Rust resolver, checked separately, agreed with watchpack for this scenario.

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
