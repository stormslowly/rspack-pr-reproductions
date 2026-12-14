# An arriving directory symlink stops edits reaching a retained file subscription

On Linux, watch an existing `real/entry.js` and a missing `project/link/optional.js` with the default `follow_symlinks = false`. Replace `real/entry.js` and wait for its callback. Create `project/link` as a symlink to `real`, wait for an independent marker in `project`, and replace the same real file again. There is a single watch cycle throughout. Both replacements are atomic and their mtimes differ. After waiting for the second edit, the verifier creates a separate control file and confirms that its callback is delivered.

| Revision | Before creating link | After creating link | Control after second edit |
| --- | --- | --- | --- |
| Merge base `1d8ceb9dff1fda8e7eb4e6dc3bfa82ce54c2460d` | delivered | delivered | delivered |
| Head `731cf3209e4a88c9625d190e2e3586d9b4bcc533` | delivered | timeout | delivered |

Three consecutive runs of the Node verifier produced these results on Linux x86-64 using real inotify notifications and the public Rust FsWatcher. The PR [registers the symlink path during handoff](https://github.com/web-infra-dev/rspack/blob/731cf3209e4a88c9625d190e2e3586d9b4bcc533/crates/rspack_watcher/src/disk_watcher.rs#L331-L357). The same inotify descriptor serves both directory names. In notify 8.2.2, [registering a watch records its most recent path](https://github.com/notify-rs/notify/blob/603674a8c7b7dfa396b2cc9925f75606a18bf295/notify/src/inotify.rs#L447-L463), and [event delivery resolves child names through that path](https://github.com/notify-rs/notify/blob/603674a8c7b7dfa396b2cc9925f75606a18bf295/notify/src/inotify.rs#L215-L221). The subscription for the real file no longer matches those events.

## Run

Use separate Linux worktrees at the exact base and head above. Set BASE and HEAD_TREE to their absolute paths. Run from this case directory with the repository's pinned toolchain. Verified with rustc 1.102.0-nightly (8eb778d04), Node.js 22.16.0 and notify 8.2.2.

```bash
set -e
case_dir="$PWD"
for tree in "$BASE" "$HEAD_TREE"; do
  (
    cd "$tree"
    mkdir -p crates/rspack_watcher_testing/examples
    cp "$case_dir/alias_handoff.rs" crates/rspack_watcher_testing/examples/
    CARGO_TARGET_DIR="$tree/target" cargo build --locked -p rspack_watcher_testing --example alias_handoff
  )
done
node verify.mjs "$BASE/target/debug/examples/alias_handoff" "$HEAD_TREE/target/debug/examples/alias_handoff"
```
