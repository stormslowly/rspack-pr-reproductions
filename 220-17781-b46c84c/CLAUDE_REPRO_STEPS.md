# NativeWatcher callback ownership and directory removal

[PR #17781](https://github.com/web-infra-dev/rspack/pull/17781) switches FsWatcher to the graph actor behind graph_engine. The merge base uses the legacy actor with the same feature enabled. This case tests the new handler swap and rechecks the directory case from [219](../219-17781-88012df).

## Run

Use a non-root Linux x86_64 account without permission overrides. Verified with Node.js 22.16.0 and rustc 1.102.0-nightly (8eb778d04). From this directory, use two clean worktrees and the repository toolchain.

```bash
repo="$HOME/git/rspack"
base="$repo/.codex/worktrees/review17781v3-7201a4f"
head="$repo/.codex/worktrees/review17781-b46c84c"
git -C "$repo" worktree add --detach "$base" 7201a4f91a6a38e9d8b4e75e3ea5a920e19488f5
git -C "$repo" worktree add --detach "$head" b46c84c86bb7dd5fb993534d62386a4db227016e
bash build.sh "$base" "$head"
node verify.mjs "$base" "$head"
```

The verifier loads each tree's own Node binding in a separate process and asserts the observed regressions. It passed three consecutive runs. The probe uses real filesystem notifications. Each watcher keeps one synchronous JS ignored function throughout its lifetime.

## Results

1. **Edit during registration.** Watch old.js, pause, and replace it with 512 files in another directory. When the ignore predicate reaches the eleventh path, edit the first new file. The predicate always returns false and never sleeps. The control sends the raw change and the aggregate to the second pair of callbacks. On head the first callback receives two raw changes for a file it never watched. The second receives only the aggregate. The new file is present in the final timestamp table.
2. **Installation failure.** The first new path is a readable config.js under a temporary directory with mode 0111. Its contents remain unchanged and readable, but installing the directory watch fails. The control reports EACCES only to the second callback. Head sends EACCES to the first callback and reports config.js as changed to the second. The probe restores permissions before cleanup.
3. **Ignored intermediate directory.** Watch parent and parent/skip/leaf explicitly, ignoring only the exact path parent/skip. Delete leaf. Both revisions report the deletion and a missing directory timestamp. The control also emits a raw context change and includes parent in changedFiles. Head omits both. When skip is accepted both aggregate paths are delivered on both revisions.

The first two cases exercise the gap between WatchItemReady and WatchBatchDone. The third is independent of the handler swap.
