# A watched directory replacement loses the child during the parent's initial scan

This extends [case 320](../320-18340-f481e79/CLAUDE_REPRO_STEPS.md) with a timing control. The original case now passes after registration. The remaining regression occurs when the same replacement runs during registration.

Use the public Linux FsWatcher with native events, a 50 ms aggregate timeout, parent in directories and parent/child in files. Hold the initial parent scan on an unrelated file named gate with an asynchronous ignored predicate. The predicate always returns false. In the after control, release the scan and await registration before starting. In the during case, release it only after observing the replacement.

Set the child's mtime to match the staged directory, 60 seconds in the past. Check that the watcher already reported the live child entry. Keep the old directory open across rmdir to defer IN_DELETE_SELF. Pause the first ignored check for the child after arming the probe, rename the staged directory into place while the parent stat is pending, and release the check. Record immediate callbacks and aggregate membership through completion of the initial scan.

| Child after the swap | Base, both timings | Head, after | Head, during |
| --- | --- | --- | --- |
| Raw callbacks | Remove → ContextRemove → Change | Remove → ContextRemove → Change | Change |
| Aggregates in the observed run | Deleted → Changed | Changed | Neither changed nor deleted |

The last aggregate for the watched child should be Changed. Coalescing deletion and creation into one batch is fine. The parent changes in all runs. Releasing the scan does not produce a missing child notification. A subsequent edit inside the replacement still reaches the parent and unwatching clears both indexes.

[prepare_directory_replacement](https://github.com/web-infra-dev/rspack/blob/30dab0574672311f5cc7eacc524a88c89ec69e06/crates/rspack_watcher/src/graph/engine_effects.rs#L335-L352) uses [parent_to_recheck](https://github.com/web-infra-dev/rspack/blob/30dab0574672311f5cc7eacc524a88c89ec69e06/crates/rspack_watcher/src/graph/engine_effects.rs#L83-L98), which excludes parents in their initial scan. A live event can already have recorded the old entry in that window. Its mtime survives the removal and matches the replacement.

## Run on Linux

Tested with Linux 5.15.120 x86_64, Node.js 24.19.0 and nightly-2026-11-13. Run from this case directory with both Rspack commits available. The script builds a temporary Rust example in each worktree and asserts the observed comparison. It does not run a JavaScript compilation.

```sh
repo="$HOME/git/rspack"
base="$repo/.codex/worktrees/review18340-base"
head="$repo/.codex/worktrees/review18340-30dab05"
git -C "$repo" worktree add --detach "$base" 61245c5924174122b2a37fe436c9038dc3e4afbe
git -C "$repo" worktree add --detach "$head" 30dab0574672311f5cc7eacc524a88c89ec69e06
node verify.mjs "$base" "$head"
```
