# A deep context scan records the file but misses its pre-registration change

A loader reads a value from a nested input tree and calls `addContextDependency` only for its root. The driver changes the value from OLD to NEW after the read but before the watcher is armed. The loader does not register the file separately. The files and directories are ordinary filesystem entries; symlink following is off. Depth counts the single-character child directories **below the context root**. The two inputs differ by one directory.

| Implementation | 255 child directories | 256 child directories |
| --- | --- | --- |
| Merge base e903db4411, public native FsWatcher | notifies | notifies |
| PR b9eaff8b5a, public native FsWatcher | notifies | notifies |
| Same PR, new scan engine | notifies | misses |
| Integrated public native FsWatcher at 1ad7ca3566 | notifies | misses |

The Rust verifier checks that the file is present in the snapshot in both cases. The [ancestor lookup](https://github.com/web-infra-dev/rspack/blob/b9eaff8b5a75499abf3b88dd82ab995ed6939178/crates/rspack_watcher/src/watcher_manager.rs#L258-L274) starts at the file's parent and checks at most 256 directory watchers, including that parent. At depth 256, it stops just before the explicitly subscribed root. The [initial file scan](https://github.com/web-infra-dev/rspack/blob/b9eaff8b5a75499abf3b88dd82ab995ed6939178/crates/rspack_watcher/src/directory_watcher.rs#L578-L588) consequently has neither an explicit file subscriber nor a context start time to trigger a change.

The integrated compiler produced OLD then NEW at depth 255. At depth 256 it still exported OLD after a 3.5-second quiet interval, and editing the entry brought it to NEW. Both the PR’s legacy compiler and Watchpack rebuilt automatically at depth 256. An additional integrated control which also declared the leaf as a file dependency rebuilt automatically at the same depth.

## Run the native comparisons

Use a Linux x64 host, Node.js 22 and the Rspack checkout's pinned Rust toolchain. Run from this case directory with separate worktrees (or reuse existing worktrees at the exact revisions below).

```sh
repo="$HOME/git/rspack"
export RSPACK_BASE="$repo/.codex/worktrees/pr-17035-e903db4"
export RSPACK_HEAD="$repo/.codex/worktrees/pr-17035-b9eaff8"
export RSPACK_WIRED="$repo/.codex/worktrees/pr-17051-1ad7ca3"
git -C "$repo" fetch origin b9eaff8b5a75499abf3b88dd82ab995ed6939178 1ad7ca356609fb4fbb3c55970acd2f16b24189e2
git -C "$repo" worktree add --detach "$RSPACK_BASE" e903db44117e602124a33cdf3220ceacbc3ed876
git -C "$repo" worktree add --detach "$RSPACK_HEAD" b9eaff8b5a75499abf3b88dd82ab995ed6939178
git -C "$repo" worktree add --detach "$RSPACK_WIRED" 1ad7ca356609fb4fbb3c55970acd2f16b24189e2
export CARGO_PROFILE_DEV_DEBUG=0 CARGO_INCREMENTAL=0
node verify.mjs
```

## Run the compiler comparison

Build the JS runtime from the sources used by the CI bindings. In a worktree at the downstream merge below, install the workspace dependencies, run `pnpm --dir packages/rspack run prepare` and `pnpm --dir packages/rspack exec rs lib --no-dts`, and set `RSPACK_CORE` to the absolute path to that worktree's packages/rspack. Both CI merges have identical packages/rspack sources. Run the following commands from this case directory.

```sh
gh run download 47533302857 -R web-infra-dev/rspack -n bindings-x86_64-unknown-linux-gnu -D .head-binding
gh run download 47533330023 -R web-infra-dev/rspack -n bindings-x86_64-unknown-linux-gnu -D .wired-binding
export RSPACK_BINDING="$PWD/.head-binding/rspack.linux-x64-gnu.node"
export NAPI_RS_NATIVE_LIBRARY_PATH="$RSPACK_BINDING"
node compiler.cjs native 256 NEW
node compiler.cjs watchpack 256 NEW
export RSPACK_BINDING="$PWD/.wired-binding/rspack.linux-x64-gnu.node"
export NAPI_RS_NATIVE_LIBRARY_PATH="$RSPACK_BINDING"
node compiler.cjs native 255 NEW
node compiler.cjs native 256 OLD
```

The [PR CI build](https://github.com/web-infra-dev/rspack/actions/runs/47533302857/job/145715228134) tested merge 7da136fa05aa90d8db4f9dc423c42fa67d4ab0d7 with parents 053b9606c7ff9c60d91bbea429f0e8b9b331bc83 and b9eaff8b5a75499abf3b88dd82ab995ed6939178. The [downstream CI build](https://github.com/web-infra-dev/rspack/actions/runs/47533330023/job/145715312332) tested merge 5ae4482c5880211fa285a3b8e7cdf99692027713 with parents 7da136fa05aa90d8db4f9dc423c42fa67d4ab0d7 and 1ad7ca356609fb4fbb3c55970acd2f16b24189e2.
