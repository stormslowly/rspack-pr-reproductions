# Materializing a directory symlink drops a file covered by the retained parent context

Watch both `templates` and its directory symlink `templates/current` as contexts with `followSymlinks` disabled. The explicit child context scans `current/theme.txt`. Unlink `current` and rename its target directory to `current`. The file contents, inode and mtime are preserved. Withdraw only the `current` context before any event updates the parent’s directory graph. As `current` is now an ordinary directory, its file remains beneath the retained `templates` context.

| Snapshot implementation | Before withdrawal | Withdraw while still a link | Materialize then withdraw |
| --- | --- | --- | --- |
| Merge-base `PathManager` | 1600000000125 | key absent | 1600000000125 |
| Current `PathManager` | 1600000000125 | key absent | 1600000000125 |
| Previous and current staged state | 1600000000125 | key absent | key absent |

The initial records come from the real context scanner. The staged state uses that same directory manager and its own subscription update and timestamp collector. The parent initially records the unfollowed link as a file. With no `parent_context` link, pruning drops the child’s records before checking whether the parent now covers an ordinary directory. This probe reads the immediate snapshot and also confirms that the file still contains its original bytes. [Pruning branch](https://github.com/web-infra-dev/rspack/blob/38e0282f015321a69fa0c20f63d2b9ed530365e1/crates/rspack_watcher/src/watcher_manager.rs#L367)

## Run

From the reproduction repository, use three dedicated Rspack worktrees with the repository’s Rust toolchain. Existing worktrees at the specified commits can be reused.

```sh
RSPACK="$HOME/git/rspack"
export RSPACK_BASE="$RSPACK/.codex/worktrees/review-17010-base"
export RSPACK_PREVIOUS="$RSPACK/.codex/worktrees/review-17010-caff48e"
export RSPACK_HEAD="$RSPACK/.codex/worktrees/review-17010-38e0282"
git -C "$RSPACK" fetch origin 38e0282f015321a69fa0c20f63d2b9ed530365e1
git -C "$RSPACK" worktree add --detach "$RSPACK_BASE" d1f223786fcccf34caee742df84a9ed7e417c836
git -C "$RSPACK" worktree add --detach "$RSPACK_PREVIOUS" caff48eb0cc3dfeb07f920ecd8a92105c150ae35
git -C "$RSPACK" worktree add --detach "$RSPACK_HEAD" 38e0282f015321a69fa0c20f63d2b9ed530365e1
export CARGO_PROFILE_DEV_DEBUG=0 CARGO_INCREMENTAL=0
cd 114-17010-38e0282
node verify.mjs
```
