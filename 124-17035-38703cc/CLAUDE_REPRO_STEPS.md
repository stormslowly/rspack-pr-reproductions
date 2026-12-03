# Non-initial context scans repeatedly report an unchanged missing dependency as created

Register a directory as a context and its existing `optional.js` as a missing dependency. This can happen when a generator supplies an optional dependency before watch registration. Give the file an mtime well before the watch start and verify that the initial scan records the mtime without reporting a creation. Repeat the scan without modifying `optional.js`. Add a separate `marker.js` before a further pass as a delivery control.

| Implementation | Initial notifications for `optional.js` | First rescan | Second rescan | New marker observed |
| --- | ---: | ---: | ---: | --- |
| Watchpack 2.6.4, polling | 0 | 0 | 0 | yes |
| Merge-base and current context scanner | 0 | 0 | 0 | yes |
| Previous and current autonomous scanner | 0 | **1 Create** | **1 Create** | yes |

The Rust verifier compares the events returned by actual scans. A non-initial scan emits `Create` for the retained missing subscription even when its recorded time is unchanged and the previous pass already marked it present. Watchpack is exercised through its public watcher and real polling passes. The test measures scan output; the staged scanner is not wired into the public compiler on this PR. [Event selection](https://github.com/web-infra-dev/rspack/blob/38703cc9d50198cba99888f3687be36808ed9b6f/crates/rspack_watcher/src/scan/nested.rs#L265)

## Run

The comparison runs in Linux x86-64 using Node.js 22 and the Rust toolchain from the Rspack checkout. Use existing clean worktrees at these revisions or create them from a Rspack clone.

```sh
RSPACK="$HOME/git/rspack"
export RSPACK_BASE="$RSPACK/.codex/worktrees/review-17035-base"
export RSPACK_HEAD="$RSPACK/.codex/worktrees/review-17035-38703cc"
git -C "$RSPACK" fetch origin 38703cc9d50198cba99888f3687be36808ed9b6f
git -C "$RSPACK" worktree add --detach "$RSPACK_BASE" 73d3116be8b82cd9b7ab363004f973ec56577757
git -C "$RSPACK" worktree add --detach "$RSPACK_HEAD" 38703cc9d50198cba99888f3687be36808ed9b6f
cd 124-17035-38703cc
npm install --prefix .probe-deps --no-save --package-lock=false --ignore-scripts watchpack@2.6.4 graceful-fs@4.2.11
export WATCHPACK_ROOT="$PWD/.probe-deps/node_modules/watchpack"
export CARGO_PROFILE_DEV_DEBUG=0 CARGO_INCREMENTAL=0
node verify.mjs
```

Set `RSPACK_PREVIOUS` to a worktree at `5fdeebf7f33a3c90558597d403ae9fd3e7878bb7` to include the preceding PR revision.
