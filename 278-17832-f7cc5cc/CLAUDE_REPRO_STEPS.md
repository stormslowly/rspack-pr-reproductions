# Sibling subdirectories bypass `SymlinkScope` and cause O(2^k) time-info blowup

[Rspack #17832](https://github.com/web-infra-dev/rspack/pull/17832) introduces `SymlinkScope` to enforce Watchpack's single-owner directory symlink policy and avoid exponential DAG projection. Because `attach_nested_child` only allocates a `SymlinkScope` lazily when `real_path.is_some()` (never at the watched context root or when attaching plain subdirectories), sibling branches under the same watched context directory each create an independent `SymlinkScope`.

As a result:
1. Two symlink aliases under sibling subdirectories (`ctx/subA/link -> shared`, `ctx/subB/link -> shared`) both claim `shared` and both appear in `collectTimeInfoEntries()`.
2. In a linked monorepo workspace (`ctx/packages/p{i}/node_modules/p{j} -> ctx/packages/p{j}` for `i < j`), all `k - 1` `node_modules` directories create separate scopes and follow all `k*(k-1)/2` links. `project_symlink_tree` backtracks across every simple path in the resulting DAG (`visited.remove(&target_id)`), inflating `collectTimeInfoEntries()` as `O(2^k)`.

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

- **Expected:** Under one watched context directory (`ctx`), all nested directories inherit one shared `SymlinkScope` (matching Watchpack's `createNestedWatcher` assigning `directoryWatcher.symlinkScope = this.getSymlinkScope()`). Each target directory has at most one owner (`siblingDirOwners === 1`), and `collectTimeInfoEntries()` stays polynomial on linked workspaces.
- **Observed:**

```text
BASE diamond: sameDirOwners=0 siblingDirOwners=0 siblingModFiles=0
HEAD diamond: sameDirOwners=1 siblingDirOwners=2 siblingModFiles=2
BASE workspace k=4: dirs=10 files=14 collectMs=0.54
BASE workspace k=8: dirs=18 files=26 collectMs=0.52
BASE workspace k=12: dirs=26 files=38 collectMs=0.59
BASE workspace k=14: dirs=30 files=44 collectMs=0.75
HEAD workspace k=4: dirs=32 files=47 collectMs=0.74
HEAD workspace k=8: dirs=512 files=767 collectMs=3.6
HEAD workspace k=12: dirs=8192 files=12287 collectMs=126.88
HEAD workspace k=14: dirs=32768 files=49151 collectMs=1381.19
VERIFIED: sibling subdirectories bypass SymlinkScope and trigger O(2^k) time-info blowup on HEAD
```
