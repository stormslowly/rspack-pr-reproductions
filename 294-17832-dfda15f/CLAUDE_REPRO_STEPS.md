# Upgrading a file-watched directory to a context watch emits spurious raw changes for untouched symlink target files

In [Rspack #17832](https://github.com/web-infra-dev/rspack/pull/17832), commit `cdbc305` fixed re-watching a file-pinned directory that had previously been watched as a directory (`mode=rewatch-pinned`, where `ctx/linked` was already in `ctx.directories` as `ChildDirState::KnownOnly`). However, the initial upgrade from file-only watching to directory watching (`mode=file-then-dir`) still emits spurious raw `change` events for every untouched file inside followed symlink target directories.

When `ctx/keep.js` is watched first (without watching `ctx` as a directory), `ctx`'s initial scan runs with `nested_watching = false`, so `ctx/linked -> outside` is stored in `ctx.files` rather than `ctx.directories`. When `ctx` is subsequently added as a watched directory with a current `startTime` and nothing changed on disk:
1. `DirNode::recompute_nesting` (`crates/rspack_watcher/src/graph/dir_node.rs:407-415`) transitions `nested_watching` from `false` to `true` and schedules `ScanMode::Incremental` (`initial = false`).
2. That incremental scan discovers `ctx/linked` as `ScannedItemKind::Directory { dir_link_real_path: Some(outside) }` and calls `DirNode::sync_subdirectory(..., initial: false)` (`crates/rspack_watcher/src/graph/dir_snapshot.rs:132-147`).
3. Because `initial` is `false`, `sync_subdirectory` emits `DirEffect::AttachNestedChild { ..., appeared: true }` (`dir_snapshot.rs:145`), causing `attach_nested_child` to attach `ctx/linked` with `child_attach_start = 1` and `appeared = true`.
4. `ctx/linked`'s initial scan then reports every untouched, aged file inside `outside/` (e.g., `ctx/linked/old.js`) as a non-initial `change` event.

Compared to `BASE` (which already emitted a spurious aggregated change on `ctx` and raw changes on `ctx/linked` during the incremental scan), `HEAD` amplifies the defect by also emitting spurious raw `change` events for every untouched file inside followed symlink target directories. Both `HEAD [mode=rewatch-pinned]` and Watchpack emit zero events.

## Versions and environment

- Reviewed PR: `web-infra-dev/rspack#17832`
- Base (merge base): `1c850d5af338b963cb3a8fcec53093f207f4920d`
- Head: `dfda15f0cf724b422551c2f3126ec9be001f038c`
- Host: Linux `5.15.120.bsk.3-amd64` (`x86_64`)
- Node.js: `v22.16.0`
- Rust: `rustc 1.97.1 (8bab26f4f 2026-07-14)`
- Build command (identical for both worktrees): `cargo build -p rspack_node` and copying `target/debug/librspack_node.so` to `crates/node_binding/rspack.linux-x64-gnu.node`

## Rerun

```sh
repo="$HOME/git/rspack"
base="$repo/.antigravity/worktrees/pr17832-base"
head="$repo/.antigravity/worktrees/pr17832-head"
git -C "$repo" worktree add --detach "$base" 1c850d5af338b963cb3a8fcec53093f207f4920d
git -C "$repo" worktree add --detach "$head" dfda15f0cf724b422551c2f3126ec9be001f038c
(cd "$base" && cargo build -p rspack_node && cp target/debug/librspack_node.so crates/node_binding/rspack.linux-x64-gnu.node)
(cd "$head" && cargo build -p rspack_node && cp target/debug/librspack_node.so crates/node_binding/rspack.linux-x64-gnu.node)
node verify.mjs "$base" "$head"
```

## Expected vs observed

- **Expected:** Adding directory `ctx` with a current `startTime` after watching `ctx/keep.js` when nothing on disk changed emits no events (matching `HEAD [mode=rewatch-pinned]` and Watchpack), and in particular does not emit raw changes for untouched files inside `outside/`.
- **Observed:**

```text
BASE=1c850d5af338b963cb3a8fcec53093f207f4920d
HEAD=dfda15f0cf724b422551c2f3126ec9be001f038c
BASE [mode=rewatch-pinned]: agg=["ctx"] raw=["change:ctx/linked"]
HEAD [mode=rewatch-pinned]: agg=[] raw=[]
BASE [mode=file-then-dir]: agg=["ctx"] raw=["change:ctx/linked","change:ctx/linked"]
HEAD [mode=file-then-dir]: agg=["ctx"] raw=["change:ctx/linked","change:ctx/linked","change:ctx/linked/old.js"]
VERIFIED: upgrading a file-watched directory to a context watch emits spurious raw changes for untouched symlink target files on HEAD
```
