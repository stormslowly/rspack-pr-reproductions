# An initially dangling file symlink invalidates the unchanged directory of its absent target

Register `src/link.js` as a file dependency and `pkg/` as a directory dependency. The link points to the absent `pkg/a.js`. The link and directory timestamps predate the watch start time. The probe verifies that the directory stays empty and its mtime stays unchanged throughout registration. Only after collecting the initial events does it move a real file into place and edit it.

| Initial subscriptions | Watchpack | Merge base | PR |
| --- | --- | --- | --- |
| File alias and target directory | Remove alias | Quiet | Remove alias and change pkg |
| Missing alias and target directory | Quiet | Quiet | Quiet |
| Target directory alone | Quiet | Quiet | Quiet |

The new physical target subscription enters the initial-missing path, which synthesizes a directory change for an entry never observed in that directory. The PR correctly reports the missing link but includes an unrelated directory in the aggregate. [Watchpack emits initial-missing to the individual watchers](https://github.com/webpack/watchpack/blob/8ed656a7a3b880936fc16141c27379bcb68f3b37/lib/DirectoryWatcher.js#L2503-L2529). Both watchpack and the PR invalidate the directory and the alias when the target is actually created and edited.

## Rerun on Linux

Verified on Linux x86_64 5.15.120.bsk.3-amd64, Node.js 22.16.0 and rustc 1.102.0-nightly (8eb778d04 2026-11-12). Use two separate disposable Rspack worktrees and a watchpack checkout with graceful-fs 4.2.11 installed. Set `BASE`, `HEAD_TREE` and `WATCHPACK` to their absolute paths. Run from this case directory.

```sh
set -eu
test "$(git -C "$BASE" rev-parse HEAD)" = edc38e389e951d4e43f4d35a67caee9551d24f3d
test "$(git -C "$HEAD_TREE" rev-parse HEAD)" = e5578a66e06108fffe7dbf0e5c46408317ca5e82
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
