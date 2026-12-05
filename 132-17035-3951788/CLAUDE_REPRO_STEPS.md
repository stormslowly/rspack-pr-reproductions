# A file-only watch waits for one JavaScript ignore call per sibling

Register a single freshly written manifest as a file dependency. Its directory contains either zero or 8,192 other regular files and has no context subscription. The ignore predicate counts calls on those other files and always returns false. There are no symlinks, the aggregate timeout is 20 ms, and no files change after registration. The manifest should receive its initial change notification in both directories.

| Rust revision and entry point | Calls on zero siblings | Calls on 8,192 siblings |
| --- | ---: | ---: |
| Merge base e903db4411, public FsWatcher | 0 | 0 |
| PR #17035 at 395178873d, public FsWatcher | 0 | 0 |
| Same PR, new scanner with real subscription state | 0 | 8,192 |
| Downstream #17051 at eee9e59227, public FsWatcher | 0 | 8,192 |

The JS binding probe measures elapsed time from registration to the aggregate callback naming the manifest. All notifications arrived. On Linux x64 with Node.js 22.16.0, the controls without siblings took 22 ms on both bindings. With 8,192 siblings the legacy entry point took 23, 23 and 23 ms. With the new scanner connected, it took 153, 150 and 153 ms. File creation and watcher teardown are outside the timed interval. The observed durations are machine-dependent. The number of callback invocations is asserted.

The [scan loop](https://github.com/web-infra-dev/rspack/blob/395178873d74988f9ab2990640f8ed9515688166/crates/rspack_watcher/src/scan/directory.rs#L358-L375) awaits each ignored check before it reads metadata or emits the manifest's change. A function-valued ignore predicate makes a [Rust-to-JavaScript call](https://github.com/web-infra-dev/rspack/blob/395178873d74988f9ab2990640f8ed9515688166/crates/rspack_binding_api/src/native_watcher.rs#L54-L67) each time. The public watcher on #17035 still uses the legacy scanner.

## Repeat on Linux

Use an x86-64 Linux machine with Node.js 22, Git and the Rspack checkout's pinned Rust toolchain. From this case directory, set the following to separate Rspack worktrees checked out at the exact commits. The verifier checks revisions and unchanged watcher sources, compiles a temporary example against each checkout, and removes its example after each run.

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

To reproduce the JavaScript callback counts and timing, run both bindings on the same machine.

```sh
gh run download 47485656626 -R web-infra-dev/rspack -n bindings-x86_64-unknown-linux-gnu -D .head-binding
gh run download 47485694695 -R web-infra-dev/rspack -n bindings-x86_64-unknown-linux-gnu -D .wired-binding
RSPACK_BINDING="$PWD/.head-binding/rspack.linux-x64-gnu.node" node binding.cjs target
RSPACK_BINDING="$PWD/.wired-binding/rspack.linux-x64-gnu.node" node binding.cjs full
```

The [#17035 CI build](https://github.com/web-infra-dev/rspack/actions/runs/47485656626/job/145566807773) used merge 7d0bc3254bfb1420b8ef6d65adf189b67ac90d45 with parents 8299827a4211d9e0aa49056000634d6d0caa9498 and 395178873d74988f9ab2990640f8ed9515688166. The [#17051 CI build](https://github.com/web-infra-dev/rspack/actions/runs/47485694695/job/145566939364) used merge 16cf823990a2294ef2635e57df6eddadd4ed97ec with parents 7d0bc3254bfb1420b8ef6d65adf189b67ac90d45 and eee9e592278e83c7cd8bae34d422772aa3d07784.
