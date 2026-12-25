# Adding an explicit child context emits spurious change events on its parent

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

1. `runtime_child`: With `follow_symlinks: true`, watch `parent` where `parent/link -> shared` owns `shared` (containing `mod.js` aged 60 s). Create `parent/b` and a waiting alias `parent/b/link -> shared` at runtime, let all events settle and clear them, then call `watch()` to add `parent/b` explicitly while keeping `parent` watched and changing nothing on disk. The `control` mode creates a plain subdirectory `parent/b/sub` instead of the symlink.
2. `settled_edit`: Start with `parent/a/link -> shared` and `parent/b/link -> shared` already on disk, watch `parent`, edit `shared/mod.js` once, wait > 1.5 s for the event to settle and clear events, then call `watch()` to add the waiting child directory explicitly with `SystemTime::now()` and nothing changed on disk.

## Expected and observed

Adding an explicit child context when nothing changed on disk should emit zero change events on `parent`.

```text
1c850d5af338b963cb3a8fcec53093f207f4920d control       agg=0 raw=0 parent=false mod=false
1c850d5af338b963cb3a8fcec53093f207f4920d runtime_child agg=0 raw=0 parent=false mod=false
1c850d5af338b963cb3a8fcec53093f207f4920d settled_edit  agg=0 raw=0 parent=false mod=false
25ad87e8f28700a4710919f78d4ce69c8ecf2af3 control       agg=0 raw=0 parent=false mod=false
25ad87e8f28700a4710919f78d4ce69c8ecf2af3 runtime_child agg=1 raw=1 parent=true mod=true
25ad87e8f28700a4710919f78d4ce69c8ecf2af3 settled_edit  agg=1 raw=2 parent=true mod=true
```

When [scope reconciliation](https://github.com/web-infra-dev/rspack/blob/25ad87e8f28700a4710919f78d4ce69c8ecf2af3/crates/rspack_watcher/src/graph/symlink_scope.rs#L429-L432) isolates `parent/b` into its own `SymlinkScope` and promotes its waiting symlink, [`attach_nested_child`](https://github.com/web-infra-dev/rspack/blob/25ad87e8f28700a4710919f78d4ce69c8ecf2af3/crates/rspack_watcher/src/graph/engine_effects.rs#L467-L473) computes `child_attach_start` from `parent_dw.min_dir_start_time(&self.subs)` (`1` when `parent/b` appeared after `parent`'s initial scan, or `parent`'s earlier `start_time` `T0`). The promoted symlink's initial scan then emits `DirChanged` events that pass `NestedChild(parent/b -> parent)` (and flip `initial` to `false` when `appeared == true`), firing spurious change notifications on `parent`.
