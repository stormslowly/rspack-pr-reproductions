# An edit during an asynchronous symlink swap can fall between the old and new subscriptions

Watch `src/left -> A` and `src/right -> B`, pause, swap the two references while preserving the old symlink mtimes and drain the pending batch. Re-register the same paths and edit the second target while its new binding is pending. Both file and directory dependencies are exercised. This differs from case 244, which wrote before re-registration and consumed the edits. Here no write is pending at the start of the second watch.

The real Rust ignored predicate always returns false. It delays the second target lookup for 700 ms. The driver waits 180 ms after starting the watch, checks that the lookup is still in progress, and appends to the corresponding file. The selected target may vary with iteration order. Watchpack and the merge base do not execute the same asynchronous rebind, so they receive the same write at the same offset using the target chosen on head. The previous PR revision uses its own second lookup. A second trial waits for registration to finish before writing.

| Implementation | Write during the second rebind |
| --- | --- |
| Watchpack | Reports the new alias |
| Merge base | File case silent, directory case invalidates the old alias |
| Prior PR revision 697f46d | Reports the new alias |
| Current PR revision f0c6fc5 | No raw event, aggregate callback or pending change |

The directory case loses even the invalidation present at the merge base. The file case regresses from the previous PR revision. Both cases report the correct alias on the later control write. The probe demonstrates a real ordering hazard with an artificial delay. It does not measure how often it occurs in a JS build.

The first rebind detaches its old subscription. The other alias has not yet bound that same target. An event processed in this interval has no active consumer there. The retained directory avoids a fresh scan and the batch snapshot suppresses the attach notice that could report the edit.

## Rerun on Linux

Verified on Linux x86_64 5.15.120.bsk.3-amd64, Node.js 22.16.0 and rustc 1.102.0-nightly (8eb778d04 2026-11-12). Use three separate disposable Rspack worktrees and a watchpack checkout with graceful-fs 4.2.11 installed. Set `BASE`, `OLD_TREE`, `HEAD_TREE` and `WATCHPACK` to their absolute paths. Run from this case directory.

```sh
set -eu
test "$(git -C "$BASE" rev-parse HEAD)" = edc38e389e951d4e43f4d35a67caee9551d24f3d
test "$(git -C "$HEAD_TREE" rev-parse HEAD)" = 301e4938d7d8a2c6164056d0657c217e42cbebac
test "$(git -C "$WATCHPACK" rev-parse HEAD)" = 8ed656a7a3b880936fc16141c27379bcb68f3b37
test "$(git -C "$OLD_TREE" rev-parse HEAD)" = 697f46d0fdf66eb84399dbb55f37fa7c37721c7f
for tree in "$BASE" "$OLD_TREE" "$HEAD_TREE"; do
  mkdir -p "$tree/crates/rspack_watcher/examples"
  cp watch17831.rs "$tree/crates/rspack_watcher/examples/"
  (cd "$tree" && CARGO_PROFILE_DEV_DEBUG=0 CARGO_TARGET_DIR="$tree/target" cargo build --locked -p rspack_watcher --example watch17831)
done
export BASE_BIN="$BASE/target/debug/examples/watch17831"
export OLD_BIN="$OLD_TREE/target/debug/examples/watch17831"
export HEAD_BIN="$HEAD_TREE/target/debug/examples/watch17831"
export WATCHPACK
node verify.mjs
```

The verifier asserts the observed difference. It uses the real Rust watcher and watchpack with `followSymlinks` enabled, a 50 ms aggregate timeout and separate temporary fixtures. All Rust runs check that removing the subscription clears the index.
