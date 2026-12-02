# Withdrawing a context replaced by a symlink drops the members of a retained nested context

Register `templates`, `templates/package`, and `templates/package/locales` as contexts with `followSymlinks` disabled. The initial context scan finds `locales/en.txt`. Move `package` outside the templates tree and put a directory symlink at its original path pointing to the same contents. Withdraw only the middle context before processing filesystem notifications. `locales` stays explicitly subscribed and `locales/en.txt` still reads `hello`.

| Implementation | Middle is an ordinary directory | Middle links to the same contents |
| --- | --- | --- |
| Merge-base PathManager | 1600000000125 | 1600000000125 |
| Previous staged state | 1600000000125 | 1600000000125 |
| Current PathManager | 1600000000125 | 1600000000125 |
| Current staged state | 1600000000125 | member key absent |

The probe runs the real context scanner to populate the initial directory records. On the staged revisions it registers the same contexts with `SubscriptionState` over that manager and passes the withdrawal to its actual update method. The collector still reports that `locales` exists, but handling the middle directory as removed recursively erases the nested context’s file records. In the JSON output `link: null` represents a missing timestamp key. The public `FsWatcher` on the reviewed revision still uses `PathManager`. [Withdrawal in the reviewed code](https://github.com/web-infra-dev/rspack/blob/caff48eb0cc3dfeb07f920ecd8a92105c150ae35/crates/rspack_watcher/src/watcher_manager.rs#L383)

## Run

In a clone of the reproduction repository, use three Rspack worktrees and the repository's nightly Rust toolchain. Existing worktrees at the specified commits can be reused. Verified twice on Linux x86-64 with Node.js 22.

```sh
RSPACK="$HOME/git/rspack"
export RSPACK_BASE="$RSPACK/.codex/worktrees/review-17010-base"
export RSPACK_PREVIOUS="$RSPACK/.codex/worktrees/review-17010-5727c9d"
export RSPACK_HEAD="$RSPACK/.codex/worktrees/review-17010-caff48e"
git -C "$RSPACK" fetch origin caff48eb0cc3dfeb07f920ecd8a92105c150ae35
git -C "$RSPACK" worktree add --detach "$RSPACK_BASE" d1f223786fcccf34caee742df84a9ed7e417c836
git -C "$RSPACK" worktree add --detach "$RSPACK_PREVIOUS" 5727c9d74ee35dc885a0ab75ba01f1f0537cbdd4
git -C "$RSPACK" worktree add --detach "$RSPACK_HEAD" caff48eb0cc3dfeb07f920ecd8a92105c150ae35
export CARGO_PROFILE_DEV_DEBUG=0 CARGO_INCREMENTAL=0
cd 112-17010-caff48e
node verify.mjs
```
