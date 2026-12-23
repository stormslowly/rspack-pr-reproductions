# A directory replacement with a preserved file mtime disappears during a macOS fold

[Rspack PR #17966](https://github.com/web-infra-dev/rspack/pull/17966) now recovers the queued deletion in [277](../277-17966-a14850d). This case replaces a directory while the file stays present under its original name. The replacement has different bytes and the same old modification time, as can happen when swapping in an unpacked package or a generated tree.

## Run on macOS

Run from this case directory using disposable worktrees. The driver builds a Rust example in each tree, temporarily exposing notify's existing log dependency to the example. It restores both manifests and lockfiles and removes the example sources on exit.

```sh
repo="$HOME/git/rspack"
base="$repo/.codex/worktrees/17966-replace-base"
head="$repo/.codex/worktrees/17966-replace-head"
git -C "$repo" worktree add --detach "$base" d0b19fc840d5075e1ed640bf10b208eea8569a7d
git -C "$repo" worktree add --detach "$head" bdc339cd6d317b475d2f9a67348fdb15f918cf3d
node verify.mjs "$base" "$head"
```

Tested on macOS 27.0 (26A428), arm64, Node v26.5.1, Rust nightly-2026-11-13 (8eb778d04) and notify 9.0.0. The probe calls FsWatcher directly.

## Trigger and results

Watch one aged index.js per directory. The trace logger from case 270 delays a real FSEvents callback for an unrelated marker by 1.8 seconds to make event ordering reproducible. It injects no events. Move d0 aside and rename a staged replacement to d0. While the directory event is still pending, add one subscription. The probe verifies that registration waited for the callback and that d0/index.js contains the new bytes on disk.

The replacement should notify both change handlers for d0 and update the observed safe time, even if the file mtime stays fixed.

| Revision | Directories | File mtime | Raw and aggregate d0 changes | Time entry |
| --- | --- | --- | --- | --- |
| d0b19fc | 20 → 21 | preserved | both | updated |
| bdc339c | 19 → 20 | preserved | both | updated |
| bdc339c | 20 → 21 | fresh | both | updated |
| bdc339c | 20 → 21 | preserved | neither | unchanged |

In the last run both later control edits reached both handlers, including the second edit after another three seconds. No watcher error was raised.

The [transition rescan](https://github.com/web-infra-dev/rspack/blob/bdc339cd6d317b475d2f9a67348fdb15f918cf3d/crates/rspack_watcher/src/graph/actor.rs#L459-L463) uses an ordinary incremental scan. The [directory replacement handler](https://github.com/web-infra-dev/rspack/blob/bdc339cd6d317b475d2f9a67348fdb15f918cf3d/crates/rspack_watcher/src/graph/actor.rs#L498-L510) would set replaced_on_disk, but the old watch is gone and [notify filters events older than the new watch](https://github.com/notify-rs/notify/blob/7edda71990a9c7f05c3e5e64cf873e1f0652d858/notify/src/fsevent.rs#L1016-L1047). Without the replacement flag, the [scanner](https://github.com/web-infra-dev/rspack/blob/bdc339cd6d317b475d2f9a67348fdb15f918cf3d/crates/rspack_watcher/src/graph/dir_ingest.rs#L347-L366) skips the matching timestamp.
