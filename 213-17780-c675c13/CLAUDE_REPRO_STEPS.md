# Watch batch behavior in the graph engine

[Rspack #17780](https://github.com/web-infra-dev/rspack/pull/17780) adds private batch and snapshot APIs. The public `FsWatcher` still uses the legacy actor on both revisions. This comparison exercises the new module directly, before any JS or executor integration.

The Cargo example includes the checked-out watcher source to access crate-private APIs. Both binaries run the existing `SubscriptionState`, directory scans and timestamp collector. The head binary also runs `WatcherEngine` with the native event source and real filesystem scans. The driver delivers batch and scan messages to the implementation, queues OS notifications separately, and observes the engine output and the snapshot after completion. It never fabricates an attach notice or a scan result. All paths are absolute, with symlink following disabled.

| Second batch | Expected and observed on both legacy runs | Observed on the graph engine |
| --- | --- | --- |
| After scanning an empty directory for missing `seed`, add absent `x` to both files and missing. | Zero removes, `x=null`. | No filter gives the same result. An async predicate accepting both paths gives one raw remove and one dependency remove before completion, even though the final snapshot agrees. |
| Watch a root and its explicit `skip/leaf` child. Ignore only the intermediate `skip` directory via an async predicate. Remove the explicit child watch. | Only the root remains in directory timestamps. | The graph retains the leaf, acquires the ignored intermediate directory and ends with three directory entries and three native watches. |
| Scan an existing file, delete it and switch its only subscription from file to missing before processing OS notifications. | The initial timestamp becomes null. | The snapshot still exports the old timestamp for the absent file. This measures the interval before notification delivery. |

The legacy implementation [filters buffered removals](https://github.com/web-infra-dev/rspack/blob/6f1deca0dae8b00c3ed324e16556bd8faf8ac445/crates/rspack_watcher/src/subscriptions/update.rs#L216-L240), [checks the ignore predicate along the chain and clears stale file times](https://github.com/web-infra-dev/rspack/blob/6f1deca0dae8b00c3ed324e16556bd8faf8ac445/crates/rspack_watcher/src/watcher_manager/prune.rs#L66-L149). The graph [drains before filtering](https://github.com/web-infra-dev/rspack/blob/c675c137d8a54d9fa3efaef14108b5b662feef52/crates/rspack_watcher/src/graph/watch_batch.rs#L172-L207), [closes the old subscription without clearing that time and uses only a synchronous ignore check during demotion](https://github.com/web-infra-dev/rspack/blob/c675c137d8a54d9fa3efaef14108b5b662feef52/crates/rspack_watcher/src/graph/watch_batch.rs#L334-L370).

## Run

Tested three times on Linux 5.15.120.bsk.3-amd64 x86_64, Node.js v22.16.0, rustc 1.102.0-nightly (8eb778d04 2026-11-12). Run from this directory with both commits available in the Rspack checkout. The script writes examples only in the two fresh worktrees. Both builds use the same locked dependencies and features, with independent target directories.

```bash
set -eu
repo="$HOME/git/rspack"
trees="$repo/.codex/worktrees"
base="$trees/pr17780-6f1deca"
head="$trees/pr17780-c675c13"
git -C "$repo" worktree add --detach "$base" 6f1deca0dae8b00c3ed324e16556bd8faf8ac445
git -C "$repo" worktree add --detach "$head" c675c137d8a54d9fa3efaef14108b5b662feef52
bash build.sh "$base" "$head"
node verify.mjs "$base" "$head"
```

The verifier checks the legacy controls on both revisions and the three discrepancies on head. The four graph rows were identical in all runs.

```text
graph mask-sync raw=0 deps=0 early=0 x=null watches=1
graph mask-async raw=1 deps=1 early=1 x=null watches=1
graph demote raw=0 deps=0 early=0 dirs=3 watches=3
graph migrate raw=0 deps=0 early=0 x=timestamp watches=1
```
