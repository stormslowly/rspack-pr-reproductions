# A regular file inherits the timestamp of a deleted directory symlink

Register `current` only as a directory context. It is initially a symlink with mtime `1600000000125`. Unlink it, record the removal, and check that the directory and file tables report absence. Create a regular file at `current` with a different mtime (`1700000000125`). Read the tables before processing the new file’s notification.

| Implementation | File table after unlink | File table after replacement | Directory table after replacement |
| --- | --- | --- | --- |
| Merge-base and current `PathManager` | `null` | `null` | `null` |
| Previous staged state | `null` | `null` | `null` |
| Current staged state | `null` | `1600000000125` | `null` |

Both state implementations receive the deletion before the replacement is written. The staged probe calls `set_missing` on the owner and `handle_directory_removed` on the watched path. A parent-watch target keeps a separate copy of the symlink timestamp, which survives those operations. The collector uses that copy once it sees an ordinary file at the same path. The verifier checks the actual replacement mtime on disk. This comparison exercises the registration, removal and snapshot operations in Rust. The public watcher still reads `PathManager`. [Reviewed collector](https://github.com/web-infra-dev/rspack/blob/2484651bfda07c734d5a508570e130b1639b575f/crates/rspack_watcher/src/subscriptions.rs#L389)

## Reproduce

Tested on Linux x86-64 with the repository’s Rust toolchain and Node.js 22. Case 117 uses GNU `touch` to give the link and replacement different mtimes. From the reproduction repository, use dedicated worktrees at the following commits. Existing worktrees at those revisions can be reused.

```sh
RSPACK="$HOME/git/rspack"
export RSPACK_BASE="$RSPACK/.codex/worktrees/review-17010-base"
export RSPACK_PREVIOUS="$RSPACK/.codex/worktrees/review-17010-38e0282"
export RSPACK_HEAD="$RSPACK/.codex/worktrees/review-17010-2484651"
git -C "$RSPACK" fetch origin 2484651bfda07c734d5a508570e130b1639b575f
git -C "$RSPACK" worktree add --detach "$RSPACK_BASE" d1f223786fcccf34caee742df84a9ed7e417c836
git -C "$RSPACK" worktree add --detach "$RSPACK_PREVIOUS" 38e0282f015321a69fa0c20f63d2b9ed530365e1
git -C "$RSPACK" worktree add --detach "$RSPACK_HEAD" 2484651bfda07c734d5a508570e130b1639b575f
export CARGO_PROFILE_DEV_DEBUG=0 CARGO_INCREMENTAL=0
cd 117-17010-2484651
node verify.mjs
```
