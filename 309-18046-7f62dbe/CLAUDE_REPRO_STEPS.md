# A later context subscription misses a deletion under a known sibling directory.

Watch only src/keep.js. After the next build starts, delete generated/item.js and set generated's mtime to a **different** old value, as when restoring a tree from an archive. Add src as a context using the start time recorded before deletion. The parent mtime is unchanged. The watcher should report src and its safe time should cover the deletion.

The base emits both callbacks for src and advances its safe time. Head emits neither and the safe time predates the deletion. A later mtime change still reaches the context. While only keep.js is watched, the known sibling has no entry subscription and its parent has no context subscription. No DirChanged is emitted to replace the removed watch-time update.

## Run on macOS as a non-root user

Use clean worktrees for the merge base `0ca6b4431b50268df18a0b934baf4c1c46abbae2` and [PR #18046](https://github.com/web-infra-dev/rspack/pull/18046) at `7f62dbe24c043516a793221f20af8111453f297a`. Run from this directory.

```sh
node verify.mjs /path/to/base /path/to/head
```

Tested on macOS 27.0 arm64, Node 26.5.1, Rust nightly-2026-11-13, with each checkout's Cargo.lock. The script temporarily adds one example per checkout, builds the actual rspack_watcher crate and runs it on disk. In the default run a ten-minute poll interval keeps background scans out of the 300 ms observation windows. The public trigger_event API delivers the directory Change and a subsequent Change. To use native macOS events alone, run the same command with `NATIVE=1`. This uses three-second windows and is sensitive to FSEvents delays or replay of setup events. The script asserts the observed regression and a positive control.
