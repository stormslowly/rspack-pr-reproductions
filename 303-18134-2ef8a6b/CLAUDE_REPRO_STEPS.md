# A retained nested directory loses its watch across two subscription updates

[Rspack PR #18134](https://github.com/web-infra-dev/rspack/pull/18134)

Watch `parent/sibling.js`, `parent/ctx` and `parent/ctx/sub`. Pause, move `ctx` away and put a staged directory in its place. Both trees have a `sub` directory. Keep the explicit subscription to `sub` throughout. Compare withdrawing the sibling and `ctx` together with withdrawing the sibling first and `ctx` in the next update. The final subscriptions are identical.

This uses native Linux events. The asynchronous ignore function always returns false and holds event handling until the updates finish. No events are injected.

| Observation | Merge base, either order | PR head, together | PR head, split |
| --- | --- | --- | --- |
| Replacement aggregate | changed sub | changed sub | none |
| Snapshot | new.js | new.js | old.js |
| Edit sub/new.js | changed sub | changed sub | no callbacks |
| Create sub/control.js | changed sub | changed sub | no callbacks |
| Edit the moved-away old.js | silent | silent | silent |

The continuously watched child should observe the new tree in both modes. Both indices clear after unwatch.

[The handoff selects only the outermost surviving node](https://github.com/web-infra-dev/rspack/blob/2ef8a6bf3b7298b047b96f6f3e4a81ec0428f5cb/crates/rspack_watcher/src/graph/engine.rs#L728-L746). In the split case that node is `ctx`. The next update destroys it before [the queued self-removal is consumed](https://github.com/web-infra-dev/rspack/blob/2ef8a6bf3b7298b047b96f6f3e4a81ec0428f5cb/crates/rspack_watcher/src/graph/actor.rs#L240-L251). The child had no separate work queued. [Case 298](../298-18134-f6f63e4/CLAUDE_REPRO_STEPS.md) covered a single withdrawal only.

## Run on Linux

Tested on Linux 5.15.120 x86_64, Node.js 22.16.0, rustc 1.102.0-nightly (8eb778d04, nightly-2026-11-13), notify 9.0.0. Run from this directory with both revisions available. The driver builds a temporary example in each checkout using separate target directories, removes the example source and checks the observed regression.

```sh
repo="$HOME/git/rspack"
base="$repo/.codex/worktrees/rv18134d-base"
head="$repo/.codex/worktrees/rv18134d-head"
git -C "$repo" worktree add --detach "$base" cec0a758bc22413325d421a08fc24073d596011d
git -C "$repo" worktree add --detach "$head" 2ef8a6bf3b7298b047b96f6f3e4a81ec0428f5cb
node verify.mjs "$base" "$head"
```
