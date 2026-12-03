# A recovery scan reports a newly subscribed file as removed

An absent context directory is restored by rename while a rebuild is running. Its recovery scan has already read the directory when the build writes and reads `generated/new.js`, adds it as an explicit file dependency, and re-arms the watcher. The outstanding scan compares the earlier listing with the current subscriptions and reports the existing file as removed. Watchpack and the previous scan implementation leave it alone.

## Inputs and observations

1. Watch an absent `generated/` directory and an existing `switch.js`. Edit `switch.js` and wait for its aggregate to start the next build.
2. Move a prepared directory containing `scan-marker` into `generated/`. Hold its marker check after the recovery scan has read the directory listing.
3. Create `generated/new.js` and add it to the next registration while retaining the context. Release the check and record remove callbacks for this path while it is still on disk.
4. Edit and delete the file as delivery controls. Both operations should be observed.

| Linux implementation | False removals | Later edit and deletion |
| --- | ---: | --- |
| Watchpack 2.6.4, public watcher | 0 | observed |
| Merge base `73d3116be8`, public FsWatcher | 0 | observed |
| PR #17035 `a8ab309451`, public FsWatcher (legacy scanner) | 0 | observed |
| Previous PR head `5667cf0a4c`, recovery scan | 0 | observed |
| PR #17035 `a8ab309451`, recovery scan | 1 | observed |
| Downstream #17051 `549a738e8a`, public FsWatcher | 1 | observed |

The Rust public comparisons use real OS events and an async ignore predicate that returns false. The narrower scan comparison inspects the scanner's returned event directly. The Watchpack control holds a real `graceful-fs.lstat` callback and registers the next Watchpack instance before closing the previous one. The control and native comparisons use the same on-disk changes.

[Current missing-target loop](https://github.com/web-infra-dev/rspack/blob/a8ab309451ac21ffdfc876118431204fa86d2d92/crates/rspack_watcher/src/scan/directory.rs#L251-L265) · [Previous loop over targets captured at scan start](https://github.com/web-infra-dev/rspack/blob/5667cf0a4c1676edda0296db23755a3638007b85/crates/rspack_watcher/src/scan/nested.rs#L270-L277)

## Run on Linux

Use Node.js 22, a local filesystem with inotify, and each checkout's pinned Rust toolchain. From this case directory, run:

```sh
repo="$HOME/git/rspack"
export RSPACK_BASE="$repo/.codex/worktrees/review-17035-base"
export RSPACK_HEAD="$repo/.codex/worktrees/review-17035-a8ab309"
export RSPACK_PREVIOUS="$repo/.codex/worktrees/review-17035-5667cf0"
export RSPACK_WIRED="$repo/.codex/worktrees/review-17051-549a738"
git -C "$repo" fetch origin a8ab309451ac21ffdfc876118431204fa86d2d92 549a738e8a1b46f8364a0a74837e20666e7d075b
git -C "$repo" worktree add --detach "$RSPACK_BASE" 73d3116be8b82cd9b7ab363004f973ec56577757
git -C "$repo" worktree add --detach "$RSPACK_HEAD" a8ab309451ac21ffdfc876118431204fa86d2d92
git -C "$repo" worktree add --detach "$RSPACK_PREVIOUS" 5667cf0a4c1676edda0296db23755a3638007b85
git -C "$repo" worktree add --detach "$RSPACK_WIRED" 549a738e8a1b46f8364a0a74837e20666e7d075b
npm install --prefix .probe-deps --no-save --package-lock=false --ignore-scripts watchpack@2.6.4
export WATCHPACK_ROOT="$PWD/.probe-deps/node_modules/watchpack"
export CARGO_PROFILE_DEV_DEBUG=0 CARGO_INCREMENTAL=0
node verify.mjs
```

Reuse any clean checkout already on the corresponding commit. The verifier checks the revisions and runs temporary examples in the watcher crate.

## Real compiler watch on macOS arm64

The loader adds the generated file to a new compilation following a real edit to the entry. The ignore predicate accepts all entries and slows down checks on 420 marker files long enough for the rebuild to finish and register its new dependencies. A listener on the public `compiler.watchFileSystem.watcher` surface counts `remove` notifications for which the file still exists. Watchpack emits zero and the downstream native watcher emits one. Both bundles export the generated contents and both pick up a subsequent real edit.

The two compiler runs use `@rspack/core@2.3.6` and the same native binary from [CI job 144432450726](https://github.com/web-infra-dev/rspack/actions/runs/47156555188/job/144432450726). The build used merge commit `42666b49f8e8591a6f9a37593c2e5e5c4b889638`, with parents `244d9c9fa75ea47e157f02222848b87061e6c7b8` and `549a738e8a1b46f8364a0a74837e20666e7d075b`. Its watcher source matches the downstream head.

```sh
gh run download 47156555188 -R web-infra-dev/rspack -n bindings-aarch64-apple-darwin -D .probe-binding
npm install --prefix .compiler --no-save --package-lock=false --ignore-scripts @rspack/core@2.3.6
export RSPACK_CORE="$PWD/.compiler/node_modules/@rspack/core"
export RSPACK_BINDING="$PWD/.probe-binding/rspack.darwin-arm64.node"
export NAPI_RS_NATIVE_LIBRARY_PATH="$RSPACK_BINDING"
node compiler.cjs watchpack 0
node compiler.cjs native 1
```
