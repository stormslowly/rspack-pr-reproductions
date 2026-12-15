# Context file symlink pointing into a replaced temporary parent misses target edits on Linux

With `follow_symlinks: true`, watch a directory symlink `app/link -> external/pkg`, a context directory `app/ctx`, and a control file `app/control.js`. Delete `external/pkg` and wait for the removal notification on `app/link`. Then delete and recreate `external`. Without running a new `watch()` cycle, write `external/real.js` and add a symlink `app/ctx/file_link.js -> external/real.js`, then edit `external/real.js` and `app/control.js`.

Adding `app/ctx/file_link.js` should watch the recreated `external` directory and deliver subsequent edits to `external/real.js` on `app/ctx`. The probe checks `/proc/self/fdinfo` for an inotify watch on the recreated `external` inode right after `app/ctx/file_link.js` is discovered, then edits `external/real.js` and `app/control.js` and waits up to two seconds for their aggregate callbacks.

| Revision | Recreated parent watched | Target edit delivered | Control edit |
| --- | --- | --- | --- |
| Merge base `d997f16ab7708fe62770d6d0d4150620f853991a` | yes | yes | yes |
| #17408 `d539a0c24573f6067996ca3e4c2a743599b61149` | no | no | yes |

When `external/pkg` is deleted, [`invalidate_removed_directory`](https://github.com/web-infra-dev/rspack/blob/d539a0c24573f6067996ca3e4c2a743599b61149/crates/rspack_watcher/src/disk_watcher.rs#L135-L152) records `external` as `WatchState::TemporaryParent`. After `external` is deleted and recreated, the kernel has dropped the old inotify descriptor, but `watch_patterns` still holds `WatchState::TemporaryParent`. When `app/ctx/file_link.js` is added, [`process_accepted_event`](https://github.com/web-infra-dev/rspack/blob/d539a0c24573f6067996ca3e4c2a743599b61149/crates/rspack_watcher/src/events/mod.rs#L250-L255) calls [`DiskWatcher::watch_additional`](https://github.com/web-infra-dev/rspack/blob/d539a0c24573f6067996ca3e4c2a743599b61149/crates/rspack_watcher/src/disk_watcher.rs#L155-L176), which matches `Some(WatchState::TemporaryParent)` in `Some(_) => continue` and skips installing a watch on the recreated `external` inode. On the merge base, `external` was not cached beforehand, so `watch_additional` watches the recreated directory and delivers edits to `external/real.js`.

## Repeat

Use two separate clean Rspack worktrees at the exact revisions above. Set `BASE` and `HEAD_TREE` to their absolute paths. Run from this case directory on Linux with procfs. Verified with Linux 5.15.120 x86_64, Node.js 22.16.0, rustc 1.102.0-nightly (`8eb778d04 2026-11-12`), and the locked dependencies. Each worktree uses its own Cargo target directory.

```sh
set -eu
for tree in "$BASE" "$HEAD_TREE"; do
  mkdir -p "$tree/crates/rspack_watcher/examples"
  cp temp_parent_additional.rs "$tree/crates/rspack_watcher/examples/"
  (cd "$tree" && CARGO_TARGET_DIR="$tree/target" CARGO_PROFILE_DEV_DEBUG=0 cargo build --locked -p rspack_watcher --example temp_parent_additional)
done
node verify.mjs "$BASE/target/debug/examples/temp_parent_additional" "$HEAD_TREE/target/debug/examples/temp_parent_additional"
```

The verifier asserts the observed regression. To check a fix, expect `parent_watched=true edit=true control=true` on the updated head as well.
