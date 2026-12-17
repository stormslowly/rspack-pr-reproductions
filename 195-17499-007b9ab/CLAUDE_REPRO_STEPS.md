# One compiler's directory links prevent another watcher from starting

On macOS, start two native watchers in one process. Watcher A follows symlinks and watches a directory with 20 existing symlinks to distinct external packages. Watcher B uses default options and watches a different directory containing one regular source file.

1. Set the child process file descriptor limit to 256. The verifier does this without changing the parent shell.
2. Start A and confirm that writing an ordinary source file triggers its aggregate callback. Keep A running.
3. Start B. Check for a synchronous registration error in the aggregate handler. If B starts, edit its source file and require a change for B's directory.

Both watchers should start. In the failing run the second watcher reports `OS file watch limit reached.` through `on_error` before any edit in B. This is a registration failure, not a timeout.

| File limit | Links in A | Merge base, watcher B | PR head, watcher B |
| --- | --- | --- | --- |
| 256 | 19 | change | change |
| 256 | 20 | change | MaxFilesWatch |
| 512 | 20 | change | change |

[notify 9.0.0 shares the count across all streams in a process](https://github.com/notify-rs/notify/blob/7edda71990a9c7f05c3e5e64cf873e1f0652d858/notify/src/fsevent.rs#L125-L158). Its [limit](https://github.com/notify-rs/notify/blob/7edda71990a9c7f05c3e5e64cf873e1f0652d858/notify/src/fsevent.rs#L981-L988) is 21 roots at 256. A's root and 20 supplementary watches fill all 21. [watch_primary](https://github.com/web-infra-dev/rspack/blob/007b9abcf37f99c717a9f1d487b640040445a9a3/crates/rspack_watcher/src/disk_watcher.rs#L239-L249) only defers links belonging to the requesting watcher. B has none. [Case 194](../194-17499-de16060/CLAUDE_REPRO_STEPS.md) covers a single watcher's file link and passes on this revision.

[MultiCompiler](https://github.com/web-infra-dev/rspack/blob/007b9abcf37f99c717a9f1d487b640040445a9a3/packages/rspack/src/MultiCompiler.ts#L532-L544) can start separate compiler watches, each with its own [native watcher](https://github.com/web-infra-dev/rspack/blob/007b9abcf37f99c717a9f1d487b640040445a9a3/packages/rspack/src/NativeWatchFileSystem.ts#L422-L436). This probe exercises the public Rust watcher API directly. It does not run the JS compiler.

## Reproduce

Use two clean Rspack worktrees on macOS. Set `BASE` to the absolute path at `defa84945d38c42d490c5c5a1f1a22ed4e5299b6` and `HEAD_TREE` to the path at [#17499](https://github.com/web-infra-dev/rspack/pull/17499) commit `007b9abcf37f99c717a9f1d487b640040445a9a3`. Run from this directory.

```sh
set -eu
for tree in "$BASE" "$HEAD_TREE"; do
  mkdir -p "$tree/crates/rspack_watcher/examples"
  cp two_watchers.rs "$tree/crates/rspack_watcher/examples/"
  (cd "$tree" && git rev-parse HEAD && CARGO_TARGET_DIR="$tree/target" CARGO_PROFILE_DEV_DEBUG=0 cargo build --locked -p rspack_watcher --example two_watchers)
done
node verify.mjs "$BASE/target/debug/examples/two_watchers" "$HEAD_TREE/target/debug/examples/two_watchers"
```

Verified three times using the default macOS analyzer on macOS 27.0 arm64, Node.js 26.5.1 and rustc 1.102.0-nightly (8eb778d04 2026-11-12). The verifier asserts the observed difference. After a fix all six runs should report `second=changed`.
