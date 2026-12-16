# Restoring a directory symlink below a switched parent loses the file watch

Watch `current/pkg/entry.js` with `follow_symlinks: true`. Initially `current -> A` and `A/pkg -> ../src`. B/pkg is a real directory with its own entry.js. Unlink A/pkg while keeping src/entry.js. Switch current to B and back to A before recreating A/pkg. Call `watch()` with empty dependency deltas, restore A/pkg as a symlink to ../src and edit src/entry.js twice.

The watcher should report the reappearance and both edits as changes to current/pkg/entry.js. The probe checks the initial removal, each switch, the canonical path and both writes through the logical path. Each operation gets a separate two-second window for its aggregate callback.

| Revision | Link restored | First edit | Second edit |
| --- | --- | --- | --- |
| Merge base `defa84945d38c42d490c5c5a1f1a22ed4e5299b6` | reported | reported | reported |
| [#17495](https://github.com/web-infra-dev/rspack/pull/17495) `271ca5a323a08ab1143e6cdec3fe554ac13e68a4` | silent | silent | silent |

The base retains the original pkg and source subscriptions. The PR removes them on the switch to B. On return to A, the unresolved file target is A/pkg/entry.js and the only known hop is current. When A/pkg reappears, [the exact file lookup](https://github.com/web-infra-dev/rspack/blob/271ca5a323a08ab1143e6cdec3fe554ac13e68a4/crates/rspack_watcher/src/events/mod.rs#L327-L337) misses the descendant subscription. The [ordinary subtree recovery](https://github.com/web-infra-dev/rspack/blob/271ca5a323a08ab1143e6cdec3fe554ac13e68a4/crates/rspack_watcher/src/events/mod.rs#L352-L364) also excludes symlink events. This is different from restoring a real subdirectory or recreating the final file symlink.

## Repeat

Run from this directory on Linux x86_64 with `BASE` and `HEAD_TREE` set to absolute paths of separate Rspack worktrees at the two commits above. Verified on Linux 5.15.120 with Node.js 22.16.0 and rustc 1.102.0-nightly (8eb778d04 2026-11-12). Each executable uses its worktree's Rust watcher and real filesystem events.

```sh
set -eu
for tree in "$BASE" "$HEAD_TREE"; do
  mkdir -p "$tree/crates/rspack_watcher/examples"
  cp restore_dir_link.rs "$tree/crates/rspack_watcher/examples/"
  (cd "$tree" && git rev-parse HEAD && CARGO_TARGET_DIR="$tree/target" CARGO_PROFILE_DEV_DEBUG=0 cargo build --locked -q -p rspack_watcher --example restore_dir_link)
done
node verify.mjs "$BASE/target/debug/examples/restore_dir_link" "$HEAD_TREE/target/debug/examples/restore_dir_link"
```

The verifier asserts the observed regression. After a fix both lines should match the base.
