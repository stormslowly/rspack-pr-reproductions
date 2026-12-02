# A directory subscription hides and then erases a retained missing dependency's timestamp

Register the bare path `pkg` as a missing dependency. It is a directory symlink with an existing target whose mtime is `1600000000125`. With the default `followSymlinks: false`, the real startup scan records that timestamp for the candidate. Wait for it to appear in the public snapshot, then add and withdraw an independent directory context for the same link. There are no writes during the subscription updates.

| Collector | Before adding `pkg/` | While `pkg/` is registered | After withdrawing `pkg/` |
| --- | ---: | ---: | ---: |
| Merge-base and current public watcher | 1600000000125 | 1600000000125 | 1600000000125 |
| Previous staged state | 1600000000125 | 1600000000125 | 1600000000125 |
| Current staged state | 1600000000125 | `null` | `null` |

The bare-spelling control registers the context as `pkg`. Its existence-only row wins while the context remains active. On withdrawal, the new implementation still returns `null` for the surviving missing subscription; the controls return the original timestamp.

The staged update uses the native scanner's actual observation. An old file discovered in a missing-path scan legitimately has `time` and an `Unknown` reported baseline because the scan did not report a change. Inferring the time's origin from `Unknown` and parent-watch membership suppresses that valid timestamp. Detaching the parent watch then clears the record's time. [Snapshot guard](https://github.com/web-infra-dev/rspack/blob/4049f793b1f73987051a048ebc45015ff05abd2e/crates/rspack_watcher/src/subscriptions.rs#L364) · [Detachment](https://github.com/web-infra-dev/rspack/blob/4049f793b1f73987051a048ebc45015ff05abd2e/crates/rspack_watcher/src/watcher_manager.rs#L499)

## Run

Verified on Linux x86-64 with Node.js 22 and the repository's Rust toolchain. From a clone of the reproduction repository, use dedicated Rspack worktrees at these commits. Existing worktrees at the same commits can be reused.

```sh
RSPACK="$HOME/git/rspack"
export RSPACK_BASE="$RSPACK/.codex/worktrees/review-17010-base"
export RSPACK_PREVIOUS="$RSPACK/.codex/worktrees/review-17010-92ce145"
export RSPACK_HEAD="$RSPACK/.codex/worktrees/review-17010-4049f79"
git -C "$RSPACK" fetch origin 4049f793b1f73987051a048ebc45015ff05abd2e
git -C "$RSPACK" worktree add --detach "$RSPACK_BASE" d1f223786fcccf34caee742df84a9ed7e417c836
git -C "$RSPACK" worktree add --detach "$RSPACK_PREVIOUS" 92ce14578bfbc44ec2fb6b1f18d149b48f3cb815
git -C "$RSPACK" worktree add --detach "$RSPACK_HEAD" 4049f793b1f73987051a048ebc45015ff05abd2e
export CARGO_PROFILE_DEV_DEBUG=0 CARGO_INCREMENTAL=0
cd 120-17010-4049f79
node verify.mjs
```
