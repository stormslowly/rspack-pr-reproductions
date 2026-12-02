# Retired file watchers leave ancestor entries behind

## Input

Run three registration cycles on a single native `FsWatcher`. Each cycle registers 16 existing files under fresh `output-*/src` directories and withdraws all 16. All files have old mtimes so the startup scan has no edits to report. The probe reads the real directory map and ancestor queries after each withdrawal.

## Observed on Linux x86_64

| After batch | Active directory watchers, both revisions | Registered ancestors among the retired prefixes, both revisions | Retired prefixes matching the new index |
| --- | ---: | ---: | ---: |
| 1 | 0 | 0 | 16 |
| 2 | 0 | 0 | 32 |
| 3 | 0 | 0 | 48 |

With no remaining watchers beneath these paths, all ancestor queries should return false. The existing subscription path creates the directory watcher through `watcher_mut`. When the final subscription goes away, its timestamp record keeps the directory watcher alive until `FileTimes::clear` deletes it directly from the shared map. That deletion skips `record_ancestor_dw_remove`. Fresh directory names accumulate for the lifetime of the manager.

The input uses the public `FsWatcher::watch` entry point on both revisions. The probe reads private indexes to count the retained keys. The merge base has only the legacy ancestor index. The probe also checks that every prefix is indexed while its file is registered. The counts describe Rust state in memory, without measuring OS watcher handles or heap bytes.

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
cd 103-17010-5d63be2
node verify.mjs
```

If the two worktrees already exist at these revisions, set the environment variables and run `node verify.mjs` from this case directory. The verifier builds a temporary Cargo example against each worktree’s checked-in watcher sources and checks the live results.
