# Editing and deleting a file during initial scan can leave a watched context silent

Watch only the parent directory with the public Rust `FsWatcher` API. The existing `file.js` and its parent have old mtimes so initial registration alone does not trigger a rebuild. The async ignore predicate always returns false. It delays the initial listing and, in edit mode, the first live check on the same file. All notifications come from the Linux filesystem.

1. Wait for the initial scan to reach the file.
2. In edit mode write the file and wait for the edit check to start. In the control skip this step.
3. Delete the file. Let the edit check finish, then allow the queued removal to run.
4. Complete the scan and recreate the file to check continued delivery.

| Mode | Merge base | PR head |
| --- | --- | --- |
| Delete only | Context removal for file.js and parent aggregate | Same |
| Edit followed by delete | Context removal for file.js and parent aggregate | No callbacks |
| Finish scan | No more callbacks | No more callbacks |
| Recreate file | File change and parent aggregate | Same |

The file is absent from the final snapshot and present after recreation on both revisions. The missing parent aggregate can leave a build unaware of the deletion. The probe checks the snapshot and both indexes after unwatch.

The pending edit stat first sees a missing path. [set_missing](https://github.com/web-infra-dev/rspack/blob/be398d06d9f371842f3b4eb31235c9da12c095d7/crates/rspack_watcher/src/graph/dir_snapshot.rs#L317-L320) records the path before checking whether it had an entry to remove. There is no entry yet, so the edit emits no removal. The queued explicit removal then fails the [first_initial_remove check](https://github.com/web-infra-dev/rspack/blob/be398d06d9f371842f3b4eb31235c9da12c095d7/crates/rspack_watcher/src/graph/dir_ingest.rs#L79-L109).

## Run on Linux

Verified on Linux 5.15.120 x86_64 with Node.js 24.19.0, Rust nightly-2026-11-13 and notify 9.0.0. Run from this directory with both revisions available in the Rspack clone. The driver builds a temporary example in each worktree and asserts the observed regression and control behavior.

```sh
repo="$HOME/git/rspack"
base="$repo/.codex/worktrees/review18340-initial-base"
head="$repo/.codex/worktrees/review18340-initial-head"
git -C "$repo" worktree add --detach "$base" 61245c5924174122b2a37fe436c9038dc3e4afbe
git -C "$repo" worktree add --detach "$head" be398d06d9f371842f3b4eb31235c9da12c095d7
node verify.mjs "$base" "$head"
```
