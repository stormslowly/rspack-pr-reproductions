# A missing dependency under a fixed directory alias masks another subscription's initial removal

A compiler has recorded the absolute context path `package/generated`. The ordinary empty directory disappears after the start time and before watch registration. The probe compares registering this context by itself against also registering `link/generated` as a missing dependency. The fixed top-level symlink `link -> package` gives the two subscriptions distinct logical names for the same absent target. The directory is never recreated.

The explicit context needs an initial removal so the consumer can invalidate its earlier view. The additional missing dependency should suppress its own initial removal.

| Revision | Context alone | Context with missing alias |
| --- | --- | --- |
| Merge base `c70645e8e46a80870de40069262eb893dc56ecaf` | Context removal | Context removal |
| PR head `e3da3328a772a72770d263a32be91e4d5fe2b9cf` | Context removal | No context removal |
| Watchpack 2.6.4 (Linux control) | Context removal | Context removal |

The probe checks the `removed` set from the public Rust watcher's aggregate handler. In each run it gives the watcher two seconds to deliver the initial removal.

## Run

Use separate clean Rspack worktrees at the two commits above, the repository's Rust nightly-2026-11-13 toolchain, and Node.js (verified on Linux with 22.16.0). From the case directory run:

```sh
export RSPACK_BASE=/absolute/path/to/merge-base-worktree
export RSPACK_HEAD=/absolute/path/to/pr-head-worktree
node verify.mjs
```

The driver builds the same probe in each worktree using separate Cargo target directories, checks the observed difference and removes the temporary test source.
