# A missing dependency promoted to a file receives a false remove during directory recovery

The loader initially calls `addMissingDependency("generated/new.js")`. On the next build, the missing directory is restored, the file is generated, and the loader reads it and calls `addDependency()` for the same path. Directory recovery had already read the listing before the file was written. A listener receives `remove` even though the file is still on disk.

[Case 127](../127-17035-a8ab309/CLAUDE_REPRO_STEPS.md) covers the same timing with a previously unregistered path. That case passes on this revision. This case reuses its fixture and changes the two registrations to model the missing-to-file transition. The compiler probe checks the actual missing and file dependency sets. The verification script applies the [fixture changes](missing-to-file.patch) to a temporary copy of case 127.

| Implementation | False removals while the file exists | Subsequent edit and deletion |
| --- | ---: | --- |
| Watchpack 2.6.4 | 0 | delivered |
| Merge base `73d3116be8`, public watcher | 0 | delivered |
| PR #17035 `5aa1d036ee`, public watcher using the legacy scanner | 0 | delivered |
| Previous head `a8ab309451`, new scanner | 1 | detected |
| PR #17035 `5aa1d036ee`, new scanner | 1 | detected |
| PR #17051 `610a1d459c`, public watcher using the new scanner | 1 | delivered |

At scan start, the [snapshot](https://github.com/web-infra-dev/rspack/blob/5aa1d036ee1d016f98ec26521bf4722e9151e41b/crates/rspack_watcher/src/scan/mod.rs#L149-L161) includes the keys of missing subscriptions along with file subscriptions. At completion, the [removal check](https://github.com/web-infra-dev/rspack/blob/5aa1d036ee1d016f98ec26521bf4722e9151e41b/crates/rspack_watcher/src/scan/directory.rs#L256-L270) examines the current subscription kind. The old directory listing cannot establish absence for the file subscription added in between.

## Run on Linux

Use a local filesystem with inotify, Node.js 22 and each Rspack checkout's pinned Rust toolchain. Keep this directory next to case 127 in the reproductions repository. From this directory:

```sh
repo="$HOME/git/rspack"
export RSPACK_BASE="$repo/.codex/worktrees/review-17035-base"
export RSPACK_HEAD="$repo/.codex/worktrees/review-17035-5aa1d03"
export RSPACK_PREVIOUS="$repo/.codex/worktrees/review-17035-a8ab309"
export RSPACK_WIRED="$repo/.codex/worktrees/review-17051-610a1d4"
git -C "$repo" fetch origin 5aa1d036ee1d016f98ec26521bf4722e9151e41b 610a1d459ce8091ba704a42e8eebb24692497d2e
git -C "$repo" worktree add --detach "$RSPACK_BASE" 73d3116be8b82cd9b7ab363004f973ec56577757
git -C "$repo" worktree add --detach "$RSPACK_HEAD" 5aa1d036ee1d016f98ec26521bf4722e9151e41b
git -C "$repo" worktree add --detach "$RSPACK_PREVIOUS" a8ab309451ac21ffdfc876118431204fa86d2d92
git -C "$repo" worktree add --detach "$RSPACK_WIRED" 610a1d459ce8091ba704a42e8eebb24692497d2e
npm install --prefix .probe-deps --no-save --package-lock=false --ignore-scripts watchpack@2.6.4
export WATCHPACK_ROOT="$PWD/.probe-deps/node_modules/watchpack"
export CARGO_PROFILE_DEV_DEBUG=0 CARGO_INCREMENTAL=0
node verify.mjs
```

Existing clean worktrees at these commits can be reused. The verifier checks the exact revisions and runs only temporary watcher examples for the Rust comparisons.

## Real compiler watch

On macOS arm64, a real edit triggers the rebuild. A slow ignore predicate accepts every entry and lets it finish registering the new dependencies while the directory recovery scan is still in progress. With the same JS package and native binding, Watchpack produces zero false remove callbacks and the downstream native watcher produces one. The generated bundle is correct in both runs, including after a subsequent edit.

The binding comes from [CI job 144540289818](https://github.com/web-infra-dev/rspack/actions/runs/47186406874/job/144540289818). CI checked out merge commit `c9ceb18986cffd233ec6c6d37546b902d67a1156`, with parents `b41325e7c620e71bb2c43c182c2cd390809d3dd2` and `610a1d459ce8091ba704a42e8eebb24692497d2e`. Its production watcher source matches that downstream head.

```sh
gh run download 47186406874 -R web-infra-dev/rspack -n bindings-aarch64-apple-darwin -D .probe-binding
npm install --prefix .compiler --no-save --package-lock=false --ignore-scripts @rspack/core@2.3.6
export RSPACK_CORE="$PWD/.compiler/node_modules/@rspack/core"
export RSPACK_BINDING="$PWD/.probe-binding/rspack.darwin-arm64.node"
export NAPI_RS_NATIVE_LIBRARY_PATH="$RSPACK_BINDING"
node verify.mjs compiler watchpack 0
node verify.mjs compiler native 1
```
