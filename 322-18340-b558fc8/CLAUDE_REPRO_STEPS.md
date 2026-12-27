# Deleting an unreadable directory while its recovery scan is in flight leaves the watcher dead

Watch only the directory `parent/ctx`, which initially contains `file.js` and has mode `0o111` (execute-only, unreadable to `read_dir`). The async ignore predicate always returns `false`; in `delay` mode it holds the first check on `ctx/file.js` until notified, then releases it without blocking subsequent checks.

Restore read permission (`0o755`) on `ctx`. On Linux inotify, `try_recover_unreadable_dirs` acquires a native watch on `ctx` and starts an incremental recovery scan while `ctx.exists` is still `false`. In `delay` mode, once the scan pauses on `file.js`, remove `ctx` (`remove_dir_all`) and wait 250 ms for the parent watch and self-removal handlers to process the deletion before releasing the ignore predicate. Then recreate `ctx`, create `ctx/new.js`, and edit `ctx/new.js`.

On [the PR branch](https://github.com/web-infra-dev/rspack/blob/b558fc882ce8f465820b3fc6d994ee3efe79f7ad/crates/rspack_watcher/src/graph/dispatch.rs#L384-L392), `ParentGuard` skips `on_directory_removed` when `!child_dw.exists`, leaving the in-flight recovery scan uncancelled and the native watch attached to the deleted inode. When the stale `ScanCompleted` arrives, `handle_scan_completed` sets `ctx.exists = true` and releases `parent_guard`, so subsequent recreation and file edits under `ctx` produce zero events.

| Observation | Base `61245c5` (fast & delay) | Head `b558fc8` (fast) | Head `b558fc8` (delay) |
| --- | --- | --- | --- |
| After deletion + gate release | `remove:ctx`, `deleted:ctx` | `change:ctx`, `change:file.js`, `changed:ctx`, `remove:ctx`, `deleted:ctx` | `[]` (missed removal) |
| Recreate `ctx` + write `new.js` | `change:ctx`, `change:new.js`, `changed:ctx` | `change:ctx`, `change:new.js`, `changed:ctx` | `[]` (no events) |
| `new.js` in `collect_time_info_entries` | `true` | `true` | `false` |
| Edit `ctx/new.js` | `change:new.js`, `changed:ctx` | `change:new.js`, `changed:ctx` | `[]` (watcher dead) |

## Run on Linux

Tested with Linux 5.15.120 x86_64, Node.js v22.16.0, and Rust 1.97.1 (non-root user so `0o111` denies `read_dir`). Run from this case directory with both commits available in the Rspack checkout:

```sh
repo="$HOME/git/rspack"
base="$repo/.antigravity/worktrees/pr-18340-base"
head="$repo/.antigravity/worktrees/pr-18340-head"
git -C "$repo" worktree add --detach "$base" 61245c5924174122b2a37fe436c9038dc3e4afbe
git -C "$repo" worktree add --detach "$head" b558fc882ce8f465820b3fc6d994ee3efe79f7ad
node verify.mjs "$base" "$head"
```
