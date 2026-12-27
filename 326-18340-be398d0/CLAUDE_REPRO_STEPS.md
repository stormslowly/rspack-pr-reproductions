# A file replaced by a directory produces two removal and change cycles

Register one missing dependency on `src/config`. Create it as a file, allow the first aggregate to finish, then replace the file with a directory. The native watcher receives one deletion and one creation on disk. The probe uses the public `FsWatcher` API and does not inject events.

On macOS the probe simply removes the file and creates the directory without an ignore predicate. This reproduces the [CI failure](https://github.com/web-infra-dev/rspack/actions/runs/52134137022/job/161207841036). It allows the native stream to start before writing the file.

In the delayed Linux run, write to the file just before replacing it. An asynchronous ignore predicate holds the edit check until the file has been deleted and the directory has been created. The predicate always returns false. This makes the removal arrive while the edit check is pending. The control replaces the file directly.

| Raw callbacks during the swap | Merge base | PR head |
| --- | --- | --- |
| Direct swap on macOS | Remove → Change | Remove → Change → Remove → Change |
| Direct swap on Linux | Remove → Change | Remove → Change |
| Swap with outstanding edit | Remove → Change | Remove → Change → Remove → Change |

As in [the existing missing-path regression test](https://github.com/web-infra-dev/rspack/blob/be398d06d9f371842f3b4eb31235c9da12c095d7/crates/rspack_watcher_testing/tests/watchpack_alignment_regressions.rs#L65-L81), the table collapses consecutive callbacks of the same kind. In both runs the snapshot records a directory and the aggregate reports a change. The later actual directory removal reports a single deletion and unwatch clears both indexes.

The edit check observes the replacement directory. [sync_subdirectory](https://github.com/web-infra-dev/rspack/blob/be398d06d9f371842f3b4eb31235c9da12c095d7/crates/rspack_watcher/src/graph/dir_snapshot.rs#L138-L149) removes the file and records the new directory. The queued removal check then sees that same directory. [retire_replaced_directory](https://github.com/web-infra-dev/rspack/blob/be398d06d9f371842f3b4eb31235c9da12c095d7/crates/rspack_watcher/src/graph/engine_effects.rs#L158-L165) treats its presence in the listing as evidence that the old directory still needs removal. That invalidates the replacement a second time.

## Run on Linux or macOS

Verified on Linux 5.15.120 x86_64 with Node.js 24.19.0 and macOS 27.0 arm64 with Node.js 26.5.1. Both use Rust nightly-2026-11-13 and notify 9.0.0. The driver builds one temporary Rust example per worktree and asserts the regression and direct-swap control.

```sh
repo="$HOME/git/rspack"
base="$repo/.codex/worktrees/review18340-type-base"
head="$repo/.codex/worktrees/review18340-type-head"
git -C "$repo" worktree add --detach "$base" 61245c5924174122b2a37fe436c9038dc3e4afbe
git -C "$repo" worktree add --detach "$head" be398d06d9f371842f3b4eb31235c9da12c095d7
node verify.mjs "$base" "$head"
```
