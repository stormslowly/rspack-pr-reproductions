# A missing dependency registered with an extra path component misses its creation on Linux

A loader reads an optional settings file while it is absent and calls `addMissingDependency` with an absolute pathname ending in `settings/./optional.txt`. The driver creates `settings/optional.txt` after the read but before the first call to watch. The verifier checks that both spellings resolve to the new file and that its mtime is after the build start. There are no symlinks. A second equivalent spelling uses two consecutive slashes.

| Linux watcher revision | Plain path | With /./ | With // |
| --- | --- | --- | --- |
| Merge base e903db4411, public FsWatcher | notifies | notifies | notifies |
| PR f939a4ce6d, public FsWatcher using the legacy scanner | notifies | notifies | notifies |
| Same PR, new scanner | notifies | misses | misses |
| Integrated public FsWatcher at 6a028c7927 | notifies | misses | misses |

The new scanner enumerates the child under the path returned by [read_dir](https://github.com/web-infra-dev/rspack/blob/f939a4ce6ddd1089ec25c49cda4dd4cdf78e0364/crates/rspack_watcher/src/scan/fs.rs#L158-L167), records its mtime, and looks up the [target subscription's start time](https://github.com/web-infra-dev/rspack/blob/f939a4ce6ddd1089ec25c49cda4dd4cdf78e0364/crates/rspack_watcher/src/directory_watcher.rs#L578-L588) by the enumerated path. On Unix the subscription and the observed path have different interned keys. The scanner's fixture checks that it recorded the real file while returning no event for the two alternate spellings. The legacy scanner checks the added missing dependency directly.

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
node compiler.cjs native plain NEW
node compiler.cjs native dot NEW
node compiler.cjs native separator NEW
node compiler.cjs watchpack dot MISSING
export RSPACK_BINDING="$PWD/.wired-binding/rspack.linux-x64-gnu.node"
export NAPI_RS_NATIVE_LIBRARY_PATH="$RSPACK_BINDING"
node compiler.cjs native plain NEW
node compiler.cjs native dot MISSING
node compiler.cjs native separator MISSING
```

The PR's public compiler rebuilds automatically to NEW with all three spellings. The integrated compiler emits NEW with the plain path. With the dot or extra slash, its bundle still exports MISSING after a two-second quiet interval and changes to NEW on a control edit to the entry. Watchpack also leaves the dotted case at MISSING. The comparison is against Rspack's previous native behavior. [Linux compiler.watch comparison](https://github.com/stormslowly/rspack/actions/runs/47601904617/job/145931795234)

The [PR build](https://github.com/web-infra-dev/rspack/actions/runs/47601106083/job/145929420130) used merge 1336e95a86946a66e636675c92b9a83e93a46bb6 with parents 5a3567bb9fe113882d4552693c9094ec4c906061 and f939a4ce6ddd1089ec25c49cda4dd4cdf78e0364. The [integration build](https://github.com/web-infra-dev/rspack/actions/runs/47601140804/job/145930029438) used merge 77ad013c2cc63900fb8f3251d5c2a7c58a2bbdf9 with parents 1336e95a86946a66e636675c92b9a83e93a46bb6 and 6a028c7927cea1e1a8c7eea30af8e8c122d81f39.
