# A top-level context watches the wrong directory after a symlink followed by `..`

The public Rust `FsWatcher` subscribes to one directory with `follow_symlinks` enabled. The top-level link is `context -> via/../views`, and `via -> real/deep`. On Linux the kernel resolves `context` to `real/views`. Both that directory and the unrelated sibling `views` contain only an ordinary `entry.js`. All links stay fixed throughout the test.

The probe waits for the initial scan, writes to each file separately, and checks the aggregated callback for the logical context. Events come from the filesystem. The probe also checks the kernel's canonical path before registration.

| Linux revision | Edit to real/views/entry.js | Edit to views/entry.js |
| --- | --- | --- |
| Merge base `c70645e8e46a80870de40069262eb893dc56ecaf` | Reported | Quiet |
| PR head `e3da3328a772a72770d263a32be91e4d5fe2b9cf` | Quiet | Reported |

The merge base provides the expected behavior. Watchpack covers the same POSIX parent-segment rule in its [resolver regression test](https://github.com/webpack/watchpack/blob/cf7531f8613bf9545006441e41bafb35c778ecaa/test/LinkResolverRegressions.test.js#L62-L90).

## Rerun on Linux

Use two clean Rspack worktrees at the revisions above, with the pinned Rust toolchain and Node.js available. The driver temporarily adds one integration probe to each worktree, builds each revision in its own target directory, runs the probe, and checks the comparison. Verified with Rust nightly-2026-11-13 and Node.js 22.16.0.

```sh
export RSPACK_BASE=/absolute/path/to/merge-base-worktree
export RSPACK_HEAD=/absolute/path/to/pr-head-worktree
node verify.mjs
```
