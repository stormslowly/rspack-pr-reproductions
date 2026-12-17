# Scanning a missing intermediate directory turns a link change into a removal

Set `follow_symlinks` to true. Subscribe only to the directory symlink current and wait for the initial notification.

Start with current pointing to build/A. Replace current with a link to `build/tmp/../A` while build/tmp is absent. The symlink still exists. Observe the aggregate notification before creating build/tmp. Verify that the link resolves to build/A after creation and edit build/A/generated.js twice.

The switch should report current as changed. The PR adds build/tmp as a temporary directory hop, requiring an initial scan of build. [The initial removal suppression covers only the resolved target](https://github.com/web-infra-dev/rspack/blob/5a5b14739f8b09a003d56ef875368f2026f923a4/crates/rspack_watcher/src/subscriptions/update.rs#L242-L245). This resolution has no target. The missing hop produces a removal for current, displacing the change in the aggregate batch. The final edits verify that recovery itself works in this case.

| Revision | Switch | First edit | Second edit |
| --- | --- | --- | --- |
| Merge base | change | reported | reported |
| PR head | removal | reported | reported |

## Reproduce

Verified three times on Linux x86_64 5.15.120 with Node.js 22.16.0 and rustc 1.102.0-nightly (8eb778d04 2026-11-12). Each example uses real filesystem events, renews the subscription with empty watch deltas and drains pending batches until quiet for 300 ms before measuring edits. Each edit has a separate two-second callback window. The probe also checks the real path and reads the result through current.

Run from this directory with `BASE` set to the absolute path of a Rspack worktree at `0c79446e2ea484b7bd006415275b9f1c392da076` and `HEAD_TREE` set to another worktree at [#17496](https://github.com/web-infra-dev/rspack/pull/17496) commit `5a5b14739f8b09a003d56ef875368f2026f923a4`.

```sh
set -eu
example=parent_classify
for tree in "$BASE" "$HEAD_TREE"; do
  mkdir -p "$tree/crates/rspack_watcher/examples"
  cp "$example.rs" "$tree/crates/rspack_watcher/examples/"
  (cd "$tree" && git rev-parse HEAD && CARGO_TARGET_DIR="$tree/target" CARGO_PROFILE_DEV_DEBUG=0 cargo build --locked -q -p rspack_watcher --example "$example")
done
node verify.mjs "$BASE/target/debug/examples/$example" "$HEAD_TREE/target/debug/examples/$example"
```

The verifier asserts the observed regression. After a fix, both executables should produce the merge base result.
