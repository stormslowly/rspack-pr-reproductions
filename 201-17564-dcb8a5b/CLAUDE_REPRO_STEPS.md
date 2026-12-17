# Stale cached symlink content suppresses a same-mtime retarget back to the original target

Enable `follow_symlinks` and watch `current/pkg/entry.js`, where `current -> ws` and `ws/pkg/entry.js` is a symlink to `../../a.js` with a fixed archived timestamp (`2000-01-01 00:00`). Wait for the initial scan notification.

Move `ws/pkg` aside and move in a replacement `ws/pkg` directory whose `entry.js` symlink points to `../../b.js` with the same fixed symlink timestamp. Wait for the recovery notification, call `watch()` with empty dependency deltas, and edit `b.js` to confirm the subscription switched to `b.js`. Call `watch()` again, then atomically replace `ws/pkg/entry.js` with a symlink back to `../../a.js` carrying the same fixed timestamp. Observe whether the retarget is reported, call `watch()`, edit `a.js`, and edit `b.js`.

Replacing `ws/pkg/entry.js` back to `../../a.js` changes its target from `b.js` to `a.js`, so it should report `current/pkg/entry.js` and rebind to `a.js` on the next `watch()`. On the PR, directory removal and recovery scanning leave `EntrySubscriberTable::link_contents` holding `"../../a.js"`, and [`attach_entry_resolution` skips existing targets](https://github.com/web-infra-dev/rspack/blob/dcb8a5b855f3ae9cdf1a140e47af1608d1dd65ad/crates/rspack_watcher/src/subscriptions/update.rs#L453-L455) (while [`remember_link` also uses `or_insert_with`](https://github.com/web-infra-dev/rspack/blob/dcb8a5b855f3ae9cdf1a140e47af1608d1dd65ad/crates/rspack_watcher/src/directory_watcher/subscribers.rs#L479-L484)), so rebinding to `b.js` never updates the stored link text to `"../../b.js"`. When `ws/pkg/entry.js` is atomically switched back to `"../../a.js"`, `update_link_content` compares equal against the stale `"../../a.js"` entry and `dedup_watched_entry` drops the event, leaving the subscription attached to `b.js`.

| Revision | Retarget back to `a.js` | Edit `a.js` | Edit `b.js` |
| --- | --- | --- | --- |
| Merge base | reported | reported | silent |
| PR head | silent | silent | reported |

## Reproduce

Verified three times on Linux x86_64 5.15.120.bsk.3-amd64 with Node.js v22.16.0 and rustc 1.102.0-nightly (8eb778d04 2026-11-12). Each binary uses real filesystem events, renews the watch with empty dependency deltas, drains pending batches until quiet for 300 ms, and verifies the resolved target path and contents through the logical path.

Run from this directory with `BASE` set to the absolute path of a Rspack worktree at `fd30b199b9b056ad6032750be707a0f3a6131c0d` and `HEAD_TREE` set to another worktree at [#17564](https://github.com/web-infra-dev/rspack/pull/17564) commit `dcb8a5b855f3ae9cdf1a140e47af1608d1dd65ad`.

```sh
set -eu
example=stale_link_content
for tree in "$BASE" "$HEAD_TREE"; do
  mkdir -p "$tree/crates/rspack_watcher/examples"
  cp "$example.rs" "$tree/crates/rspack_watcher/examples/"
  (cd "$tree" && git rev-parse HEAD && CARGO_TARGET_DIR="$tree/target" CARGO_PROFILE_DEV_DEBUG=0 cargo build --locked -q -p rspack_watcher --example "$example")
done
node verify.mjs "$BASE/target/debug/examples/$example" "$HEAD_TREE/target/debug/examples/$example"
```

The verifier asserts the observed regression. After a fix, both executables should produce `retarget=true edit_a=true edit_b=false`.
