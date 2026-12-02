# A restored context stays absent in the staged timestamp snapshot

## Input

Register an optional context before its directory exists. Read both timestamp tables, create a real directory at that path, and immediately read both tables again. No filesystem notification has been processed between creation and the second read. This isolates the synchronous snapshot used while a notification is still in transit.

## Observed on Linux x86_64

| Implementation | Before creation, file / directory | After creation, file / directory |
| --- | --- | --- |
| Merge-base `PathManager` | `null` / `null` | existence-only / nonzero safe time |
| Head `PathManager` | `null` / `null` | existence-only / nonzero safe time |
| Head `SubscriptionState` | `null` / `null` | `null` / `null` |

The existing collector rechecks previously absent directories on disk. The staged collector copies `dw.exists_on_disk` from registration, so the caller still sees the absent result until an event updates the record.

The probe calls each revision’s actual registration and snapshot methods. `FsWatcher` on this PR still delegates to `PathManager`. The observed difference is in the staged state API.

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
cd 104-17010-5d63be2
node verify.mjs
```

If the two worktrees already exist at these revisions, set the environment variables and run `node verify.mjs` from this case directory. The verifier builds a temporary Cargo example against each worktree’s checked-in watcher sources and checks the live results.
