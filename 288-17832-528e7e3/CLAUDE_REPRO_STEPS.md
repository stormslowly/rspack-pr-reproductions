# Replacing a followed directory symlink with a real directory leaves `DirNode` stuck on the old target

In [Rspack #17832](https://github.com/web-infra-dev/rspack/pull/17832), `WatcherEngine::collect_effects_into_stack` (`crates/rspack_watcher/src/graph/engine_effects.rs:310`) only flushes `close_stack` before `attach_nested_child` when `real_path.is_some()`:

```rust
if real_path.is_some()
  && !close_stack.is_empty()
  && self.dir_by_path.contains_key(&entry_path)
{
  self.close_subs(std::mem::take(close_stack));
}
```

When a watched directory `ctx` containing a followed directory symlink `ctx/linked -> outside1` is replaced in-place (e.g. `mv ctx ctx_old && mv ctx_new ctx`) with a directory where `ctx/linked` is now a real directory (`real_path: None`), `ctx`'s incremental scan hits `DirNode::sync_existing_subdir` (`followed_real_path = Some(outside1) != None`), which emits `CloseSub(old_sub)` followed by `AttachNestedChild { entry_path: ctx/linked, real_path: None, appeared: true }`. Because `real_path.is_some()` is `false`, `close_stack` is not flushed before `attach_nested_child`, so `watch_dir_with_chain` reuses the stale `DirNode("ctx/linked")` (whose OS watch is still bound to `outside1` and whose cached files still belong to `outside1`), increments `refs` from 1 to 2, and the trailing `close_subs(close_stack)` drops `refs` back to 1 without tearing down or rescanning the node.

As a result:
- `collectTimeInfoEntries()` keeps `ctx/linked/old.js` from `outside1` and omits `ctx/linked/new.js` from the real directory.
- Edits to the real directory's `ctx/linked/new.js` produce no watch events.
- Edits to the unlinked target `outside1/old.js` still emit phantom watch events as `ctx/linked/old.js`.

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

- **Expected:** Replacing `ctx/linked -> outside1` with a real directory `ctx/linked/` containing `new.js` drops `ctx/linked/old.js`, indexes `ctx/linked/new.js`, notifies edits to `ctx/linked/new.js`, and ignores edits to `outside1/old.js` — matching both `BASE` (`replaceWithRealDir=true`) and `HEAD` symlink-to-symlink replacement (`replaceWithRealDir=false`).
- **Observed:**

```text
BASE=1c850d5af338b963cb3a8fcec53093f207f4920d
HEAD=528e7e3831d8ae2bdc14d8954e5b2d727c07f627
BASE [replaceWithRealDir=true]: hasOld=false hasNew=true notifiedNew=true phantomOld=false
HEAD [replaceWithRealDir=false]: hasOld=false hasNew=true notifiedNew=true phantomOld=false
HEAD [replaceWithRealDir=true]: hasOld=true hasNew=false notifiedNew=false phantomOld=true
VERIFIED: replacing followed directory symlink with real directory leaves DirNode stuck on old target on HEAD
```

## Rechecked on cdbc305

Re-verified on Linux `5.15.120.bsk.3-amd64`, Node.js `v22.16.0`, `rustc 1.102.0-nightly (8eb778d04 2026-11-12)` against PR #17832 head `cdbc3057ac757b33540de1c18c67f9427f6672a3`. Fixed:

```text
BASE [replaceWithRealDir=true]: hasOld=false hasNew=true notifiedNew=true phantomOld=false
HEAD [replaceWithRealDir=false]: hasOld=false hasNew=true notifiedNew=true phantomOld=false
HEAD [replaceWithRealDir=true]: hasOld=false hasNew=true notifiedNew=true phantomOld=false
```
