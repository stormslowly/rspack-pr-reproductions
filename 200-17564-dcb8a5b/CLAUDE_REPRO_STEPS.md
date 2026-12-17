# Moving in an ancestor directory that already contains a symlink hop leaves a pending file subscription unrefreshed

Enable `follow_symlinks` and subscribe to `app/scope/lib/entry.js` while `app/scope` does not exist. Wait for the initial missing removal.

Prepare a regular directory `staged` containing a symlink `staged/lib -> ../../packages/lib1`, where `packages/lib1` exists but `packages/lib1/entry.js` has not been generated yet, while `packages/lib2/entry.js` already exists. Move `staged` into place at `app/scope` and call `watch()` with empty dependency deltas. Then atomically retarget `app/scope/lib` to `../../packages/lib2`, call `watch()` again, edit `packages/lib2/entry.js`, and edit `packages/lib1/entry.js`.

When `app/scope` appears, `app/scope/lib` becomes a symlink hop for `app/scope/lib/entry.js`, so the later retarget to `packages/lib2` and subsequent edit of `packages/lib2/entry.js` should report `app/scope/lib/entry.js`, while `packages/lib1/entry.js` should stay silent. On the PR, [descendant subscriptions are queued for recheck only when the event path itself is a symlink](https://github.com/web-infra-dev/rspack/blob/dcb8a5b855f3ae9cdf1a140e47af1608d1dd65ad/crates/rspack_watcher/src/events/associations.rs#L168-L184). Because `app/scope` is an ordinary directory and `packages/lib1/entry.js` is still absent during subtree recovery, `app/scope/lib/entry.js` produces no event and is omitted from `pending_rechecks`. The next `watch()` never registers `app/scope/lib` as a hop, leaving the Linux directory analyzer pinned to `packages/lib1` instead.

| Revision | Retarget to `lib2` | Edit `lib2/entry.js` | Edit `lib1/entry.js` |
| --- | --- | --- | --- |
| Merge base | reported | reported | silent |
| PR head | silent | silent | reported |

## Reproduce

Verified three times on Linux x86_64 5.15.120.bsk.3-amd64 with Node.js v22.16.0 and rustc 1.102.0-nightly (8eb778d04 2026-11-12). Each binary uses real filesystem events, renews the watch with empty dependency deltas, drains pending batches until quiet for 300 ms, and verifies the resolved target path and contents through the logical path.

Run from this directory with `BASE` set to the absolute path of a Rspack worktree at `fd30b199b9b056ad6032750be707a0f3a6131c0d` and `HEAD_TREE` set to another worktree at [#17564](https://github.com/web-infra-dev/rspack/pull/17564) commit `dcb8a5b855f3ae9cdf1a140e47af1608d1dd65ad`.

```sh
set -eu
example=moved_parent_link
for tree in "$BASE" "$HEAD_TREE"; do
  mkdir -p "$tree/crates/rspack_watcher/examples"
  cp "$example.rs" "$tree/crates/rspack_watcher/examples/"
  (cd "$tree" && git rev-parse HEAD && CARGO_TARGET_DIR="$tree/target" CARGO_PROFILE_DEV_DEBUG=0 cargo build --locked -q -p rspack_watcher --example "$example")
done
node verify.mjs "$BASE/target/debug/examples/$example" "$HEAD_TREE/target/debug/examples/$example"
```

The verifier asserts the observed regression. After a fix, both executables should produce `retarget=true edit_v2=true edit_v1=false`.
