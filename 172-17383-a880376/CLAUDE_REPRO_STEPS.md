# A context file symlink prevents a recursive watch from being restored

Use an ordinary writable project with one persistent context `src/` and
`follow_symlinks: true`. The linked variant adds `src/config.json -> ../config.json`
using an absolute symlink. The no-link control keeps the same files and removes
only the symlink. Neither variant changes descriptor limits or directory permissions.

Add a dependency outside `src/`, remove its subscription, then add it back.
The first two rounds write `src/index.js`, require an aggregated change for
`src`, and pause before re-registering. The third probes recursive coverage.

- Linux: use a missing dependency `generated/nested/optional.js`. Create the
  directories one at a time, then create and edit the file. Both operations
  should notify the missing subscription. A final edit to `src/index.js`
  checks that the watcher is still running.
- macOS: use an existing file `feature.js` in the project root. Edit
  `src/index.js` twice. Both edits should notify the retained context. A final
  edit to `feature.js` checks that direct children of the root still report.

## Why the symlink matters

[Including external target parents](https://github.com/web-infra-dev/rspack/blob/a8803766df7ec70d7d66956bb96191bcad0a158b/crates/rspack_watcher/src/lib.rs#L526-L530)
keeps the project root in the second plan as a non-recursive watch. On the
base it leaves the plan entirely. [DiskWatcher keeps both pattern records](https://github.com/web-infra-dev/rspack/blob/a8803766df7ec70d7d66956bb96191bcad0a158b/crates/rspack_watcher/src/disk_watcher.rs#L118-L153)
even though [notify 9 replaces the active mode](https://github.com/notify-rs/notify/blob/7edda71990a9c7f05c3e5e64cf873e1f0652d858/docs/UPGRADING_V8_TO_V9.md#4-rewatching-the-same-path-replaces-the-existing-watch).
[Round three skips restoring recursion](https://github.com/web-infra-dev/rspack/blob/a8803766df7ec70d7d66956bb96191bcad0a158b/crates/rspack_watcher/src/disk_watcher.rs#L176-L190).
On Linux, strace showed the baseline adding watches on both newly created
directories. The linked head added neither.

## Run

Use separate Rspack worktrees at the revisions below. Set `BASE` and `HEAD_TREE`
to their absolute paths. Run from this case directory. The example uses the
public Rust `FsWatcher` with its production analyzer. Enabling the `testing`
feature would select a different analyzer on macOS. Each observation window
is 600 ms with a 50 ms aggregate timeout.

```bash
set -e
case_dir="$PWD"
for tree in "$BASE" "$HEAD_TREE"; do
  (
    cd "$tree"
    mkdir -p crates/rspack_watcher/examples
    cp "$case_dir/context_mode.rs" crates/rspack_watcher/examples/
    CARGO_TARGET_DIR="$tree/target" cargo build --locked -p rspack_watcher --example context_mode
  )
done
node verify.mjs "$BASE/target/debug/examples/context_mode" "$HEAD_TREE/target/debug/examples/context_mode"
```

The verifier asserts the observed regression. All four runs should deliver
both events in a fixed implementation.

| Revision | No link | With link | Control edit |
| --- | --- | --- | --- |
| Base `32fd21f919f0ee129a237251a809c6c326ba0032` | Both delivered | Both delivered | Delivered |
| Head `a8803766df7ec70d7d66956bb96191bcad0a158b` | Both delivered | Neither delivered | Delivered |

Reproduced in three runs per platform on Linux x86-64 (Node.js 22.16.0) and
macOS 27.0 arm64 (Node.js 26.5.1). Both versions used rustc 1.102.0-nightly
(8eb778d04) and notify 9.0.0. Watchpack 2.6.4 delivered both changes in the
corresponding linked scenarios on each platform.
