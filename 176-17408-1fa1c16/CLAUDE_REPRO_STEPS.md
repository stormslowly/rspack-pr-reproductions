# Recreating a directory symlink target's parent loses recovery on the next watch cycle on Linux

With `follow_symlinks: true`, watch a directory symlink `app/link -> external/pkg` and a control file `app/control.js`. Delete `external/pkg` and wait for the removal notification on `app/link`. Then delete and recreate `external`, pause, and run the next `watch()` cycle while `external/pkg` is still absent (either retaining `app/link` in `directories` with an empty delta, or moving `app/link` from `directories` to `missing` as a failed `require.context` rebuild does). Finally recreate `external/pkg` and edit `app/control.js`.

Both modes should watch the recreated `external` directory on the second `watch()` cycle and deliver the recreation event for `app/link`. The probe checks `/proc/self/fdinfo` for an inotify watch on the recreated `external` inode after the second `watch()` call, then creates `external/pkg`, edits `app/control.js`, and waits up to two seconds for their aggregate callbacks.

| Revision | Mode | Recreated parent watched | Target recreation delivered | Control edit |
| --- | --- | --- | --- | --- |
| Merge base `d997f16ab7708fe62770d6d0d4150620f853991a` | `retained` | yes | yes | yes |
| Merge base `d997f16ab7708fe62770d6d0d4150620f853991a` | `dir-to-missing` | yes | yes | yes |
| #17408 `1fa1c16e360824a819d43049e2f7c072774e41fd` | `retained` | no | no | yes |
| #17408 `1fa1c16e360824a819d43049e2f7c072774e41fd` | `dir-to-missing` | no | no | yes |

When `external/pkg` is removed, [`invalidate_removed_directory`](https://github.com/web-infra-dev/rspack/blob/1fa1c16e360824a819d43049e2f7c072774e41fd/crates/rspack_watcher/src/disk_watcher.rs#L136-L150) registers a temporary watch on `external` (`WatchState::Active(RecursiveMode::NonRecursive)`). When `external` is then removed, the kernel drops that inotify descriptor, but [`process_accepted_event`](https://github.com/web-infra-dev/rspack/blob/1fa1c16e360824a819d43049e2f7c072774e41fd/crates/rspack_watcher/src/events/mod.rs#L173-L187) only invalidates directories that have a logical symlink directory subscription, leaving `external` cached as `WatchState::Active(NonRecursive)`. On the next `watch()` cycle after `external` is recreated, `WatcherDirectoriesAnalyzer` requests `external` (`NonRecursive`), and [`DiskWatcher::watch_with_external`](https://github.com/web-infra-dev/rspack/blob/1fa1c16e360824a819d43049e2f7c072774e41fd/crates/rspack_watcher/src/disk_watcher.rs#L106-L109) skips `watcher.watch` because `external` is still cached as active. On the merge base, `external` was not cached beforehand, so the second `watch()` cycle installs the watch on the recreated `external` inode and observes `external/pkg` coming back.

## Repeat

Use two separate clean Rspack worktrees at the exact revisions above. Set `BASE` and `HEAD_TREE` to their absolute paths. Run from this case directory on Linux with procfs. Verified with Linux 5.15.120 x86_64, Node.js 22.16.0, rustc 1.102.0-nightly (`8eb778d04 2026-11-12`), and the locked dependencies. Each worktree uses its own Cargo target directory.

```sh
set -eu
for tree in "$BASE" "$HEAD_TREE"; do
  mkdir -p "$tree/crates/rspack_watcher/examples"
  cp recreated_parent_rewatch.rs "$tree/crates/rspack_watcher/examples/"
  (cd "$tree" && CARGO_TARGET_DIR="$tree/target" CARGO_PROFILE_DEV_DEBUG=0 cargo build --locked -p rspack_watcher --example recreated_parent_rewatch)
done
node verify.mjs "$BASE/target/debug/examples/recreated_parent_rewatch" "$HEAD_TREE/target/debug/examples/recreated_parent_rewatch"
```

The verifier asserts the observed regression for both modes. To check a fix, expect `parent_watched=true recreated=true control=true` on the updated head as well.

## Rechecked on d539a0c

Rechecked on `#17408` commit `d539a0c24573f6067996ca3e4c2a743599b61149` on Linux: both `retained` and `dir-to-missing` modes returned `parent_watched=true recreated=true control=true` on both merge base and PR head.
