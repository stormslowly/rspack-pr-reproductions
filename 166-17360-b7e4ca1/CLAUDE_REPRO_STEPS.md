# Dangling symlink parent fails subsequent Linux `FsWatcher::watch()` with `PathNotFound`

A watched workspace has two missing dependencies on Linux:

1. `outer/absent/deep/x.js` (gives `outer` a recursive inotify watch).
2. `outer/sub2/link/sub/entry.js`, where `outer/sub2/link` is a symlink to an external directory `target` and `sub` does not exist yet.

When `target` is removed, `outer/sub2/link` becomes a dangling symlink. On the next watch cycle, `outer/absent/deep/x.js` is unwatched while `outer/sub2/link/sub/entry.js` remains subscribed.

The second `watch()` cycle should succeed and fall back to watching `outer/sub2`. On the merge base, `watch()` finishes with no error (`OK`). On the PR head, `watch()` triggers `on_error` with `No path was found. about [".../outer/sub2/link"]` and aborts before starting the executor. Two consecutive runs produced the same result.

Because `outer/sub2/link` still exists as a dangling symlink, `classify_event` sees `symlink_metadata` succeed and leaves `DW(outer/sub2/link).exists_on_disk == true` with `waiting_children == {outer/sub2/link/sub}`. While `WatcherDirectoriesAnalyzer` correctly falls back to `outer/sub2`, [`additional_watch_directories`](https://github.com/web-infra-dev/rspack/blob/b7e4ca1af4c94dc78dc030f666ccb9ff440b4846/crates/rspack_watcher/src/watcher_manager/mod.rs#L323-L334) still emits `outer/sub2/link`. Dropping the enclosing recursive watch on `outer` puts `outer/sub2/link` into `recheck` in [`DiskWatcher::watch`](https://github.com/web-infra-dev/rspack/blob/b7e4ca1af4c94dc78dc030f666ccb9ff440b4846/crates/rspack_watcher/src/disk_watcher.rs#L160-L240), forcing `watcher.watch` on the dangling symlink and returning `PathNotFound`.

## Reproduce

Run in Bash from this case directory on Linux using two clean Rspack worktrees at the revisions below with separate Cargo target directories. Set `BASE` and `HEAD_TREE` to the respective absolute worktree paths.

| Worktree | Revision |
| --- | --- |
| Merge base | `1d8ceb9dff1fda8e7eb4e6dc3bfa82ce54c2460d` |
| PR head | `b7e4ca1af4c94dc78dc030f666ccb9ff440b4846` |

```bash
case_dir="$PWD"
for tree in "$BASE" "$HEAD_TREE"; do
  (
    set -e
    cd "$tree"
    mkdir -p crates/rspack_watcher_testing/examples
    cp "$case_dir/dangling_parent_watch.rs" crates/rspack_watcher_testing/examples/
    CARGO_TARGET_DIR="$tree/target" cargo build --locked -p rspack_watcher_testing --example dangling_parent_watch
  ) || exit 1
done
node verify.mjs "$BASE/target/debug/examples/dangling_parent_watch" "$HEAD_TREE/target/debug/examples/dangling_parent_watch"
```

Verified on x86_64 Linux `5.15.120.bsk.3-amd64`, Node.js `v22.16.0`, and `rustc 1.97.1 (8bab26f4f 2026-07-14)` (the repository's pinned toolchain). The example calls `rspack_watcher::FsWatcher` directly and requires no Node binding.

## Verified on `c4d2f25798`

Re-verified against PR #17360 head `c4d2f257989e85af39c87084538a6a60f235a7b8` vs merge base `1d8ceb9dff1fda8e7eb4e6dc3bfa82ce54c2460d` on x86_64 Linux `5.15.120.bsk.3-amd64`, Node.js `v22.16.0`, `rustc 1.97.1 (8bab26f4f 2026-07-14)`. Two consecutive runs reproduced identically:

- Merge base (`1d8ceb9dff`): `base: OK`
- PR head (`c4d2f25798`): `head: ERROR: No path was found. about ["/tmp/rspack-dangling-parent-.../head/outer/sub2/link"]`

## Rechecked on 27e79d6

Merge base `1d8ceb9dff1fda8e7eb4e6dc3bfa82ce54c2460d` and PR head `27e79d6172e5b5a5cf5b18685b17cd3d55389519` were built in separate worktrees on Linux with rustc 1.102.0-nightly (8eb778d04). The original dangling_parent_watch example returned OK in all three runs on each revision.
