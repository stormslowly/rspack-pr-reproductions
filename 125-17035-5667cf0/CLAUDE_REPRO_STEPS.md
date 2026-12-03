# Adding the parent context replays the retained file's previous change

A plugin or loader starts watching a directory in the build triggered by an edit to a file it already watched. The second registration retains the file, adds its parent directory, and uses the later build start time. There are no file edits between the two registrations. The fresh directory subscription should stay quiet until a real edit.

The Rust verifier uses two explicit watch times so the file's mtime is safely between them, even on filesystems with coarse timestamps. The first registration reports the file, the consumer pauses, and the second registration adds just the directory. At the end the verifier edits the file to confirm the new registration still delivers events. The Watchpack control uses the same options object for both registrations and installs the new watcher before closing the old one, as Rspack's NodeWatchFileSystem does.

| Implementation | Replays of the retained file in the second registration | Subsequent real edit |
| --- | ---: | --- |
| Watchpack 2.6.4, public aggregated callback | 0 | delivered |
| Rspack merge base `73d3116be8`, public FsWatcher | 0 | delivered |
| PR #17035 `5667cf0a4c`, public FsWatcher | 0 | delivered |
| PR #17035 `5667cf0a4c`, new scan engine | 1 | detected |
| PR #17051 `7a745cb699`, public FsWatcher using that engine | 1 | delivered |

The [context scan](https://github.com/web-infra-dev/rspack/blob/5667cf0a4c1676edda0296db23755a3638007b85/crates/rspack_watcher/src/scan/nested.rs#L176-L189) takes the earlier of the existing file subscription's start and the new context's start. The [initial-pass file check](https://github.com/web-infra-dev/rspack/blob/5667cf0a4c1676edda0296db23755a3638007b85/crates/rspack_watcher/src/scan/apply.rs#L122-L139) then emits the already-reported mtime.

## Run on Linux

Use Node.js 22 and each checkout's pinned Rust toolchain. From the case directory run the following with your Rspack clone path:

```sh
repo="$HOME/git/rspack"
export RSPACK_BASE="$repo/.codex/worktrees/review-17035-base"
export RSPACK_HEAD="$repo/.codex/worktrees/review-17035-5667cf0"
export RSPACK_WIRED="$repo/.codex/worktrees/review-17051-7a745cb"
git -C "$repo" fetch origin 5667cf0a4c1676edda0296db23755a3638007b85 7a745cb6998cc06da36a87565a286f7bef2e3779
git -C "$repo" worktree add --detach "$RSPACK_BASE" 73d3116be8b82cd9b7ab363004f973ec56577757
git -C "$repo" worktree add --detach "$RSPACK_HEAD" 5667cf0a4c1676edda0296db23755a3638007b85
git -C "$repo" worktree add --detach "$RSPACK_WIRED" 7a745cb6998cc06da36a87565a286f7bef2e3779
npm install --prefix .probe-deps --no-save --package-lock=false --ignore-scripts watchpack@2.6.4
export WATCHPACK_ROOT="$PWD/.probe-deps/node_modules/watchpack"
export CARGO_PROFILE_DEV_DEBUG=0 CARGO_INCREMENTAL=0
node verify.mjs
```

Existing clean worktrees can be reused. The verifier checks the revisions and compiles only a temporary example in the watcher crate for each mode.

## Real compiler watch

A loader starts watching its containing directory on the build triggered by the only edit to `catalog/entry.js`. On Linux x64 with Node 22, `@rspack/core@2.3.6`, and the same binding in both runs, Watchpack finished after two builds. The native watcher built three times. Its third build listed `catalog/entry.js` in `compiler.modifiedFiles` again with the same mtime. Both runs emitted the edited contents. The native binding came from [the downstream Linux CI job](https://github.com/web-infra-dev/rspack/actions/runs/47082148564/job/144168999544). That job checked out merge commit `66cddc24f98f899db87443778b113173eca591b5` (parents `b495793e14afb14e5afe47e96742478d6b4a0421` and `7a745cb6998cc06da36a87565a286f7bef2e3779`). The production watcher source matches the downstream head. The Rust verifier above also exercises each exact PR commit.

```sh
gh run download 47082148564 -R web-infra-dev/rspack -n bindings-x86_64-unknown-linux-gnu -D .probe-binding
npm install --prefix .compiler --no-save --package-lock=false --ignore-scripts @rspack/core@2.3.6
export RSPACK_CORE="$PWD/.compiler/node_modules/@rspack/core"
export RSPACK_BINDING="$PWD/.probe-binding/rspack.linux-x64-gnu.node"
export NAPI_RS_NATIVE_LIBRARY_PATH="$RSPACK_BINDING"
node compiler.cjs watchpack
node compiler.cjs native
```
