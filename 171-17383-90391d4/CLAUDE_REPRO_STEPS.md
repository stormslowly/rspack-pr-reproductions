# An ignored symlink target prevents the next watch cycle from starting

Watch only `ctx/` with `follow_symlinks: true` and an absolute ignore pattern for
the sibling directory `external/`. The context contains an ordinary `index.js`
and a symlink `config.json -> ../external/config.json` (an absolute target in
the example). A process with directory search permission can read this known
file through the link even when it cannot enumerate the directory. The example
checks both conditions.

Edit `ctx/index.js`, pause after the aggregated change as the JS adapter does,
and call `watch()` with empty dependency deltas. Edit `index.js` again.
Both edits should report the context. No access to directory listings in the
ignored subtree should be required.

| Revision | External directory | First edit | Rewatch | Second edit |
| --- | --- | --- | --- | --- |
| Base `32fd21f919f0ee129a237251a809c6c326ba0032` | Readable or search-only | Delivered | OK | Delivered |
| Head `90391d46fbb94496f1f7c08be8e680c04763c3fd` | Readable | Delivered | OK | Delivered |
| Same head | Search-only (0111) | Delivered | Permission denied (os error 13) on external | No aggregate |

The first scan [registers external parents](https://github.com/web-infra-dev/rspack/blob/90391d46fbb94496f1f7c08be8e680c04763c3fd/crates/rspack_watcher/src/scan/mod.rs#L299-L311)
through a [best-effort watch](https://github.com/web-infra-dev/rspack/blob/90391d46fbb94496f1f7c08be8e680c04763c3fd/crates/rspack_watcher/src/disk_watcher.rs#L198-L221).
The [next registration](https://github.com/web-infra-dev/rspack/blob/90391d46fbb94496f1f7c08be8e680c04763c3fd/crates/rspack_watcher/src/lib.rs#L526-L535)
requires all indexed target parents, including the ignored one. The error
[returns before the executor resumes](https://github.com/web-infra-dev/rspack/blob/90391d46fbb94496f1f7c08be8e680c04763c3fd/crates/rspack_watcher/src/lib.rs#L457-L470).
The [target ignore check](https://github.com/web-infra-dev/rspack/blob/90391d46fbb94496f1f7c08be8e680c04763c3fd/crates/rspack_watcher/src/trigger.rs#L61-L66)
only runs during event delivery.

## Run

Use a non-root Linux account and two Rspack worktrees at the exact revisions
above. Set `BASE` and `HEAD_TREE` to their absolute paths. Run from this case
directory. Verified three times on Linux x86-64 with rustc 1.102.0-nightly
(8eb778d04), Node.js 22.16.0 and notify 9.0.0 on both sides. The verifier
expects the regression, using a 450 ms observation window for a 40 ms aggregate
timeout. It also checks a readable-directory control on each revision.

```bash
set -e
case_dir="$PWD"
for tree in "$BASE" "$HEAD_TREE"; do
  (
    cd "$tree"
    mkdir -p crates/rspack_watcher_testing/examples
    cp "$case_dir/ignored_link.rs" crates/rspack_watcher_testing/examples/
    CARGO_TARGET_DIR="$tree/target" cargo build --locked -p rspack_watcher_testing --example ignored_link
  )
done
node verify.mjs "$BASE/target/debug/examples/ignored_link" "$HEAD_TREE/target/debug/examples/ignored_link"
```
