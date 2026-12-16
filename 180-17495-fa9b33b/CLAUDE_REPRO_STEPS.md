# Switching back through a stable alias leaves the watcher on the previous version

Watch `current/index.js` with `follow_symlinks: true`. Both A and B contain an index.js file throughout the run. Initially `current -> A` and `stable -> A`. Atomically change current to point to B, then to stable. Wait for each switch notification. Confirm that `current/index.js` resolves to `A/index.js` and retain the file with an empty dependency delta in `watch()`.

Editing A should report `current/index.js`. Editing B should be silent. Each edit gets its own two-second window for an aggregate callback. The probe checks the exact reported path and reads A's edited contents through current.

| Revision | Edit A | Edit B |
| --- | --- | --- |
| Merge base `defa84945d38c42d490c5c5a1f1a22ed4e5299b6` | reported | silent |
| [#17495](https://github.com/web-infra-dev/rspack/pull/17495) `fa9b33bd80282ee0e4c1678a3b6c7bb1cc076dcc` | silent | reported |

The base retains A throughout. This comparison concerns the final state after switching back. The PR correctly moves the subscription to B, then [rejects the new resolution](https://github.com/web-infra-dev/rspack/blob/fa9b33bd80282ee0e4c1678a3b6c7bb1cc076dcc/crates/rspack_watcher/src/subscriptions/update.rs#L175-L177) because the hops change from `[current]` to `[stable, current]`. The active physical watch stays on B even though both links and all files exist.

## Repeat

Run from this directory on Linux x86_64 with `BASE` and `HEAD_TREE` set to absolute paths of separate Rspack worktrees at the two commits above. Verified on Linux 5.15.120 with Node.js 22.16.0 and rustc 1.102.0-nightly (8eb778d04 2026-11-12). Each executable uses its worktree's Rust watcher and real filesystem events.

```sh
set -eu
for tree in "$BASE" "$HEAD_TREE"; do
  mkdir -p "$tree/crates/rspack_watcher/examples"
  cp alias_rollback.rs "$tree/crates/rspack_watcher/examples/"
  (cd "$tree" && git rev-parse HEAD && CARGO_TARGET_DIR="$tree/target" CARGO_PROFILE_DEV_DEBUG=0 cargo build --locked -q -p rspack_watcher --example alias_rollback)
done
node verify.mjs "$BASE/target/debug/examples/alias_rollback" "$HEAD_TREE/target/debug/examples/alias_rollback"
```

The verifier asserts the observed regression. After a fix both lines should match the base.
