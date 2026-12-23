# Replacing a waiting symlink in-place strands remaining `SymlinkScope` waiters on owner removal

In [Rspack #17832](https://github.com/web-infra-dev/rspack/pull/17832), when three directory symlinks (`link1`, `link2`, `link3`) in the same watched directory point to `shared`, one owns `shared` and two sit in `SymlinkScope`'s `waiting` queue.

If the first queued waiter (`waiting[0]`) is atomically replaced in-place by a regular file (`fs.renameSync`), `set_file_time` calls `remove_subdir_entry`, which removes the entry from `directories` without emitting `DirEffect::ForgetWaitingSymlink`. When the owner symlink is then removed, `release_scope_target` pops only `waiting[0]` from `SymlinkScope::release_target`, sees it is no longer in `directories`, and returns without looping to the next waiter. The surviving directory symlink stays stranded with `claim.owner == None`: subsequent edits to `shared/mod.js` produce no events and `collectTimeInfoEntries()` drops `shared`.

## Versions and environment

- Reviewed PR: `web-infra-dev/rspack#17832`
- Base (merge base): `1c850d5af338b963cb3a8fcec53093f207f4920d`
- Head: `f7cc5cc62f6914bf6607fbcc312f09549de54301`
- Host: Linux `5.15.120.bsk.3-amd64` (Debian x86_64)
- Node.js: `v22.16.0`
- Rust: `rustc 1.102.0-nightly (8eb778d04 2026-11-12)` (`rust-toolchain.toml`: `nightly-2026-11-13`)
- Build command (identical for both worktrees): `pnpm run build:binding:dev`

## Rerun

```sh
repo="$HOME/git/rspack"
base="$repo/.antigravity/worktrees/review-17832-base"
head="$repo/.antigravity/worktrees/review-17832-head"
git -C "$repo" worktree add --detach "$base" 1c850d5af338b963cb3a8fcec53093f207f4920d
git -C "$repo" worktree add --detach "$head" f7cc5cc62f6914bf6607fbcc312f09549de54301
(cd "$base" && pnpm install --prefer-offline && pnpm run build:binding:dev)
(cd "$head" && pnpm install --prefer-offline && pnpm run build:binding:dev)
node verify.mjs "$base" "$head"
```

## Expected vs observed

- **Expected:** Removing the owner promotes the surviving live directory symlink regardless of whether another waiter was unlinked (`unlink-waiter` control) or replaced in-place by a file (`atomic-replace`), preserving `collectTimeInfoEntries()` entries and change notifications for `shared/mod.js`.
- **Observed:**

```text
BASE [atomic-replace:0]: no owner (dir symlinks not followed)
HEAD [unlink-waiter:0] owner=link3 victim=link1 survivor=link2 -> survivorOwned=true survivorFileTracked=true notified=true
HEAD [unlink-waiter:1] owner=link3 victim=link2 survivor=link1 -> survivorOwned=true survivorFileTracked=true notified=true
HEAD [atomic-replace:0] owner=link3 victim=link1 survivor=link2 -> survivorOwned=true survivorFileTracked=true notified=true
HEAD [atomic-replace:1] owner=link3 victim=link2 survivor=link1 -> survivorOwned=false survivorFileTracked=false notified=false
VERIFIED: atomically replacing waiting[0] with a file permanently strands remaining waiters on HEAD
```
