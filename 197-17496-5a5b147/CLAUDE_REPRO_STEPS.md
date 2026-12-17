# Creating a missing directory before two parent segments leaves the restored target unwatched

Set `follow_symlinks` to true. Subscribe only to the directory symlink current and wait for the initial notification.

Start with current pointing to A. The build directory exists but build/tmp is absent. Replace current with a link to `build/tmp/../../A`. Wait for its aggregate event, then create build/tmp without touching the symlink again. The OS now resolves current to A. Edit A/generated.js twice.

The base retains A. On the PR, [the search starts at the longest prefix](https://github.com/web-infra-dev/rspack/blob/5a5b14739f8b09a003d56ef875368f2026f923a4/crates/rspack_watcher/src/subscriptions/update.rs#L117-L124). The first failing prefix ends in both parent segments. Removing just the last segment registers `build/tmp/..` for recovery. The creation event is for `build/tmp`, so the watcher misses the restoration. The single parent segment in [case 190](../190-17496-5c1670a/CLAUDE_REPRO_STEPS.md) now works.

| Revision | Switch | First edit | Second edit |
| --- | --- | --- | --- |
| Merge base | change | reported | reported |
| PR head | removal | silent | silent |

The incorrect removal can also be triggered independently with one parent segment. This case checks the lasting loss of both edits.

## Reproduce

Verified three times on Linux x86_64 5.15.120 with Node.js 22.16.0 and rustc 1.102.0-nightly (8eb778d04 2026-11-12). Each example uses real filesystem events, renews the subscription with empty watch deltas and drains pending batches until quiet for 300 ms before measuring edits. Each edit has a separate two-second callback window. The probe also checks the real path and reads the result through current.

Run from this directory with `BASE` set to the absolute path of a Rspack worktree at `0c79446e2ea484b7bd006415275b9f1c392da076` and `HEAD_TREE` set to another worktree at [#17496](https://github.com/web-infra-dev/rspack/pull/17496) commit `5a5b14739f8b09a003d56ef875368f2026f923a4`.

```sh
set -eu
example=parent_traversal
for tree in "$BASE" "$HEAD_TREE"; do
  mkdir -p "$tree/crates/rspack_watcher/examples"
  cp "$example.rs" "$tree/crates/rspack_watcher/examples/"
  (cd "$tree" && git rev-parse HEAD && CARGO_TARGET_DIR="$tree/target" CARGO_PROFILE_DEV_DEBUG=0 cargo build --locked -q -p rspack_watcher --example "$example")
done
node verify.mjs "$BASE/target/debug/examples/$example" "$HEAD_TREE/target/debug/examples/$example"
```

The verifier asserts the observed regression. After a fix, both executables should produce the merge base result.
