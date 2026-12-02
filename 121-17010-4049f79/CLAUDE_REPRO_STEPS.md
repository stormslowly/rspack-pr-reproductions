# A completed removal is undone when asynchronous directory demotion resumes

The same finding is still reproducible on PR #17010 at `42632ec458`. The deleted directory stays absent on Watchpack 2.6.4 and the legacy Rspack state. [Current fixture, Watchpack control and command](watchpack-42632ec/CLAUDE_REPRO_STEPS.md)

Register `templates` and `templates/package/locales` as contexts. Initially `package` is a directory symlink and `followSymlinks` is disabled, so the root scan skips its contents while the separate `locales` context is valid. Materialize `package` by moving its target to the same path and withdraw only the `locales` subscription. This requires checking the intermediate `package` directory before reconnecting `locales` to `templates`.

The `ignored` function accepts every path. On the reviewed revision it pauses at `package`, after demotion has checked `locales`. Delete the empty `locales` directory, wait for its real native removal notification, and deliver that notification to the corresponding state's removal operation before releasing the predicate. Read the directory timestamp table after removal, after withdrawal, and after a subsequent empty update.

| State and ordering | After processing the removal | After completing both operations | After an empty update |
| --- | --- | --- | --- |
| Merge-base or current legacy state | absent | absent | absent |
| Previous staged state | absent | absent | absent |
| Current staged state, delete first | absent | absent | absent |
| Current staged state, delete during the predicate | absent | **present** | **present** |

The control revisions complete withdrawal synchronously with respect to this predicate. Their deletion is processed immediately afterwards. The early-deletion control also exercises both operations on the current revision. Every run checks that the leaf really is absent and the outer context remains active. Only the current concurrent run publishes the directory after its removal was already reflected in the snapshot. The fixture drives the state with a real scan and a Linux filesystem notification; the public watcher still uses the legacy path on this PR. [Writeback](https://github.com/web-infra-dev/rspack/blob/4049f793b1f73987051a048ebc45015ff05abd2e/crates/rspack_watcher/src/watcher_manager.rs#L392)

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
cd 121-17010-4049f79
node verify.mjs
```
