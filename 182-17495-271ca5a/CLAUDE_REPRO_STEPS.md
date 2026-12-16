# Restoring a file symlink after switching back loses edits to its source

Watch `current/entry.js` with `follow_symlinks: true`. Initially `current -> A` and `A/entry.js -> ../source.js`. B contains a regular entry.js. Remove the entry symlink but keep source.js, switch current to B and back to A while A/entry.js is absent, then call `watch()` with empty dependency deltas. Recreate the same file symlink and edit source.js twice.

The watcher should report the restored entry and both edits as changes to current/entry.js. The example waits for each switch and the restoration before editing. It checks the canonical path, the contents through current after each write and the exact aggregate event with a separate two-second timeout per operation.

| Revision | Link restored | First edit | Second edit |
| --- | --- | --- | --- |
| Merge base `defa84945d38c42d490c5c5a1f1a22ed4e5299b6` | reported | reported | reported |
| [#17495](https://github.com/web-infra-dev/rspack/pull/17495) `271ca5a323a08ab1143e6cdec3fe554ac13e68a4` | reported | silent | silent |

The base keeps the original source subscription. The PR removes it when switching to B. On return to A the missing A/entry.js becomes the physical target and only current is a hop. On recreation [the hop check](https://github.com/web-infra-dev/rspack/blob/271ca5a323a08ab1143e6cdec3fe554ac13e68a4/crates/rspack_watcher/src/subscriptions/update.rs#L134-L136) skips re-resolution, so the subscription never reaches source.js. In [case 181](../181-17495-d9746db/CLAUDE_REPRO_STEPS.md) the link was present while its source was absent.

## Repeat

Run from this directory on Linux x86_64 with `BASE` and `HEAD_TREE` set to absolute paths of separate Rspack worktrees at the two commits above. Verified on Linux 5.15.120 with Node.js 22.16.0 and rustc 1.102.0-nightly (8eb778d04 2026-11-12). Each executable uses its worktree's Rust watcher and real filesystem events.

```sh
set -eu
for tree in "$BASE" "$HEAD_TREE"; do
  mkdir -p "$tree/crates/rspack_watcher/examples"
  cp restore_link.rs "$tree/crates/rspack_watcher/examples/"
  (cd "$tree" && git rev-parse HEAD && CARGO_TARGET_DIR="$tree/target" CARGO_PROFILE_DEV_DEBUG=0 cargo build --locked -q -p rspack_watcher --example restore_link)
done
node verify.mjs "$BASE/target/debug/examples/restore_link" "$HEAD_TREE/target/debug/examples/restore_link"
```

The verifier asserts the observed regression. After a fix both lines should match the base.
