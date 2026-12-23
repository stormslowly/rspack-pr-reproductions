# An edit before registration produces no native invalidation

[Rspack #17965](https://github.com/web-infra-dev/rspack/pull/17965) on Linux, non-root, Node.js 22.16.0, Rust nightly-2026-11-13. Use two clean Rspack worktrees at the revisions below. The probe builds only the Rust watcher and calls its public API.

```sh
# From an Rspack clone with both commits available
base="$HOME/git/rspack/.codex/worktrees/17965-base-fd5ac63"
head="$HOME/git/rspack/.codex/worktrees/17965-head-6999de4"
git worktree add --detach "$base" fd5ac631f31f88e38b796dbb0793f3394d55f323
git worktree add --detach "$head" 6999de4c657872ff3368e75525d5efe988098943
# From this case directory
bash build.sh "$base" "$head"
node verify.mjs "$base" "$head"
```

Read v1 after build start and write v2 before registering the dependency. Temporarily set the parent to 0600. Listing still finds the file, but lstat returns EACCES. Restore 0700 after the initial scan. The build needs an invalidation for v2 once access returns.

| Mode | Merge base | Head |
| --- | --- | --- |
| Searchable throughout | Raw and aggregate change | Raw and aggregate change |
| Temporarily denied, native | Incorrect removal and aggregate deletion | No callback before or after restoration |
| Temporarily denied, poll 350 ms | Incorrect removal and aggregate deletion | Raw and aggregate change after restoration |

The base misclassifies the event, but does invalidate. On head the native watcher stays silent for 1.3 seconds after restoration, even though a timestamp query returns v2. The next edit and deletion both reach the callbacks. Watchpack at 8ed656a7a3b880936fc16141c27379bcb68f3b37 reports a change after restoration in both modes. Run `node watchpack.cjs /absolute/path/to/watchpack` with its runtime dependency installed to compare.
