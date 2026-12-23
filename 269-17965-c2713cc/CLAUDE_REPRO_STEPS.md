# Polling compares the target timestamp instead of the watched symlink

[Rspack #17965](https://github.com/web-infra-dev/rspack/pull/17965) on Linux, Node.js 22.16.0, Rust nightly-2026-11-13, Watchpack 2.8.1. The case uses two real Rust watchers in separate processes and the Watchpack package used by Rspack. No JS binding build is needed.

```sh
# From an Rspack checkout containing both revisions
base="$HOME/git/rspack/.codex/worktrees/17965-base-fd5ac63"
head="$HOME/git/rspack/.codex/worktrees/17965-head-c2713cc"
git worktree add --detach "$base" fd5ac631f31f88e38b796dbb0793f3394d55f323
git worktree add --detach "$head" c2713cc8fe7285c76c09fbd4d7f1dac3cf8e0aca

# From this case directory
bash build.sh "$base" "$head"
npm install --no-save --no-package-lock --ignore-scripts watchpack@2.8.1
node verify.mjs "$base" "$head" ./node_modules/watchpack
```

Register only src/theme.js in files with followSymlinks disabled. It points outside src to a.js. The two targets contain different text and have identical mtimes, as can happen with generated files built with normalized timestamps. The link itself has a distinct mtime. Wait for the initial registration and change the fixture before the first 600 ms poll. Read theme.js to verify the new contents, wait 1400 ms, check the callbacks and timestamp, then delete the link as a positive control.

| Operation with polling requested | Watchpack | Merge base | PR head |
| --- | --- | --- | --- |
| Unlink, wait 100 ms, relink to b.js | Change | Remove, Change | No event |
| Edit only a.js while the link stays unchanged | No event | No event | Change |
| Atomically replace the link with a link to b.js | Change | No event | No event |

The merge base ignores the poll setting. With polling off, both Rspack revisions produce the merge base column. The atomic replacement miss predates this PR. Only the first two rows demonstrate added impact. Both raw and aggregate callbacks agree, and the final control deletion is reported in every run. The verifier asserts these observed differences.

[Watchpack reads the link with lstat](https://github.com/webpack/watchpack/blob/8ed656a7a3b880936fc16141c27379bcb68f3b37/lib/DirectoryWatcher.js#L2619-L2629). The [Rust scan](https://github.com/web-infra-dev/rspack/blob/c2713cc8fe7285c76c09fbd4d7f1dac3cf8e0aca/crates/rspack_watcher/src/scan/fs.rs#L239-L243) uses target metadata for explicitly watched links with followSymlinks disabled. The new polling path relies on this timestamp for incremental notifications.
