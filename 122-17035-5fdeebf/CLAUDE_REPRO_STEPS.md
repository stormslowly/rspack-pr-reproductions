# An overlapping root that appears during a scan is never traversed

Register `src` and `src/packages/generated` as explicit directory contexts. The intermediate `src/packages` already exists. `generated` is initially absent, and a prepared directory outside `src` contains `entry.js`. Let the explicit child finish its first scan while absent. Move the prepared directory into place before the ancestor enumerates `packages`. The parent finds `generated`. Check whether the same startup traversal includes `generated/entry.js` in the file timestamp table. The control installs the directory before either scan starts.

| Implementation | Directory present from the start | Directory appears after the child’s first pass |
| --- | --- | --- |
| Watchpack 2.6.4 | file present | file present |
| Merge-base and reviewed `PathManager` scanner | file present | file present |
| Parent commit’s autonomous scanner | file present | file present |
| Reviewed commit’s autonomous scanner | file present | **file key absent** |

The Rust probe runs the actual registration, scan and timestamp collectors. Its predicate accepts every entry; the pause at the intermediate directory only makes the order repeatable. On the autonomous path it waits for the child’s completed or invalidated pass before moving the prepared directory. The legacy scanner traverses serially and descends when the parent discovers the child. All runs confirm the file is readable and the child directory has a snapshot row. The head’s visited set already contains the child from the initial root list, so rediscovery neither queues its scan nor goes on to arm its hook again. This probe measures the initial scan before independent native event recovery. The reviewed commit has not connected the autonomous scanner to public `FsWatcher`. [Visited check](https://github.com/web-infra-dev/rspack/blob/5fdeebf7f33a3c90558597d403ae9fd3e7878bb7/crates/rspack_watcher/src/scan/mod.rs#L470)

The Watchpack control uses the real npm package and filesystem on Linux. The probe delays delivery of the parent’s real directory listing and the start of the intermediate directory read to impose the same order. It reads the table after scans finish and before the configured 60-second polling interval. It checks for the file once at that boundary. In the materialization case Watchpack enumerated the child twice, first while absent and again when discovered.

## Run

From the reproduction repository, use three Rspack worktrees at the listed commits and the Rust toolchain pinned by Rspack. The Node driver also runs the Watchpack control. Existing matching worktrees can be reused.

```sh
RSPACK="$HOME/git/rspack"
export RSPACK_BASE="$RSPACK/.codex/worktrees/review-17035-base"
export RSPACK_PREVIOUS="$RSPACK/.codex/worktrees/review-17035-previous"
export RSPACK_HEAD="$RSPACK/.codex/worktrees/review-17035-head"
git -C "$RSPACK" fetch origin 5fdeebf7f33a3c90558597d403ae9fd3e7878bb7
git -C "$RSPACK" worktree add --detach "$RSPACK_BASE" 73d3116be8b82cd9b7ab363004f973ec56577757
git -C "$RSPACK" worktree add --detach "$RSPACK_PREVIOUS" 3fc0f649416a003cf881feb43c5da95ddb340698
git -C "$RSPACK" worktree add --detach "$RSPACK_HEAD" 5fdeebf7f33a3c90558597d403ae9fd3e7878bb7
cd 122-17035-5fdeebf
npm install --prefix .probe-deps --no-save --package-lock=false --ignore-scripts watchpack@2.6.4 graceful-fs@4.2.11
export WATCHPACK_ROOT="$PWD/.probe-deps/node_modules/watchpack"
export CARGO_PROFILE_DEV_DEBUG=0 CARGO_INCREMENTAL=0
node verify.mjs
```
