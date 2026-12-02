# A deleted file keeps its old timestamp when switched to a missing dependency

Register an existing optional file without a context. Delete the file and, before processing a removal notification, withdraw its file subscription and add it to `missing` in one registration update. Read the file timestamp table. A control withdraws the file and adds the missing dependency in two successive updates. Both finish with the same absent path and only the missing subscription.

| Implementation | One update | Two updates |
| --- | --- | --- |
| Merge-base `PathManager` | `null` | `null` |
| Previous staged state `288405782c` | `null` | `null` |
| Current `PathManager` | `null` | `null` |
| Current staged state `5727c9d74e` | `1600000000125` | `null` |

The fixture exercises the subscription and snapshot methods directly to make the ordering with respect to removal delivery deterministic. During the combined update the incoming missing subscription keeps the file record alive. Cleanup retains the retired file subscription’s timestamp, which the collector publishes as present. Case 78 covers a different input where a missing subscriber survives and the file still exists. The current public `FsWatcher` uses `PathManager`. [Reviewed code](https://github.com/web-infra-dev/rspack/blob/5727c9d74ee35dc885a0ab75ba01f1f0537cbdd4/crates/rspack_watcher/src/watcher_manager.rs#L248)

## Run

From a clone of this reproduction repository, set up three dedicated Rspack worktrees. Existing worktrees at the exact revisions can be reused. The verifier runs the real Rust code using the repository toolchain. Verified on Linux x86-64 with Node.js 22.

```sh
RSPACK="$HOME/git/rspack"
export RSPACK_BASE="$RSPACK/.codex/worktrees/review-17010-base"
export RSPACK_PREVIOUS="$RSPACK/.codex/worktrees/review-17010-2884057"
export RSPACK_HEAD="$RSPACK/.codex/worktrees/review-17010-5727c9d"
git -C "$RSPACK" fetch origin 5727c9d74ee35dc885a0ab75ba01f1f0537cbdd4
git -C "$RSPACK" worktree add --detach "$RSPACK_BASE" d1f223786fcccf34caee742df84a9ed7e417c836
git -C "$RSPACK" worktree add --detach "$RSPACK_PREVIOUS" 288405782c1d7c3060b4d56fc3d14a41c4ec983a
git -C "$RSPACK" worktree add --detach "$RSPACK_HEAD" 5727c9d74ee35dc885a0ab75ba01f1f0537cbdd4
export CARGO_PROFILE_DEV_DEBUG=0 CARGO_INCREMENTAL=0
cd 110-17010-5727c9d
node verify.mjs
```
