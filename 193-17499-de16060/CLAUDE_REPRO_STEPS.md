# A write inside an ignored output directory triggers a context change

Watch only `ctx` with `follow_symlinks: true` and the regular expression `/\/dist$/`. The existing directory symlink `ctx/link` points to `outside`. Both revisions include `ctx/link/entry.js` in the initial snapshot and skip the entire `ctx/link/dist` directory.

1. Edit `ctx/source.js` and wait for the aggregate callback and 400 ms of quiet.
2. Overwrite the existing `outside/dist/bundle.js`. Record raw and aggregate callbacks for 1.5 seconds.
3. Edit `ctx/source.js` again to check the watcher is still active.

The output write should stay silent. On the merge base it does. On the PR it reports `ctx/link/dist/bundle.js` and includes `ctx` in the aggregate, so emitting a bundle can trigger another build. Both control edits work. The base misses external directory edits in general. A separate Watchpack 2.6.4 check with the same layout and expression ignored the output and reported both source and linked entry edits.

The [recursive watch](https://github.com/web-infra-dev/rspack/blob/de160600e80147a9b42843f5c405b180cdae2d77/crates/rspack_watcher/src/disk_watcher.rs#L239) delivers descendants of directories skipped during scanning. The [disk filter](https://github.com/web-infra-dev/rspack/blob/de160600e80147a9b42843f5c405b180cdae2d77/crates/rspack_watcher/src/events/mod.rs#L78) checks the file path itself. The anchored expression matches the directory only. A glob such as `**/dist` also matches descendants and does not exercise this case.

## Reproduce

Use two clean Rspack worktrees on macOS. Set `BASE` to the absolute path at `defa84945d38c42d490c5c5a1f1a22ed4e5299b6` and `HEAD_TREE` to the path at [#17499](https://github.com/web-infra-dev/rspack/pull/17499) commit `de160600e80147a9b42843f5c405b180cdae2d77`. Run from this case directory.

```sh
set -eu
for tree in "$BASE" "$HEAD_TREE"; do
  mkdir -p "$tree/crates/rspack_watcher/examples"
  cp ignored_dir.rs "$tree/crates/rspack_watcher/examples/"
  (cd "$tree" && git rev-parse HEAD && CARGO_TARGET_DIR="$tree/target" CARGO_PROFILE_DEV_DEBUG=0 cargo build --locked -p rspack_watcher --example ignored_dir)
done
node verify.mjs "$BASE/target/debug/examples/ignored_dir" "$HEAD_TREE/target/debug/examples/ignored_dir"
```

Verified three times with the default macOS analyzer on macOS 27.0 arm64, Node.js 26.5.1 and rustc 1.102.0-nightly (8eb778d04 2026-11-12). The verifier asserts the observed difference. After a fix both binaries should produce the merge-base results for this input.
