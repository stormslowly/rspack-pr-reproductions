# A file read and removed before the next poll never invalidates the build

[Rspack #17965](https://github.com/web-infra-dev/rspack/pull/17965) on Linux, Node.js 22.16.0, Rust nightly-2026-11-13. The probe builds the Rust watcher and uses real files and callbacks.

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

Watch marker.js, pause for a rebuild, create and read theme.js in the same directory, delete it and register it in files with the rebuild start time. The file is already absent on registration, so the build that read it should be invalidated. A generated dependency cleaned up by another process can follow this sequence.

The fast case completes registration in under 500 ms, before the 600 ms poll. The slow case waits 700 ms after deletion before registering. This is the timing difference from [case 255](../255-17965-c9a1877), whose original inputs now pass.

| Registration | Merge base | Head |
| --- | --- | --- |
| Native, fast or slow | Raw remove and aggregate deletion | Raw remove and aggregate deletion |
| Poll, slow | Raw remove and aggregate deletion | Raw remove and aggregate deletion |
| Poll, fast | Raw remove and aggregate deletion | Neither callback within 1450 ms |

The merge base ignores the poll setting and uses OS notifications. All runs return a null timestamp for the missing file. Recreating and deleting it again delivers both callbacks, including in the failing case. The verifier asserts this observed comparison.

Watchpack at 8ed656a7a3b880936fc16141c27379bcb68f3b37 also misses the fast case and reports the slow one. Run `node watchpack.cjs /absolute/path/to/watchpack` with its runtime dependency installed to compare.
