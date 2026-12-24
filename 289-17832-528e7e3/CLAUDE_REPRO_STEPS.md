# Re-watching a file-pinned directory with directory symlinks emits spurious raw changes for untouched target files

In [Rspack #17832](https://github.com/web-infra-dev/rspack/pull/17832), when a watched directory `ctx` also has a watched file (`ctx/keep.js`) and `ctx` is unwatched as a directory, `DirNode::stop_descending` downgrades followed directory symlinks in `ctx.directories` (such as `ctx/linked -> outside`) to `ChildDirState::KnownOnly`. When `ctx` is later watched as a directory again with nothing changed on disk, `DirNode::start_descending` (`crates/rspack_watcher/src/graph/dir_node.rs:442-448`) emits `DirEffect::AttachNestedChild { parent, entry_path, real_path: None, appeared: false }` for every `KnownOnly` entry.

Because `real_path` is `None`, `attach_nested_child` attaches `ctx/linked` with `followed_real_path: None` (skipping `SymlinkScope` and `real_chain` checks). When the incremental scan scheduled by `recompute_nesting` then discovers `dir_link_real_path: Some(outside)`, `DirNode::sync_existing_subdir` sees `followed_real_path (None) != real_path (Some(outside))`, tears down `ctx/linked`, and re-attaches it with `appeared: true`.

Compared to `BASE` (which already emitted a spurious aggregated change on `ctx` and raw change on `ctx/linked`), `HEAD` amplifies the defect by re-attaching with `appeared: true` and emitting spurious raw `change` events for untouched, aged files inside the followed symlink target (`ctx/linked/old.js`). Unpinned re-watches (`pinFile=false`) and Watchpack both emit zero events.

## Versions and environment

- Reviewed PR: `web-infra-dev/rspack#17832`
- Base (merge base): `1c850d5af338b963cb3a8fcec53093f207f4920d`
- Head: `528e7e3831d8ae2bdc14d8954e5b2d727c07f627`
- Host: Linux `5.15.120.bsk.3-amd64` (`x86_64`)
- Node.js: `v22.16.0`
- Rust: `rustc 1.102.0-nightly (8eb778d04 2026-11-12)` (`rust-toolchain.toml`: `nightly-2026-11-13`)
- Build command (identical for both worktrees): `pnpm run build:binding:dev`

## Rerun

```sh
repo="$HOME/git/rspack"
base="$repo/.antigravity/worktrees/review-17832-base"
head="$repo/.antigravity/worktrees/review-17832-head"
git -C "$repo" worktree add --detach "$base" 1c850d5af338b963cb3a8fcec53093f207f4920d
git -C "$repo" worktree add --detach "$head" 528e7e3831d8ae2bdc14d8954e5b2d727c07f627
(cd "$base" && pnpm install --prefer-offline && pnpm run build:binding:dev)
(cd "$head" && pnpm install --prefer-offline && pnpm run build:binding:dev)
node verify.mjs "$base" "$head"
```

## Expected vs observed

- **Expected:** Re-watching `ctx` with a current `startTime` when nothing on disk changed emits no events (matching `pinFile=false` and Watchpack), and in particular does not emit raw changes for untouched files inside `outside`.
- **Observed:**

```text
BASE=1c850d5af338b963cb3a8fcec53093f207f4920d
HEAD=528e7e3831d8ae2bdc14d8954e5b2d727c07f627
BASE [pinFile=false]: agg=[] raw=[]
BASE [pinFile=true]: agg=["ctx"] raw=["change:ctx/linked"]
HEAD [pinFile=false]: agg=[] raw=[]
HEAD [pinFile=true]: agg=["ctx"] raw=["change:ctx/linked","change:ctx/linked/old.js"]
VERIFIED: re-watching a file-pinned directory emits spurious raw changes for untouched files inside followed symlink targets on HEAD
```

## Rechecked on cdbc305

Re-verified on Linux `5.15.120.bsk.3-amd64`, Node.js `v22.16.0`, `rustc 1.102.0-nightly (8eb778d04 2026-11-12)` against PR #17832 head `cdbc3057ac757b33540de1c18c67f9427f6672a3`. Fixed (`HEAD [pinFile=true]` now emits zero spurious events, matching Watchpack):

```text
BASE [pinFile=false]: agg=[] raw=[]
BASE [pinFile=true]: agg=["ctx"] raw=["change:ctx/linked"]
HEAD [pinFile=false]: agg=[] raw=[]
HEAD [pinFile=true]: agg=[] raw=[]
```
