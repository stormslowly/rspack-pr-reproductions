# Linked file timestamp on PR #17010

Keep an explicit context on `templates` with `followSymlinks: false`. A file dependency and an optional lookup both register `templates/pkg/theme`, a real file reached through the `pkg` directory symlink. Withdraw only the file subscription and read the timestamp retained for the optional lookup. The target file stays on disk throughout.

| State implementation | Before withdrawal | After withdrawal |
| --- | ---: | ---: |
| Merge-base `PathManager` (`d1f223786f`) | 1600000000125 | 1600000000125 |
| Previous staged `SubscriptionState` (`5d63be2484`) | 1600000000125 | 1600000000125 |
| Current `PathManager` (`288405782c`) | 1600000000125 | 1600000000125 |
| Current staged `SubscriptionState` (`288405782c`) | 1600000000125 | `null` |

The legacy context scan records the link itself and leaves its target’s children outside the context-member list. The staged path records the same link through the real `WatcherManager::record_context_file` method. Both probes verify the link is a context member and the file inside it is held only by explicit subscriptions. The new pruning branch clears that file’s time when the explicit file subscription ends, although the optional lookup survives. The current public `FsWatcher` delegates to `PathManager`. Its existing regression test passes on the merge base and the reviewed head. [Regression test](https://github.com/web-infra-dev/rspack/blob/288405782c1d7c3060b4d56fc3d14a41c4ec983a/crates/rspack_watcher_testing/tests/watch_regression_contracts.rs#L364)

The compiler-level fixture for the earlier integrated watcher lives in the parent case directory. This comparison exercises the staged Rust implementation in [PR #17010](https://github.com/web-infra-dev/rspack/pull/17010).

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
cd 78-16947-ffd8e69/pr-17010
node verify.mjs
```

Existing worktrees at those exact commits can be reused. Setting `RSPACK_PREVIOUS` to a third worktree at `5d63be2484dfa1bb59deccf9a3452bb215c98268` also checks the previous PR revision. The verifier builds the watcher examples from source and reads their live outputs.
