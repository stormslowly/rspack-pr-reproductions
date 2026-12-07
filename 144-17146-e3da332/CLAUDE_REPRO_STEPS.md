# A retained top-level file symlink stays bound to its old target

The only subscription is a file named `entry.js` with `follow_symlinks` enabled. Initially it points to `old.js`. The probe atomically replaces the symlink with one pointing to `new.js`, checks the kernel's canonical path, pauses the watcher and starts the next watch cycle. The logical dependency stayed the same, so that cycle has empty subscription deltas. It writes to the old and new files in turn and records whether the aggregate callback reports `entry.js`. A new watcher on the same fixture provides a positive control on head. All changes are ordinary filesystem operations and no directories are replaced.

| Linux revision | Edit old target, retained watcher | Edit new target, retained watcher | Edit new target, fresh watcher |
| --- | --- | --- | --- |
| Merge base `c70645e8e46a80870de40069262eb893dc56ecaf` | Quiet | Quiet | Quiet |
| PR head `e3da3328a772a72770d263a32be91e4d5fe2b9cf` | Reported | Quiet | Reported |
| Expected with top-level follow enabled | Quiet | Reported | Reported |

The PR introduces a notification for the former target. A fresh subscription demonstrates the new target is watchable on this revision, while the retained subscription misses it.

## Rerun on Linux

Use separate Rspack worktrees at the revisions above, the pinned Rust nightly-2026-11-13 toolchain and Node.js (verified with 22.16.0). The driver builds an integration probe using each worktree's own watcher and target directory, runs it and checks the observed comparison.

```sh
export RSPACK_BASE=/absolute/path/to/merge-base-worktree
export RSPACK_HEAD=/absolute/path/to/pr-head-worktree
node verify.mjs
```
