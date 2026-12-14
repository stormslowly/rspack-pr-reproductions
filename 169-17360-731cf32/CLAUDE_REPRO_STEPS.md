# Re-arming a watched subdirectory drops initial attach events for a newly added parent context

On Linux, cycle 1 watches a pre-existing directory `project/src/sub` (containing `a.js`) and a deep missing path `project/absent/deep/x.js` (so `project` gets a `Recursive` watch). `project/src` is not subscribed yet. While `project/src/sub` is watched, `project/src/sub/a.js` is edited in place (its mtime advances past `cycle2_start_time`, while `project/src` and `project/src/sub` keep their older mtimes and `birthtime < cycle2_start_time`).

Cycle 2 subscribes to `project/src` with `start_time = cycle2_start_time` (before the edit to `a.js`) and simultaneously removes `project/absent/deep/x.js`. Removing the recursive watch on `project` places `project/src/sub` in `update.recheck` (`incremental_roots`). Because `scan_directory_tree` seeds both `initial_roots` (`project/src`) and `incremental_roots` (`project/src/sub`) into a single `TreeScanner` sharing one `visited` map, `project/src/sub` is already claimed as `VisitState::Nested` before `project/src` finishes scanning. When `expand_already_scanned` visits `AlreadyScannedChild(project/src/sub)`, `try_claim_nested` returns `false` and drops `already.attach_events` (and skips `attach_existing_nested_subdirs`). Meanwhile, the `initial = false` recheck scan of `project/src/sub` sees no new change since cycle 1, so `project/src` never receives the change notification for `a.js`.

## Revisions and Environment

- **Merge base**: `1d8ceb9dff1fda8e7eb4e6dc3bfa82ce54c2460d`
- **PR #17360 head**: `731cf3209e4a88c9625d190e2e3586d9b4bcc533`
- **OS**: Linux `5.15.120.bsk.3-amd64` (x86_64)
- **Toolchain**: `rustc 1.97.1`, Node.js `v22.16.0`

## Run

Build the example in separate worktrees at the merge base and PR head (`BASE` and `HEAD`), then run `verify.mjs`:

```bash
set -e
case_dir="$PWD"
for tree in "$BASE" "$HEAD"; do
  (
    cd "$tree"
    mkdir -p crates/rspack_watcher_testing/examples
    cp "$case_dir/rearm_drops_attach_events.rs" crates/rspack_watcher_testing/examples/
    cargo build -p rspack_watcher_testing --example rearm_drops_attach_events
    rm -f crates/rspack_watcher_testing/examples/rearm_drops_attach_events.rs
  )
done
node verify.mjs \
  "$BASE/target/debug/examples/rearm_drops_attach_events" \
  "$HEAD/target/debug/examples/rearm_drops_attach_events"
```

## Expected vs Observed

- **Expected (merge base)**: `project/src` is reported as changed because `project/src/sub/a.js` was modified after `cycle2_start_time`.
- **Observed (head `731cf3209e`)**: `project/src` is missed (2/2 consecutive runs):

```text
Run 1:
base: REPORTED: /tmp/rspack-rearm-attach-drop-p0FxdY/base/project/src
head: MISSED: /tmp/rspack-rearm-attach-drop-p0FxdY/head/project/src

Run 2:
base: REPORTED: /tmp/rspack-rearm-attach-drop-0Yx18Z/base/project/src
head: MISSED: /tmp/rspack-rearm-attach-drop-0Yx18Z/head/project/src
```
