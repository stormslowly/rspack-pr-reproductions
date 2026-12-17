# Restoring a real directory after a temporary symlink leaves the watcher on the temporary target

Enable `follow_symlinks` and watch only the directory symlink `current -> A`. Wait for the initial aggregate notification. A contains generated.js.

Switch current to B, rename A to saved and create a temporary symlink A pointing to B. Switch current back to A and verify that it resolves to B. Remove the temporary link A and move saved back to A. After the watch update, edit A/generated.js and then B/generated.js.

The PR subscribes to the chain current → A → B. [The directory refresh runs only for symlink events](https://github.com/web-infra-dev/rspack/blob/5c1670a89323af1eafa57ea737c8370b6f55a189/crates/rspack_watcher/src/subscriptions/update.rs#L138-L141). The restored A is a real directory, so B stays subscribed. This can happen when a temporary package alias gives way to a restored checkout.

| Revision | Edit A | Edit B |
| --- | --- | --- |
| Merge base | reported | silent |
| PR head | silent | reported |

The comparison covers the final state after current resolves to A again. The base keeps its original subscription. The example calls `watch()` with empty dependency deltas, drains pending batches until quiet for 300 ms and checks the real path. It gives each edit two seconds for an aggregate notification with the exact logical path and checks the file contents through current.

## Reproduce

Verified three times on Linux x86_64 5.15.120 with Node.js 22.16.0 and rustc 1.102.0-nightly (8eb778d04 2026-11-12). Each binary uses the real Rust watcher and filesystem.

From this directory, set `BASE` to the absolute path of a Rspack worktree at `0c79446e2ea484b7bd006415275b9f1c392da076` and `HEAD_TREE` to a separate worktree at [#17496](https://github.com/web-infra-dev/rspack/pull/17496) commit `5c1670a89323af1eafa57ea737c8370b6f55a189`.

```sh
set -eu
example=restore_physical
for tree in "$BASE" "$HEAD_TREE"; do
  mkdir -p "$tree/crates/rspack_watcher/examples"
  cp "$example.rs" "$tree/crates/rspack_watcher/examples/"
  (cd "$tree" && git rev-parse HEAD && CARGO_TARGET_DIR="$tree/target" CARGO_PROFILE_DEV_DEBUG=0 cargo build --locked -q -p rspack_watcher --example "$example")
done
node verify.mjs "$BASE/target/debug/examples/$example" "$HEAD_TREE/target/debug/examples/$example"
```

The verifier asserts the observed regression. After a fix, both executables should produce the merge base result.
