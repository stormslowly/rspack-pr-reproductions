# Watch registration misses changes after a directory context is removed

A loader watches `inputs/` as a context and `inputs/keep.txt` as a file. One rebuild drops the context and keeps the file. On a later build the loader reads `inputs/setting.txt` (or finds it absent) and adds a file or missing dependency. A separate driver edits or creates the settings file after the loader's read and before the build finishes registering its dependencies.

The compiler fixture uses real entry edits to produce three registrations. It asserts that `keep.txt` is retained in every round, the context is removed before the settings dependency is registered, and the settings file's on-disk mtime is later than the build start. The counterfactual keeps the exact same three-build sequence and write timing but never subscribes to the directory as a context. All names use the same spelling throughout.

| Subscription history and write | Watchpack 2.6.4 | #17035 public watcher | #17051 public watcher |
| --- | --- | --- | --- |
| Sibling file only, settings file edited | NEW | NEW | NEW |
| Context removed and sibling file retained, settings file edited | NEW | NEW | OLD |
| Sibling file only, settings file created | NEW | NEW | NEW |
| Context removed and sibling file retained, settings file created | NEW | NEW | MISSING |

Values come from the emitted CommonJS bundle, checked after a quiet period and before another edit. All runs emit `CONTROL` after a subsequent real write.

At [context removal](https://github.com/web-infra-dev/rspack/blob/5644a10baa0447207cd470588df4cd470ad07563/crates/rspack_watcher/src/watcher_manager.rs#L541-L552), the parent watcher survives because it still owns `keep.txt`. It [clears sibling records and sets a flag](https://github.com/web-infra-dev/rspack/blob/5644a10baa0447207cd470588df4cd470ad07563/crates/rspack_watcher/src/directory_watcher.rs#L439-L450). The downstream [event filter](https://github.com/web-infra-dev/rspack/blob/de4c04ddad96f95927c3c79c48eb6f582b29359e/crates/rspack_watcher/src/events.rs#L333-L345) uses that flag to skip unregistered siblings. When a later build [attaches the new dependency](https://github.com/web-infra-dev/rspack/blob/5644a10baa0447207cd470588df4cd470ad07563/crates/rspack_watcher/src/watcher_manager.rs#L747-L763), the directory has finished its initial scan, so registration requests no scan and its cache has no change to report.

## Reproduce on Linux

Use a local inotify-enabled filesystem and Node.js 22. Keep clean Rspack worktrees at the merge base, PR head, and downstream head. From this case directory run:

```sh
repo="$HOME/git/rspack"
export RSPACK_BASE="$repo/.codex/worktrees/review-17035-base"
export RSPACK_HEAD="$repo/.codex/worktrees/review-17035-5644a10"
export RSPACK_WIRED="$repo/.codex/worktrees/review-17051-de4c04d"
git -C "$repo" fetch origin 5644a10baa0447207cd470588df4cd470ad07563 de4c04ddad96f95927c3c79c48eb6f582b29359e
git -C "$repo" worktree add --detach "$RSPACK_BASE" 73d3116be8b82cd9b7ab363004f973ec56577757
git -C "$repo" worktree add --detach "$RSPACK_HEAD" 5644a10baa0447207cd470588df4cd470ad07563
git -C "$repo" worktree add --detach "$RSPACK_WIRED" de4c04ddad96f95927c3c79c48eb6f582b29359e
npm install --prefix .compiler --no-save --package-lock=false --ignore-scripts @rspack/core@2.3.6
export RSPACK_CORE="$PWD/.compiler/node_modules/@rspack/core"
export CARGO_PROFILE_DEV_DEBUG=0 CARGO_INCREMENTAL=0
node verify.mjs
```

Existing worktrees at these commits can be reused. The verifier runs four real Watchpack compiler controls. It then builds temporary Rust examples at the exact revisions. The public watcher probes check whether the gap write reaches an aggregate and verify that a later real edit is delivered. The scan-engine probe inspects the demoted watcher's state and asserts that registering the dependency returns neither a scan request nor an event.

## Compare the actual native bundles

The [#17035 native binding](https://github.com/web-infra-dev/rspack/actions/runs/47408986852/job/145307392546) was built at merge `e676a6ca9ad2e94a11738de9984c56932c67eabe` (parents `e903db44117e602124a33cdf3220ceacbc3ed876` and `5644a10baa0447207cd470588df4cd470ad07563`). The [downstream native binding](https://github.com/web-infra-dev/rspack/actions/runs/47409048037/job/145307590214) was built at merge `bd0ecc82b3ddd4870a608e13ddd0f71979ed9c5c` (parents `e676a6ca9ad2e94a11738de9984c56932c67eabe` and `de4c04ddad96f95927c3c79c48eb6f582b29359e`). For each CI merge the production watcher sources match the corresponding PR head.

```sh
gh run download 47408986852 -R web-infra-dev/rspack -n bindings-x86_64-unknown-linux-gnu -D .head-binding
gh run download 47409048037 -R web-infra-dev/rspack -n bindings-x86_64-unknown-linux-gnu -D .wired-binding
export RSPACK_BINDING="$PWD/.head-binding/rspack.linux-x64-gnu.node" NAPI_RS_NATIVE_LIBRARY_PATH="$PWD/.head-binding/rspack.linux-x64-gnu.node"
node compiler.cjs native demote NEW
node compiler.cjs native demote-missing NEW
export RSPACK_BINDING="$PWD/.wired-binding/rspack.linux-x64-gnu.node" NAPI_RS_NATIVE_LIBRARY_PATH="$PWD/.wired-binding/rspack.linux-x64-gnu.node"
node compiler.cjs native ordinary NEW
node compiler.cjs native ordinary-missing NEW
node compiler.cjs native demote OLD
node compiler.cjs native demote-missing MISSING
```
