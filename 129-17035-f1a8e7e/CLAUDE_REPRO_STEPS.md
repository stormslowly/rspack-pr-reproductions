# A write after a loader reads a dependency is missed on watch registration

The loader reads a settings file, declares it using `addDependency`, and waits. A separate driver changes the file from `OLD` to `NEW` before allowing the loader to finish. An optional-input variant calls `addMissingDependency` when the settings file does not exist and the driver creates it in the same window. The compiler should notice the write when it registers the dependencies and replace the stale bundle.

The fixture uses real file timestamps, logs the watch start and file mtime, and asserts the mtime is later than the start. It inspects the emitted CommonJS bundle after a 1.2 s quiet period. A subsequent real write must update every bundle to `CONTROL`. No file events are injected. For a previously watched parent, the first build subscribes to a sibling file and an edit to the entry triggers the build that reads the settings.

| Parent directory and requested dependency | Watchpack 2.6.4 | #17035 public native (legacy) | #17051 public native (new scanner) |
| --- | --- | --- | --- |
| First subscription in the directory, existing file edited | NEW | NEW | OLD |
| First subscription in the directory, missing file created | NEW | NEW | NEW |
| Already watching a sibling, existing file edited | NEW | NEW | OLD |
| Already watching a sibling, missing file created | NEW | NEW | MISSING |

The Rust verifier covers the merge base `73d3116be8`, previous PR head `5aa1d036ee`, head `f1a8e7ef54` and downstream `ee7f5da08e`. All four changes are reported by the merge-base public watcher, the previous scanner and the current PR's public legacy watcher. The head scanner and downstream public watcher report only the creation on the first subscription in a directory.

On a fresh directory, registration [seeds the file timestamp](https://github.com/web-infra-dev/rspack/blob/f1a8e7ef543f62c1ca76b1623870e959995e747f/crates/rspack_watcher/src/subscriptions.rs#L253-L269). The [initial scan sees an equal timestamp](https://github.com/web-infra-dev/rspack/blob/f1a8e7ef543f62c1ca76b1623870e959995e747f/crates/rspack_watcher/src/directory_watcher.rs#L491-L510) and returns before comparing the safe time to the watch start. On an already scanned directory, [attaching a new path](https://github.com/web-infra-dev/rspack/blob/f1a8e7ef543f62c1ca76b1623870e959995e747f/crates/rspack_watcher/src/watcher_manager.rs#L730-L750) consults cached entries and schedules no initial scan. The edit or creation can then go unreported even for a missing dependency.

## Run on Linux x64

Use Node.js 22, the Rust toolchain pinned by the checkout, and a local filesystem with inotify. Run these commands in the case directory, using existing clean worktrees if available:

```sh
repo="$HOME/git/rspack"
export RSPACK_BASE="$repo/.codex/worktrees/review-17035-base"
export RSPACK_PREVIOUS="$repo/.codex/worktrees/review-17035-5aa1d03"
export RSPACK_HEAD="$repo/.codex/worktrees/review-17035-f1a8e7e"
export RSPACK_WIRED="$repo/.codex/worktrees/review-17051-ee7f5da"
git -C "$repo" fetch origin f1a8e7ef543f62c1ca76b1623870e959995e747f ee7f5da08e204b63b76ec4b725c3eabe206cb30c
git -C "$repo" worktree add --detach "$RSPACK_BASE" 73d3116be8b82cd9b7ab363004f973ec56577757
git -C "$repo" worktree add --detach "$RSPACK_PREVIOUS" 5aa1d036ee1d016f98ec26521bf4722e9151e41b
git -C "$repo" worktree add --detach "$RSPACK_HEAD" f1a8e7ef543f62c1ca76b1623870e959995e747f
git -C "$repo" worktree add --detach "$RSPACK_WIRED" ee7f5da08e204b63b76ec4b725c3eabe206cb30c
npm install --prefix .compiler --no-save --package-lock=false --ignore-scripts @rspack/core@2.3.6
export RSPACK_CORE="$PWD/.compiler/node_modules/@rspack/core"
export CARGO_PROFILE_DEV_DEBUG=0 CARGO_INCREMENTAL=0
node verify.mjs
```

The verifier runs the four real compiler controls with Watchpack and temporary watcher examples at the specified revisions. To observe the native compiler output on both integration points with the same JS:

```sh
gh run download 47246907472 -R web-infra-dev/rspack -n bindings-x86_64-unknown-linux-gnu -D .head-binding
gh run download 47247494388 -R web-infra-dev/rspack -n bindings-x86_64-unknown-linux-gnu -D .wired-binding
export RSPACK_BINDING="$PWD/.head-binding/rspack.linux-x64-gnu.node" NAPI_RS_NATIVE_LIBRARY_PATH="$PWD/.head-binding/rspack.linux-x64-gnu.node"
for scenario in first later first-missing later-missing; do node compiler.cjs native "$scenario" NEW; done
export RSPACK_BINDING="$PWD/.wired-binding/rspack.linux-x64-gnu.node" NAPI_RS_NATIVE_LIBRARY_PATH="$PWD/.wired-binding/rspack.linux-x64-gnu.node"
node compiler.cjs native first OLD
node compiler.cjs native later OLD
node compiler.cjs native first-missing NEW
node compiler.cjs native later-missing MISSING
```

The [#17035 CI job](https://github.com/web-infra-dev/rspack/actions/runs/47246907472/job/144752599619) built merge `6a6e19afbd7bdf1d0149af1b21129c888e954bda` with parents `d5323d452b3112240f700e6d4850f370dd3a8054` and `f1a8e7ef543f62c1ca76b1623870e959995e747f`. The [#17051 CI job](https://github.com/web-infra-dev/rspack/actions/runs/47247494388/job/144754847247) built merge `3af7714856f1d0b1b20b07f884c39d04a91cd8cf` with parents `6a6e19afbd7bdf1d0149af1b21129c888e954bda` and `ee7f5da08e204b63b76ec4b725c3eabe206cb30c`. The production watcher sources match the respective PR heads.
