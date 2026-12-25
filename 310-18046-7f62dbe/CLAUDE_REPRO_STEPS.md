# Replacing an empty missing-dependency directory with a populated directory of the same age goes unnoticed.

Register an existing empty generated directory as a missing dependency. Atomically rename a staged tree containing new.js over it. Both directories have the same old mtime. The inode changes and new.js becomes available. The dependency should invalidate.

Base emits a change and a changed batch. Head emits neither. Both snapshots still record existence and a subsequent mtime change is reported. The head baseline records the initial mtime even though no notification was sent. Equality of directory mtimes does not establish identity.

## Run on macOS as a non-root user

Use clean worktrees for the merge base `0ca6b4431b50268df18a0b934baf4c1c46abbae2` and [PR #18046](https://github.com/web-infra-dev/rspack/pull/18046) at `7f62dbe24c043516a793221f20af8111453f297a`. Run from this directory.

```sh
node verify.mjs /path/to/base /path/to/head
```

Tested on macOS 27.0 arm64, Node 26.5.1, Rust nightly-2026-11-13, with each checkout's Cargo.lock. The script temporarily adds one example per checkout, builds the actual rspack_watcher crate and runs it on disk. In the default run a ten-minute poll interval keeps background scans out of the 300 ms observation windows. The public trigger_event API delivers the directory Create and a subsequent Change. To use native macOS events alone, run the same command with `NATIVE=1`. This uses three-second windows and is sensitive to FSEvents delays or replay of setup events. The script asserts the observed regression and a positive control.
