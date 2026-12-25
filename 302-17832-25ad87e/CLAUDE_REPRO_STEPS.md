# Unwatching an ancestor wipes a waiting descendant symlink's timestamp during teardown handover

[Rspack #17832](https://github.com/web-infra-dev/rspack/pull/17832) on Linux x86_64 (5.15.120.bsk.3-amd64), Node.js v22.16.0, rustc 1.97.1 (8bab26f4f 2026-07-14). The example builds the real Rust watcher from each checkout in a separate Cargo target directory.

## Rerun

From this directory with both commits available in the Rspack repository, run the following once with fresh worktree names.

```sh
repo="$HOME/git/rspack"
base="$repo/.antigravity/worktrees/pr17832-base-1c850d5"
head="$repo/.antigravity/worktrees/pr17832-head-25ad87e"
git -C "$repo" worktree add --detach "$base" 1c850d5af338b963cb3a8fcec53093f207f4920d
git -C "$repo" worktree add --detach "$head" 25ad87e8f28700a4710919f78d4ce69c8ecf2af3
node verify.mjs "$base" "$head"
```

## Trigger

1. With `follow_symlinks: true`, watch `parent` where `parent/link -> shared` owns `shared` (containing `mod.js`).
2. Create a waiting alias to `shared` and pin a file so its directory survives unwatching `parent`:
   - `sibling` (control): waiting alias `parent/waiter -> shared`, pinned file `parent/keep.js`.
   - `child_keep`: waiting alias `parent/child/link -> shared`, pinned file `parent/child/keep.js`.
   - `child_hop`: waiting alias `parent/child/link -> shared`, watched file `parent/child/link/mod.js` (creating a `FileHop` on `parent/child/link`).
3. Remove the directory watch on `parent` while keeping the file watch, and inspect `collect_time_info_entries()` for the waiting symlink.

## Expected and observed

The unfollowed waiting symlink should keep its `TimeInfoEntry::Entry` timestamp after `parent` is unwatched, matching both base and the same-directory `sibling` control.

```text
1c850d5af338b963cb3a8fcec53093f207f4920d sibling    owner=false waiter_dir=false before=Entry after=Entry
1c850d5af338b963cb3a8fcec53093f207f4920d child_keep owner=false waiter_dir=false before=Entry after=Entry
1c850d5af338b963cb3a8fcec53093f207f4920d child_hop  owner=false waiter_dir=false before=Entry after=Entry
25ad87e8f28700a4710919f78d4ce69c8ecf2af3 sibling    owner=true  waiter_dir=false before=Entry after=Entry
25ad87e8f28700a4710919f78d4ce69c8ecf2af3 child_keep owner=true  waiter_dir=false before=Entry after=ExistenceOnly
25ad87e8f28700a4710919f78d4ce69c8ecf2af3 child_hop  owner=true  waiter_dir=false before=Entry after=ExistenceOnly
```

Inside [`teardown_dir`](https://github.com/web-infra-dev/rspack/blob/25ad87e8f28700a4710919f78d4ce69c8ecf2af3/crates/rspack_watcher/src/graph/engine.rs#L696-L707), releasing `parent/link` runs [`release_scope_target`](https://github.com/web-infra-dev/rspack/blob/25ad87e8f28700a4710919f78d4ce69c8ecf2af3/crates/rspack_watcher/src/graph/engine_effects.rs#L586-L606) before `close_subs` pops `NestedChild(parent/child)` from `close_stack`. Because `parent/child` still has `refs > 0 && descends()`, it falsely promotes `parent/child/link`, calls `clear_file(&entry_path, |rec| rec.time = None)`, acquires a watch, and schedules a scan, only to tear `parent/child/link` back down on the next `close_subs` iteration with its `FileTime` wiped to `ExistenceOnlyTimeEntry`.
