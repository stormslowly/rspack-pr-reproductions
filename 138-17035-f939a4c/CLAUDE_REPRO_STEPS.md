# A prepared directory renamed into place before watch registration leaves an optional module missing

A loader attempts to read a generated directory and registers its ordinary absolute pathname with addMissingDependency after receiving ENOENT. Before the first watch registration, a producer writes a new file into an existing staging directory and atomically renames it to the requested name. The directory mtime follows the build start; its birth time precedes it. No timestamp is forged and no symlinks are involved.

| Linux x64 | Fresh mkdir during the build | Existing staging directory renamed during the build |
| --- | --- | --- |
| Merge base e903db4411 and PR f939a4ce6d, public FsWatcher | notifies | notifies |
| PR f939a4ce6d, new scanner | notifies | misses |
| Integrated public watcher 6a028c7927 | notifies | misses |

The new scanner records the directory in both Rust trials. For an explicit missing target it [compares registration time to the directory safe time](https://github.com/web-infra-dev/rspack/blob/f939a4ce6ddd1089ec25c49cda4dd4cdf78e0364/crates/rspack_watcher/src/directory_watcher.rs#L542-L555), which [comes from its birth time during the initial scan](https://github.com/web-infra-dev/rspack/blob/f939a4ce6ddd1089ec25c49cda4dd4cdf78e0364/crates/rspack_watcher/src/directory_watcher.rs#L398-L405). The [legacy backfill](https://github.com/web-infra-dev/rspack/blob/e903db44117e602124a33cdf3220ceacbc3ed876/crates/rspack_watcher/src/scanner.rs#L128-L142) checks the target's mtime.

On the integrated compiler the rename leaves the bundle at MISSING for the full two-second observation interval. An edit to the entry then changes it to NEW without touching the directory again. Creating the directory from scratch or publishing by rename after watch registration both trigger an automatic rebuild. Watchpack also misses the pre-registration rename. [Compiler results](https://github.com/stormslowly/rspack/actions/runs/47603582174/job/145937080343)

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
node compiler.cjs native fresh NEW
node compiler.cjs native rename NEW
export RSPACK_BINDING="$PWD/.wired-binding/rspack.linux-x64-gnu.node"
export NAPI_RS_NATIVE_LIBRARY_PATH="$RSPACK_BINDING"
node compiler.cjs native fresh NEW
node compiler.cjs native rename MISSING
node compiler.cjs native live NEW
node compiler.cjs watchpack rename MISSING
```

The [PR build](https://github.com/web-infra-dev/rspack/actions/runs/47601106083/job/145929420130) used merge 1336e95a86946a66e636675c92b9a83e93a46bb6 with parents 5a3567bb9fe113882d4552693c9094ec4c906061 and f939a4ce6ddd1089ec25c49cda4dd4cdf78e0364. The [integration build](https://github.com/web-infra-dev/rspack/actions/runs/47601140804/job/145930029438) used merge 77ad013c2cc63900fb8f3251d5c2a7c58a2bbdf9 with parents 1336e95a86946a66e636675c92b9a83e93a46bb6 and 6a028c7927cea1e1a8c7eea30af8e8c122d81f39.
