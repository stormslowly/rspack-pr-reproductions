# A non-ignored symlink target in a search-only external directory breaks the next Linux watch cycle

Watch only `ctx/` with `follow_symlinks: true` and default `ignored: None`
(nothing ignored). The context contains an ordinary `index.js` and a file
symlink `config.json -> ../external/config.json` (an absolute target in the
example) where `external/` has mode `0111` (search-only: the process can
resolve and read `config.json` through the symlink, but cannot enumerate or
attach an inotify watch to `external/`).

Edit `ctx/index.js`, pause after the aggregated change as the JS adapter does,
call `watch()` with empty dependency deltas, and edit `ctx/index.js` again.
Both edits should report `ctx` with no watch errors.

| Revision | External directory | Round 1 edit | Round 2 `watch()` | Round 2 edit |
| --- | --- | --- | --- | --- |
| Merge base `32fd21f919f0ee129a237251a809c6c326ba0032` | Readable or search-only (`0111`) | Delivered | OK | Delivered |
| PR head `a8803766df7ec70d7d66956bb96191bcad0a158b` | Readable | Delivered | OK | Delivered |
| PR head `a8803766df7ec70d7d66956bb96191bcad0a158b` | Search-only (`0111`) | Delivered | `Permission denied (os error 13)` on `external` | Not delivered |

Commit `a880376` added an `is_ignored_path` filter before indexing file symlink
targets (fixing case `171-17383-90391d4` for ignored targets), but left the
underlying watch-registration mismatch intact for non-ignored targets. During
the initial scan, `canonicalize` and `metadata` succeed through a `0111`
directory so the target is indexed in `ContextLinks`, while
[`watch_external` / `watch_additional`](https://github.com/web-infra-dev/rspack/blob/a8803766df7ec70d7d66956bb96191bcad0a158b/crates/rspack_watcher/src/disk_watcher.rs#L198-L221)
silently ignores the `EACCES` failure and leaves `external` out of
`DiskWatcher::watch_patterns`. On the next watch cycle,
[`prepare_watch`](https://github.com/web-infra-dev/rspack/blob/a8803766df7ec70d7d66956bb96191bcad0a158b/crates/rspack_watcher/src/lib.rs#L526-L535)
feeds `self.state.manager.links.watch_dirs()` into the fallible
`disk_watcher.watch(...)`, which fails with `Permission denied`, invokes
`on_error`, and returns before `executor.wait_for_execute(...)` resumes event
delivery for `ctx/`.

## Run

Use a non-root Linux account and separate Rspack worktrees at the revisions
above. Set `BASE` and `HEAD_TREE` to their absolute paths and run from this
case directory. Verified three times on Linux x86-64 with
`rustc 1.97.1 (8bab26f4f 2026-07-14)`, Node.js `v22.16.0`, and `notify 9.0.0`.

```bash
set -e
case_dir="$PWD"
for tree in "$BASE" "$HEAD_TREE"; do
  (
    cd "$tree"
    mkdir -p crates/rspack_watcher/examples
    cp "$case_dir/unignored_search_only.rs" crates/rspack_watcher/examples/
    CARGO_TARGET_DIR="$tree/target" cargo build --locked -p rspack_watcher --example unignored_search_only
  )
done
node verify.mjs "$BASE/target/debug/examples/unignored_search_only" "$HEAD_TREE/target/debug/examples/unignored_search_only"
```

## Rechecked on `f9e30c4`

Still reproduces identically against merge base `4d05e419f5d4407f152cabf29d11d832db6c5cdb` and PR head `f9e30c4fe2b157c802d99cacd61598ba27ef21ed` on Linux x86-64 (`base search-only`: `round=2 changed=true errors=0`; `head search-only`: `round=2 changed=false errors=1`, `Permission denied (os error 13)`).
