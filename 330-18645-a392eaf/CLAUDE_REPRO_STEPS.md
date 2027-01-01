# Registering files in an indexed directory can stall watch().await

A Rust client first watches a directory containing `a.js` and `b.js`. It pauses, consumes the pending batch, and adds direct subscriptions to both files with a start time before the writes. Both files are already indexed, so the watcher has two changes to report at registration.

The new event handler forwards file paths through `std::sync::mpsc::sync_channel(1)`. The client awaits the subscription before reading events. Any bounded capacity can fill when a registration reports more paths than the channel can hold. The extra unbounded channel only records which callback invocations started.

On the merge base the registration completes before the client needs to read. On the PR, [commit_watch_batch](https://github.com/web-infra-dev/rspack/blob/a392eaf10d3040dd9585f1c4537fa8212b248318/crates/rspack_watcher/src/graph/actor.rs#L818-L822) calls the new handlers synchronously in `drain_from` before signaling completion. The second send waits for a read, while the reader waits for `watch().await`. The probe times out after two seconds and drains the channel to break this cycle. The same watch future then resolves, both raw paths and a single aggregate containing both paths arrive, and close completes.

| Does watch finish before the first read? | Base 3480976 | Head a392eaf |
| --- | --- | --- |
| First watch, capacity 1 | Yes | Yes |
| Indexed directory, capacity 2 | Yes | Yes |
| Indexed directory, capacity 1 | Yes | No |
| Indexed directory, capacity 1, async ignore returning false | Yes | No |

The first watch of the two files uses a single initial scan. Its completion path signals the caller before delivering the corresponding raw events. This example concerns Rust callers using blocking delivery during registration. It makes no general assumption that callbacks cannot run during a scan. The JS binding uses nonblocking delivery and discards the watch future.

## Run on Linux

From this directory with a Rspack clone containing both commits, use two unused worktree paths.

```sh
repo="$HOME/git/rspack"
base="$repo/.codex/worktrees/18645-ack-base"
head="$repo/.codex/worktrees/18645-ack-head"
git -C "$repo" worktree add --detach "$base" 34809760ea7d6277bfc18ad9de71a73376f94942
git -C "$repo" worktree add --detach "$head" a392eaf10d3040dd9585f1c4537fa8212b248318
node verify.mjs "$base" "$head"
```

Tested on Linux 5.15.120 x86_64, Node.js 22.16.0, Rust nightly-2026-11-13 (rustc 1.102.0-nightly, 8eb778d04). The verifier builds the example in each worktree with locked dependencies and checks the four rows above.
