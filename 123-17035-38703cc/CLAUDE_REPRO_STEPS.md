# Finishing a retired scan clears a replacement registration's live-update protection

Start a scan on a directory context and hold it after it enumerates `scan-marker`. Withdraw the context, register it again at the same path and hold the replacement scan at the same point. Create `live-child` on disk, wait for its native Linux notification, and pass that observation to the state. Verify that the directory is present in the timestamp table before either scan completes.

| Implementation | Release retired scan first | Release replacement scan first |
| --- | --- | --- |
| Watchpack 2.6.4 | present | present |
| Merge-base and current `PathManager` | present | present |
| Previous and current autonomous scanner | **missing from directory timestamps** | present |

In the failing order the replacement still has a pending scan when the retired scan finishes. The completion code looks up the path and compares a generation number that can start at zero again on a new `DirectoryWatcher`. It clears the replacement's scanning flag and live-update set. The replacement then removes the newly created directory as absent from its earlier listing. The verifier checks that the directory still exists on disk.

The Rust fixture uses the actual state, enumeration and scan cleanup methods. It uses an always-accepting ignore predicate to schedule the scans and a real filesystem watcher to signal creation. For Watchpack the scheduler holds the delivery of two real `lstat` results and checks that the new watcher instance accepts the live change before releasing them. These measurements cover the autonomous Rust layer; this PR still uses `PathManager` for the public watcher. [Scan completion](https://github.com/web-infra-dev/rspack/blob/38703cc9d50198cba99888f3687be36808ed9b6f/crates/rspack_watcher/src/scan/mod.rs#L293)

## Run

The comparison runs in Linux x86-64 using Node.js 22 and the Rust toolchain from the Rspack checkout. Use existing clean worktrees at these revisions or create them from a Rspack clone.

```sh
RSPACK="$HOME/git/rspack"
export RSPACK_BASE="$RSPACK/.codex/worktrees/review-17035-base"
export RSPACK_HEAD="$RSPACK/.codex/worktrees/review-17035-38703cc"
git -C "$RSPACK" fetch origin 38703cc9d50198cba99888f3687be36808ed9b6f
git -C "$RSPACK" worktree add --detach "$RSPACK_BASE" 73d3116be8b82cd9b7ab363004f973ec56577757
git -C "$RSPACK" worktree add --detach "$RSPACK_HEAD" 38703cc9d50198cba99888f3687be36808ed9b6f
cd 123-17035-38703cc
npm install --prefix .probe-deps --no-save --package-lock=false --ignore-scripts watchpack@2.6.4 graceful-fs@4.2.11
export WATCHPACK_ROOT="$PWD/.probe-deps/node_modules/watchpack"
export CARGO_PROFILE_DEV_DEBUG=0 CARGO_INCREMENTAL=0
node verify.mjs
```

Set `RSPACK_PREVIOUS` to a worktree at `5fdeebf7f33a3c90558597d403ae9fd3e7878bb7` to include the preceding PR revision.
