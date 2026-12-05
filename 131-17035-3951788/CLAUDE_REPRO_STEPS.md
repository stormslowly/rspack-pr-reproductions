# A new file dependency reached through a symlink can miss a target edit during compilation

The compiler already watches `inputs/keep.txt`. A later build reads `inputs/setting.txt`, a symlink to a regular file in a separate directory, and declares the link with `addDependency`. With `watchOptions.followSymlinks: true`, an external write changes the target from `OLD` to `NEW` after the read and before `watch()` registers the dependencies. The link and its directory are untouched.

The fixture records the watch start and the target's mtime, checks that the link's mtime predates the build, and reads the emitted CommonJS bundle after a 1.5 s quiet interval. A control edit to the entry forces another build without changing the settings again. Every trial then exports `NEW`.

| Dependency at registration | Watchpack 2.6.4 | PR #17035 public native | Downstream #17051 public native |
| --- | --- | --- | --- |
| First dependency in its directory, external file symlink | NEW | NEW | NEW |
| Directory already watched through a sibling, direct regular file | NEW | NEW | NEW |
| Directory already watched through a sibling, external file symlink | NEW | NEW | OLD |

On the last row, Watchpack rebuilds to `NEW` without further writes. The downstream native watcher emits `OLD` and the later control edit brings the bundle up to date. The current PR's public watcher still uses the legacy scanner. Its new scan engine reproduces the missing registration event independently.

When the parent directory is first scanned, only `keep.txt` has a file subscription. The [initial scan](https://github.com/web-infra-dev/rspack/blob/395178873d74988f9ab2990640f8ed9515688166/crates/rspack_watcher/src/scan/fs.rs#L176-L185) caches the link's own mtime for the sibling. When the link becomes a dependency, [attachment](https://github.com/web-infra-dev/rspack/blob/395178873d74988f9ab2990640f8ed9515688166/crates/rspack_watcher/src/watcher_manager.rs#L746-L764) uses the cache of the already scanned directory. The age of this link does not establish whether the external target changed during the build. Watchpack's [file registration with symlink following](https://github.com/webpack/watchpack/blob/69dfdc034a7e034017188dc18dfeeec640db8ee0/lib/index.js#L352-L365) registers the paths returned by its link resolver.

## Reproduce on Linux x64

Use a local filesystem with inotify, Node.js 22 and the pinned Rust toolchain. The Rust probes use separate clean worktrees. Existing worktrees at the corresponding commits can be reused.

```sh
repo="$HOME/git/rspack"
export RSPACK_BASE="$repo/.codex/worktrees/pr-17035-e903db4"
export RSPACK_HEAD="$repo/.codex/worktrees/pr-17035-3951788"
export RSPACK_WIRED="$repo/.codex/worktrees/pr-17051-eee9e59"
git -C "$repo" fetch origin 395178873d74988f9ab2990640f8ed9515688166 eee9e592278e83c7cd8bae34d422772aa3d07784
git -C "$repo" worktree add --detach "$RSPACK_BASE" e903db44117e602124a33cdf3220ceacbc3ed876
git -C "$repo" worktree add --detach "$RSPACK_HEAD" 395178873d74988f9ab2990640f8ed9515688166
git -C "$repo" worktree add --detach "$RSPACK_WIRED" eee9e592278e83c7cd8bae34d422772aa3d07784
```

Use the matching JS sources for the CI bindings. Both jobs built the same `packages/rspack` sources. In a worktree at the downstream CI merge `16cf823990a2294ef2635e57df6eddadd4ed97ec`, install workspace dependencies and run `pnpm --dir packages/rspack run prepare` and `pnpm --dir packages/rspack exec rs lib --no-dts`. Point `RSPACK_CORE` to that worktree's `packages/rspack` directory. From the reproduction directory:

```sh
gh run download 47485694695 -R web-infra-dev/rspack -n bindings-x86_64-unknown-linux-gnu -D .wired-binding
export RSPACK_BINDING="$PWD/.wired-binding/rspack.linux-x64-gnu.node" NAPI_RS_NATIVE_LIBRARY_PATH="$PWD/.wired-binding/rspack.linux-x64-gnu.node"
export CARGO_PROFILE_DEV_DEBUG=0 CARGO_INCREMENTAL=0
node verify.mjs
node compiler.cjs native first NEW
node compiler.cjs native direct NEW
node compiler.cjs native later OLD
```

The verifier runs three Watchpack compiler scenarios, public Rust watchers on the merge base and head, the new scanner on the head, and the integrated Rust watcher when `RSPACK_WIRED` is set. The scan probe checks that the retained record is the link mtime and that its late registration requests no scan. To compare the exact PR's public compiler:

```sh
gh run download 47485656626 -R web-infra-dev/rspack -n bindings-x86_64-unknown-linux-gnu -D .head-binding
export RSPACK_BINDING="$PWD/.head-binding/rspack.linux-x64-gnu.node" NAPI_RS_NATIVE_LIBRARY_PATH="$PWD/.head-binding/rspack.linux-x64-gnu.node"
node compiler.cjs native later NEW
```

The [PR CI job](https://github.com/web-infra-dev/rspack/actions/runs/47485656626/job/145566807773) built merge `7d0bc3254bfb1420b8ef6d65adf189b67ac90d45` with parents `8299827a4211d9e0aa49056000634d6d0caa9498` and `395178873d74988f9ab2990640f8ed9515688166`. The [downstream CI job](https://github.com/web-infra-dev/rspack/actions/runs/47485694695/job/145566939364) built merge `16cf823990a2294ef2635e57df6eddadd4ed97ec` with parents `7d0bc3254bfb1420b8ef6d65adf189b67ac90d45` and `eee9e592278e83c7cd8bae34d422772aa3d07784`. The production watcher sources in each merge match its reviewed PR head.
