# An empty directory replacing a watched symlink produces no invalidation

[Rspack PR #18134](https://github.com/web-infra-dev/rspack/pull/18134)

Watch only `parent/ctx` with `follow_symlinks: false`. It points to an empty directory. Unlink the symlink and move an empty real directory into its place. Both directories have an aged mtime. The original target survives. An asynchronous ignore function always returns false and holds event processing until the swap finishes, as in the PR's test. The example uses native Linux events with no injection.

The watcher should report the replacement and advance the context's safe time even when there are no child changes. Otherwise a consumer tracking the directory itself can keep using its old state until another change occurs.

| Revision and subscriptions | Raw callbacks for the swap | Aggregate | Context safe time |
| --- | --- | --- | --- |
| Merge base, context alone or with sibling | remove ctx, change ctx | changed ctx | advances |
| PR head, also watching parent/sibling.js | remove ctx, change ctx | changed ctx | advances |
| PR head, context alone | none | none | unchanged |

In all four runs the context remains present, creating `ctx/new.js` notifies the watcher, writing to the former target stays silent, and removing the subscriptions clears both indices. The missed event is the swap itself. This differs from [case 292](../292-18134-51864a9/CLAUDE_REPRO_STEPS.md), where edits in the replacement subtree went missing.

[Guard synchronization](https://github.com/web-infra-dev/rspack/blob/9bffecb2e07023ae02311a2aa1caf55e3d224d4f/crates/rspack_watcher/src/graph/engine_effects.rs#L521-L527) can release the parent's last subscription before [the pending removal stat returns](https://github.com/web-infra-dev/rspack/blob/9bffecb2e07023ae02311a2aa1caf55e3d224d4f/crates/rspack_watcher/src/graph/actor.rs#L517-L540). The incremental scan has no entries to report and [the directory mtime event is initial-only](https://github.com/web-infra-dev/rspack/blob/9bffecb2e07023ae02311a2aa1caf55e3d224d4f/crates/rspack_watcher/src/graph/dir_ingest.rs#L257-L272).

## Run on Linux

Tested with Linux 5.15.120 x86_64, Node.js 22.16.0, rustc 1.102.0-nightly (8eb778d04, nightly-2026-11-13) and notify 9.0.0. From this directory, run the following with both revisions available in the Rspack clone. The driver builds a temporary Rust example in each checkout using separate target directories and asserts the observed regression.

```sh
repo="$HOME/git/rspack"
base="$repo/.codex/worktrees/rev18134-base-2fx"
head="$repo/.codex/worktrees/rev18134-head-2fx"
git -C "$repo" worktree add --detach "$base" cec0a758bc22413325d421a08fc24073d596011d
git -C "$repo" worktree add --detach "$head" 9bffecb2e07023ae02311a2aa1caf55e3d224d4f
node verify.mjs "$base" "$head"
```
