# An initially dangling directory symlink invalidates the unchanged parent of its target

Watch `src/alias` and `pkg` as directories. The alias points to the absent directory `pkg/dir`. The link and the empty parent directory have old mtimes. No filesystem changes occur during registration. Check the initial aggregate, then create the directory, move a file into it and append to the file.

| Target suffix | Watchpack | Merge base | PR |
| --- | --- | --- | --- |
| No suffix | Remove alias | Remove alias | Remove alias and change pkg |
| / | Remove alias | Remove alias | Remove alias and change pkg |
| /. | Remove alias | Remove alias | Remove alias and change pkg |

Case 238 exercised a file dependency. This case goes through `DirInitialMissing` instead. When the directory is absent, [watchpack emits initial-missing on its watchers](https://github.com/webpack/watchpack/blob/8ed656a7a3b880936fc16141c27379bcb68f3b37/lib/DirectoryWatcher.js#L2420-L2433). The PR propagates an additional synthetic change to the physical ancestor. The verifier confirms the parent is empty with an unchanged mtime. The PR and watchpack both correctly notify the logical alias later when the target appears and a child changes.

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
