# Fast directory replacement drops the watched entry from both aggregates

Watch `parent` as a context and its empty subdirectory `parent/child` as a file dependency, as in the [directory replacement regression test](https://github.com/web-infra-dev/rspack/blob/f481e79ab65459c3e8386cf812a457cb247b0dc9/crates/rspack_watcher_testing/tests/watchpack_alignment_regressions.rs#L541-L596). Use the native Linux watcher and a 50 ms aggregate timeout.

Set the watched directory and a staged directory to the same mtime 60 seconds in the past. Keep the original directory open across rmdir to delay IN_DELETE_SELF. An asynchronous ignored predicate pauses the first check for the child path and always returns false. This lets the watcher observe the missing directory while the parent's entry stat is pending.

In the fast case, rename the staged directory into place before releasing the check. In the slow control, release the check and wait 350 ms before the same rename.

| Observation for child | Base, both cases | Head, slow | Head, fast |
| --- | --- | --- | --- |
| Raw callbacks | Remove → ContextRemove → Change | Remove → ContextRemove → Change | Change |
| Aggregate history | Deleted → Changed | Deleted → Changed | Absent from both sets |

The parent context changes in all runs. Creating file.js inside the replacement still notifies the parent. Both indexes are empty after unwatching.

The child observes the gap, but [the old parent snapshot update](https://github.com/web-infra-dev/rspack/blob/61245c5924174122b2a37fe436c9038dc3e4afbe/crates/rspack_watcher/src/graph/actor.rs#L495-L500) has been removed. When the stat returns, the child is already marked absent, so [the explicit removal check](https://github.com/web-infra-dev/rspack/blob/f481e79ab65459c3e8386cf812a457cb247b0dc9/crates/rspack_watcher/src/graph/actor.rs#L529-L540) skips the transition. The retained mtime matches the replacement and suppresses the entry notification.

## Run on Linux

Verified with Linux 5.15.120 x86_64, Node.js 24.19.0 and Rust nightly-2026-11-13. The driver builds one temporary Rust example in each checkout using its locked dependencies and checks the observed regression with the public FsWatcher API. Run from this case directory with both commits available in the Rspack checkout.

```sh
repo="$HOME/git/rspack"
base="$repo/.codex/worktrees/review18340-base"
head="$repo/.codex/worktrees/review18340-head"
git -C "$repo" worktree add --detach "$base" 61245c5924174122b2a37fe436c9038dc3e4afbe
git -C "$repo" worktree add --detach "$head" f481e79ab65459c3e8386cf812a457cb247b0dc9
node verify.mjs "$base" "$head"
```
