# Withdrawing a context activates an ignored intermediate directory

Watch a project root and explicitly watch `cache/templates`. The `ignored` function matches the full path for `cache` itself and accepts the explicit descendant. During the initial scan the outer context skips `cache`, and the separately registered descendant can still be scanned. Withdraw only `cache/templates`. No filesystem change occurs during the update.

| Implementation | `cache` in the initial directory table | After withdrawal | Active nested directory after withdrawal | After another empty update |
| --- | --- | --- | --- | --- |
| Merge-base and current `PathManager` | absent | absent | no | absent |
| Previous staged state | absent | absent | no | absent |
| Current staged state | absent | present | yes | present |

With filtering disabled, all revisions include `cache` throughout. The probe starts with the real `PathManager` context scan. The staged updates use that directory graph and the same predicate, including a direct check that the manager ignores `cache`. The new demotion loop reconnects every physical directory on its way to the active ancestor without consulting the scan exclusion. The probe checks the timestamp table and staged `active_nested_directories()` output. The PR has not switched the public watcher to the staged update path. [Reviewed code](https://github.com/web-infra-dev/rspack/blob/2484651bfda07c734d5a508570e130b1639b575f/crates/rspack_watcher/src/watcher_manager.rs#L386)

## Reproduce

Tested on Linux x86-64 with the repository’s Rust toolchain and Node.js 22. From the reproduction repository, use dedicated worktrees at the following commits. Existing worktrees at those revisions can be reused.

```sh
RSPACK="$HOME/git/rspack"
export RSPACK_BASE="$RSPACK/.codex/worktrees/review-17010-base"
export RSPACK_PREVIOUS="$RSPACK/.codex/worktrees/review-17010-38e0282"
export RSPACK_HEAD="$RSPACK/.codex/worktrees/review-17010-2484651"
git -C "$RSPACK" fetch origin 2484651bfda07c734d5a508570e130b1639b575f
git -C "$RSPACK" worktree add --detach "$RSPACK_BASE" d1f223786fcccf34caee742df84a9ed7e417c836
git -C "$RSPACK" worktree add --detach "$RSPACK_PREVIOUS" 38e0282f015321a69fa0c20f63d2b9ed530365e1
git -C "$RSPACK" worktree add --detach "$RSPACK_HEAD" 2484651bfda07c734d5a508570e130b1639b575f
export CARGO_PROFILE_DEV_DEBUG=0 CARGO_INCREMENTAL=0
cd 116-17010-2484651
node verify.mjs
```
