# A file symlink silences edits under an existing directory symlink on Linux

Watch only `ctx/` with `follow_symlinks: true`. Its directory symlink
`ctx/pkg -> ../outside` makes edits to `outside/b.js` visible to the context.
While the watcher is running, add `ctx/entry.js -> ../outside/a.js` (the
fixture uses absolute link targets). This should preserve coverage of
`ctx/pkg/b.js` through the original directory link.

The example records whether the public Rust `FsWatcher` reports `ctx` in
the aggregated changes within 500 ms of each operation (40 ms aggregation).
The last edit follows another `watch()` with empty dependency deltas.

| Revision | Edit b | Add entry link | Edit b again | Edit a | Edit b after rewatch |
| --- | --- | --- | --- | --- | --- |
| Merge base `ca26edc1ec132b636668052347920007597df461` | yes | yes | yes | yes | yes |
| PR head `2ed9452444afbbeae646c872e277ff90c52bd3c5` | yes | yes | no | yes | no |

[Registering the canonical parent](https://github.com/web-infra-dev/rspack/blob/2ed9452444afbbeae646c872e277ff90c52bd3c5/crates/rspack_watcher/src/events/mod.rs#L132-L140)
reuses the inotify descriptor for `ctx/pkg`. In notify 8.2.2,
[the last registration determines the descriptor's path](https://github.com/notify-rs/notify/blob/603674a8c7b7dfa396b2cc9925f75606a18bf295/notify/src/inotify.rs#L449-L466).
[Child events now arrive under the real path](https://github.com/notify-rs/notify/blob/603674a8c7b7dfa396b2cc9925f75606a18bf295/notify/src/inotify.rs#L217-L220).
Only `outside/a.js` has a file alias. Events for `outside/b.js` no longer reach `ctx`.

## Run

On Linux x86-64, set `BASE` and `HEAD_TREE` to separate Rspack worktrees at the
two commits above. Run from this case directory with the pinned Rust toolchain.
Verified with rustc 1.102.0-nightly (8eb778d04), Node.js 22.16.0 and notify 8.2.2.
The verifier asserts the observed regression and exits successfully when reproduced.

```bash
set -e
case_dir="$PWD"
for tree in "$BASE" "$HEAD_TREE"; do
  (
    cd "$tree"
    mkdir -p crates/rspack_watcher_testing/examples
    cp "$case_dir/context_alias.rs" crates/rspack_watcher_testing/examples/
    CARGO_TARGET_DIR="$tree/target" cargo build --locked -p rspack_watcher_testing --example context_alias
  )
done
node verify.mjs "$BASE/target/debug/examples/context_alias" "$HEAD_TREE/target/debug/examples/context_alias"
```
