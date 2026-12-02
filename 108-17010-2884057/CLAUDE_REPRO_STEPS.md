# Retiring a context during a missing-to-file handoff loses a pending edit

An optional module has a known timestamp and is retained as a missing dependency under an explicit context. A write during a rebuild advances its on-disk mtime by 60 seconds. The next update promotes it to a file dependency and withdraws both the missing subscription and its parent context. The control withdraws the parent one update later. Both end with only the file subscription.

| Implementation | Parent withdrawn one update later | Parent withdrawn in the same update |
| --- | --- | --- |
| Merge-base `PathManager` | old mtime, change accepted | old mtime, change accepted |
| Reviewed `PathManager` | old mtime, change accepted | old mtime, change accepted |
| Reviewed staged `SubscriptionState` | old mtime, change accepted | new mtime, change suppressed |

The initial reported time is `1600000000` seconds and the edited file is on disk at `1600000060`. Deferring file-record cleanup preserves the former value in the ordinary handoff covered by [case 105](../105-17010-5d63be2). Withdrawing the context in the same update can still delete the owning directory watcher and its record before the file subscription is added. Seeding the new file records the edit as already reported.

The probe sends real subscription deltas, writes the file, and reads the resulting reported mtime. It then gives the unchanged resulting directory record to the existing `PathManager::has_mtime_changed` event filter. Both comparisons exercise the same filter. The staged path has not been connected to `FsWatcher` at this revision. [PR #17010](https://github.com/web-infra-dev/rspack/pull/17010)

## Run

Tested on Linux x86-64 with Node.js 22.16.0 and Rust `nightly-2026-11-13`. In a clone of this reproduction repository, point the verifier to dedicated Rspack worktrees.

```sh
RSPACK="$HOME/git/rspack"
export RSPACK_BASE="$RSPACK/.codex/worktrees/review-17010-base"
export RSPACK_HEAD="$RSPACK/.codex/worktrees/review-17010-2884057"
git -C "$RSPACK" fetch origin 288405782c1d7c3060b4d56fc3d14a41c4ec983a
git -C "$RSPACK" worktree add --detach "$RSPACK_BASE" d1f223786fcccf34caee742df84a9ed7e417c836
git -C "$RSPACK" worktree add --detach "$RSPACK_HEAD" 288405782c1d7c3060b4d56fc3d14a41c4ec983a
export CARGO_PROFILE_DEV_DEBUG=0 CARGO_INCREMENTAL=0
cd 108-17010-2884057
node verify.mjs
```

Existing worktrees at those exact commits can be reused. Setting `RSPACK_PREVIOUS` to a third worktree at `5d63be2484dfa1bb59deccf9a3452bb215c98268` also checks the previous PR revision. The verifier builds the watcher examples from source and reads their live outputs.
