# Polling misses the loss of read access to a nested directory

Watch only the context `src` with a 30 ms poll interval and 40 ms aggregate timeout. After the initial scan includes `src/child/index.js`, set `child` to mode 0111. The parent still lists the directory but the watcher can no longer read its contents. Wait for the file to disappear from the watcher's timestamp map and allow another 400 ms for callbacks. Restore mode 0755 and unwatch.

The parent context should be invalidated when the watcher discards the subtree. The parent scan sees an existing directory throughout. The child scan is the only source of this transition. The [removed forwarding path](https://github.com/web-infra-dev/rspack/blob/31f4fb9bb714a70eb1fb8d9bfcc45bdf5132fd9d/crates/rspack_watcher/src/graph/dispatch.rs#L549-L573) previously carried it to the parent.

| Observation | Merge base 31f4fb9 | PR ec0ab4d |
| --- | --- | --- |
| File timestamp after access loss | Gone | Gone |
| Immediate callback | on_context_remove(child) | None |
| Aggregated change | src | None |
| After restoring access | change child, change index.js, aggregate src | Same |
| After unwatch | Both indexes empty | Same |

## Run on Linux

Use a non-root account subject to normal directory permissions. From this case directory, with both commits available in the Rspack checkout, run

```sh
repo="$HOME/git/rspack"
base="$repo/.codex/worktrees/review18281-poll-base"
head="$repo/.codex/worktrees/review18281-poll-head"
git -C "$repo" worktree add --detach "$base" 31f4fb9bb714a70eb1fb8d9bfcc45bdf5132fd9d
git -C "$repo" worktree add --detach "$head" ec0ab4d58a763fada52e58f63a1ba4b107aaf7c1
node verify.mjs "$base" "$head"
```

Verified twice on Linux x86_64 5.15.120, Node.js 22.16.0, nightly-2026-11-13 and notify 9.0.0. The driver builds a temporary Rust example in each worktree and asserts the comparison above using the public FsWatcher API. It does not run a JS compilation.
