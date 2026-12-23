# A queued deletion disappears when macOS crosses the 20-directory limit

[Rspack #17966](https://github.com/web-infra-dev/rspack/pull/17966) removed auxiliary parent watches. The inputs in [270](../270-17966-b313158) and [271](../271-17966-2b38b57) now stay below or at the limit and pass. This case runs their real FSEvents probes on either side of the new boundary.

## Run on macOS

Use disposable worktrees. Keep the adjacent cases in the same clone. The driver temporarily adds two examples and exposes the existing log dependency to them. It restores the manifest and lockfile and removes the examples on exit.

```sh
repo="$HOME/git/rspack"
base="$repo/.codex/worktrees/17966-d0b19fc-control"
head="$repo/.codex/worktrees/17966-a14850d-head"
git -C "$repo" worktree add --detach "$base" d0b19fc840d5075e1ed640bf10b208eea8569a7d
git -C "$repo" worktree add --detach "$head" a14850ddc060a60d46f77b63cd9207a2c5449332
node verify.mjs "$base" "$head"
```

Tested on macOS 27.0 (26A428), arm64, Node v26.5.1, Rust nightly-2026-11-13 (8eb778d04), notify 9.0.0. Each worktree builds its own Rust watcher.

## Trigger and results

Watch an aged file in each sibling directory. A trace logger holds the real FSEvents thread in an unrelated marker callback for 1.8 seconds. Delete the file in d0, wait 600 ms and add or remove other subscriptions while keeping d0 subscribed. The probes check the update waited on the callback, the victim is absent on disk, and later edits still reach both handlers. They inject no filesystem events.

Each run should report the deletion once to each handler and clear the time entry.

| Revision | Directories | Raw deletions | Aggregated deletions | Final time entry |
| --- | --- | --- | --- | --- |
| d0b19fc | 20 → 21 | 1 | 1 | Null |
| a14850d | 19 → 20 | 1 | 1 | Null |
| a14850d | 20 → 21 | 0 | 0 | Unchanged |
| d0b19fc | 21 → 1 | 1 | 1 | Null |
| a14850d | 20 → 1 | 1 | 1 | Null |
| a14850d | 21 → 1 | 0 | 0 | Unchanged |

[The batch](https://github.com/web-infra-dev/rspack/blob/a14850ddc060a60d46f77b63cd9207a2c5449332/crates/rspack_watcher/src/event_source/macos_plan.rs#L137-L165) removes the registration that could accept the queued deletion. The replacement starts at [the current event ID](https://github.com/notify-rs/notify/blob/7edda71990a9c7f05c3e5e64cf873e1f0652d858/notify/src/fsevent.rs#L705-L722). On replay, [notify filters older events](https://github.com/notify-rs/notify/blob/7edda71990a9c7f05c3e5e64cf873e1f0652d858/notify/src/fsevent.rs#L1020-L1047). Both failing runs received the second control edit after an extra three seconds.
