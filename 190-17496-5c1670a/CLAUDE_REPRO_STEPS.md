# Creating a missing parent component leaves a directory link unmonitored

Enable `follow_symlinks` and watch only the directory symlink `current -> A`. Wait for the initial aggregate notification. A contains generated.js.

Replace current atomically with a link whose literal target is `build/../A` while build is missing. Wait for the change to current and confirm the link is dangling. Create build without touching current again. After the watch update, edit A/generated.js twice.

The PR correctly avoids indexing A while the link is dangling. [The target is excluded](https://github.com/web-infra-dev/rspack/blob/5c1670a89323af1eafa57ea737c8370b6f55a189/crates/rspack_watcher/src/subscriptions/update.rs#L261-L265), but the missing component is not registered for recovery. Creating build makes the original path usable again without any further symlink event. This differs from the PR test, which explicitly replaces current again after creating the missing directory.

| Revision | First edit of A | Second edit of A |
| --- | --- | --- |
| Merge base | reported | reported |
| PR head | silent | silent |

The comparison covers the final state after current resolves to A again. The base keeps its original subscription. The example calls `watch()` with empty dependency deltas, drains pending batches until quiet for 300 ms and checks the real path. It gives each edit two seconds for an aggregate notification with the exact logical path and checks the file contents through current.

## Reproduce

Verified three times on Linux x86_64 5.15.120 with Node.js 22.16.0 and rustc 1.102.0-nightly (8eb778d04 2026-11-12). Each binary uses the real Rust watcher and filesystem.

From this directory, set `BASE` to the absolute path of a Rspack worktree at `0c79446e2ea484b7bd006415275b9f1c392da076` and `HEAD_TREE` to a separate worktree at [#17496](https://github.com/web-infra-dev/rspack/pull/17496) commit `5c1670a89323af1eafa57ea737c8370b6f55a189`.

```sh
set -eu
example=restore_parent
for tree in "$BASE" "$HEAD_TREE"; do
  mkdir -p "$tree/crates/rspack_watcher/examples"
  cp "$example.rs" "$tree/crates/rspack_watcher/examples/"
  (cd "$tree" && git rev-parse HEAD && CARGO_TARGET_DIR="$tree/target" CARGO_PROFILE_DEV_DEBUG=0 cargo build --locked -q -p rspack_watcher --example "$example")
done
node verify.mjs "$BASE/target/debug/examples/$example" "$HEAD_TREE/target/debug/examples/$example"
```

The verifier asserts the observed regression. After a fix, both executables should produce the merge base result.
