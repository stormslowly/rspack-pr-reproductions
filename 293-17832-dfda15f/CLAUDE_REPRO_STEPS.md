# Retargeting or replacing a waiting `SymlinkScope` directory symlink silently drops notifications

In [Rspack #17832](https://github.com/web-infra-dev/rspack/pull/17832), unfollowed directory symlinks (waiting in `SymlinkScope` or blocked as cycles) are stored in `parent.directories` as `ChildDirState::KnownOnly`. When such a waiting symlink is later atomically retargeted to another existing directory (`ln -s other tmp && mv tmp link`) or replaced by a real directory during an in-place directory swap (`mv ctx ctx_old && mv ctx_new ctx`), `DirNode::sync_subdirectory` enters `DirNode::sync_existing_subdir` (`crates/rspack_watcher/src/graph/dir_snapshot.rs:262-272`):

```rust
      _ => {
        if matches!(existing, ChildDirState::KnownOnly) && self.descends() {
          effects.push(DirEffect::AttachNestedChild {
            parent: self.id,
            entry_path: norm.clone(),
            real_path,
            appeared: false,
            probe_symlink: false,
          });
        }
        SubdirSync::Existing
      }
```

Unlike the `ChildDirState::Nested` retarget arm (`dir_snapshot.rs:210-260`), which emits `EntryChanged`/`DirChanged`, returns `SubdirSync::Retargeted`, and attaches the new target with `appeared: true`, the `KnownOnly` arm emits no directory change event, returns `SubdirSync::Existing`, and attaches with `appeared: false` (so `attach_nested_child` uses `parent_dw.min_dir_start_time(...)` instead of `1`).

When the new target directory or replacement real directory has an mtime older than the watch `startTime` (typical for pre-existing package directories or snapshots):
- **Polling mode (`pollInterval: 50`)**: atomically retargeting the waiting symlink to `other` promotes it and adds `deep.js` to `collectTimeInfoEntries()`, yet emits **zero** aggregated events and **zero** raw events (while retargeting the owner symlink emits `ctx`, `<owner>`, and `<owner>/deep.js`, and Watchpack emits `ctx`, `<waiter>`, and `<waiter>/deep.js`).
- **Native mode (in-place directory swap)**: swapping `ctx` so the waiting symlink becomes an existing real directory containing `new.js` updates `collectTimeInfoEntries()`, yet emits **zero** aggregated events and **zero** raw events (while replacing the owner symlink emits `ctx`, `<owner>`, and `<owner>/new.js`).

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

- **Expected:** Retargeting a waiting `SymlinkScope` directory symlink to another directory (in polling mode) or replacing it with a real directory during an in-place directory swap (in native mode) emits an aggregated change on `ctx` and raw change events including the new directory's files — matching the owner-symlink control on `HEAD` and Watchpack.
- **Observed:**

```text
BASE=1c850d5af338b963cb3a8fcec53093f207f4920d
HEAD=dfda15f0cf724b422551c2f3126ec9be001f038c
HEAD [poll retarget owner=ctx/link2]: agg=["ctx"] raw=["change:ctx/link2/deep.js","change:ctx/link2/mod.js","change:ctx/link2","change:ctx/link1","change:ctx/link2/deep.js"] hasDeep=true hasDir=true
HEAD [poll retarget waiter=ctx/link1]: agg=[] raw=[] hasDeep=true hasDir=true
HEAD [native swap owner=ctx/link2]: agg=["ctx"] raw=["change:ctx/link2","change:ctx/link1","change:ctx/link2/new.js"] hasNew=true hasDir=true
HEAD [native swap waiter=ctx/link1]: agg=[] raw=[] hasNew=true hasDir=true
VERIFIED: retargeting or replacing a waiting SymlinkScope directory symlink silently drops all notifications on HEAD
```
