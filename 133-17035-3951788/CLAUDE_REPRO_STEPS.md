# Deleting a template before its parent becomes a context dependency leaves it in the bundle

A loader initially subscribes to `templates/keep.txt`. On the next build the loader enumerates the HTML templates and calls `addContextDependency(templates)` for the first time. A separate process can remove an HTML file between that read and registration. The emitted manifest should update to the empty list without another edit. The included driver performs the deletion while the async loader is paused and checks that the directory's mtime follows the build start. There are no symlinks.

| Implementation tested on Linux x64 | Delete a.html | Create b.html |
| --- | --- | --- |
| Watchpack via compiler.watch | EMPTY | a.html,b.html |
| PR #17035 public native compiler.watch | EMPTY | a.html,b.html |
| Downstream #17051 public native compiler.watch | a.html | a.html,b.html |

The new scanner's cached attachment checks present files, subdirectory safe times, and the last directory watch event. A file-only watcher can record a sibling's removal in `removed_times` while its directory has no context subscriber. [Attaching the directory](https://github.com/web-infra-dev/rspack/blob/395178873d74988f9ab2990640f8ed9515688166/crates/rspack_watcher/src/directory_watcher.rs#L682-L702) skips that timestamp. The scanner probe confirms that the recorded removal is at or after the requested start time. The binding probe checks the emitted bundle 1.5 seconds after registration. Editing only the entry then changes the stale manifest to EMPTY. The deletion trial produced the same stale output in two separate processes.

## Reproduce

Use Node.js 22 on Linux and Rspack's pinned Rust toolchain. From the case directory run the following with three clean worktrees or reuse existing ones at these revisions.

```sh
repo="$HOME/git/rspack"
export RSPACK_BASE="$repo/.codex/worktrees/pr-17035-e903db4"
export RSPACK_HEAD="$repo/.codex/worktrees/pr-17035-3951788"
export RSPACK_WIRED="$repo/.codex/worktrees/pr-17051-eee9e59"
git -C "$repo" fetch origin 395178873d74988f9ab2990640f8ed9515688166 eee9e592278e83c7cd8bae34d422772aa3d07784
git -C "$repo" worktree add --detach "$RSPACK_BASE" e903db44117e602124a33cdf3220ceacbc3ed876
git -C "$repo" worktree add --detach "$RSPACK_HEAD" 395178873d74988f9ab2990640f8ed9515688166
git -C "$repo" worktree add --detach "$RSPACK_WIRED" eee9e592278e83c7cd8bae34d422772aa3d07784
export CARGO_PROFILE_DEV_DEBUG=0 CARGO_INCREMENTAL=0
node verify.mjs
```

The public Rust watchers on the merge base and PR head both notify the context after deletion or creation. The PR head's new scanner and the downstream integrated public watcher both report only creation. The staged probe uses the actual subscription update and directory rescan. The public watcher and compiler trials use real inotify events.

For the compiler comparison use the matching JS sources for the CI builds. In a Rspack worktree at the downstream CI merge below, install the workspace dependencies, run `pnpm --dir packages/rspack run prepare` and `pnpm --dir packages/rspack exec rs lib --no-dts`, then set `RSPACK_CORE` to the absolute path of its packages/rspack directory. Both CI merges have identical packages/rspack sources.

```sh
gh run download 47485656626 -R web-infra-dev/rspack -n bindings-x86_64-unknown-linux-gnu -D .head-binding
gh run download 47485694695 -R web-infra-dev/rspack -n bindings-x86_64-unknown-linux-gnu -D .wired-binding
export RSPACK_BINDING="$PWD/.head-binding/rspack.linux-x64-gnu.node"
export NAPI_RS_NATIVE_LIBRARY_PATH="$RSPACK_BINDING"
node compiler.cjs watchpack delete EMPTY
node compiler.cjs watchpack create a.html,b.html
node compiler.cjs native delete EMPTY
node compiler.cjs native create a.html,b.html
export RSPACK_BINDING="$PWD/.wired-binding/rspack.linux-x64-gnu.node"
export NAPI_RS_NATIVE_LIBRARY_PATH="$RSPACK_BINDING"
node compiler.cjs native delete a.html
node compiler.cjs native create a.html,b.html
```

The [#17035 CI build](https://github.com/web-infra-dev/rspack/actions/runs/47485656626/job/145566807773) tested merge 7d0bc3254bfb1420b8ef6d65adf189b67ac90d45 with parents 8299827a4211d9e0aa49056000634d6d0caa9498 and 395178873d74988f9ab2990640f8ed9515688166. The [#17051 CI build](https://github.com/web-infra-dev/rspack/actions/runs/47485694695/job/145566939364) tested merge 16cf823990a2294ef2635e57df6eddadd4ed97ec with parents 7d0bc3254bfb1420b8ef6d65adf189b67ac90d45 and eee9e592278e83c7cd8bae34d422772aa3d07784.
