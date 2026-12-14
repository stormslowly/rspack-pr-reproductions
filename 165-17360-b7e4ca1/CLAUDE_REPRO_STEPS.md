# Repeated recursive watch installation for missing siblings on Linux

A project with 128 existing subdirectories has a recursive inotify watch because a dependency below a missing child is registered. A subsequent watch cycle adds 32 missing sibling directories, each with one missing entry.js. The existing subdirectories do not change. The probe uses the real FsWatcher, creates an independent marker after registration and waits for its change callback before closing.

Adding these subscriptions should reuse the watch on the same live parent. On the merge base, strace counted one inotify_add_watch call for the untouched project/existing-0 over both watch cycles. On the PR head it counted 33. Two consecutive runs produced the same counts. These are syscall counts, not distinct inotify descriptors or wall-clock timings.

Each new waiting child queues a [parent check](https://github.com/web-infra-dev/rspack/blob/b7e4ca1af4c94dc78dc030f666ccb9ff440b4846/crates/rspack_watcher/src/events/recover.rs#L186-L200). The [handoff code](https://github.com/web-infra-dev/rspack/blob/b7e4ca1af4c94dc78dc030f666ccb9ff440b4846/crates/rspack_watcher/src/disk_watcher.rs#L256-L266) preserves the recursive mode and calls notify even when that same directory is already covered. The Linux backend of notify 8.2.2 walks the subtree and calls inotify_add_watch on each directory for every recursive registration. The event-processing thread waits for each of these operations.

## Reproduce

The following uses two clean Rspack worktrees at the exact revisions below and places their Cargo outputs in separate directories. Run in Bash from this case directory. Set BASE and HEAD_TREE to the respective absolute worktree paths. Install the repository's pinned Rust toolchain and use a Linux system with strace and Node.js.

| Worktree | Revision |
| --- | --- |
| Merge base | `1d8ceb9dff1fda8e7eb4e6dc3bfa82ce54c2460d` |
| PR head | `b7e4ca1af4c94dc78dc030f666ccb9ff440b4846` |

```bash
case_dir="$PWD"
for tree in "$BASE" "$HEAD_TREE"; do
  (
    set -e
    cd "$tree"
    mkdir -p crates/rspack_watcher_testing/examples
    cp "$case_dir/parent_watch.rs" crates/rspack_watcher_testing/examples/
    CARGO_TARGET_DIR="$tree/target" cargo build --locked -p rspack_watcher_testing --example parent_watch
  ) || exit 1
done
node verify.mjs "$BASE/target/debug/examples/parent_watch" "$HEAD_TREE/target/debug/examples/parent_watch"
```

Verified on x86-64 Linux 5.15.120, Node.js 22.16.0, strace 6.1, and the repository's pinned nightly Rust toolchain. The example calls the Rust watcher directly and requires no Node binding.

## Rechecked on c4d2f25

On Linux the example was compiled separately at merge base `1d8ceb9dff1fda8e7eb4e6dc3bfa82ce54c2460d` and PR head `c4d2f257989e85af39c87084538a6a60f235a7b8` with rustc 1.102.0-nightly (8eb778d04). With the same parent_watch.rs fixture and strace restricted to inotify_add_watch, existing-0 received one call on both revisions. The earlier repeated subtree registration is fixed on this head.
