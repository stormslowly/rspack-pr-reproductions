# Promoting a file-only watch to a context misses an update to the directory's own mtime

Initially, a loader depends only on templates/keep.txt. The next build reads the mtime of templates itself and adds templates as a context dependency for the first time. The external driver updates only that directory's mtime after the loader reads it but before watch registration. Both the contents and mtimes of the files inside remain unchanged. This models using the directory timestamp as an input to a build version or invalidation marker.

| Linux x64 | First subscription to the directory (cold) | Already watching a file inside it (warm) |
| --- | --- | --- |
| Merge base e903db4411 and PR f939a4ce6d, public FsWatcher | notifies | notifies |
| PR f939a4ce6d, new scanner | notifies | misses |
| Integrated public watcher 6a028c7927 | notifies | misses |

For an already scanned directory, [attach_directory](https://github.com/web-infra-dev/rspack/blob/f939a4ce6ddd1089ec25c49cda4dd4cdf78e0364/crates/rspack_watcher/src/watcher_manager.rs#L332-L348) uses the cached child records and recorded events. Its comparison does not use the present directory mtime. The [fresh explicit directory scan](https://github.com/web-infra-dev/rspack/blob/f939a4ce6ddd1089ec25c49cda4dd4cdf78e0364/crates/rspack_watcher/src/scan/directory.rs#L416-L429) checks that mtime.

With a cold directory, the initial keep.txt is outside templates. With a warm directory, it is inside templates. The otherwise identical loader emits OLD or NEW according to the directory's mtime. On the integrated compiler only the warm trial keeps OLD. Editing the unrelated entry brings the bundle to NEW. Watchpack catches the same warm directory update automatically. [Linux compiler.watch comparison](https://github.com/stormslowly/rspack/actions/runs/47603737341/job/145937556868)

## Run the Rust comparison

Use Node.js 22 on Linux, the pinned Rust toolchain and separate Rspack worktrees at the following revisions. Existing worktrees can be reused. From this case directory:

```sh
repo="$HOME/git/rspack"
export RSPACK_BASE="$repo/.codex/worktrees/pr-17035-e903db4"
export RSPACK_HEAD="$repo/.codex/worktrees/pr-17035-f939a4c"
export RSPACK_WIRED="$repo/.codex/worktrees/pr-17051-6a028c7"
git -C "$repo" fetch origin f939a4ce6ddd1089ec25c49cda4dd4cdf78e0364 6a028c7927cea1e1a8c7eea30af8e8c122d81f39
git -C "$repo" worktree add --detach "$RSPACK_BASE" e903db44117e602124a33cdf3220ceacbc3ed876
git -C "$repo" worktree add --detach "$RSPACK_HEAD" f939a4ce6ddd1089ec25c49cda4dd4cdf78e0364
git -C "$repo" worktree add --detach "$RSPACK_WIRED" 6a028c7927cea1e1a8c7eea30af8e8c122d81f39
export CARGO_PROFILE_DEV_DEBUG=0 CARGO_INCREMENTAL=0
node verify.mjs
```

## Run the compiler comparison

Set `RSPACK_CORE` to the absolute packages/rspack directory built from the downstream CI merge below. From that checkout, install the workspace dependencies, then run `pnpm --dir packages/rspack run prepare` and `pnpm --dir packages/rspack exec rs lib --no-dts`. Both CI builds use matching packages/rspack sources.

```sh
gh run download 47601106083 -R web-infra-dev/rspack -n bindings-x86_64-unknown-linux-gnu -D .head-binding
gh run download 47601140804 -R web-infra-dev/rspack -n bindings-x86_64-unknown-linux-gnu -D .wired-binding
export RSPACK_BINDING="$PWD/.head-binding/rspack.linux-x64-gnu.node"
export NAPI_RS_NATIVE_LIBRARY_PATH="$RSPACK_BINDING"
node compiler.cjs native cold NEW
node compiler.cjs native warm NEW
export RSPACK_BINDING="$PWD/.wired-binding/rspack.linux-x64-gnu.node"
export NAPI_RS_NATIVE_LIBRARY_PATH="$RSPACK_BINDING"
node compiler.cjs native cold NEW
node compiler.cjs native warm OLD
node compiler.cjs watchpack warm NEW
```

The [PR build](https://github.com/web-infra-dev/rspack/actions/runs/47601106083/job/145929420130) used merge 1336e95a86946a66e636675c92b9a83e93a46bb6 with parents 5a3567bb9fe113882d4552693c9094ec4c906061 and f939a4ce6ddd1089ec25c49cda4dd4cdf78e0364. The [integration build](https://github.com/web-infra-dev/rspack/actions/runs/47601140804/job/145930029438) used merge 77ad013c2cc63900fb8f3251d5c2a7c58a2bbdf9 with parents 1336e95a86946a66e636675c92b9a83e93a46bb6 and 6a028c7927cea1e1a8c7eea30af8e8c122d81f39.
