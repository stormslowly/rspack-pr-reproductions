# Restoring a missing ancestor as a symlink leaves the watched subdirectory on its first destination

Set `follow_symlinks` to true. Subscribe only to the directory symlink current and wait for the initial notification.

Start with current pointing to A/pkg. Both A/pkg and B/pkg contain generated.js. Switch current to stage/pkg while stage is missing. Create stage as a symlink to B, let notifications settle, then atomically replace stage with a link to A.

The final current path resolves to A/pkg. Edits under A/pkg should report current and edits under B/pkg should be silent. The base keeps A/pkg throughout. The PR registers stage/pkg as missing and [checks for subscriptions at stage itself](https://github.com/web-infra-dev/rspack/blob/5a5b14739f8b09a003d56ef875368f2026f923a4/crates/rspack_watcher/src/subscriptions/update.rs#L215-L218). Recovery can scan stage/pkg through B without registering the new ancestor hop. A later version switch therefore leaves the watch on B/pkg. In [case 192](../192-17496-5c1670a/CLAUDE_REPRO_STEPS.md), stage itself was the missing target.

| Revision | Edit A/pkg | Edit B/pkg |
| --- | --- | --- |
| Merge base | reported | silent |
| PR head | silent | reported |

## Reproduce

Verified three times on Linux x86_64 5.15.120 with Node.js 22.16.0 and rustc 1.102.0-nightly (8eb778d04 2026-11-12). Each example uses real filesystem events, renews the subscription with empty watch deltas and drains pending batches until quiet for 300 ms before measuring edits. Each edit has a separate two-second callback window. The probe also checks the real path and reads the result through current.

Run from this directory with `BASE` set to the absolute path of a Rspack worktree at `0c79446e2ea484b7bd006415275b9f1c392da076` and `HEAD_TREE` set to another worktree at [#17496](https://github.com/web-infra-dev/rspack/pull/17496) commit `5a5b14739f8b09a003d56ef875368f2026f923a4`.

```sh
set -eu
example=ancestor_recovery
for tree in "$BASE" "$HEAD_TREE"; do
  mkdir -p "$tree/crates/rspack_watcher/examples"
  cp "$example.rs" "$tree/crates/rspack_watcher/examples/"
  (cd "$tree" && git rev-parse HEAD && CARGO_TARGET_DIR="$tree/target" CARGO_PROFILE_DEV_DEBUG=0 cargo build --locked -q -p rspack_watcher --example "$example")
done
node verify.mjs "$BASE/target/debug/examples/$example" "$HEAD_TREE/target/debug/examples/$example"
```

The verifier asserts the observed regression. After a fix, both executables should produce the merge base result.
