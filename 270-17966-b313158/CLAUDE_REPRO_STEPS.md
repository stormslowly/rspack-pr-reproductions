# A queued deletion is lost when macOS folds direct watches

[Rspack #17966](https://github.com/web-infra-dev/rspack/pull/17966) changes the FSEvents registrations used by a retained file. Start with one aged file in each of 19 sibling directories. The shared auxiliary parent brings the total to 20. Delete `d0/index.js` and add a file in the 20th directory while the deletion is still queued. The PR folds the sibling watches into their recursive parent. The original file stays subscribed throughout.

## Observed on macOS 27.0 (26A428), arm64

All three runs of `node verify.mjs` gave these results with Node v26.5.1, Rust nightly-2026-11-13 (8eb778d04), and notify 9.0.0.

| File subscriptions | Raw deletion | Aggregated deletion | Final time info |
| --- | --- | --- | --- |
| Watchpack 2.8.1, 8ed656a, 19 → 20 | yes | yes | null |
| Rspack merge base 8192bfb, 19 → 20 | yes | yes | Null |
| Rspack b313158, 18 → 19 (direct) | yes | yes | Null |
| Rspack b313158, 19 → 20 (fold) | absent | absent | same entry as before deletion |

Both later control edits in the failing case reached the raw and aggregate handlers, including the second edit after an extra three seconds. The deleted file was still missing on disk after the last callback.

The probe uses a slow trace logger on an unrelated marker event to delay delivery on the real FSEvents thread. It checks that the plan update waits for that callback. No watcher, event, or file operation is mocked. The Watchpack comparison holds JS delivery during the corresponding interval and uses the full file set for the second watch call. Rspack takes a delta. The two libraries can choose different internal watch roots.

When [notify upgrades the parent](https://github.com/notify-rs/notify/blob/7edda71990a9c7f05c3e5e64cf873e1f0652d858/notify/src/fsevent.rs#L705-L722), deep events start at the current event ID. [The same batch removes the direct registrations](https://github.com/web-infra-dev/rspack/blob/b313158ba906194642be973c68398efc2e69a14e/crates/rspack_watcher/src/event_source/macos_plan.rs#L253-L264). [Replay filters out the earlier deletion](https://github.com/notify-rs/notify/blob/7edda71990a9c7f05c3e5e64cf873e1f0652d858/notify/src/fsevent.rs#L1020-L1047). Watchpack [schedules a rescan after a stream restart](https://github.com/webpack/watchpack/blob/8ed656a7a3b880936fc16141c27379bcb68f3b37/lib/watchEventSource.js#L45-L83).

## Run from this case directory on macOS

Use clean disposable worktrees with the revisions available locally. The build adds an example to each tree, temporarily exposes notify's existing log dependency to it and restores the manifests and lockfiles.

```sh
repo="$HOME/git/rspack"
base="$repo/.codex/worktrees/fold17966-base"
head="$repo/.codex/worktrees/fold17966-head"
wp="$HOME/git/watchpack/.codex/worktrees/fold17966-watchpack"
git -C "$repo" worktree add --detach "$base" 8192bfbb6ff80599460a7b8fab261951f139fff9
git -C "$repo" worktree add --detach "$head" b313158ba906194642be973c68398efc2e69a14e
git -C "$HOME/git/watchpack" worktree add --detach "$wp" 8ed656a7a3b880936fc16141c27379bcb68f3b37
npm install --prefix "$wp" --omit=dev --ignore-scripts --no-package-lock
bash build.sh "$base" "$head"
node verify.mjs "$base" "$head" "$wp"
```
