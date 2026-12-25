# Single-chain child context loses `SymlinkScope` priority and drops target notifications

In [Rspack #17832](https://github.com/web-infra-dev/rspack/pull/17832), commit `2ce1b9f` introduced explicit-context boundary handling in `WatcherEngine::reconcile_symlink_scopes()` (`crates/rspack_watcher/src/graph/symlink_scope.rs:318-493`) with the contract:

> When contexts form a single chain, give the deepest retained context priority so edits also reach its ancestors.

However, two paths violate this contract when a parent context and a single explicit descendant context share one `SymlinkScope`:

1. **`reconcile_symlink_scopes()` skips chains whose nodes already share a `ScopeId`** (`symlink_scope.rs:362-382`): when `[parent]` is already watched (so `parent`, `parent/a`, and any siblings already share `scope_1`), adding a single explicit child context (`[parent] -> [parent, parent/a]` or `[parent] -> [parent, waiterChild]` when `parent/a/link` and `parent/b/link` both target `shared`) leaves `children[parent]` with length 1 (`independent` is empty) and `root_of` pointing every directory to `parent`. Because every directory in that chain already has `Some(scope_1)`, `affected_roots` is empty and `reconcile_symlink_scopes()` returns early without running the deepest-context-first re-claim loop. The existing owner outside the newly watched child context keeps owning `shared`, and edits to `shared/mod.js` never notify the explicitly watched child context.
2. **`attach_nested_child()` does not give deeper explicit contexts priority on `claim_target`** (`engine_effects.rs:497-508`): under an already-shared single chain `[parent, parent/a]`, if `parent/link -> shared` claims `shared` before `parent/a/link -> shared` (either via runtime symlink creation or scan ordering), `parent/a/link` gets `ClaimOutcome::Waiting` and returns early without triggering priority handover. Edits to `shared/mod.js` notify only `parent`, dropping notifications for `parent/a`.

In all three failing modes, `HEAD [child-then-parent]` (`[parent/a] -> [parent, parent/a]`) works as the control on the same revision: both `parent` and `parent/a` receive aggregated change notifications and `parent/a/link/mod.js` is present in `fileTimestamps`.

## Versions and environment

- Reviewed PR: `web-infra-dev/rspack#17832`
- Base (merge base): `1c850d5af338b963cb3a8fcec53093f207f4920d`
- Head: `2ce1b9f0aa55b8c799009e0ca5865cdf94b6d12d`
- Host: Linux `5.15.120.bsk.3-amd64` (`x86_64`)
- Node.js: `v22.16.0`
- Rust: `rustc 1.97.1 (8bab26f4f 2026-07-14)`
- Build command: `pnpm build:binding:dev` (debug `rspack.linux-x64-gnu.node` in each worktree)

## Rerun

```sh
repo="$HOME/git/rspack"
base="$repo/.antigravity/worktrees/pr17832-base"
head="$repo/.antigravity/worktrees/pr17832-head"
git -C "$repo" worktree add --detach "$base" 1c850d5af338b963cb3a8fcec53093f207f4920d
git -C "$repo" worktree add --detach "$head" 2ce1b9f0aa55b8c799009e0ca5865cdf94b6d12d
(cd "$base" && pnpm build:binding:dev)
(cd "$head" && pnpm build:binding:dev)
node verify.mjs "$base" "$head"
```

## Expected vs observed

- **Expected:** In a single-chain explicit context hierarchy (`[parent, parent/a]` or `[parent, waiterChild]`), editing `shared/mod.js` notifies both `parent` and the explicitly watched child context (matching `HEAD [child-then-parent]`) and exposes `<child>/link/mod.js` in `fileTimestamps`.
- **Observed:**

```text
BASE=1c850d5af338b963cb3a8fcec53093f207f4920d
HEAD=2ce1b9f0aa55b8c799009e0ca5865cdf94b6d12d
BASE [child-then-parent]: agg=[] raw=[] hasParentFile=false hasChildFile=false
BASE [parent-then-child]: agg=[] raw=[] hasParentFile=false hasChildFile=false
HEAD [child-then-parent]: agg=["parent","parent/a"] raw=["change:parent/a/link/mod.js","change:parent/a/link/mod.js"] hasParentFile=false hasChildFile=true
HEAD [parent-then-child]: agg=["parent"] raw=["change:parent/link/mod.js","change:parent/link/mod.js"] hasParentFile=true hasChildFile=false
HEAD [runtime-links]: agg=["parent"] raw=["change:parent/link/mod.js","change:parent/link/mod.js"] hasParentFile=true hasChildFile=false
HEAD [parent->parent+parent/a]: agg=["parent"] raw=["change:parent/b/link/mod.js","change:parent/b/link/mod.js"] hasWaiterFile=false
VERIFIED: single-chain child context loses SymlinkScope priority and drops target notifications on HEAD
```
