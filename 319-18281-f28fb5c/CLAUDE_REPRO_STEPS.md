# A directly watched directory emits an aggregate with stale file timestamps

Watch only the directory `parent/ctx`, initially containing `old.js`. Move it aside and move a staged directory containing `new.js` into place. The async ignore predicate always returns false. It waits for the swap to finish before letting the self-removal handler inspect the directory. In the delayed run, hold the scan's check for `new.js` for 300 ms with a 50 ms aggregate timeout. No writes occur between the swap and the end of the scan.

The watcher should report this replacement once with the new contents visible. On the PR, [restart_directory_watch](https://github.com/web-infra-dev/rspack/blob/f28fb5c258069f96ff88c8766a4e4eeb2fbe559e/crates/rspack_watcher/src/graph/engine_effects.rs#L141-L151) queues a change for the directly subscribed context before its incremental scan finishes. A build can start with the old timestamps and another can be triggered by the same swap.

| Observation | Base 4f2eaf0 | Head f28fb5c |
| --- | --- | --- |
| While the new file check is pending | No callback | Raw change for ctx and aggregate for ctx |
| File timestamps at that point | Only old.js | Only old.js |
| After the check returns | New file, old file removal, aggregate for ctx | New file, old file removal, second aggregate for ctx |
| Final file timestamps | Only new.js | Only new.js |
| Aggregates with the fast predicate | One | One |

Both versions observe a subsequent edit to the new file, ignore edits to the moved-away file and clear the indexes on unwatch. This differs from case 314, which watches a parent context or symlink and delays a check on the directory itself. Here there is no parent subscription or symlink. Only the new file check is held after replacement.

## Run on Linux

With both revisions available in a Rspack checkout, run the following from this case directory using two unused paths.

```sh
repo="$HOME/git/rspack"
base="$repo/.codex/worktrees/18281-context-base"
head="$repo/.codex/worktrees/18281-context-head"
git -C "$repo" worktree add --detach "$base" 4f2eaf016b774b2e90ceacf356a4c8ab8a8a3127
git -C "$repo" worktree add --detach "$head" f28fb5c258069f96ff88c8766a4e4eeb2fbe559e
node verify.mjs "$base" "$head"
```

Tested with Linux x86_64 5.15.120, Node.js 22.16.0 and Rust nightly-2026-11-13. The driver builds an example against each revision's locked dependencies and checks both the immediate and delayed cases. It uses the public Rust FsWatcher with native filesystem events. It does not run a JavaScript build.
