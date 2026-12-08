# A fixed context link becomes dangling when an intermediate directory disappears

On Linux, subscribe to an absolute context path with `follow_symlinks` enabled. The fixture has an ordinary directory `views` containing `entry.js`, an empty directory `staging`, and a top-level symlink `context -> staging/../views`. The test checks that the kernel initially resolves the context to `views`. It records the watch start time and removes the empty `staging` directory before calling `watch()`. The link stays in place. Kernel canonicalization now fails with ENOENT because walking the target requires entering `staging` before going to its parent.

The probe records whether the aggregate callback reports the initial removal of the logical context. It then edits `views/entry.js` on disk and checks for a change notification for the still-dangling context. Each observation waits up to two seconds.

| Revision or reference | Initial context removal | Later edit to views/entry.js |
| --- | --- | --- |
| Merge base `c70645e8e46a80870de40069262eb893dc56ecaf` | Reported | Quiet |
| PR head `42c52c87b3be3c96454f0a852cc0222e8a2a8fbd` | Quiet | Reported for context |
| Watchpack 2.6.4 and upstream `8e0bbf34c9720fd317e56fbe1b53a86a1e184eb5` | Quiet | Reported for context |

The PR matches both Watchpack controls and regresses from the native watcher at merge base. The ordinary directory removed during the build is outside the watched context. The target text and the remaining filesystem layout stay fixed after registration.

## Run on Linux

Use two clean Rspack checkouts at the revisions above with the pinned Rust nightly-2026-11-13 toolchain and Node.js (verified with 22.16.0). Run inside this case directory:

```sh
export RSPACK_BASE=/absolute/path/to/merge-base-worktree
export RSPACK_HEAD=/absolute/path/to/pr-head-worktree
node verify.mjs
```

The driver temporarily installs the same Rust integration probe in each worktree, builds and runs its own watcher in a separate target directory, checks both callback outcomes, then removes the temporary test source.
