# Recreating an absent watched directory with unreadable permissions emits duplicate creation events

Watch only the directory `parent/ctx` with native filesystem events and a 50 ms aggregate timeout. Delete `ctx` so it enters absent state with a `ParentGuard` on `parent`, then move an unreadable directory (`0o311`, execute/write-only without read permission) into `ctx`.

On [the PR branch](https://github.com/web-infra-dev/rspack/blob/b558fc882ce8f465820b3fc6d994ee3efe79f7ad/crates/rspack_watcher/src/graph/actor.rs#L587-L589), `handle_entry_stat_completed` calls `spawn_check_parent_directory(child_id)` before `flush_and_dispatch` runs `ParentGuard` recovery. Because `ctx.exists` is still `false` and `ctx` is not yet in `unreadable_dirs`, `parent_to_recheck` spawns a background `ParentChecked` check. `flush_and_dispatch` then runs `recover_directory_with_events`, gets `PermissionDenied`, inserts `ctx` into `unreadable_dirs`, keeps `ctx.exists = false`, and emits the first `change:ctx`. When `ParentChecked { is_dir: true }` arrives, `handle_runtime_msg` calls `recover_directory` again without checking `unreadable_dirs`, emitting a second `change:ctx` (bypassing `RawEventBatch` deduplication across actor turns).

| Observation on recreate | Base `61245c5` (both modes) | Head `b558fc8` (readable) | Head `b558fc8` (unreadable) |
| --- | --- | --- | --- |
| Raw `change:ctx` count | 1 | 1 | 2 |
| Aggregate `changed:ctx` | 1 | 1 | 1 (within 50 ms window) |

## Run on Linux

Tested with Linux 5.15.120 x86_64, Node.js v22.16.0, and Rust 1.97.1 (non-root user so `0o311` denies `read_dir`). Run from this case directory with both commits available in the Rspack checkout:

```sh
repo="$HOME/git/rspack"
base="$repo/.antigravity/worktrees/pr-18340-base"
head="$repo/.antigravity/worktrees/pr-18340-head"
git -C "$repo" worktree add --detach "$base" 61245c5924174122b2a37fe436c9038dc3e4afbe
git -C "$repo" worktree add --detach "$head" b558fc882ce8f465820b3fc6d994ee3efe79f7ad
node verify.mjs "$base" "$head"
```
