# An injected change through a fixed package symlink no longer reaches the subscriber

On Linux, subscribe to the absolute path `linked-package/virtual.js` in `files` with `follow_symlinks` enabled. The directory symlink `linked-package -> package` stays fixed. The last path component is virtual and has no disk entry. After draining registration events, the probe calls the public Rust `FsWatcher::trigger_event` with `Change` on the original subscription path. It then repeats with the physical spelling. There are no disk writes during either observation window.

The expected result of injecting the logical path is an invalidation for the subscription. The probe counts either a change or a removal for that exact logical key. An absent disk entry can be classified as a removal by the existing watcher.

| Revision | Inject logical path | Inject physical spelling |
| --- | --- | --- |
| Merge base `c70645e8e46a80870de40069262eb893dc56ecaf` | Invalidated | Quiet |
| PR head `e3da3328a772a72770d263a32be91e4d5fe2b9cf` | Quiet | Invalidated logical key |

The real-path control exercises the same subscription and handler. The regression is the loss of an existing logical-path notification. The native branch of [VirtualModulesPlugin](https://github.com/web-infra-dev/rspack/blob/e3da3328a772a72770d263a32be91e4d5fe2b9cf/packages/rspack/src/VirtualModulesPlugin.ts#L74-L81) uses explicit change notification. This probe exercises the underlying watcher API directly.

## Run

Use separate clean Rspack worktrees at the two commits above, Rust nightly-2026-11-13 and Node.js (verified on Linux with 22.16.0). In this directory run:

```sh
export RSPACK_BASE=/absolute/path/to/merge-base-worktree
export RSPACK_HEAD=/absolute/path/to/pr-head-worktree
node verify.mjs
```

The driver builds and runs the same probe with each worktree's own watcher in separate Cargo target directories. It verifies the callback results and removes the temporary test source.
