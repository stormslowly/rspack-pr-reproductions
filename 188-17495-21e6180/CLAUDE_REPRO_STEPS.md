# Restoring a real directory after a temporary symlink

Watch only `current/pkg/entry.js` with `follow_symlinks: true` and `current -> A`. Move the real directory `A/pkg` aside, wait for removal, and temporarily link `A/pkg -> ../src`. Unlink it and move the original directory back. Call `watch()` with empty dependency deltas. Edit the restored file, then edit the former target `src/entry.js`.

The probe checks the contents through the logical path before and after the switch. It drains transition events before measuring each edit in its own two-second window. Only the restored file should trigger a change.

| Revision | Restored file | Former target |
| --- | --- | --- |
| Merge base | reported | silent |
| PR head | silent | reported |

The [subtree lookup](https://github.com/web-infra-dev/rspack/blob/21e6180005eb6b67499c8e47a81e04359fcd1c25/crates/rspack_watcher/src/events/mod.rs#L327-L339) now moves the subscription to `src/entry.js` when the symlink appears. Its symlink guard skips the reverse transition. The real directory has lost its original file subscription, so scanning it cannot restore the mapping. The base retains that subscription.

## Reproduce

Run from this case directory on Linux with two separate clean Rspack worktrees. Set `BASE` to the absolute path at `defa84945d38c42d490c5c5a1f1a22ed4e5299b6` and `HEAD_TREE` to the path at [#17495](https://github.com/web-infra-dev/rspack/pull/17495) commit `21e6180005eb6b67499c8e47a81e04359fcd1c25`. Verified three times on Linux 5.15.120 with Node.js 22.22.3 and rustc 1.102.0-nightly (8eb778d04 2026-11-12).

```sh
set -eu
for tree in "$BASE" "$HEAD_TREE"; do
  mkdir -p "$tree/crates/rspack_watcher/examples"
  cp restore_regular.rs "$tree/crates/rspack_watcher/examples/"
  (cd "$tree" && git rev-parse HEAD && CARGO_TARGET_DIR="$tree/target" CARGO_PROFILE_DEV_DEBUG=0 cargo build --locked -q -p rspack_watcher --example restore_regular)
done
node verify.mjs "$BASE/target/debug/examples/restore_regular" "$HEAD_TREE/target/debug/examples/restore_regular"
```

The verifier asserts the observed regression. After a fix both executables should print `active=true obsolete=false`.
