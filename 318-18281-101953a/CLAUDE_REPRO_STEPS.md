# A new file subscription misses a directory change during the build

Register an existing directory as a missing dependency. Once the initial scan is quiet, record the next build's start time and change the directory mtime from 1600000000 to 1600000060 seconds since the Unix epoch. Wait for the native event to settle. In the next watch call, remove the missing dependency and add the same path as a file dependency using the recorded start time.

The missing subscription should stay quiet. The new file subscription should receive the change that occurred after its start time. On the PR, [skipping the missing subscriber](https://github.com/web-infra-dev/rspack/blob/101953a69c7af89c6e46179433c03a5ab88ef829/crates/rspack_watcher/src/graph/dispatch.rs#L277-L280) also skips the only update of the timestamp read by [check_entry_on_attach](https://github.com/web-infra-dev/rspack/blob/101953a69c7af89c6e46179433c03a5ab88ef829/crates/rspack_watcher/src/graph/dir_attach.rs#L165-L195). No callback reaches either subscription until another edit.

Each “yes” means one raw change and one aggregate for the directory. The examples use the public Rust FsWatcher API with inotify, a 40 ms aggregate timeout and 350 ms observation windows.

| Scenario | Base native | Base attach | PR native | PR attach |
| --- | --- | --- | --- | --- |
| Switch missing to file | yes | yes | no | no |
| Keep missing and add file | yes | yes | no | no |
| Keep file and add missing | yes | yes | yes | yes |
| Keep missing and add file without an intervening edit | no | no | no | no |

The reverse order shows a pre-existing extra notification. Initial registration is quiet in all runs. A second mtime change after attaching the file subscription is delivered on both revisions. The snapshot remains existence-only and both indexes are empty after unwatch.

## Run on Linux

Use a checkout containing both commits. Run these commands from this case directory with two unused worktree paths.

```sh
repo="$HOME/git/rspack"
base="$repo/.codex/worktrees/18281-attach-base"
head="$repo/.codex/worktrees/18281-attach-head"
git -C "$repo" worktree add --detach "$base" 31f4fb9bb714a70eb1fb8d9bfcc45bdf5132fd9d
git -C "$repo" worktree add --detach "$head" 101953a69c7af89c6e46179433c03a5ab88ef829
node verify.mjs "$base" "$head"
```

Verified on Linux x86_64 5.15.120, Node.js 22.16.0 and Rust nightly-2026-11-13. The driver builds a temporary example against each worktree's own watcher and asserts the observed comparison. It does not run a JavaScript compilation.
