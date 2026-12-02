# A restored explicit file stays absent in the staged snapshot while its event is pending

Watch an existing source file through the public native `FsWatcher`. Delete it and wait until the removal has been recorded. Rename a prepared replacement into place. A user-supplied async `ignored` predicate pauses the real Linux notification before it updates the record. Read both collectors over the same live watcher state, release the predicate and read again after the event is processed. Run the sequence separately with the path registered only as a missing dependency.

| Subscription and collector | After removal | Replacement on disk, event pending | After delivery |
| --- | --- | --- | --- |
| Explicit file, merge-base or head public collector | `null` | 1600000060125 | 1600000060125 |
| Explicit file, head staged collector | `null` | `null` | 1600000060125 |
| Missing-only, all collectors | `null` | `null` | 1600000060125 |

The gate always returns `false` and only makes the ordering reproducible. While it is held, the fixture verifies the replacement contents on disk and the previously reported absence in the watcher. The legacy snapshot reads the current timestamp for an explicit file without a cached time. The staged collector returns `null` from the reported-absence branch before reaching that disk lookup. The public API still uses the legacy collector at this revision. [PR #17010](https://github.com/web-infra-dev/rspack/pull/17010)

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
cd 109-17010-2884057
node verify.mjs
```

Existing worktrees at those exact commits can be reused. Setting `RSPACK_PREVIOUS` to a third worktree at `5d63be2484dfa1bb59deccf9a3452bb215c98268` also checks the previous PR revision. The verifier builds the watcher examples from source and reads their live outputs.
