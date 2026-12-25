# Withdrawing a sibling loses a retained directory watch during replacement

[Rspack PR #18134](https://github.com/web-infra-dev/rspack/pull/18134)

On Linux, watch a directory `parent/ctx` and a file `parent/sibling.js`. While paused, move the directory away and rename a staged directory into its place. A new watch cycle withdraws only the sibling while the parent stat is pending. The context subscription stays active throughout. This models a dependency disappearing during a rebuild. Both directories are ordinary directories.

The example uses native filesystem events. An asynchronous ignore function always returns false and holds the pending work across the subscription update. The control repeats the same watch cycle while retaining the sibling. Each run checks the snapshot, individual callbacks, aggregate callbacks, later writes and final index cleanup.

A retained context should report the replacement, export the new file and keep delivering subsequent edits.

| Observation | Merge base, either mode | PR head, keep sibling | PR head, withdraw sibling |
| --- | --- | --- | --- |
| Replacement aggregate | changed ctx | changed ctx | none |
| Snapshot | new.js | new.js | old.js |
| Edit ctx/new.js | changed ctx | changed ctx | no callbacks |
| Create ctx/control.js | changed ctx | changed ctx | no callbacks |
| Edit moved-away old.js | silent | silent | silent |

[The actor drops the self-removal event](https://github.com/web-infra-dev/rspack/blob/f6f63e4516299396e39fdec88c23a1a55345d73f/crates/rspack_watcher/src/graph/actor.rs#L447-L457) when the parent has a pending removal stat. Withdrawing the sibling [tears down the parent](https://github.com/web-infra-dev/rspack/blob/f6f63e4516299396e39fdec88c23a1a55345d73f/crates/rspack_watcher/src/graph/engine.rs#L603-L611) because the ordinary context has no parent guard. [The stat result then returns early](https://github.com/web-infra-dev/rspack/blob/f6f63e4516299396e39fdec88c23a1a55345d73f/crates/rspack_watcher/src/graph/actor.rs#L560-L566), leaving no handler to refresh the surviving watch.

## Run on Linux

Tested on Linux 5.15.120 x86_64 with Node.js 22.16.0, rustc 1.102.0-nightly (8eb778d04, nightly-2026-11-13) and notify 9.0.0. Run from this directory with both commits available locally. The driver builds the same temporary example separately in each checkout, removes the temporary source and asserts the observed regression.

```sh
repo="$HOME/git/rspack"
base="$repo/.codex/worktrees/rv18134c-base"
head="$repo/.codex/worktrees/rv18134c-head"
git -C "$repo" worktree add --detach "$base" cec0a758bc22413325d421a08fc24073d596011d
git -C "$repo" worktree add --detach "$head" f6f63e4516299396e39fdec88c23a1a55345d73f
node verify.mjs "$base" "$head"
```
