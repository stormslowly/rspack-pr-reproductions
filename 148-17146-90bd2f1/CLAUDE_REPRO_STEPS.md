# Bulk withdrawal below a shared directory symlink

A single fixed directory symlink points at a package containing 16,384 ordinary files. A fresh native Rspack watcher subscribes to a subset of those files via their absolute paths with `follow_symlinks` enabled. Its next public `watch()` call withdraws those paths in one batch. The direct-path control uses the same physical files, the same options and the same number of subscriptions. No context directories are subscribed. No files are edited during either measured call.

Each measured withdrawal starts immediately before `watch()` and ends when its returned future completes. File creation, initial registration, and watcher shutdown are outside that interval. The probe runs three repetitions per size and spelling. It uses Cargo's test profile with optimization level 3 on `rspack_watcher` and `rspack_paths`. Absolute timings vary by machine.

| Files withdrawn | Merge base, symlink (ms) | PR, symlink (ms) | PR, direct path (ms) |
| ---: | ---: | ---: | ---: |
| 4,096 | 19 | 109 | 21 |
| 8,192 | 35 | 368 | 38 |
| 16,384 | 64 | 1,337 | 75 |

These are medians from Linux devbox-lite. The PR registers each logical file against both its real file and the shared directory link. Withdrawing it calls `remove_subscription` on the link's subscriber vector. Repeated full-vector retention does quadratic work across the batch. File-level ownership must be preserved for partial withdrawals, but a full scan of the other subscribers is avoidable.

## Run

Use separate Rspack worktrees on Linux at the exact revisions below, Node.js (verified on 22.16.0) and Rust nightly-2026-11-13:

```sh
export RSPACK_BASE=/absolute/path/to/c70645e8e46a80870de40069262eb893dc56ecaf
export RSPACK_HEAD=/absolute/path/to/90bd2f1b91ba7155a73d6dfa496d1193fc9db3ca
node verify.mjs
```

The driver checks the revisions, temporarily copies the probe to the dedicated integration test crate, and builds and runs it against each worktree's own watcher. It prints the samples and medians, and checks the largest linked withdrawal against the merge base, the direct-path control, and the half-size batch.
