# Directory links consume the watch needed for an independent file link

Watch only `ctx` with `follow_symlinks: true`. Create 19 or 20 directory symlinks directly under it, each pointing to a different external package. A real subdirectory contains `ctx/sub/options.js`, a file symlink to a separate `config/options.js`. All links exist before the first scan.

1. Run each executable in a child shell limited to 256 open files. Wait for an ordinary source edit and a quiet interval.
2. Verify the logical options file is in the snapshot. Edit the external options file and confirm the new content through the link.
3. Observe the logical change and context aggregate for 1.5 seconds. Check another ordinary source edit.

Both callbacks should arrive for the options file. Ordinary source edits work in all runs.

| Directory links | Merge base | PR head |
| --- | --- | --- |
| 19 | both callbacks | both callbacks |
| 20 | both callbacks | neither callback |

The PR also reports both callbacks for 20 links under the original 184320 limit. The threshold depends on the process limit and other live streams.

[notify 9.0.0](https://github.com/notify-rs/notify/blob/7edda71990a9c7f05c3e5e64cf873e1f0652d858/notify/src/fsevent.rs#L587-L607) shares a [limit of one twelfth of RLIMIT_NOFILE](https://github.com/notify-rs/notify/blob/7edda71990a9c7f05c3e5e64cf873e1f0652d858/notify/src/fsevent.rs#L981-L988) across FSEvents streams. At 256, the context plus 20 [new directory watches](https://github.com/web-infra-dev/rspack/blob/de160600e80147a9b42843f5c405b180cdae2d77/crates/rspack_watcher/src/scan/mod.rs#L221-L223) use all 21 slots before the scan reaches `sub`. The subsequent [file target watch](https://github.com/web-infra-dev/rspack/blob/de160600e80147a9b42843f5c405b180cdae2d77/crates/rspack_watcher/src/disk_watcher.rs#L191-L208) can fail silently. Projects with many linked packages can lose changes to unrelated configuration files.

## Reproduce

Use two clean Rspack worktrees on macOS. Set `BASE` to the absolute path at `defa84945d38c42d490c5c5a1f1a22ed4e5299b6` and `HEAD_TREE` to the path at [#17499](https://github.com/web-infra-dev/rspack/pull/17499) commit `de160600e80147a9b42843f5c405b180cdae2d77`. Run from this case directory.

```sh
set -eu
for tree in "$BASE" "$HEAD_TREE"; do
  mkdir -p "$tree/crates/rspack_watcher/examples"
  cp link_budget.rs "$tree/crates/rspack_watcher/examples/"
  (cd "$tree" && git rev-parse HEAD && CARGO_TARGET_DIR="$tree/target" CARGO_PROFILE_DEV_DEBUG=0 cargo build --locked -p rspack_watcher --example link_budget)
done
node verify.mjs "$BASE/target/debug/examples/link_budget" "$HEAD_TREE/target/debug/examples/link_budget"
```

Verified three times with the default macOS analyzer on macOS 27.0 arm64, Node.js 26.5.1 and rustc 1.102.0-nightly (8eb778d04 2026-11-12). The verifier asserts the observed difference. After a fix both binaries should produce the merge-base results for this input.
