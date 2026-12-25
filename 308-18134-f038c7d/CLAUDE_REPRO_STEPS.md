# A coalesced create replays a directory removal handled synchronously

[Rspack PR #18134](https://github.com/web-infra-dev/rspack/pull/18134)

Watch an ordinary directory `parent/ctx` and the adjacent file `parent/sibling.js`. Move the directory away and rename a staged directory containing `new.js` into place. The two subscriptions stay active throughout. All events come from the Linux filesystem.

The native control uses no ignore predicate. The delayed run uses an async ignore predicate that always returns false. It holds checks for the path ending in `/ctx` for 350 ms, leaving the scan of `new.js` free to complete. This separates synchronous recovery from the queued stat recheck by more than the 50 ms aggregation timeout. No filesystem writes occur when the gate opens.

| Delayed run | Merge base | PR head |
| --- | --- | --- |
| Before release | No notifications, old.js visible | new.js visible, one raw change for new.js and one aggregate for ctx |
| After release | One raw change for new.js and one aggregate for ctx | Another remove and change for ctx, another change for new.js and another aggregate for ctx |
| Final snapshot | new.js only | new.js only |
| Subsequent edits in new tree | Reported | Reported |
| Edits in moved-away tree | Silent | Silent |

One swap should invalidate the context once. The verifier checks both stages, later edits, and cleanup. The merge base can already deliver multiple raw directory events. The new regression is the extra file notification and aggregate after the replacement has been fully observed. Native mode checks eventual correctness since the relative timing of its raw events varies.

With a parent stat in flight, a second [synchronously handled removal](https://github.com/web-infra-dev/rspack/blob/f038c7d4f30b3891d49b27d98b73a4e6ac9e4687/crates/rspack_watcher/src/graph/dir_lifecycle.rs#L118-L129) and a regular create share a recheck. [Merging the flags](https://github.com/web-infra-dev/rspack/blob/f038c7d4f30b3891d49b27d98b73a4e6ac9e4687/crates/rspack_watcher/src/graph/engine.rs#L766-L776) retains explicit_remove but clears skip_dir_sweep. [The resulting stat](https://github.com/web-infra-dev/rspack/blob/f038c7d4f30b3891d49b27d98b73a4e6ac9e4687/crates/rspack_watcher/src/graph/actor.rs#L504-L522) sweeps the recovered subtree again.

## Reproduce

Tested on Linux 5.15.120 x86_64, Node.js 22.16.0, rustc 1.102.0-nightly (8eb778d04, nightly-2026-11-13) and notify 9.0.0. Run from this directory with both revisions available in the Rspack clone. The driver builds a temporary example in each checkout with separate target directories, removes the source and asserts the observed regression.

```sh
repo="$HOME/git/rspack"
base="$repo/.codex/worktrees/rv18134f-base"
head="$repo/.codex/worktrees/rv18134f-head"
git -C "$repo" worktree add --detach "$base" cec0a758bc22413325d421a08fc24073d596011d
git -C "$repo" worktree add --detach "$head" f038c7d4f30b3891d49b27d98b73a4e6ac9e4687
node verify.mjs "$base" "$head"
```
