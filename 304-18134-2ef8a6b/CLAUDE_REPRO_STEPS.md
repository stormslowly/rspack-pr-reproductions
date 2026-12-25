# A pending removal invalidates a file first watched after the swap

[Rspack PR #18134](https://github.com/web-infra-dev/rspack/pull/18134)

Initially watch only `parent/sibling.js`. Replace the unwatched directory `parent/ctx` while paused. The new tree contains `sub/new.js` with its mtime set to 123 seconds after the Unix epoch. After the swap, withdraw the sibling and subscribe to this file for the first time with a fresh start time. Let its initial scan finish before releasing delayed directory callbacks. No file changes occur between these snapshots.

The example uses native Linux events and an asynchronous ignore predicate that always returns false. It holds checks for `ctx` and `sub` while allowing file registration and scanning. No events are injected.

| With sibling withdrawn | Merge base | PR head |
| --- | --- | --- |
| First scan | silent | silent |
| Release old directory work | silent | raw change and aggregate change for new.js |
| File timestamp | 123000 | 123000 |
| Safe time | unchanged | advances |
| Subsequent real edit | reported | reported |

The old removal should not invalidate a file first subscribed after the replacement. The extra aggregate can initiate an unnecessary rebuild. Keeping the sibling is a separate control where both revisions already notify. The regression is confined to the withdrawal comparison. Both indices clear after unwatch.

[Teardown retains only the removed path](https://github.com/web-infra-dev/rspack/blob/2ef8a6bf3b7298b047b96f6f3e4a81ec0428f5cb/crates/rspack_watcher/src/graph/engine.rs#L680-L683). [Matching against the current graph](https://github.com/web-infra-dev/rspack/blob/2ef8a6bf3b7298b047b96f6f3e4a81ec0428f5cb/crates/rspack_watcher/src/graph/engine.rs#L714-L739) selects the newly created `sub` node, even though no self-removal for it was suppressed. Its new watch ID is captured too late to reject the stale event.

## Run on Linux

Tested on Linux 5.15.120 x86_64, Node.js 22.16.0, rustc 1.102.0-nightly (8eb778d04, nightly-2026-11-13), notify 9.0.0. Run from this directory. The driver builds a temporary example in each checkout with separate target directories, removes the example source and asserts the observed differences. Reuse the worktrees from case 303 if already available.

```sh
repo="$HOME/git/rspack"
base="$repo/.codex/worktrees/rv18134d-base"
head="$repo/.codex/worktrees/rv18134d-head"
git -C "$repo" worktree add --detach "$base" cec0a758bc22413325d421a08fc24073d596011d
git -C "$repo" worktree add --detach "$head" 2ef8a6bf3b7298b047b96f6f3e4a81ec0428f5cb
node verify.mjs "$base" "$head"
```
