# Withdrawing the outer context restores an obsolete symlink timestamp

Watch `templates` and its directory symlink `templates/current/` as separate contexts. With `followSymlinks` disabled, the outer scan records the bare link as a file entry. Atomically replace the link with a link to a different release. Wait until the collector reports the new link mtime, then withdraw only `templates`. The retained link context remains active and the link continues to point to the new release.

| Implementation | Initial | After native rename delivery | After outer-context withdrawal |
| --- | ---: | ---: | ---: |
| Merge-base and current public watcher | 1600000000125 | 1700000000125 | 1700000000125 |
| Previous and current staged collector | 1600000000125 | 1700000000125 | 1600000000125 |

There are no outstanding writes between the two final reads. As long as the link is a member of the outer context, its file row uses the live record. Withdrawing that context removes the live record and exposes the older cached timestamp from `parent_watch_targets`. The trailing-slash spelling keeps the retained context row distinguishable from the bare file key. A real native watcher delivers the rename into the shared directory graph. The staged comparison performs the withdrawal through `SubscriptionState`, whose public integration is planned for a later PR. The Linux input uses GNU `touch -h` to set the link mtimes. [Collector](https://github.com/web-infra-dev/rspack/blob/92ce14578bfbc44ec2fb6b1f18d149b48f3cb815/crates/rspack_watcher/src/subscriptions.rs#L389)

## Run

Run on Linux from the reproduction repository with the Rspack Rust toolchain and Node.js 22. Existing worktrees at the listed revisions can be reused.

```sh
RSPACK="$HOME/git/rspack"
export RSPACK_BASE="$RSPACK/.codex/worktrees/review-17010-base"
export RSPACK_PREVIOUS="$RSPACK/.codex/worktrees/review-17010-2484651"
export RSPACK_HEAD="$RSPACK/.codex/worktrees/review-17010-92ce145"
git -C "$RSPACK" fetch origin 92ce14578bfbc44ec2fb6b1f18d149b48f3cb815
git -C "$RSPACK" worktree add --detach "$RSPACK_BASE" d1f223786fcccf34caee742df84a9ed7e417c836
git -C "$RSPACK" worktree add --detach "$RSPACK_PREVIOUS" 2484651bfda07c734d5a508570e130b1639b575f
git -C "$RSPACK" worktree add --detach "$RSPACK_HEAD" 92ce14578bfbc44ec2fb6b1f18d149b48f3cb815
export CARGO_PROFILE_DEV_DEBUG=0 CARGO_INCREMENTAL=0
cd 119-17010-92ce145
node verify.mjs
```
