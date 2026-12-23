# A normal package replacement emits a watcher error for the last missing child

[Rspack PR #17966](https://github.com/web-infra-dev/rspack/pull/17966) reports a new error during removal on macOS. The error occurs before any unwatch, even when the symlink points to a previously unwatched empty directory. It is independent of [case 275](../275-17966-b0979a9).

## Run on macOS

Use a checkout of this repository containing the adjacent case 275 for the small `renamex_np` helper. From this case directory, with the commits available locally, use two disposable Rspack worktrees. The build adds one example to each worktree and compiles the helper.

```sh
repo="$HOME/git/rspack"
base="$repo/.codex/worktrees/recheck17966-base"
head="$repo/.codex/worktrees/recheck17966-head"
wp="$HOME/git/watchpack/.codex/worktrees/review-17966"
git -C "$repo" worktree add --detach "$base" 3652b099e9fbd68bea7f7a306fa1b9e3b0ddc7f8
git -C "$repo" worktree add --detach "$head" ba2ccd1da0423cbf195713cacee14d6050b880f1
git -C "$HOME/git/watchpack" worktree add --detach "$wp" 8ed656a7a3b880936fc16141c27379bcb68f3b37
npm install --prefix "$wp" --omit=dev --ignore-scripts --no-package-lock
bash build.sh "$base" "$head"
node verify.mjs "$base" "$head" "$wp"
```

Tested on macOS 27.0 (26A428), arm64, Node v26.5.1, Rust nightly-2026-11-13 (8eb778d04), notify 9.0.0 and Watchpack 2.8.1. This uses the native Rust watcher directly, without a JS binding.

## Input and expected behavior

Watch `pkg/d00/index.js` through `pkg/d19/index.js` plus `control/index.js`. Verify an edit to the control, then atomically exchange `pkg` with a symlink pointing to a new empty directory using `RENAME_SWAP`. There is no change to the subscriptions. The watcher should report the 20 missing files, clear their timestamps and keep delivering edits to the control without an error.

| Implementation | Replacement | Raw removals | Aggregated removals | Null timestamps | Watcher errors |
| --- | --- | --- | --- | --- | --- |
| Watchpack 8ed656a | Symlink | 20 | 20 | 20 | 0 |
| Base 3652b09 | Symlink | 20 | 20 | 20 | 0 |
| Head ba2ccd1, below limit | Symlink | 4 | 4 | 4 | 0 |
| Head ba2ccd1, folded | Real empty directory | 20 | 20 | 20 | 0 |
| Head ba2ccd1, folded | Symlink | 20 | 20 | 20 | 1 for pkg/d19 |

All five runs received the control edit. On the failing revision the Rust aggregate handler also received `No path was found` for `pkg/d19`. A separate diagnostic run on b0979a9, before the unrelated auxiliary parent fallback change, captured this sequence in the native backend.

1. Watch `pkg` recursively. Upon replacement, watch the new empty directory.
2. While processing the removal notifications, [the planner narrows the single remaining member](https://github.com/web-infra-dev/rspack/blob/ba2ccd1da0423cbf195713cacee14d6050b880f1/crates/rspack_watcher/src/event_source/watch_plan.rs#L111-L119) to a direct watch on `pkg/d19`. That path is already gone.
3. The watch returns `PathNotFound`. [The adapter queues a directory event and also returns the error](https://github.com/web-infra-dev/rspack/blob/ba2ccd1da0423cbf195713cacee14d6050b880f1/crates/rspack_watcher/src/event_source/macos.rs#L585-L591). The unwatch of `pkg` happens later.

The JS-facing impact follows from [the binding's error handler](https://github.com/web-infra-dev/rspack/blob/ba2ccd1da0423cbf195713cacee14d6050b880f1/crates/rspack_binding_api/src/native_watcher.rs#L569-L576) and [Watching's error branch](https://github.com/web-infra-dev/rspack/blob/ba2ccd1da0423cbf195713cacee14d6050b880f1/packages/rspack/src/Watching.ts#L138-L145).
