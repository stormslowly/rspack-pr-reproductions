# A missing-to-file handoff marks an intervening edit as reported

## Input

Register an existing path as both a file and a missing dependency, then withdraw only the file subscription. This leaves a known previously reported mtime on a path held solely by `missing`. Write different contents with an mtime 60 seconds later, still old enough for event deduplication. Add the file subscription and withdraw the missing subscription. Compare doing both in one watch update with doing them in separate updates, file addition first.

## Observed on Linux x86_64

| Implementation | Reported time after one update | Is the delayed edit a change? | Reported time with two updates | Is the delayed edit a change? |
| --- | --- | --- | --- | --- |
| Merge-base `PathManager` | original | yes | original | yes |
| Head `PathManager` | original | yes | original | yes |
| Head `SubscriptionState` | original + 60 s | no | original | yes |

The staged update removes the final missing subscription before registering the incoming file subscription. This discards its file record. Seeding the replacement record from disk stores the new mtime as already reported. The legacy update preserves the previous baseline across this handoff.

The probe calls the actual state update methods, reads the stored reported timestamp, and passes the resulting directory watcher to the revision’s existing `PathManager::has_mtime_changed` event filter. It runs that consumer identically in all three comparisons. `FsWatcher` has not switched to `SubscriptionState` on this PR. The demonstrated failure is in the staged handoff and its effect on the existing filter. The measurement ends at the event filter.

## Reproduce

[Rspack PR #17010](https://github.com/web-infra-dev/rspack/pull/17010) was tested at the two commits below with Node.js 22.16.0 and the repository’s `nightly-2026-11-13` Rust toolchain. From a clone of this reproduction repository, use two dedicated Rspack worktrees.

```sh
RSPACK="$HOME/git/rspack"
export RSPACK_BASE="$RSPACK/.codex/worktrees/review-17010-base"
export RSPACK_HEAD="$RSPACK/.codex/worktrees/review-17010-head"
git -C "$RSPACK" fetch origin 5d63be2484dfa1bb59deccf9a3452bb215c98268
git -C "$RSPACK" worktree add --detach "$RSPACK_BASE" d1f223786fcccf34caee742df84a9ed7e417c836
git -C "$RSPACK" worktree add --detach "$RSPACK_HEAD" 5d63be2484dfa1bb59deccf9a3452bb215c98268
export CARGO_PROFILE_DEV_DEBUG=0 CARGO_INCREMENTAL=0
cd 105-17010-5d63be2
node verify.mjs
```

If the two worktrees already exist at these revisions, set the environment variables and run `node verify.mjs` from this case directory. The verifier builds a temporary Cargo example against each worktree’s checked-in watcher sources and checks the live results.
